(function (exports) {
const CFG = {
  debug: false,
  animated: false,
  blur: true,
  smoothRows: 25,
  smoothInterval: 80,
  target: "ChatInputGuardWrapper",
  guildThumbH: 48,
  idleOpacity: 0.5,
  thumbMin: 48,
  thumbMaxShare: 0.5,
  memberTop: 29,
  memberBottom: 18,
  guildSide: "right",
  thumbMax: 88,
  fadeDelay: 1400,
  minView: 140,
  chatBottom: 80,
  chatTopGap: 14,
  hitW: 26,
  hitPad: 0,
  dmTop: 90,
  dmBottom: 8,
  guildTopPx: 135 + 72,
  guildBottomPx: 2286 + 72,
};

let alive = false;
let cleanupFn = null;

function startPlugin() {
  if (alive) return;
  const prevInst = globalThis.__zenoSB;
  if (prevInst && typeof prevInst.off === "function") {
    try { prevInst.off(); } catch (e) {}
  }

  const reactMod = valenced.react;
  const React = reactMod.React;
  const RN = reactMod.ReactNative;
  const R = reactMod.ReactJSXRuntime;
  const Stores = valenced.discord.flux.Stores;
  const finders = valenced.modules.finders;
  const h = React.createElement;

  alive = true;
  const seen = new Set();
  const events = {};
  const hitSlop = () => ({ top: CFG.hitPad, bottom: CFG.hitPad, left: leftSlop(CFG.hitW), right: 8 });
  const GUILD_SLOP = { top: 2, bottom: 2, left: 0, right: 0 };

  let actions = null;
  const unsub = finders.getModules(
    finders.filters.withProps("jumpToPresent", "jumpToMessage"),
    (m) => { actions = m; },
    { max: 1 }
  );

  const colorCache = new Map();
  let cacheTheme;
  const color = (names, fallback) => {
    let theme = null;
    try { theme = Stores.ThemeStore.theme; } catch (e) {}
    if (theme !== cacheTheme) { colorCache.clear(); cacheTheme = theme; }
    const key = names.join(",");
    if (colorCache.has(key)) return colorCache.get(key);
    let out = fallback;
    try {
      const T = valenced.discord.common.tokens.Tokens.default;
      for (let i = 0; i < names.length; i++) {
        if (T.colors[names[i]]) { out = T.internal.resolveSemanticColor(theme, T.colors[names[i]]); break; }
      }
    } catch (e) {}
    colorCache.set(key, out);
    return out;
  };
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const fitThumb = (share, track) => {
    const lo = Math.min(CFG.thumbMin, track);
    return Math.round(clamp(share * track, lo, Math.max(lo, Math.min(CFG.thumbMax, track * CFG.thumbMaxShare))));
  };

  class SafeBoundary extends React.Component {
    constructor(p) { super(p); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
  }

  const thumbColor = () => color(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_ICON_DEFAULT", "INTERACTIVE_NORMAL"], "#E5E7EB");
  const to = (value, toValue, duration, done) => RN.Animated.timing(value, { toValue, duration, useNativeDriver: true }).start(done);

  // State of one thumb. It lives outside React, so moving or resizing it never re-renders the list.
  // Lists set scroll(frac), and optionally grab() and drop().
  const grips = new Set();
  const createGrip = () => {
    const Value = RN.Animated.Value;
    const m = {
      pos: new Value(0), fade: new Value(CFG.idleOpacity), grow: new Value(0),
      on: false, hit: CFG.idleOpacity > 0, guild: false, top: 0, height: 0, th: CFG.thumbMin, label: "",
      frac: 0, from: 0, easeUntil: 0, drag: false, awake: false, timer: null, frame: null, redraw: null,
    };
    m.range = () => Math.max(1, m.height - m.th);
    m.place = (frac) => {
      m.frac = clamp(frac, 0, 1);
      const left = m.easeUntil - Date.now();
      if (left > 16 && !m.drag) to(m.pos, m.frac * m.range(), left);
      else m.pos.setValue(m.frac * m.range());
    };
    // Glide to the next positions instead of jumping, when the content itself changed.
    m.ease = () => { m.easeUntil = Date.now() + 180; };
    m.set = (next) => {
      let dirty = false;
      for (const k in next) {
        // Geometry is frozen under the finger: the thumb must not resize or shift while held.
        if (m.drag && k !== "label") continue;
        if (m[k] !== next[k]) { m[k] = next[k]; dirty = true; }
      }
      if (!dirty) return;
      if (!m.drag) m.place(m.frac);
      if (m.redraw) m.redraw();
    };
    m.resize = (th) => { if (Math.abs(th - m.th) > 8) m.set({ th }); };
    // Applies the "Always visible" setting to a bar at rest.
    m.rest = () => {
      if (m.awake) return;
      m.set({ hit: CFG.idleOpacity > 0 });
      to(m.fade, CFG.idleOpacity, 150);
    };
    const sleep = () => {
      if (m.drag) return;
      m.awake = false;
      to(m.fade, CFG.idleOpacity, 260, (r) => {
        if (r && r.finished && !m.awake) m.set({ hit: CFG.idleOpacity > 0 });
      });
    };
    m.wake = () => {
      if (!m.awake) { m.awake = true; m.set({ hit: true }); to(m.fade, 1, 120); }
      clearTimeout(m.timer);
      m.timer = setTimeout(sleep, CFG.fadeDelay);
    };
    const flush = () => { m.frame = null; if (m.drag && alive) m.scroll(m.frac); };
    m.grant = () => {
      if (m.drag) return;
      m.easeUntil = 0;
      m.from = m.frac * m.range();
      m.drag = true; m.awake = true;
      clearTimeout(m.timer);
      to(m.fade, 1, 80); to(m.grow, 1, 130);
      if (m.grab) m.grab();
    };
    m.move = (dy) => {
      if (!m.drag) return;
      m.place((m.from + dy) / m.range());
      if (m.frame === null) m.frame = requestAnimationFrame(flush);
    };
    m.end = () => {
      if (!m.drag) return;
      if (m.frame !== null) { cancelAnimationFrame(m.frame); flush(); }
      m.drag = false;
      to(m.grow, 0, 130);
      if (m.drop) m.drop();
      m.wake();
    };
    m.pan = RN.PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: m.grant,
      onPanResponderMove: (_, g) => m.move(g.dy),
      onPanResponderRelease: m.end,
      onPanResponderTerminate: m.end,
    });
    return m;
  };

  function Grip({ m }) {
    const [, redraw] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => {
      m.redraw = redraw;
      grips.add(m);
      m.rest();
      redraw();
      // Hands the position to the native driver: setValue then skips React entirely.
      to(m.pos, m.frac * m.range(), 0);
      return () => { grips.delete(m); m.redraw = null; m.end(); clearTimeout(m.timer); m.awake = false; };
    }, []);
    const guild = m.guild;
    const left = guild && CFG.guildSide === "left";
    const slop = guild ? GUILD_SLOP : hitSlop();
    const grab = useGrab(m, m.pan, slop);
    if (!m.on || !alive) return h(RN.View, { collapsable: false, pointerEvents: "none", style: { position: "absolute", width: 0, height: 0 } });

    const z = guild ? 40 : 30;
    const translate = [{ translateY: m.pos }];
    return h(RN.View, {
      collapsable: false,
      pointerEvents: "box-none",
      style: Object.assign({ position: "absolute", top: m.top, height: m.height, width: guild ? 14 : 220, zIndex: z, elevation: z }, left ? { left: 2 } : { right: 0 }),
    },
      grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
        collapsable: false,
        pointerEvents: m.hit ? "auto" : "none",
        hitSlop: slop,
        style: { position: "absolute", top: 0, right: 0, height: m.th, width: guild ? 14 : CFG.hitW, alignItems: left ? "flex-start" : "flex-end", justifyContent: "center", transform: translate },
      }), h(RN.Animated.View, {
        pointerEvents: "none",
        collapsable: false,
        style: {
          opacity: m.fade,
          height: m.th,
          width: guild ? 6 : 8,
          borderRadius: guild ? 3 : 4,
          marginRight: left ? 0 : (guild ? 1 : 3),
          backgroundColor: thumbColor(),
          transform: [
            { translateX: m.grow.interpolate({ inputRange: [0, 1], outputRange: [left ? -2 : 2, 0] }) },
            { scaleX: m.grow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
          ],
        },
      }))),
      m.label ? h(RN.Animated.View, {
        pointerEvents: "none",
        style: { position: "absolute", right: 56, top: Math.round(m.th / 2 - 15), height: 30, justifyContent: "center", opacity: m.grow, transform: translate, paddingHorizontal: 12, borderRadius: 15, elevation: 4, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, backgroundColor: color(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_SURFACE_HIGH", "BACKGROUND_FLOATING"], "#2B2D31") },
      }, h(RN.Text, { numberOfLines: 1, style: { fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], color: color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5") } }, m.label)) : null);
  }

  const USER_LIST_DIR = "modules/main_tabs_v2/native/shared_components/user_list";
  const MEMBER_KEY = "guild-channel-user-list";
  let UsersFastList = null, rowHook = null, sectionHook = null;
  const unsubs = [];
  try {
    const mf = valenced.discord.utils.modules.finders;
    const watch = (file, cb) => unsubs.push(mf.getModuleWithImportedPath(USER_LIST_DIR + "/" + file, cb));
    watch("UsersFastList.tsx", (m) => { if (m && typeof m.UsersFastList === "function") UsersFastList = m.UsersFastList; });
    watch("useScaledRowHeight.tsx", (m) => { if (m && typeof m.default === "function") rowHook = m.default; });
    watch("useScaledSectionHeight.tsx", (m) => { if (m && typeof m.default === "function") sectionHook = m.default; });
  } catch (e) {}

  const listeners = new Set();
  const traceLog = [];
  let nativeInverted = false, barState = null;
  let commands = null, chatRef = null, quietUntil = 0, mine = false, pending = null, timers = [], lastLookup = 0;
  const cancelSettle = () => { timers.forEach(clearTimeout); timers = []; };
  let frame = null, smoothTimer = null, nextRow = 0, lastRow = null, lastSmoothAt = 0;
  // shown: the chat confirmed the last row. Waiting for it keeps slow phones from piling up requests,
  // and lets fast ones update every frame. 32 ms at most, in case no confirmation comes.
  let lastNativeAt = 0, shown = true, overlap = false;
  // How many rows below the top of the chat a requested row lands (the chat runs under its header).
  let bias = 1.6, biasKnown = false;
  const GLIDE = 400; // how long a smooth scroll takes to settle once the thumb is released
  const QUIET = 400; // how long Discord's own scrolls are ignored after ours
  // plugin.jar moves the chat by pixels, Discord's command only knows whole messages.
  // Null where it isn't there (iOS) or didn't find the list: the command is used then.
  let nativeOk = true, nativeError = null;
  const nativeChat = (name, ...args) => {
    if (!nativeOk) return null;
    try { return valenced.modules.native.callNativeMethodSync("zeno.scrollbar." + name, args); }
    catch (e) { nativeOk = false; nativeError = String(e).slice(0, 300); return null; }
  };
  const tagOf = (ref) => {
    if (typeof ref === "number") return ref;
    const tag = ref && (ref.__nativeTag ?? ref._nativeTag);
    if (typeof tag === "number") return tag;
    try { return RN.findNodeHandle(ref); } catch (e) { return null; }
  };
  const NEAR = 2.5; // screens plugin.jar covers on its own, same as FAR in Glide.java
  // Discord's own animation, only when plugin.jar isn't the one that glides
  const animated = () => CFG.animated && !(barState && barState.px);
  const cancelScroll = () => {
    if (frame != null) { cancelAnimationFrame(frame); frame = null; }
    if (smoothTimer != null) { clearTimeout(smoothTimer); smoothTimer = null; }
  };
  const scrollRow = (row, smooth) => {
    mine = true;
    try { commands.scrollTo(chatRef, row, smooth, false, 0); } finally { mine = false; }
  };
  const dispatch = (smooth) => {
    cancelScroll();
    if (!alive || !commands || !chatRef || nextRow === lastRow) return;
    lastRow = nextRow;
    if (smooth) lastSmoothAt = Date.now();
    scrollRow(nextRow, smooth);
  };
  const flush = () => {
    frame = null;
    if (!alive || !commands || !chatRef || nextRow === lastRow) return;
    const dist = lastRow != null ? Math.abs(nextRow - lastRow) : Infinity;
    dispatch(animated() && dist <= CFG.smoothRows);
  };
  const scrolled = () => {
    shown = true;
    if (!animated() && smoothTimer != null) send(nextRow, true);
  };
  const send = (row, forceNow) => {
    if (!commands || !chatRef) return;
    nextRow = Math.max(0, Math.round(row));
    if (!animated()) {
      cancelScroll();
      if (nextRow === lastRow) return;
      const wait = shown ? 0 : 32 - (Date.now() - lastNativeAt);
      if (!forceNow && wait > 0) {
        smoothTimer = setTimeout(() => { smoothTimer = null; send(nextRow, true); }, wait);
        return;
      }
      lastNativeAt = Date.now();
      overlap = !shown;
      shown = false;
      lastRow = nextRow;
      return scrollRow(nextRow, false);
    }
    if (nextRow === lastRow) { cancelScroll(); return; }

    const dist = lastRow != null ? Math.abs(nextRow - lastRow) : Infinity;
    if (dist > CFG.smoothRows) {
      if (smoothTimer != null) { clearTimeout(smoothTimer); smoothTimer = null; }
      if (forceNow) return dispatch(false);
      if (frame == null) frame = requestAnimationFrame(flush);
      return;
    }

    if (forceNow) return dispatch(true);
    const wait = CFG.smoothInterval - (Date.now() - lastSmoothAt);
    if (wait <= 0) {
      dispatch(true);
    } else if (smoothTimer == null) {
      smoothTimer = setTimeout(() => {
        smoothTimer = null;
        if (!alive || !commands || !chatRef || nextRow === lastRow) return;
        const d = lastRow != null ? Math.abs(nextRow - lastRow) : Infinity;
        dispatch(animated() && d <= CFG.smoothRows);
      }, wait);
    }
  };

  const hooks = [];
  const findCommands = (force) => {
    try { findCommandsUnsafe(force); } catch (e) {}
  };
  const findCommandsUnsafe = (force) => {
    if (commands) return;
    const now = Date.now();
    if (!force && now - lastLookup < 2000) return;
    lastLookup = now;
    for (const pair of finders.lookupModules(finders.filters.withProps("Commands"))) {
      const m = pair[0];
      const c = m && m.Commands;
      if (!c || !c.scrollTo || !c.scrollIntoView || !c.updateRows) continue;
      commands = c;
      ["scrollTo", "scrollIntoView", "scrollToBottom"].forEach((key) => {
        if (typeof c[key] !== "function") return;
        const safeHook = (k, fnHook) => { try { hooks.push(valenced.patcher.instead(c, k, fnHook)); } catch (e) { } };
        safeHook(key, (args, original) => {
          if (args[0]) chatRef = args[0];
          if (alive && !mine) {
            if (key === "scrollToBottom") cancelSettle();
            else if (Date.now() < quietUntil || (barState && (barState.grip.drag || barState.fetching))) {
              if (pending != null) {
                const row = pending;
                pending = null;
                setTimeout(() => send(row), 0);
              }
              return;
            }
          }
          return original.apply(c, args);
        });
      });
      ["updateRows", "clearRows"].forEach((key) => {
        if (typeof c[key] !== "function") return;
        try {
          hooks.push(valenced.patcher.instead(c, key, (args, original) => {
            if (args[0]) chatRef = args[0];
            return original.apply(c, args);
          }));
        } catch (e) { }
      });
      return;
    }
  };
  findCommands(true);

  let gestureLib = null;
  const findGestures = () => {
    if (gestureLib) return gestureLib;
    try {
      for (const pair of finders.lookupModules(finders.filters.withProps("Gesture", "GestureDetector"))) {
        const m = pair[0];
        if (m && m.Gesture && typeof m.Gesture.Pan === "function" && m.GestureDetector) { gestureLib = m; break; }
      }
    } catch (e) {}
    return gestureLib;
  };

  const useGrab = (t, panResponder, slop = hitSlop()) => {
    const [lib] = React.useState(findGestures);
    const gesture = React.useMemo(() => {
      if (!lib) return null;
      let active = false;
      return lib.Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .maxPointers(1)
        .shouldCancelWhenOutside(false)
        .hitSlop(slop)
        .onBegin(() => { active = true; t.grant(); })
        .onUpdate((e) => { if (active) t.move(e.translationY); })
        .onFinalize(() => { if (active) { active = false; t.end(); } });
    }, [slop.top, slop.bottom, slop.left, slop.right]);
    return {
      handlers: gesture ? {} : panResponder.panHandlers,
      wrap: (child) => (gesture ? h(lib.GestureDetector, { gesture }, child) : child),
    };
  };

  const getLocale = () => {
    try {
      const loc =
        Stores.LocaleStore?.locale ||
        Stores.UserSettingsProtoStore?.settings?.localization?.locale?.value ||
        Intl?.DateTimeFormat?.().resolvedOptions?.().locale;
      if (loc) return String(loc).replace("_", "-");
    } catch (e) {}
    return "en-US";
  };

  // Props the parent passed to the original element, plus any added later by cloneElement.
  const hostProps = (base, extra, skip) => {
    const props = Object.assign({}, base);
    for (const k of Object.keys(extra)) if (!skip.includes(k) && extra[k] !== undefined) props[k] = extra[k];
    return props;
  };

  // Builds an element with the hooks that come after ours. Never keep what our hook receives: it belongs
  // to the next plugin and dies when that one is turned off, so ask for it again each time.
  let nextJsx = null;
  const passOn = (type, props, key) => {
    nextJsx = R.jsx; // stays, once our own hook is gone
    R.jsx(React.Fragment, {});
    return nextJsx.call(R, type, props, key);
  };

  function Scrollable(compProps) {
    const sv = compProps.sv;
    const props = hostProps(sv.props, compProps, ["sv"]);
    const userRef = props.ref;
    delete props.ref;

    const [m] = React.useState(createGrip);
    const node = React.useRef(null);
    const s = React.useRef({ y: 0, content: 0, view: 0, box: null, guild: false, target: null, hold: 0 }).current;
    s.props = props;
    s.enabled = props.scrollEnabled !== false;

    const setRef = React.useCallback((n) => {
      node.current = n;
      s.target = null;
      if (typeof userRef === "function") return userRef(n);
      if (userRef && typeof userRef === "object") userRef.current = n;
    }, [userRef]);

    const flatStyle = RN.StyleSheet.flatten(props.style);
    const transforms = (flatStyle && Array.isArray(flatStyle.transform)) ? flatStyle.transform : [];
    s.flipped = Boolean(props.isInvertedVirtualizedList) || transforms.some((t) => t && (t.scaleY === -1 || t.scale === -1));

    const api = React.useMemo(() => {
      const getBounds = () => {
        const b = s.box;
        const dim = RN.Dimensions.get("window");
        const winH = dim.height || 904;
        if (s.guild) {
          const px = dim.scale || 3;
          const topC = Math.max(48, Math.min(winH * 0.25, CFG.guildTopPx / px));
          const botC = Math.max(topC + 120, Math.min(winH * 0.88, CFG.guildBottomPx / px));
          const t = Math.round(topC - CFG.guildThumbH / 2);
          return { top: t, height: Math.max(80, Math.round(botC + CFG.guildThumbH / 2) - t) };
        }
        const guard = Math.round(winH * 0.122);
        const maxBottom = Math.min(b.y + b.height - 4, winH - guard);
        const startY = b.y + 4;
        return { top: startY, height: Math.max(80, maxBottom - startY) };
      };
      const max = () => Math.max(1, s.content - s.view);
      const update = () => {
        if (!s.box || !s.enabled || s.view <= CFG.minView || s.content <= s.view * 1.02) return m.set({ on: false });
        const { top, height } = getBounds();
        m.set({ on: true, guild: s.guild, top, height });
        m.resize(s.guild ? CFG.guildThumbH : fitThumb(s.view / s.content, height));
        if (m.drag) return;
        const r = s.y / max();
        m.place(s.flipped ? 1 - r : r);
      };
      const setContent = (height) => {
        if (s.content && Math.abs(height - s.content) > s.view / 2) m.ease();
        s.content = height;
      };
      const scrollTarget = () => {
        if (s.target) return s.target;
        const cur = node.current;
        let t = null;
        if (cur && typeof cur.scrollTo === "function") t = cur;
        else if (cur && typeof cur.getScrollResponder === "function") t = cur.getScrollResponder();
        if (t && typeof t.scrollTo === "function") s.target = t;
        return s.target;
      };
      m.scroll = (frac) => {
        s.y = (s.flipped ? 1 - frac : frac) * max();
        const t = scrollTarget();
        if (t) t.scrollTo({ y: s.y, animated: false });
      };
      // Holding the thumb stops a fling, like any native scrollbar.
      m.grab = () => m.scroll(m.frac);
      // Late events from the drag would pull the thumb back for a frame.
      m.drop = () => { s.hold = Date.now() + 120; };
      const handlers = {
        onScroll: (e) => {
          if (typeof s.props.onScroll === "function") s.props.onScroll(e);
          const n = e && e.nativeEvent;
          if (!n || !n.contentSize || !n.layoutMeasurement) return;
          setContent(n.contentSize.height);
          s.view = n.layoutMeasurement.height;
          if (!m.drag && Date.now() >= s.hold && n.contentOffset.y !== s.y) { s.y = n.contentOffset.y; if (m.on) m.wake(); }
          update();
        },
        onLayout: (e) => {
          if (typeof s.props.onLayout === "function") s.props.onLayout(e);
          const b = s.box = Object.assign({}, e.nativeEvent.layout);
          s.guild = b.x < 40 && b.width > 40 && b.width < 110;
          s.view = b.height;
          update();
        },
        onContentSizeChange: (w, height) => {
          if (typeof s.props.onContentSizeChange === "function") s.props.onContentSizeChange(w, height);
          setContent(height);
          update();
        },
      };
      return { handlers, update };
    }, []);
    React.useEffect(api.update, [s.enabled]);

    const list = passOn(sv.type, Object.assign({}, props, api.handlers, {
      ref: setRef,
      zenoHost: true,
      scrollEventThrottle: 16,
      showsVerticalScrollIndicator: false,
    }), "zeno-list");
    return h(React.Fragment, null, list, h(SafeBoundary, { key: "zeno-bar-safe" }, h(Grip, { m })));
  }

  function HeightReader({ row, section, m }) {
    const r = row();
    const sct = section();
    React.useEffect(() => { m.rowH = r; m.headH = sct; }, [r, sct]);
    return null;
  }

  const hasHeader = (props, section) => {
    try {
      const el = props.getSectionProps && props.getSectionProps(section);
      return Boolean(el && (el.type === "placeholder" || (el.type === "section" && !(el.props && el.props.hideTitle))));
    } catch (e) { return false; }
  };

  const memberLayout = (props, m) => {
    const hs = props.listHeaderSize;
    const top = (props.insetStart || 0) + (typeof hs === "function" ? hs() : (hs || 0));
    let rowH = m.rowH, headH = m.headH;
    const sections = props.sections;
    if (!(rowH > 0) || !(headH > 0)) {
      let units = 0;
      sections.forEach((c, i) => { if (c > 0) units += c + (hasHeader(props, i) ? 1 : 0); });
      rowH = headH = (units > 0 && m.content > top) ? (m.content - top) / units : 1;
    }
    const counts = [], before = [], headerTop = [], itemTop = [];
    let off = 0, items = 0;
    sections.forEach((c, i) => {
      const n = (typeof c === "number" && c > 0) ? Math.floor(c) : 0;
      counts.push(n); before.push(items); headerTop.push(off);
      if (n > 0 && hasHeader(props, i)) off += headH;
      itemTop.push(off);
      off += n * rowH; items += n;
    });
    const scale = (m.content > 0 && off > 0) ? clamp((m.content - top) / off, 0.8, 1.25) : 1;
    const at = (offset) => {
      const y = (offset - top) / scale;
      let found = -1;
      for (let i = 0; i < counts.length; i++) {
        if (counts[i] === 0) continue;
        if (found === -1 || headerTop[i] <= y) found = i; else break;
      }
      if (found === -1) return null;
      const exact = (y - itemTop[found]) / rowH;
      // Scrolling to the next row minus a gap lands between two rows, so the list glides.
      if (exact > counts[found] - 1) {
        const after = counts.findIndex((n, i) => i > found && n > 0);
        if (after !== -1) return { section: after, item: 0, pad: Math.round((itemTop[after] - y) * scale), index: before[after] };
      }
      const item = clamp(Math.ceil(exact), 0, counts[found] - 1);
      const pad = Math.max(0, Math.round((item - exact) * rowH * scale));
      return { section: found, item, pad, index: before[found] + item };
    };
    const last = () => {
      for (let i = counts.length - 1; i >= 0; i--) {
        if (counts[i] > 0) return { section: i, item: counts[i] - 1, index: before[i] + counts[i] - 1 };
      }
      return null;
    };
    return { at, last, total: items };
  };

  function MemberHost(compProps) {
    const List = compProps.List;
    const listProps = hostProps(compProps.listProps, compProps, ["List", "listProps"]);
    const latest = React.useRef(listProps);
    latest.current = listProps;
    const [m] = React.useState(createGrip);
    const s = React.useRef({ content: 0, view: 0, y: 0, offset: 0, rowH: 0, headH: 0, handle: null, sent: null, told: null, hold: 0 }).current;

    const api = React.useMemo(() => {
      const max = () => Math.max(0, s.content - s.view);
      const update = () => {
        if (!(max() > 1 && s.view > CFG.minView)) return m.set({ on: false });
        const height = s.view - CFG.memberTop - CFG.memberBottom;
        m.set({ on: true, top: s.y + CFG.memberTop, height });
        m.resize(fitThumb(s.view / s.content, height));
        if (!m.drag) m.place(s.offset / max());
      };
      m.scroll = (frac) => {
        const target = s.handle;
        const props = latest.current;
        if (!target || !Array.isArray(props.sections)) return;
        const lay = memberLayout(props, s);
        const atTop = frac <= 0.002, atBottom = frac >= 0.998;
        const offset = s.offset = (atTop ? 0 : atBottom ? 1 : frac) * max();
        const next = atTop ? lay.at(0) : atBottom ? lay.last() : lay.at(offset);
        if (!next) return;
        const key = atTop ? "top" : next.section + ":" + next.item + ":" + (next.pad || 0);
        if (key !== s.sent) {
          s.sent = key;
          try {
            if (atTop) target.scrollToTop(false);
            else target.scrollToLocation({ section: next.section, item: next.item, animated: false, paddingStart: next.pad || 0 });
            // Tells Discord which members to load, once per row.
            if (typeof props.onScroll === "function" && s.told !== next.index) {
              s.told = next.index;
              props.onScroll({ nativeEvent: {
                contentOffset: { x: 0, y: offset },
                contentSize: { width: 0, height: s.content },
                layoutMeasurement: { width: 0, height: s.view },
              } });
            }
          } catch (e) {}
        }
        m.set({ label: next.index + 1 + " / " + lay.total });
      };
      m.grab = () => { s.sent = s.told = null; m.set({ label: "" }); };
      m.drop = () => { s.hold = Date.now() + 120; };
      return {
        update,
        handlers: {
          onScroll: (e) => {
            const p = latest.current;
            if (typeof p.onScroll === "function") p.onScroll(e);
            const n = e && (e.nativeEvent || e);
            if (!n || m.drag) return;
            const off = n.contentOffset && n.contentOffset.y;
            const len = n.contentSize && n.contentSize.height;
            if (typeof len === "number" && len > 0) s.content = len;
            if (typeof off === "number" && off !== s.offset && Date.now() >= s.hold) { s.offset = off; if (m.on) m.wake(); }
            update();
          },
          onLayout: (e) => {
            const p = latest.current;
            if (typeof p.onLayout === "function") p.onLayout(e);
            const l = e && e.nativeEvent && e.nativeEvent.layout;
            if (l) { s.view = l.height; s.y = l.y; update(); }
          },
          onContentLengthChange: (len) => {
            const p = latest.current;
            if (typeof p.onContentLengthChange === "function") p.onContentLengthChange(len);
            if (typeof len === "number" && len > 0) { s.content = len; update(); }
          },
        },
      };
    }, []);

    const setRef = React.useCallback((n) => {
      s.handle = n;
      const r = latest.current.ref;
      if (typeof r === "function") r(n);
      else if (r && typeof r === "object") r.current = n;
    }, []);

    const list = passOn(List, Object.assign({}, listProps, api.handlers, { ref: setRef }), "zeno-members");
    const reader = (rowHook && sectionHook)
      ? h(SafeBoundary, { key: "zeno-hr" }, h(HeightReader, { row: rowHook, section: sectionHook, m: s }))
      : null;
    return h(React.Fragment, null, list, reader, h(SafeBoundary, { key: "zeno-members-safe" }, h(Grip, { m })));
  }

  let dayCache = null;
  const dayInfo = (l) => {
    const firstId = l.length ? l[0].id : null;
    const lastId = l.length ? l[l.length - 1].id : null;
    if (dayCache && dayCache.l === l && dayCache.n === l.length && dayCache.firstId === firstId && dayCache.lastId === lastId) return dayCache;
    let day = null, days = 0;
    const table = [];
    for (let i = 0; i < l.length; i++) {
      const d = new Date(Number(l[i].timestamp));
      const key = d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
      if (key !== day) { day = key; days++; table.push(i); }
      table.push(i);
    }
    dayCache = { l, n: l.length, firstId, lastId, days, table };
    return dayCache;
  };

  // DM list: a FastestList, not a ScrollView. Position comes from a Reanimated shared value.
  let dmPosition = null;

  const sizeOf = (v, ...args) => {
    try {
      const n = typeof v === "function" ? v(...args) : v;
      return typeof n === "number" && n > 0 ? n : 0;
    } catch (e) { return 0; }
  };

  const dmLayout = (props) => {
    const parts = [];
    let off = (props.insetStart || 0) + sizeOf(props.listHeaderSize);
    (props.sections || []).forEach((count, section) => {
      if (!(count > 0)) return;
      off += sizeOf(props.sectionHeaderSize, section);
      const row = sizeOf(props.itemSize, section, 0) || 53;
      parts.push({ section, count, start: off, row });
      off += count * row;
    });
    return { parts, content: off + sizeOf(props.listFooterSize) + (props.insetEnd || 0) };
  };

  function DmHost(compProps) {
    const List = compProps.List;
    const listProps = hostProps(compProps.listProps, compProps, ["List", "listProps"]);
    const latest = React.useRef(listProps);
    latest.current = listProps;
    const [m] = React.useState(createGrip);
    const s = React.useRef({ view: 0, y: 0, handle: null, sent: null, raw: null, hold: 0 }).current;

    const api = React.useMemo(() => {
      const max = () => Math.max(1, dmLayout(latest.current).content - (s.view - CFG.dmTop));
      const update = () => {
        const props = latest.current;
        const content = dmLayout(props).content;
        if (!(s.view > CFG.minView && content > s.view * 1.02)) return m.set({ on: false });
        const top = CFG.dmTop + sizeOf(props.listHeaderSize);
        const height = Math.max(0, s.view - top - CFG.dmBottom - (props.insetEnd || 0));
        m.set({ on: true, top, height });
        m.resize(fitThumb(s.view / content, height));
        if (!m.drag) m.place(s.y / max());
      };
      m.scroll = (frac) => {
        const target = s.handle;
        const { parts } = dmLayout(latest.current);
        if (!target || !parts.length) return;
        const offset = s.y = frac * max();
        const atEnd = frac >= 0.998;
        let part = atEnd ? parts[parts.length - 1] : parts[0];
        if (!atEnd) for (const p of parts) if (p.start <= offset) part = p;
        const exact = (offset - part.start) / part.row;
        const item = atEnd ? part.count - 1 : clamp(Math.ceil(exact), 0, part.count - 1);
        const pad = atEnd ? 0 : Math.max(0, Math.round((item - exact) * part.row));
        const key = frac <= 0.002 ? "top" : part.section + ":" + item + ":" + pad;
        if (key === s.sent) return;
        s.sent = key;
        try {
          if (key === "top") target.scrollToTop(false);
          else target.scrollToLocation({ section: part.section, item, animated: false, paddingStart: pad });
        } catch (e) {}
      };
      m.grab = () => { s.sent = null; };
      m.drop = () => { s.hold = Date.now() + 600; };
      // Listeners on shared values only run on the UI thread, so read from JS:
      // every frame while the list moves, slowly when it rests. Returns true while moving.
      const read = () => {
        if (!alive || m.drag) return false;
        let y = null;
        try { y = dmPosition && dmPosition.value; } catch (e) {}
        if (typeof y !== "number" || y === s.raw) return false;
        s.raw = y;
        // After a drag the value lags behind: ignore it until it catches up.
        if (Date.now() < s.hold && Math.abs(y - s.y) > 4) return true;
        s.hold = 0;
        s.y = y;
        m.place(y / max());
        if (m.on) m.wake();
        return true;
      };
      return { update, read, onLayout: (e) => { s.view = e.nativeEvent.layout.height; update(); } };
    }, []);

    React.useEffect(() => {
      let timer = null, frame = null, hot = 0;
      const tick = () => {
        if (api.read()) hot = Date.now() + 400;
        if (Date.now() < hot) frame = requestAnimationFrame(tick);
        else timer = setTimeout(tick, 120);
      };
      tick();
      return () => { clearTimeout(timer); if (frame !== null) cancelAnimationFrame(frame); };
    }, []);
    React.useEffect(api.update);

    const setRef = React.useCallback((n) => {
      s.handle = n;
      const r = latest.current.ref;
      if (typeof r === "function") r(n);
      else if (r && typeof r === "object") r.current = n;
    }, []);

    const list = passOn(List, Object.assign({}, listProps, { ref: setRef }), "zeno-dm");
    const layer = h(RN.View, {
      collapsable: false,
      pointerEvents: "box-none",
      style: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 30, elevation: 30 },
      onLayout: api.onLayout,
    }, h(Grip, { m }));
    return h(React.Fragment, null, list, h(SafeBoundary, { key: "zeno-dm-safe" }, layer));
  }

  const storeSig = () => {
    const c = Stores.SelectedChannelStore.getChannelId();
    const m = c ? Stores.MessageStore.getMessages(c) : null;
    const n = (m && m._array) ? m._array.length : 0;
    let th = "";
    try { th = String(Stores.ThemeStore.theme); } catch (e) {}
    return c + "|" + n + "|" + (m && m.hasMoreBefore ? 1 : 0) + (m && m.hasMoreAfter ? 1 : 0) + "|" + th;
  };

  let dateFormat = null, dateLocale = null;
  const formatDate = (ts) => {
    const locale = getLocale();
    const d = new Date(Number(ts));
    // Building a formatter is slow on Hermes, so keep it.
    if (locale !== dateLocale) {
      dateLocale = locale;
      const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
      const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
      dateFormat = (x) => day.format(x) + " · " + time.format(x);
    }
    return dateFormat(d);
  };

  function Bar() {
    const [, refresh] = React.useReducer((x) => x + 1, 0);
    const [m] = React.useState(createGrip);
    const s = React.useRef({
      cid: null, row: null, extra: 0, first: null, top: null, oldest: null, inverted: false,
      fetching: false, last: 0, sig: "", span: 0, dspan: 0, avg: 0, dateId: null,
      anchorFrac: 1, anchorRow: 0, exact: 0, px: false, hold: 0, frac: null, moved: false, sentTop: null, obs: null, bias,
    }).current;
    s.grip = m;
    barState = s;
    const anchor = React.useRef(null);

    const cid = Stores.SelectedChannelStore.getChannelId();
    const messages = cid ? Stores.MessageStore.getMessages(cid) : null;
    const count = (messages && messages._array) ? messages._array.length : 0;
    const canScroll = Boolean(messages) && (messages.hasMoreBefore || messages.hasMoreAfter || count > 6);

    const fn = React.useMemo(() => {
      const msgs = () => (s.cid ? Stores.MessageStore.getMessages(s.cid) : null);
      const list = () => {
        const c = msgs();
        return (c && c._array) ? c._array : [];
      };
      // Without older messages to load, the chat starts with one intro row.
      const lead = () => { const c = msgs(); return c && c.hasMoreBefore ? 0 : 1; };

      const load = (l, i) => {
        const c = msgs();
        if (s.fetching || !c || c.loadingMore || !actions || typeof actions.fetchMessages !== "function" || !l.length) return;
        let query = null;
        if (i <= 14 && c.hasMoreBefore) query = { before: l[0].id };
        else if (i >= l.length - 15 && c.hasMoreAfter) query = { after: l[l.length - 1].id };
        if (!query) return;
        s.fetching = true;
        const done = () => { s.fetching = false; };
        const fallback = setTimeout(done, 1500);
        Promise.resolve()
          .then(() => actions.fetchMessages(Object.assign({ channelId: s.cid, limit: 60 }, query)))
          .catch(() => {})
          .then(() => { clearTimeout(fallback); done(); });
      };

      // Messages, dates and intro, plus the rows only the list itself knows about.
      const known = () => dayInfo(list()).table.length + lead();
      const total = () => Math.max(1, known() + s.extra);
      const reach = () => Math.max(0, total() - 1 - (s.dspan || s.span || 0));

      // The row under the finger is measured from where the thumb was grabbed, so neither
      // grabbing it nor loading older messages ever moves the content on its own.
      const rowAt = (r) => {
        const end = reach();
        const a = Math.min(s.anchorRow, end), f = s.anchorFrac;
        const row = r <= f ? (f > 0 ? a * r / f : a) : a + (end - a) * (r - f) / (1 - f);
        return clamp(row, 0, end);
      };
      const anchorAt = (row) => { s.row = Math.round(row + s.bias); s.exact = s.anchorRow = row; s.anchorFrac = m.frac; };

      const sync = () => {
        const l = list();
        if (!l.length) return l;
        if (s.oldest && l[0].id !== s.oldest) {
          const at = l.findIndex((x) => x.id === s.oldest);
          if (at > 0) {
            const added = dayInfo(l).table.lastIndexOf(at) + lead() - 1;
            if (lastRow != null && !s.inverted) lastRow += added;
            anchorAt(s.exact + added);
          }
        }
        s.oldest = l[0].id;
        return l;
      };

      const showDate = (l, row, rows) => {
        const front = clamp(Math.floor(row + m.frac * s.span), 0, rows - 1);
        const table = dayInfo(l).table;
        const size = table.length + lead();
        const at = Math.round(front * (size - 1) / Math.max(1, rows - 1));
        const message = l[at < lead() ? 0 : table[at - lead()]];
        if (!message || message.id === s.dateId) return;
        s.dateId = message.id;
        let label = "";
        try { label = formatDate(message.timestamp); } catch (e) {}
        m.set({ label });
      };

      // The date of the message that is next to the bubble, read by plugin.jar from the rows on screen.
      const look = () => {
        const id = nativeChat("under");
        if (!id) return false;
        if (id !== s.dateId) {
          s.dateId = id;
          // An id starts with its date, counted from 2015.
          m.set({ label: formatDate(Math.floor(Number(id) / 4194304) + 1420070400000) });
        }
        return true;
      };
      // The chat moves right after it is asked to: look again once it did.
      const lookSoon = () => {
        clearTimeout(s.look);
        s.look = setTimeout(() => { if (m.drag && s.px) look(); }, 40);
      };
      // The middle of the bubble, in pixels from the anchor
      const badgeAt = () => (m.top + m.frac * m.range() + m.th / 2) * (RN.PixelRatio ? RN.PixelRatio.get() : 1);

      // Compare each request with what the chat then showed, unless two requests overlapped.
      const learn = () => {
        const o = s.obs, sent = s.sentTop;
        s.sentTop = null;
        if (sent == null || overlap || animated() || o.edge) return;
        const seen = sent - o.top;
        if (seen < -1 || seen > o.span + 1) return;
        const first = !biasKnown;
        biasKnown = true;
        const off = Math.abs(seen - bias) > 1;
        bias = first ? seen : bias + (seen - bias) * 0.15;
        // Held steady during a drag: adjusting it there would skip rows.
        if (first && off && m.drag) { s.bias = bias; s.row = null; m.scroll(m.frac); }
      };

      m.scroll = (r) => {
        const l = sync();
        if (l.length < 2 || !s.cid) return;
        let rows = total();
        const edge = r <= 0 ? "top" : r >= 1 ? "bottom" : null;
        let exact = edge === "top" ? 0 : edge === "bottom" ? rows - 1 : rowAt(r);
        // plugin.jar knows where the chat really goes. Empty: it is still looking for it.
        const goal = s.px ? nativeChat("to", r, rows, badgeAt()) : null;
        if (typeof goal !== "string") s.px = false;
        const [away, at, all, span] = goal ? goal.split("|").map(Number) : [0];
        if (goal) {
          rows = all;
          if (!edge) exact = clamp(at, 0, rows - 1);
          s.span = span - 1;
        }
        const row = edge ? exact : clamp(Math.round(exact + s.bias), 0, rows - 1);
        const idx = Math.round(exact / Math.max(1, rows - 1) * (l.length - 1));
        load(l, idx);
        if (goal) lookSoon();
        if (goal ? !look() : s.top == null && !s.px) showDate(l, edge === "bottom" ? Math.max(0, rows - 1 - s.span) : exact, rows);
        s.exact = exact;
        if (s.px) {
          s.moved = true;
          s.row = s.sentTop = pending = null;
          quietUntil = Date.now() + QUIET;
          if (Math.abs(away) <= NEAR) { cancelScroll(); lastRow = null; return; }
          // Too far to go through every message: jump there, or one screen before when it then glides.
          if (CFG.animated) {
            const short = clamp(Math.round(exact + s.bias + Math.sign(away) * s.span), 0, rows - 1);
            return send(s.inverted ? rows - 1 - short : short);
          }
        }
        if (row === s.row) return;
        if (CFG.debug) traceLog.push([Number(r.toFixed(3)), row, rows, s.span, s.inverted ? 1 : 0, bias.toFixed(1), edge || ""].join(","));
        if (traceLog.length > 40) traceLog.shift();
        s.row = row;
        s.moved = true;
        quietUntil = Date.now() + QUIET;
        findCommands();
        if (commands && chatRef) {
          pending = null;
          if (edge === "bottom" && typeof commands.scrollToBottom === "function") {
            cancelScroll();
            s.sentTop = null;
            lastRow = s.inverted ? 0 : rows - 1;
            lastSmoothAt = Date.now();
            mine = true;
            try { commands.scrollToBottom(chatRef, animated()); } finally { mine = false; }
          } else {
            s.sentTop = edge ? null : row;
            send(s.inverted ? rows - 1 - row : row, !m.drag || edge === "top");
          }
        } else {
          pending = row;
          if (Date.now() - s.last > 250) {
            s.last = Date.now();
            if (actions && typeof actions.jumpToMessage === "function") {
              actions.jumpToMessage({ channelId: s.cid, messageId: l[idx].id, flash: false, jumpType: "INSTANT" });
            }
          }
        }
      };

      m.grab = () => {
        cancelScroll();
        cancelSettle();
        lastSmoothAt = 0;
        lastRow = null;
        pending = null;
        s.cid = Stores.SelectedChannelStore.getChannelId();
        const l = list();
        s.oldest = l.length ? l[0].id : null;
        s.dspan = Math.max(1, s.span);
        s.bias = bias;
        s.sentTop = s.obs = null;
        s.moved = false;
        s.dateId = null;
        anchorAt(s.top != null ? s.top : m.frac * reach());
        s.hold = 0;
        findCommands();
        // Without a tag, plugin.jar looks for the chat on screen
        nativeChat("grab", tagOf(chatRef) ?? -1, CFG.animated, CFG.animated && CFG.blur, m.frac, s.avg, tagOf(anchor.current) ?? -1, badgeAt());
        s.px = nativeOk;
        if (s.px) { m.set({ label: "" }); lookSoon(); }
        else if (l.length) showDate(l, s.exact, total());
      };

      m.drop = () => {
        cancelSettle();
        if (smoothTimer != null && !animated()) send(nextRow, true);
        s.dspan = 0;
        m.ease();
        if (s.px) {
          nativeChat("drop");
          if (CFG.animated) {
            // The chat still glides to the thumb: following it would pull the thumb back.
            s.frac = null;
            s.hold = Date.now() + GLIDE;
            timers.push(setTimeout(() => {
              if (m.drag || s.frac === null) return;
              m.ease();
              m.place(s.frac);
            }, GLIDE));
          }
        }
        quietUntil = Date.now() + QUIET;
        const row = pending;
        const oldest = s.oldest;
        if (row != null) {
          [140, 420].forEach((ms) => timers.push(setTimeout(() => {
            if (!alive || !commands || !chatRef || m.drag) return;
            const added = oldest ? Math.max(0, list().findIndex((x) => x.id === oldest)) : 0;
            const target = row + added;
            pending = null;
            lastRow = null;
            send(s.inverted ? Math.max(0, total() - 1 - target) : target);
          }, ms)));
        }
      };

      return { list, known, total, learn, anchorAt, showDate, look };
    }, []);

    React.useEffect(() => {
      const follow = (e) => {
        const currentCid = Stores.SelectedChannelStore.getChannelId();
        if (!currentCid || currentCid !== s.cid) return;
        const l = fn.list();
        const msgObj = Stores.MessageStore.getMessages(s.cid);
        const more = Boolean(msgObj && msgObj.hasMoreBefore);
        let first = e.firstVisibleMessageIndex;
        let last = e.lastVisibleMessageIndex;
        if (!l.length || !(first >= 0) || !(last >= 0)) return;
        let pf = (e.firstVisibleMessagePercentVisible != null) ? e.firstVisibleMessagePercentVisible : 1;
        let pl = (e.lastVisibleMessagePercentVisible != null) ? e.lastVisibleMessagePercentVisible : 1;
        if (pf > 1 || pl > 1) { pf /= 100; pl /= 100; }
        if (nativeInverted) s.inverted = true;
        else if (e.isAtBottom && Math.min(first, last) === 0) {
          const lowPct = first === 0 ? pf : pl;
          const highPct = first === 0 ? pl : pf;
          if (l.length > 10 || (first !== last && lowPct >= 0.98 && highPct < 0.98)) { s.inverted = true; nativeInverted = true; }
        }

        let rows = fn.total();
        if (e.isAtBottom && !s.inverted) {
          rows = Math.max(first, last) + 1;
          // A larger gap: the list hasn't drawn the messages that were just loaded.
          if (Math.abs(rows - fn.known()) < 10) s.extra = rows - fn.known();
        }
        rows = Math.max(rows, first + 1, last + 1);
        if (s.inverted) {
          const nf = rows - 1 - last;
          last = rows - 1 - first;
          first = nf;
          const t = pf; pf = pl; pl = t;
        }
        if (first > last) {
          const ti = first; first = last; last = ti;
          const tp = pf; pf = pl; pl = tp;
        }
        s.first = first;
        s.top = first + 1 - pf;
        s.span = Math.max(0, last - first);
        s.obs = { top: s.top, span: s.span, edge: e.isAtBottom || last >= rows - 1 || (first === 0 && pf > 0.98) };
        fn.learn();
        scrolled();

        if (m.drag) {
          // A fling can still be running when the thumb is caught.
          if (!s.moved) fn.anchorAt(s.top);
          // Discord's command doesn't land exactly where asked: show what the chat says.
          if (s.px) fn.look();
          else fn.showDate(l, s.top, rows);
          return;
        }
        if (e.dragging) {
          cancelSettle();
          if (s.hold) { s.hold = 0; nativeChat("stop"); }
        }

        // Messages have uneven heights: average them, or the thumb would pulse while scrolling.
        s.avg = s.avg ? s.avg * 0.9 + (s.span + 1) * 0.1 : s.span + 1;
        m.resize(fitThumb(s.avg / rows, m.height));

        const above = Math.max(0, first + 1 - pf);
        const below = Math.max(0, rows - last - pl);
        const frac = e.isAtBottom ? 1
          : (e.isFirstMessageVisible && !more && above < 1) ? 0
          : above / Math.max(0.001, above + below);
        if (m.on && (e.dragging || Math.abs(frac - m.frac) > 0.001)) m.wake();
        s.frac = frac;
        if (Date.now() >= s.hold) m.place(frac);
      };
      listeners.add(follow);
      return () => listeners.delete(follow);
    }, []);

    React.useEffect(() => {
      s.sig = storeSig();
      const onChange = () => {
        if (!alive) return;
        const next = storeSig();
        if (next !== s.sig) { s.sig = next; refresh(); }
      };
      const stores = [Stores.SelectedChannelStore, Stores.MessageStore, Stores.ThemeStore];
      stores.forEach((st) => { if (st && typeof st.addChangeListener === "function") st.addChangeListener(onChange); });
      return () => {
        cancelSettle();
        stores.forEach((st) => { if (st && typeof st.removeChangeListener === "function") st.removeChangeListener(onChange); });
      };
    }, []);

    React.useEffect(() => {
      m.end();
      if (s.px) nativeChat("stop");
      cancelSettle();
      cancelScroll();
      lastRow = null;
      lastSmoothAt = 0;
      pending = null;
      quietUntil = 0;
      m.easeUntil = 0;
      Object.assign(s, { cid, px: false, hold: 0, row: null, first: null, top: null, oldest: null, extra: 0, inverted: nativeInverted, fetching: false, span: 0, avg: 0, dateId: null, sentTop: null, obs: null });
      m.place(1);
    }, [cid]);

    React.useEffect(() => {
      if (m.drag) m.scroll(m.frac);
      else m.ease();
    }, [count]);

    const [bottom, setBottom] = React.useState(0);
    const measure = React.useCallback(() => {
      const a = anchor.current;
      if (a && typeof a.measureInWindow === "function") {
        a.measureInWindow((_x, y) => {
          if (y > 0) setBottom((prev) => (Math.abs(prev - y) > 2 ? y : prev));
        });
      }
    }, []);
    React.useEffect(() => { if (!m.drag) measure(); });
    React.useEffect(() => {
      const subs = ["keyboardDidShow", "keyboardDidHide"].map((n) =>
        (RN.Keyboard && typeof RN.Keyboard.addListener === "function")
          ? RN.Keyboard.addListener(n, () => setTimeout(measure, 100))
          : null);
      return () => subs.forEach((x) => { if (x && typeof x.remove === "function") x.remove(); });
    }, []);

    const sbH = (RN.StatusBar && RN.StatusBar.currentHeight != null) ? RN.StatusBar.currentHeight : 40;
    const topY = sbH + 64 + CFG.chatTopGap;
    const winH = RN.Dimensions.get("window").height;
    const baseBottom = bottom ? (bottom - 52) : (winH - 150);
    const H = Math.max(140, Math.round(baseBottom - 12 - topY));
    // The anchor has no height: the track hangs above it.
    React.useEffect(() => { m.set({ on: canScroll, top: -CFG.chatBottom - H, height: H }); });

    if (!alive) return null;
    return h(RN.View, { ref: anchor, collapsable: false, onLayout: measure, pointerEvents: "box-none", style: { height: 0, zIndex: 20, overflow: "visible" } }, h(Grip, { m }));
  }

  const wrapped = new WeakMap();
  let lastEvt = null;
  const wrapScroll = (f) => {
    if (f.__zeno) return f;
    let w = wrapped.get(f);
    if (!w) {
      w = function () {
        const e = arguments[0] && arguments[0].nativeEvent;
        if (e && alive && e !== lastEvt) {
          lastEvt = e;
          listeners.forEach((l) => { try { l(e); } catch (err) {} });
        }
        return f.apply(this, arguments);
      };
      w.__zeno = true;
      wrapped.set(f, w);
    }
    return w;
  };
  const wrapDebug = (name, prop, f) => {
    if (f.__zenoDbg) return f;
    let w = wrapped.get(f);
    if (!w) {
      w = function () {
        const e = arguments[0] && arguments[0].nativeEvent;
        if (e) events[name + "." + prop] = Object.keys(e).join("/");
        return f.apply(this, arguments);
      };
      w.__zenoDbg = true;
      wrapped.set(f, w);
    }
    return w;
  };

  const getCompName = (t) => {
    if (t.displayName) return t.displayName;
    if (t.name) return t.name;
    if (t.type && (t.type.displayName || t.type.name)) return t.type.displayName || t.type.name;
    if (t.render && (t.render.displayName || t.render.name)) return t.render.displayName || t.render.name;
    return null;
  };
  const typeInfo = new WeakMap();
  const infoFor = (t) => {
    if (!t || (typeof t !== "function" && typeof t !== "object")) return null;
    let i = typeInfo.get(t);
    if (i) return i;
    const name = getCompName(t);
    i = {
      name,
      spy: Boolean(name) && /DCD|chat|^messages/i.test(name),
      seen: Boolean(name) && /chat|message|scroll/i.test(name),
    };
    typeInfo.set(t, i);
    return i;
  };

  const hook = (key) => (args, original) => {
    if (key === "jsx") nextJsx = original;
    if (!alive) return Reflect.apply(original, R, args);

    const t = args[0];
    let p = args[1];
    const info = infoFor(t);

    if (p) {
      let copy = null;
      if (typeof p.onChatScrollPosition === "function" && !p.onChatScrollPosition.__zeno) {
        copy = Object.assign({}, p, { onChatScrollPosition: wrapScroll(p.onChatScrollPosition) });
      }
      if (CFG.debug && info && info.spy) {
        for (const k in p) {
          if (k !== "onChatScrollPosition" && /^on[A-Z]/.test(k) && typeof p[k] === "function") {
            if (!copy) copy = Object.assign({}, p);
            copy[k] = wrapDebug(info.name, k, p[k]);
          }
        }
      }
      if (copy) { p = copy; args = [t, p].concat(Array.prototype.slice.call(args, 2)); }
    }

    if (UsersFastList && t === UsersFastList && args[2] === MEMBER_KEY && p && Array.isArray(p.sections)) {
      return original.call(R, MemberHost, { List: t, listProps: p }, args[2]);
    }

    if (p && info && info.name === "MessagesFastestList" && p.scrollPosition) dmPosition = p.scrollPosition;

    if (p && p.listId === "dm-messages-list" && Array.isArray(p.sections) && info && info.name === "FastestList") {
      return original.call(R, DmHost, { List: t, listProps: p }, args[2]);
    }

    // Settings lists use Animated(ScrollView). Its module can load before the plugin, and then its
    // inner ScrollView never passes here, so wrap the outer one and skip the inner one.
    if ((t === RN.ScrollView || (info && info.name === "Animated(ScrollView)")) && p && !p.zenoHost && !p.horizontal &&
        (p.onScroll == null || typeof p.onScroll === "function")) {
      return original.call(R, Scrollable, { sv: { type: t, props: p } }, args[2]);
    }

    if (CFG.debug && info && info.seen) seen.add(info.name);
    const el = Reflect.apply(original, R, args);
    if (!info || info.name !== CFG.target) return el;
    return original.call(R, React.Fragment, { children: [el, original.call(R, SafeBoundary, { children: original.call(R, Bar, {}, "zeno-sb") }, "zeno-sb-safe")] }, args[2]);
  };

  const unpatch = [
    valenced.patcher.instead(R, "jsx", hook("jsx")),
    valenced.patcher.instead(R, "jsxs", hook("jsxs")),
  ];

  const stop = () => {
    alive = false;
    unpatch.forEach((u) => { try { u(); } catch (e) {} });
    hooks.forEach((u) => { try { u(); } catch (e) {} });
    try { unsub(); } catch (e) {}
    unsubs.forEach((u) => { try { u(); } catch (e) {} });
    cancelSettle();
    cancelScroll();
    listeners.clear();
    if (globalThis.__zenoSB) delete globalThis.__zenoSB;
  };

  globalThis.__zenoSB = {
    off: stop,
    rest: () => grips.forEach((m) => m.rest()),
    config: CFG,
    debug: (v) => { CFG.debug = Boolean(v); return CFG.debug; },
    seen: () => Array.from(seen).join(", ") || "(active debug(true) puis navigue)",
    target: (n) => { CFG.target = n; },
    anime: (v) => { CFG.animated = Boolean(v); },
    etat: () => JSON.stringify({
      commandes: Boolean(commands),
      ref: (chatRef && chatRef.__nativeTag) ? chatRef.__nativeTag : null,
      actions: Boolean(actions),
      ecouteurs: listeners.size,
      gestes: Boolean(findGestures()),
      membres: Boolean(UsersFastList),
      hauteurs: Boolean(rowHook && sectionHook),
      cible: CFG.target,
      natif: nativeChat("stats") ?? nativeError,
      tag: tagOf(chatRef),
      barres: Array.from(grips).filter((m) => m.on).length,
      decalage: biasKnown ? Number(bias.toFixed(1)) : null,
    }),

    probe: () => JSON.stringify(events, null, 1),
    trace: () => "ratio,ligne,total,span,inverse,decalage,extreme\n" + traceLog.join("\n"),
    chat: () => (barState ? JSON.stringify({ inverted: barState.inverted, native: nativeInverted, extra: barState.extra, span: barState.span, first: barState.first, ratio: barState.grip.frac, decalage: bias, msgs: (() => { try { const m = Stores.MessageStore.getMessages(Stores.SelectedChannelStore.getChannelId()); return m && m._array ? m._array.length : 0; } catch (e) { return -1; } })() }) : "(pas de chat)"),
  };

  cleanupFn = stop;
}

function onLoad() {
  startPlugin();
}

function onUnload() {
  if (typeof cleanupFn === "function") {
    try { cleanupFn(); } catch (e) {}
  }
  cleanupFn = null;
  alive = false;
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

// Invisible margin left of the bar: grows gradually from 0 (width 10) to 8 (width 46).
function leftSlop(w) {
  return Math.max(0, Math.min(8, Math.round((w - 10) / 4.5)));
}

const HIT_DEFAULTS = { hitW: 26, hitPad: 0 };
const OLD_HIT = { hitW: 46, hitPad: 4 };
const HIT_PRESETS = [
  { label: "Tiny", hitW: 10, hitPad: 0 },
  { label: "Small", hitW: 26, hitPad: 0 },
  { label: "Normal", hitW: 46, hitPad: 4 },
  { label: "Large", hitW: 66, hitPad: 16 },
];
const LIMITS = { hitW: [10, 86, 1], hitPad: [0, 40, 1] };
const ACCENT = "#5865F2";
const MUTED = "#949BA4";
const CARD = "rgba(128,128,128,0.12)";

// Debug report: records which lists get rendered for 20s, then copies the result.
const VERSION = "1.3.1";
const DBG = { status: "idle", report: "", stop: null, listeners: new Set() };
const dbgSet = (status) => { DBG.status = status; DBG.listeners.forEach((l) => l()); };

function discordInfo() {
  const RN = valenced.react.ReactNative;
  const out = { os: null, version: null, build: null };
  try { out.os = RN.Platform.OS + " " + RN.Platform.Version; } catch (e) {}
  for (const name of ["NativeClientInfoModule", "RTNClientInfoManager", "InfoDictionaryManager"]) {
    try {
      const m = RN.NativeModules[name] || RN.TurboModuleRegistry?.get(name);
      if (!m) continue;
      const c = m.getConstants ? m.getConstants() : m;
      if (c && c.Version) { out.version = c.Version; out.build = c.Build; break; }
    } catch (e) {}
  }
  return out;
}

function copyText(text) {
  const RN = valenced.react.ReactNative;
  const sources = [
    () => RN.Clipboard,
    () => RN.NativeModules.NativeClipboardModule || RN.TurboModuleRegistry?.get("NativeClipboardModule"),
    () => {
      const f = valenced.modules.finders;
      for (const pair of f.lookupModules(f.filters.withProps("setString", "getString"))) return pair[0];
    },
  ];
  for (const get of sources) {
    try {
      const c = get();
      if (c && typeof c.setString === "function") { c.setString(text); return true; }
    } catch (e) {}
  }
  return false;
}

function copyReport() {
  const ok = copyText(DBG.report);
  dbgSet(ok ? "copied" : "manual");
  try {
    valenced.react.ReactNative.Alert.alert(
      ok ? "Report copied" : "Copy failed",
      ok ? "The report is in your clipboard. Paste it in your message."
         : "Open the plugin settings, then select and copy the report text.");
  } catch (e) {}
}

function startRecording() {
  if (DBG.stop) return;
  const R = valenced.react.ReactJSXRuntime, RN = valenced.react.ReactNative;
  const w = RN.Dimensions.get("window");
  const data = {
    zeno: VERSION,
    discord: discordInfo(),
    plugin: !!globalThis.__zenoSB,
    screen: [Math.round(w.width), Math.round(w.height), w.scale],
    lists: {},
  };
  let un = [], timer = null;
  const unpatch = () => {
    clearTimeout(timer);
    un.forEach((u) => { try { u(); } catch (e) {} });
    DBG.stop = null;
  };
  const spy = (args, original) => {
    try {
      const t = args[0], p = args[1];
      const n = t === RN.ScrollView ? "RN.ScrollView" : t?.displayName || t?.name || t?.type?.name || t?.render?.name || "";
      if (p && !p.horizontal && /scroll|list/i.test(n)) {
        const k = [n, "onScroll=" + typeof p.onScroll, "enabled=" + p.scrollEnabled].join(" ");
        data.lists[k] = (data.lists[k] || 0) + 1;
      }
    } catch (e) {}
    return original.apply(R, args);
  };
  try {
    for (const k of ["jsx", "jsxs"]) un.push(valenced.patcher.instead(R, k, spy));
  } catch (e) {
    unpatch();
    data.error = String(e);
    DBG.report = JSON.stringify(data);
    copyReport();
    return;
  }
  DBG.stop = unpatch;
  timer = setTimeout(() => {
    unpatch();
    try { data.state = JSON.parse(globalThis.__zenoSB.etat()); } catch (e) {}
    DBG.report = JSON.stringify(data);
    copyReport();
  }, 20000);
  dbgSet("recording");
}

function DebugSection() {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, TextInput, Pressable, Modal } = valenced.react.ReactNative;
  const [, refresh] = React.useReducer((x) => x + 1, 0);
  const [popup, setPopup] = React.useState(false);
  React.useEffect(() => {
    DBG.listeners.add(refresh);
    refresh();
    return () => { DBG.listeners.delete(refresh); };
  }, []);

  const button = (label, onPress, disabled) => h(Pressable, {
    onPress,
    disabled,
    style: { marginTop: 12, alignItems: "center", paddingVertical: 12, borderRadius: 12, backgroundColor: ACCENT, opacity: disabled ? 0.5 : 1 },
  }, h(Text, { style: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 } }, label));

  const help = {
    idle: "Creates a report to help fix the scrollbar.",
    recording: "Recording (20s). Close Settings completely, scroll a DM, reopen Settings, scroll, open Plugins, scroll.",
    copied: "Report copied. Paste it in your message.",
    manual: "Automatic copy failed. Select all the text below and copy it.",
  }[DBG.status];

  return h(View, { style: { marginTop: 24 } },
    h(Text, { style: { color: MUTED, fontSize: 14, fontWeight: "700", marginBottom: 8, marginLeft: 4 } }, "Debug"),
    h(Text, { style: { color: MUTED, fontSize: 13, marginLeft: 4 } }, help),
    button(DBG.status === "recording" ? "Recording..." : "Record debug report (20s)", () => setPopup(true), DBG.status === "recording"),
    h(Modal, { visible: popup, transparent: true, animationType: "fade", onRequestClose: () => setPopup(false) },
      h(View, { style: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.7)" } },
        h(View, { style: { padding: 20, borderRadius: 20, backgroundColor: "#2B2D31" } },
          h(Text, { style: { color: "#FFFFFF", fontSize: 18, fontWeight: "800", marginBottom: 12 } }, "Debug report"),
          h(Text, { style: { color: "#DBDEE1", fontSize: 15, lineHeight: 23 } },
            "Read this first. After tapping Start report you have 20 seconds to:\n\n" +
            "1. Close Settings completely\n" +
            "2. Scroll a DM\n" +
            "3. Reopen Settings and scroll\n" +
            "4. Open Plugins and scroll\n\n" +
            "The report is then copied to your clipboard. Paste it in your message."),
          button("Start report", () => { setPopup(false); startRecording(); }),
          h(Pressable, { onPress: () => setPopup(false), style: { marginTop: 8, alignItems: "center", paddingVertical: 12 } },
            h(Text, { style: { color: "#DBDEE1", fontWeight: "700", fontSize: 14 } }, "Cancel"))))),
    DBG.report && DBG.status !== "recording" ? button("Copy last report again", copyReport) : null,
    DBG.status === "manual" ? h(TextInput, {
      value: DBG.report,
      multiline: true,
      selectTextOnFocus: true,
      showSoftInputOnFocus: false,
      style: { marginTop: 12, maxHeight: 160, padding: 12, borderRadius: 12, color: MUTED, backgroundColor: CARD, fontSize: 12 },
    }) : null);
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;
  api.jsonStorage.use();
  const cache = api.jsonStorage.cache || {};
  const hitW = cache.hitW || HIT_DEFAULTS.hitW;
  const hitPad = typeof cache.hitPad === "number" ? cache.hitPad : HIT_DEFAULTS.hitPad;
  const slopLeft = leftSlop(hitW);
  const thumbH = 56;
  const mid = 90;

  const title = (text) => h(Text, {
    style: { color: MUTED, fontSize: 14, fontWeight: "700", marginTop: 24, marginBottom: 8, marginLeft: 4 },
  }, text);

  // Fake chat messages behind the bar, to judge how much room the touch area takes.
  const line = (key, top, width) => h(View, {
    key,
    style: { position: "absolute", left: 16, top, flexDirection: "row", alignItems: "center" },
  },
    h(View, { style: { width: 28, height: 28, borderRadius: 14, backgroundColor: CARD } }),
    h(View, { style: { width, height: 10, borderRadius: 5, marginLeft: 10, backgroundColor: CARD } }));

  const preview = h(View, { style: { height: 180, borderRadius: 16, backgroundColor: CARD, overflow: "hidden" } },
    line("a", 20, 170),
    line("b", 76, 210),
    line("c", 132, 130),
    h(View, {
      style: { position: "absolute", right: 0, top: mid - thumbH / 2 - hitPad, width: hitW + slopLeft, height: thumbH + hitPad * 2, borderTopLeftRadius: 10, borderBottomLeftRadius: 10, backgroundColor: "rgba(88,101,242,0.28)", borderWidth: 1, borderColor: ACCENT },
    }),
    h(View, { style: { position: "absolute", right: 3, top: mid - thumbH / 2, width: 8, height: thumbH, borderRadius: 4, backgroundColor: MUTED } }));

  const presets = h(View, { style: { flexDirection: "row", marginTop: 12, padding: 4, borderRadius: 16, backgroundColor: CARD } },
    HIT_PRESETS.map((p) => {
      const on = p.hitW === hitW && p.hitPad === hitPad;
      return h(Pressable, {
        key: p.label,
        onPress: () => api.jsonStorage.set({ hitW: p.hitW, hitPad: p.hitPad }),
        style: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: on ? ACCENT : "transparent" },
      }, h(Text, { style: { color: on ? "#FFFFFF" : MUTED, fontWeight: "700", fontSize: 13 } }, p.label));
    }));

  const round = (label, disabled, onPress) => h(Pressable, {
    onPress,
    disabled,
    style: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: CARD, opacity: disabled ? 0.35 : 1 },
  }, h(Text, { style: { color: MUTED, fontSize: 22, fontWeight: "700" } }, label));

  const slider = (label, key, value) => {
    const [min, max, step] = LIMITS[key];
    const set = (next) => api.jsonStorage.set({ [key]: Math.max(min, Math.min(max, next)) });
    return h(View, { style: { marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: CARD } },
      h(View, { style: { flexDirection: "row", justifyContent: "space-between", marginBottom: 10 } },
        h(Text, { style: { color: MUTED, fontSize: 15, fontWeight: "600" } }, label),
        h(Text, { style: { color: ACCENT, fontSize: 15, fontWeight: "800" } }, String(value))),
      h(View, { style: { flexDirection: "row", alignItems: "center" } },
        round("−", value <= min, () => set(value - step)),
        h(View, { style: { flex: 1, height: 6, borderRadius: 3, marginHorizontal: 12, backgroundColor: CARD, overflow: "hidden" } },
          h(View, { style: { width: `${Math.round(((value - min) / (max - min)) * 100)}%`, height: 6, backgroundColor: ACCENT } })),
        round("+", value >= max, () => set(value + step))));
  };

  return h(ScrollView, { contentContainerStyle: { padding: 16, paddingBottom: 48 } },
    h(TableRowGroup, { title: "Chat" },
      h(TableSwitchRow, {
        label: "Smooth scroll",
        subLabel: "The chat glides to where you drag. Off: it sticks to your finger.",
        value: Boolean(cache.smoothScroll),
        onValueChange: (value) => api.jsonStorage.set({ smoothScroll: value }),
      }),
      h(TableSwitchRow, {
        label: "Motion blur",
        subLabel: "Slightly blurs fast smooth scrolls. Needs Android 12 or newer.",
        disabled: !cache.smoothScroll,
        value: cache.motionBlur !== false,
        onValueChange: (value) => api.jsonStorage.set({ motionBlur: value }),
      })),
    h(TableRowGroup, { title: "Bar" },
      h(TableSwitchRow, {
        label: "Always visible",
        subLabel: "Keep the bar on screen, dimmed when you are not scrolling. Off: it fades out completely.",
        value: cache.alwaysShow !== false,
        onValueChange: (value) => api.jsonStorage.set({ alwaysShow: value }),
      })),
    title("Touch area"),
    preview,
    presets,
    slider("Width", "hitW", hitW),
    slider("Extra height", "hitPad", hitPad),
    h(Pressable, {
      onPress: () => api.jsonStorage.set(HIT_DEFAULTS),
      style: { marginTop: 16, alignItems: "center", paddingVertical: 12 },
    }, h(Text, { style: { color: ACCENT, fontWeight: "700", fontSize: 14 } }, "Reset to default")),
    h(DebugSection, null));
}

exports.default = plugin({
  jsonStorage: { load: true, default: { smoothScroll: false, motionBlur: true, alwaysShow: true, ...HIT_DEFAULTS, smallByDefault: true } },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage, plugin: self }) {
    if (self.startedLate) self.requireReload();
    cleanup(() => { try { self.requireReload(); } catch (e) {} });
    const apply = () => {
      const c = jsonStorage.cache || {};
      CFG.animated = Boolean(c.smoothScroll);
      CFG.blur = c.motionBlur !== false;
      const idle = c.alwaysShow === false ? 0 : 0.5;
      if (idle !== CFG.idleOpacity) {
        CFG.idleOpacity = idle;
        if (globalThis.__zenoSB && globalThis.__zenoSB.rest) globalThis.__zenoSB.rest();
      }
      CFG.hitW = c.hitW || HIT_DEFAULTS.hitW;
      CFG.hitPad = typeof c.hitPad === "number" ? c.hitPad : HIT_DEFAULTS.hitPad;
    };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(() => {
      const c = jsonStorage.cache || {};
      // Valenced saves the defaults, so whoever never chose a size still has the old one.
      if (!c.smallByDefault) {
        const old = c.hitW === OLD_HIT.hitW && c.hitPad === OLD_HIT.hitPad;
        return jsonStorage.set({ ...(old ? HIT_DEFAULTS : {}), smallByDefault: true });
      }
    }).then(apply).catch(() => {});
    startPlugin();
    cleanup(onUnload);
    cleanup(() => { if (DBG.stop) DBG.stop(); DBG.status = "idle"; });
  },
});

return exports;
})({});