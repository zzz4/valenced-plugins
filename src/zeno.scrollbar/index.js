(function (exports) {
const CFG = {
  debug: false,
  animated: false,
  smoothRows: 25,
  smoothInterval: 80,
  target: "ChatInputGuardWrapper",
  thumbH: 56,
  guildThumbH: 48,
  idleOpacity: 0.5,
  chatIdleOpacity: 0.5,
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
  hitW: 46,
  hitPad: 4,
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

  const useGrow = (active) => {
    const grow = React.useRef(new RN.Animated.Value(0)).current;
    React.useEffect(() => {
      RN.Animated.timing(grow, { toValue: active ? 1 : 0, duration: 130, useNativeDriver: true }).start();
    }, [active]);
    return grow;
  };
  const barView = (fade, grow, height, leftSide, slim) => h(RN.Animated.View, {
    pointerEvents: "none",
    collapsable: false,
    style: {
      opacity: fade,
      height,
      width: slim ? 6 : 8,
      borderRadius: slim ? 3 : 4,
      marginRight: leftSide ? 0 : (slim ? 1 : 3),
      backgroundColor: thumbColor(),
      transform: [
        { translateX: grow.interpolate({ inputRange: [0, 1], outputRange: [leftSide ? -2 : 2, 0] }) },
        { scaleX: grow.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
      ],
    },
  });
  const thumbColor = () => color(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_ICON_DEFAULT", "INTERACTIVE_NORMAL"], "#E5E7EB");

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
  let lastNativeAt = 0;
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
    dispatch(CFG.animated && dist <= CFG.smoothRows);
  };
  const send = (row, forceNow) => {
    if (!commands || !chatRef) return;
    nextRow = Math.max(0, Math.round(row));
    if (!CFG.animated) {
      cancelScroll();
      if (nextRow === lastRow) return;
      const wait = 32 - (Date.now() - lastNativeAt);
      if (!forceNow && barState && barState.drag && wait > 0) {
        smoothTimer = setTimeout(() => { smoothTimer = null; send(nextRow, true); }, wait);
        return;
      }
      lastNativeAt = Date.now();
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
        dispatch(CFG.animated && d <= CFG.smoothRows);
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
            else if (Date.now() < quietUntil) {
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

  function Scrollable(compProps) {
    const sv = compProps.sv;
    const props = Object.assign({}, sv.props);
    for (const k of Object.keys(compProps)) {
      if (k !== "sv" && compProps[k] !== undefined) props[k] = compProps[k];
    }
    const userRef = props.ref;
    delete props.ref;

    const [box, setBox] = React.useState(null);
    const [th, setTh] = React.useState(CFG.thumbH);
    const [drag, setDrag] = React.useState(false);
    const top = React.useRef(new RN.Animated.Value(0)).current;
    const fade = React.useRef(new RN.Animated.Value(CFG.idleOpacity)).current;
    const node = React.useRef(null);
    const propsRef = React.useRef(props);
    propsRef.current = props;
    const s = React.useRef({
      y: 0, content: 0, view: 0, start: 0, drag: false, box: null, shown: null,
      timer: null, awake: false, flipped: false, guild: false, target: null, th: CFG.thumbH,
    }).current;
    const grow = useGrow(drag);

    const setRef = React.useCallback((n) => {
      node.current = n;
      s.target = null;
      if (typeof userRef === "function") return userRef(n);
      if (userRef && typeof userRef === "object") userRef.current = n;
    }, [userRef]);

    const flatStyle = RN.StyleSheet.flatten(props.style);
    const transforms = (flatStyle && Array.isArray(flatStyle.transform)) ? flatStyle.transform : [];
    s.flipped = Boolean(props.isInvertedVirtualizedList) || transforms.some((t) => t && (t.scaleY === -1 || t.scale === -1));
    s.guild = Boolean(s.box && s.box.x < 40 && s.box.width > 40 && s.box.width < 110);

    const api = React.useMemo(() => {
      const getBounds = () => {
        const b = s.box;
        if (!b) return { top: 4, height: 200 };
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
      const travel = () => Math.max(1, getBounds().height - s.th);
      const place = () => {
        const r = Math.max(0, Math.min(1, s.y / max()));
        top.setValue((s.flipped ? 1 - r : r) * travel());
      };
      const animate = (v) => RN.Animated.timing(fade, { toValue: v, duration: 150, useNativeDriver: true }).start();
      const wake = () => {
        if (!s.awake) { s.awake = true; animate(1); }
        clearTimeout(s.timer);
        s.timer = setTimeout(() => {
          if (!s.drag) { s.awake = false; animate(CFG.idleOpacity); }
        }, CFG.fadeDelay);
      };
      const same = (a, b) => a === b || (a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
      const update = () => {
        const b = s.box;
        const next = (b && s.view > CFG.minView && s.content > s.view * 1.02) ? b : null;
        if (!same(s.shown, next)) { s.shown = next; setBox(next); }
        if (next) {
          const nt = s.guild ? CFG.guildThumbH : fitThumb(s.view / Math.max(1, s.content), getBounds().height);
          if (nt !== s.th) { s.th = nt; setTh(nt); }
        }
        place();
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
      const release = () => { s.drag = false; setDrag(false); wake(); };
      const grant = () => {
        s.drag = true; s.start = s.y; s.awake = true;
        clearTimeout(s.timer);
        setDrag(true); animate(1);
      };
      const move = (gdy) => {
        const dy = s.flipped ? -gdy : gdy;
        const m = max();
        const ratio = Math.max(0, Math.min(1, (s.start + (dy / travel()) * m) / m));
        s.y = ratio * m;
        place();
        const t = scrollTarget();
        if (t) t.scrollTo({ y: s.y, animated: false });
      };
      const pan = RN.PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: grant,
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: release,
        onPanResponderTerminate: release,
      });
      const handlers = {
        onScroll: (e) => {
          const p = propsRef.current;
          if (typeof p.onScroll === "function") p.onScroll(e);
          const n = e && e.nativeEvent;
          if (!n || !n.contentSize || !n.layoutMeasurement) return;
          s.content = n.contentSize.height;
          s.view = n.layoutMeasurement.height;
          if (!s.drag) { s.y = n.contentOffset.y; wake(); }
          update();
        },
        onLayout: (e) => {
          const p = propsRef.current;
          if (typeof p.onLayout === "function") p.onLayout(e);
          s.box = Object.assign({}, e.nativeEvent.layout);
          s.view = s.box.height;
          update();
        },
        onContentSizeChange: (w, height) => {
          const p = propsRef.current;
          if (typeof p.onContentSizeChange === "function") p.onContentSizeChange(w, height);
          s.content = height;
          update();
        },
      };
      return { getBounds, pan, handlers, touch: { grant, move, end: release } };
    }, []);

    React.useEffect(() => () => clearTimeout(s.timer), []);
    const grab = useGrab(api.touch, api.pan, s.guild ? GUILD_SLOP : hitSlop());

    const list = orig.jsx.call(R, sv.type, Object.assign({}, props, api.handlers, {
      ref: setRef,
      scrollEventThrottle: 16,
      showsVerticalScrollIndicator: false,
    }, drag ? { scrollEnabled: false } : null), "zeno-list");

    const showBar = Boolean(box && alive);
    const bounds = showBar ? api.getBounds() : { top: 0, height: 0 };
    const guild = s.guild;
    const guildLeft = guild && CFG.guildSide === "left";
    const w = guild ? 14 : CFG.hitW;
    const bar = h(RN.View, {
      key: "zeno-bar",
      collapsable: false,
      pointerEvents: "box-none",
      style: guildLeft
        ? { position: "absolute", left: 2, top: bounds.top, width: w, height: bounds.height, zIndex: 40, elevation: 40 }
        : { position: "absolute", right: 0, top: bounds.top, width: w, height: bounds.height, zIndex: guild ? 40 : 30, elevation: guild ? 40 : 30 },
    }, grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
      collapsable: false,
      hitSlop: guild ? GUILD_SLOP : hitSlop(),
      style: {
        height: th, width: w,
        alignItems: guildLeft ? "flex-start" : "flex-end",
        justifyContent: "center",
        transform: [{ translateY: top }],
      },
    }), barView(fade, grow, th, guildLeft, guild))));

    const idle = h(RN.View, { key: "zeno-bar", collapsable: false, pointerEvents: "none", style: { position: "absolute", width: 0, height: 0 } });
    return h(React.Fragment, null, list, h(SafeBoundary, { key: "zeno-bar-safe" }, showBar ? bar : idle));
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
      const item = clamp(Math.floor((y - itemTop[found]) / rowH), 0, counts[found] - 1);
      return { section: found, item, index: before[found] + item };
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
    const listProps = Object.assign({}, compProps.listProps);
    for (const k of Object.keys(compProps)) {
      if (k !== "List" && k !== "listProps" && compProps[k] !== undefined) listProps[k] = compProps[k];
    }
    const latest = React.useRef(listProps);
    latest.current = listProps;
    const [info, setInfo] = React.useState(null);
    const [th, setTh] = React.useState(CFG.thumbMin);
    const [drag, setDrag] = React.useState(false);
    const [bubble, setBubble] = React.useState("");
    const top = React.useRef(new RN.Animated.Value(0)).current;
    const fade = React.useRef(new RN.Animated.Value(CFG.idleOpacity)).current;
    const grow = useGrow(drag);
    const m = React.useRef({
      content: 0, view: 0, y: 0, offset: 0, rowH: 0, headH: 0, th: CFG.thumbMin, shown: "",
      handle: null, drag: false, awake: false, timer: null, start: 0, frac: 0, lastSent: null,
    }).current;

    const api = React.useMemo(() => {
      const track = () => m.view - CFG.memberTop - CFG.memberBottom;
      const range = () => Math.max(1, track() - m.th);
      const animate = (v) => RN.Animated.timing(fade, { toValue: v, duration: 150, useNativeDriver: true }).start();
      const wake = () => {
        if (!m.awake) { m.awake = true; animate(1); }
        clearTimeout(m.timer);
        m.timer = setTimeout(() => { if (!m.drag) { m.awake = false; animate(CFG.idleOpacity); } }, CFG.fadeDelay);
      };
      const place = () => {
        const r = m.content > m.view ? clamp(m.offset / (m.content - m.view), 0, 1) : 0;
        top.setValue(Math.round(r * range()));
      };
      const update = () => {
        const scrollable = m.content - m.view > 1 && m.view > CFG.minView;
        const nt = fitThumb(m.view / Math.max(1, m.content), track());
        if (nt !== m.th) { m.th = nt; setTh(nt); }
        const sig = scrollable + "|" + m.y + "|" + m.view;
        if (sig !== m.shown) { m.shown = sig; setInfo(scrollable ? { y: m.y, view: m.view } : null); }
        if (!m.drag) place();
      };
      const send = (frac) => {
        const target = m.handle;
        const props = latest.current;
        if (!target || !Array.isArray(props.sections)) return null;
        const lay = memberLayout(props, m);
        const atTop = frac <= 0.002, atBottom = frac >= 0.998;
        const offset = clamp(atTop ? 0 : atBottom ? 1 : frac, 0, 1) * Math.max(0, m.content - m.view);
        const next = atTop ? lay.at(0) : atBottom ? lay.last() : lay.at(offset);
        if (!next) return null;
        const key = atTop ? "top" : next.section + ":" + next.item;
        if (key !== m.lastSent) {
          m.lastSent = key;
          try {
            if (atTop) target.scrollToTop(false);
            else target.scrollToLocation({ section: next.section, item: next.item, animated: false, paddingStart: 0 });
            if (typeof props.onScroll === "function") {
              props.onScroll({ nativeEvent: {
                contentOffset: { x: 0, y: offset },
                contentSize: { width: 0, height: m.content },
                layoutMeasurement: { width: 0, height: m.view },
              } });
            }
          } catch (e) {}
        }
        return next.index + 1 + " / " + lay.total;
      };
      const grant = () => {
        m.drag = true; m.awake = true; m.lastSent = null;
        m.start = m.content > m.view ? clamp(m.offset / (m.content - m.view), 0, 1) * range() : 0;
        clearTimeout(m.timer);
        setDrag(true); animate(1);
      };
      const move = (dy) => {
        if (!m.drag) return;
        const pos = clamp(m.start + dy, 0, range());
        m.frac = pos / range();
        top.setValue(Math.round(pos));
        const label = send(m.frac);
        if (label) setBubble((prev) => (prev === label ? prev : label));
      };
      const end = () => {
        if (!m.drag) return;
        m.offset = m.frac * Math.max(0, m.content - m.view);
        m.drag = false;
        setDrag(false); setBubble(""); wake();
      };
      const pan = RN.PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: grant,
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      });
      return { update, wake, pan, touch: { grant, move, end } };
    }, []);

    React.useEffect(() => () => clearTimeout(m.timer), []);
    const grab = useGrab(api.touch, api.pan);

    const setRef = React.useCallback((n) => {
      m.handle = n;
      const r = latest.current.ref;
      if (typeof r === "function") r(n);
      else if (r && typeof r === "object") r.current = n;
    }, []);

    const handlers = React.useMemo(() => ({
      onScroll: (e) => {
        const p = latest.current;
        if (typeof p.onScroll === "function") p.onScroll(e);
        const n = e && (e.nativeEvent || e);
        if (!n || m.drag) return;
        const off = n.contentOffset && n.contentOffset.y;
        const h2 = n.contentSize && n.contentSize.height;
        if (typeof off === "number") m.offset = off;
        if (typeof h2 === "number" && h2 > 0) m.content = h2;
        api.wake();
        api.update();
      },
      onLayout: (e) => {
        const p = latest.current;
        if (typeof p.onLayout === "function") p.onLayout(e);
        const l = e && e.nativeEvent && e.nativeEvent.layout;
        if (l) { m.view = l.height; m.y = l.y; api.update(); }
      },
      onContentLengthChange: (len) => {
        const p = latest.current;
        if (typeof p.onContentLengthChange === "function") p.onContentLengthChange(len);
        if (typeof len === "number" && len > 0) { m.content = len; api.update(); }
      },
    }), []);

    const list = orig.jsx.call(R, List, Object.assign({}, listProps, handlers, { ref: setRef }), "zeno-members");
    const reader = (rowHook && sectionHook)
      ? h(SafeBoundary, { key: "zeno-hr" }, h(HeightReader, { key: (rowHook ? 1 : 0) + "" + (sectionHook ? 1 : 0), row: rowHook, section: sectionHook, m }))
      : null;
    if (!info || !alive) return h(React.Fragment, null, list, reader);

    const range = Math.max(1, info.view - CFG.memberTop - CFG.memberBottom - th);
    const bar = h(RN.View, {
      key: "zeno-members-bar",
      collapsable: false,
      pointerEvents: "box-none",
      style: { position: "absolute", left: 0, right: 0, top: info.y, height: info.view, zIndex: 30, elevation: 30 },
    },
      grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
        collapsable: false,
        hitSlop: hitSlop(),
        style: { position: "absolute", right: 0, top: CFG.memberTop, height: th, width: CFG.hitW, alignItems: "flex-end", justifyContent: "center", transform: [{ translateY: top }] },
      }), barView(fade, grow, th, false))),
      bubble ? h(RN.Animated.View, {
        pointerEvents: "none",
        style: { position: "absolute", right: 56, top: CFG.memberTop, height: 30, justifyContent: "center", transform: [{ translateY: top.interpolate({ inputRange: [0, range], outputRange: [Math.round(th / 2 - 15), Math.round(th / 2 - 15) + range], extrapolate: "clamp" }) }], paddingHorizontal: 12, borderRadius: 15, elevation: 4, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, backgroundColor: color(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_SURFACE_HIGH", "BACKGROUND_FLOATING"], "#2B2D31") },
      }, h(RN.Text, { style: { fontSize: 12, fontWeight: "600", color: color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5") } }, bubble)) : null);
    return h(React.Fragment, null, list, reader, h(SafeBoundary, { key: "zeno-members-safe" }, bar));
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
    const listProps = Object.assign({}, compProps.listProps);
    for (const k of Object.keys(compProps)) {
      if (k !== "List" && k !== "listProps" && compProps[k] !== undefined) listProps[k] = compProps[k];
    }
    const latest = React.useRef(listProps);
    latest.current = listProps;
    const [view, setView] = React.useState(0);
    const [drag, setDrag] = React.useState(false);
    const top = React.useRef(new RN.Animated.Value(0)).current;
    const fade = React.useRef(new RN.Animated.Value(CFG.idleOpacity)).current;
    const grow = useGrow(drag);
    const m = React.useRef({ view: 0, th: CFG.thumbMin, y: 0, start: 0, drag: false, awake: false, timer: null, handle: null, sent: null, raw: null, holdUntil: 0 }).current;
    const log = (what, v) => {
      const l = (globalThis.__zdmLog ||= []);
      l.push(what + " " + (typeof v === "number" ? Math.round(v) : v));
      if (l.length > 30) l.shift();
    };

    const bottomGap = CFG.dmBottom + (listProps.insetEnd || 0);
    const topGap = CFG.dmTop + sizeOf(listProps.listHeaderSize);
    const track = Math.max(0, view - topGap - bottomGap);
    const content = dmLayout(listProps).content;
    const scrollable = view > CFG.minView && content > view * 1.02;
    const th = scrollable ? fitThumb(view / content, track) : CFG.thumbMin;
    m.view = view;
    m.th = th;

    const api = React.useMemo(() => {
      const animate = (v) => RN.Animated.timing(fade, { toValue: v, duration: 150, useNativeDriver: true }).start();
      const wake = () => {
        if (!m.awake) { m.awake = true; animate(1); }
        clearTimeout(m.timer);
        m.timer = setTimeout(() => { if (!m.drag) { m.awake = false; animate(CFG.idleOpacity); } }, CFG.fadeDelay);
      };
      const range = () => Math.max(1, m.view - CFG.dmTop - sizeOf(latest.current.listHeaderSize) - CFG.dmBottom - (latest.current.insetEnd || 0) - m.th);
      const max = () => Math.max(1, dmLayout(latest.current).content - (m.view - CFG.dmTop));
      const place = () => top.setValue(Math.round(clamp(m.y / max(), 0, 1) * range()));
      const scrollTo = (frac) => {
        const target = m.handle;
        if (!target) return;
        const { parts } = dmLayout(latest.current);
        if (!parts.length) return;
        const offset = frac * max();
        const atEnd = frac >= 0.998;
        let part = atEnd ? parts[parts.length - 1] : parts[0];
        if (!atEnd) for (const p of parts) if (p.start <= offset) part = p;
        const exact = (offset - part.start) / part.row;
        const item = atEnd ? part.count - 1 : clamp(Math.ceil(exact), 0, part.count - 1);
        const pad = atEnd ? 0 : Math.max(0, Math.round((item - exact) * part.row));
        const key = frac <= 0.002 ? "top" : part.section + ":" + item + ":" + pad;
        if (key === m.sent) return;
        m.sent = key;
        try {
          if (key === "top") target.scrollToTop(false);
          else target.scrollToLocation({ section: part.section, item, animated: false, paddingStart: pad });
        } catch (e) {}
      };
      let frame = null, wanted = 0;
      const queue = (frac) => {
        wanted = frac;
        if (frame !== null) return;
        frame = requestAnimationFrame(() => { frame = null; scrollTo(wanted); });
      };
      const grant = () => {
        m.drag = true; m.awake = true; m.sent = null;
        m.start = clamp(m.y / max(), 0, 1) * range();
        clearTimeout(m.timer);
        setDrag(true); animate(1);
      };
      const move = (dy) => {
        if (!m.drag) return;
        const pos = clamp(m.start + dy, 0, range());
        top.setValue(Math.round(pos));
        m.y = (pos / range()) * max();
        queue(pos / range());
      };
      const end = () => {
        if (!m.drag) return;
        m.drag = false;
        try { m.raw = dmPosition && dmPosition.value; } catch (e) {}
        m.holdUntil = Date.now() + 600;
        log("relache", Math.round(m.y) + " / lu " + m.raw);
        setDrag(false); wake();
      };
      const pan = RN.PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: grant,
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      });
      return { wake, place, pan, touch: { grant, move, end } };
    }, []);

    React.useEffect(() => {
      // Listeners on shared values only run on the UI thread, so poll from JS.
      const poll = setInterval(() => {
        if (!alive || m.drag) return;
        let y = null;
        try { y = dmPosition && dmPosition.value; } catch (e) {}
        if (typeof y !== "number" || y === m.raw) return;
        m.raw = y;
        if (Date.now() < m.holdUntil) { log("ignore", y); return; }
        log("suit", y);
        m.y = y;
        api.place();
        api.wake();
      }, 120);
      return () => { clearInterval(poll); clearTimeout(m.timer); };
    }, []);

    React.useEffect(() => { if (!m.drag) api.place(); });

    const grab = useGrab(api.touch, api.pan);
    const setRef = React.useCallback((n) => {
      m.handle = n;
      const r = latest.current.ref;
      if (typeof r === "function") r(n);
      else if (r && typeof r === "object") r.current = n;
    }, []);

    const list = orig.jsx.call(R, List, Object.assign({}, listProps, { ref: setRef }), "zeno-dm");
    const bar = h(RN.View, {
      key: "zeno-dm-bar",
      collapsable: false,
      pointerEvents: "box-none",
      style: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 30, elevation: 30 },
      onLayout: (e) => setView(e.nativeEvent.layout.height),
    }, scrollable ? grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
      collapsable: false,
      hitSlop: hitSlop(),
      style: { position: "absolute", right: 0, top: topGap, height: th, width: CFG.hitW, alignItems: "flex-end", justifyContent: "center", transform: [{ translateY: top }] },
    }), barView(fade, grow, th, false))) : null);
    return h(React.Fragment, null, list, h(SafeBoundary, { key: "zeno-dm-safe" }, alive ? bar : null));
  }

  const storeSig = () => {
    const c = Stores.SelectedChannelStore.getChannelId();
    const m = c ? Stores.MessageStore.getMessages(c) : null;
    const n = (m && m._array) ? m._array.length : 0;
    let th = "";
    try { th = String(Stores.ThemeStore.theme); } catch (e) {}
    return c + "|" + n + "|" + (m && m.hasMoreBefore ? 1 : 0) + (m && m.hasMoreAfter ? 1 : 0) + "|" + th;
  };

  function Bar() {
    const [, refresh] = React.useReducer((x) => x + 1, 0);
    const [drag, setDrag] = React.useState(false);
    const pos = React.useRef(new RN.Animated.Value(1)).current;
    const fade = React.useRef(new RN.Animated.Value(CFG.chatIdleOpacity)).current;
    const s = React.useRef({
      ratio: 1, base: 1, baseDy: 0, peak: 0, edge: 0,
      id: null, cid: null, row: null, rows: 0, rowsFor: 0,
      first: null, oldest: null, inverted: false,
      timer: null, fetching: false, drag: false, last: 0, H: 300, sig: "",
      span: 0, dspan: 0, dateId: null, awake: false, wt: null, thNow: 0, Hfull: 300,
    }).current;

    barState = s;
    const cid = Stores.SelectedChannelStore.getChannelId();
    const messages = cid ? Stores.MessageStore.getMessages(cid) : null;
    const count = (messages && messages._array) ? messages._array.length : 0;
    const canScroll = Boolean(messages) && (messages.hasMoreBefore || messages.hasMoreAfter || count > 6);

    const fn = React.useMemo(() => {
      const msgs = () => (s.cid ? Stores.MessageStore.getMessages(s.cid) : null);
      const list = () => {
        const m = msgs();
        return (m && m._array) ? m._array : [];
      };
      const thumb = (r) => { s.ratio = Math.max(0, Math.min(1, r)); pos.setValue(s.ratio); };
      const animate = (v) => RN.Animated.timing(fade, { toValue: v, duration: 160, useNativeDriver: true }).start();

      const load = (l, i) => {
        const m = msgs();
        if (s.fetching || !m || m.loadingMore || !actions || typeof actions.fetchMessages !== "function" || !l.length) return;
        let query = null;
        if (i <= 14 && m.hasMoreBefore) query = { before: l[0].id };
        else if (i >= l.length - 15 && m.hasMoreAfter) query = { after: l[l.length - 1].id };
        if (!query) return;
        s.fetching = true;
        const done = () => { s.fetching = false; };
        const fallback = setTimeout(done, 1500);
        Promise.resolve()
          .then(() => actions.fetchMessages(Object.assign({ channelId: s.cid, limit: 60 }, query)))
          .catch(() => {})
          .then(() => { clearTimeout(fallback); done(); });
      };

      const total = () => {
        const l = list();
        if (s.rows && s.rowsFor > 0) return Math.max(1, s.rows + (l.length - s.rowsFor));
        const m = msgs();
        const more = Boolean(m && m.hasMoreBefore);
        const days = dayInfo(l).days;
        return Math.max(1, l.length + days + (more ? 0 : 1));
      };

      const reach = () => Math.max(0, total() - 1 - (s.dspan || s.span || 0));
      const rowAt = (r) => {
        const rc = Math.max(0, Math.min(1, r));
        const rr = reach();
        if (rr <= 0) return 0;
        const raw = Math.round(rc * rr);
        return (rc < 0.985 && raw >= rr) ? rr - 1 : raw;
      };
      const ratioOf = (row) => Math.max(0, Math.min(1, row / Math.max(1, reach())));

      const go = (wanted, forceExtreme) => {
        const l = list();
        if (!l.length || !s.cid) return;
        if (s.oldest && l[0].id !== s.oldest) {
          const added = l.findIndex((x) => x.id === s.oldest);
          if (added > 0) {
            if (s.row != null) s.row += added;
            if (lastRow != null && !s.inverted) lastRow += added;
            wanted += added;
          }
        }
        s.oldest = l[0].id;
        const rows = total();
        let row = Math.max(0, Math.min(rows - 1, Math.round(wanted)));
        if (forceExtreme === "top") row = 0;
        if (forceExtreme === "bottom") row = rows - 1;

        let idx = Math.max(0, Math.min(l.length - 1, Math.round((row / Math.max(1, rows - 1)) * (l.length - 1))));
        if (forceExtreme === "top") idx = 0;
        else if (forceExtreme === "bottom") idx = l.length - 1;

        load(l, idx);
        if (CFG.debug) traceLog.push([Number(s.ratio.toFixed(3)), Math.round(wanted), row, rows, s.span || 0, s.inverted ? 1 : 0, forceExtreme || ""].join(","));
        if (traceLog.length > 40) traceLog.shift();

        const message = l[idx];
        const span = s.span || 0;
        const topRow = Math.min(row, Math.max(0, rows - 1 - span));
        const frontRow = Math.max(0, Math.min(rows - 1, topRow + Math.round(s.ratio * span)));
        const base = dayInfo(l).table;
        const lead = (msgs() && msgs().hasMoreBefore) ? 0 : 1;
        const size = base.length + lead;
        const k = Math.round(frontRow * (size - 1) / Math.max(1, rows - 1));
        const at = Math.max(0, Math.min(size - 1, k));
        const frontIdx = at < lead ? 0 : base[at - lead];
        if (s.dateId !== l[frontIdx].id) { s.dateId = l[frontIdx].id; redraw(); }
        if (row === s.row && s.id === message.id && forceExtreme == null) return;
        quietUntil = Date.now() + 1800;
        findCommands();

        if (commands && chatRef) {
          pending = null;
          if (forceExtreme === "bottom" && typeof commands.scrollToBottom === "function") {
            cancelScroll();
            lastRow = s.inverted ? 0 : Math.max(0, rows - 1);
            lastSmoothAt = Date.now();
            mine = true;
            try { commands.scrollToBottom(chatRef, CFG.animated); } finally { mine = false; }
          } else {
            const target = s.inverted ? Math.max(0, rows - 1 - row) : row;
            send(target, !s.drag || forceExtreme === "top");
          }
        } else {
          pending = row;
          if (Date.now() - s.last > 250) {
            s.last = Date.now();
            if (actions && typeof actions.jumpToMessage === "function") {
              actions.jumpToMessage({ channelId: s.cid, messageId: message.id, flash: false, jumpType: "INSTANT" });
            }
          }
        }


        s.row = row;
        if (s.id !== message.id) {
          s.id = message.id;
          redraw();
        }
      };

      let redrawTimer = null, redrawAt = 0;
      const redraw = () => {
        if (redrawTimer !== null) return;
        redrawTimer = setTimeout(() => {
          redrawTimer = null;
          redrawAt = Date.now();
          if (alive) refresh();
        }, Math.max(0, 90 - (Date.now() - redrawAt)));
      };

      const stopAuto = () => {
        if (s.timer) { clearInterval(s.timer); s.timer = null; }
        s.edge = 0;
      };

      const auto = (dir, dy) => {
        if (s.edge === dir && s.timer) return;
        stopAuto();
        s.edge = dir;
        s.peak = dy;
        thumb(dir < 0 ? 0 : 1);
        const stepOnce = () => {
          const rows = total();
          const cur = (s.row != null) ? s.row : (dir < 0 ? rows - 1 : 0);
          const span = Math.max(1, Math.round(rows / 8));
          const next = dir < 0 ? Math.max(0, cur - span) : Math.min(rows - 1, cur + span);
          if (next === cur) {
            const m = msgs();
            const more = m && (dir < 0 ? m.hasMoreBefore : m.hasMoreAfter);
            if (!more || s.fetching) return;
          }
          go(next, next === 0 ? "top" : next === rows - 1 ? "bottom" : null);
        };
        stepOnce();
        s.timer = setInterval(stepOnce, 70);
      };

      const settle = () => {
        quietUntil = Date.now() + 2000;
        const row = pending;
        const curFirst = list()[0];
        const oldest = curFirst ? curFirst.id : null;
        cancelSettle();
        if (row != null && row >= 0) {
          timers = [140, 420].map((ms) => setTimeout(() => {
            if (!alive || !commands || !chatRef || s.drag) return;
            const added = oldest ? Math.max(0, list().findIndex((x) => x.id === oldest)) : 0;
            const target = row + added;
            pending = null;
            lastRow = null;
            send(s.inverted ? Math.max(0, total() - 1 - target) : target);
          }, ms));
        }
      };

      const grant = () => {
        cancelScroll();
        lastSmoothAt = 0;
        cancelSettle();
        pending = null;
        s.cid = Stores.SelectedChannelStore.getChannelId();
        const l = list();
        const curRow = (s.first != null) ? s.first : rowAt(s.ratio);
        s.row = curRow;
        lastRow = s.inverted ? Math.max(0, total() - 1 - curRow) : curRow;
        s.oldest = (l[0] && l[0].id) ? l[0].id : null;
        s.id = null;
        s.dateId = null;
        s.base = s.ratio;
        s.baseDy = 0;
        s.dspan = Math.max(1, s.span || 0);
        s.drag = true;
        setDrag(true);
        animate(1);
      };
      const move = (dy) => {
        const l = list();
        if (l.length < 2 || s.H <= 1) return;
        if (s.edge) {
          s.peak = s.edge < 0 ? Math.min(s.peak, dy) : Math.max(s.peak, dy);
          if ((dy - s.peak) * -s.edge < 10) return;
          stopAuto();
          s.base = Math.max(0.05, Math.min(0.95, ratioOf((s.row != null) ? s.row : 0)));
          s.baseDy = dy;
        }
        const raw = s.base + (dy - s.baseDy) / s.H;
        thumb(raw);
        if (s.ratio <= 0) {
          if (s.row !== 0 || (l[0] && s.oldest !== l[0].id)) go(0, "top");
        } else if (s.ratio >= 1) {
          if (s.row !== total() - 1) go(total() - 1, "bottom");
        } else {
          go(rowAt(s.ratio));
        }
      };
      let moveFrame = null, queuedDy = null;
      const queueMove = (dy) => {
        queuedDy = dy;
        if (moveFrame !== null) return;
        moveFrame = requestAnimationFrame(() => {
          moveFrame = null;
          const next = queuedDy;
          queuedDy = null;
          if (next !== null && s.drag) move(next);
        });
      };
      const flushMove = () => {
        if (moveFrame !== null) { cancelAnimationFrame(moveFrame); moveFrame = null; }
        const next = queuedDy;
        queuedDy = null;
        if (next !== null && s.drag) move(next);
      };
      const release = () => {
        flushMove();
        const l = list();
        const edgeDir = s.edge;
        stopAuto();
        s.drag = false;
        s.id = null;
        if (l.length > 0) {
          s.last = 0;
          if (edgeDir < 0 || s.ratio <= 0) { thumb(0); go(0, "top"); }
          else if (edgeDir > 0 || s.ratio >= 1) { thumb(1); go(total() - 1, "bottom"); }
          else if (l.length > 1) { s.row = null; go(rowAt(s.ratio)); }
        }
        s.dspan = 0;
        settle();
        setDrag(false);
        animate(CFG.chatIdleOpacity);
      };
      const terminate = () => {
        flushMove();
        stopAuto();
        s.drag = false;
        s.id = null;
        s.dspan = 0;
        settle();
        setDrag(false);
        animate(CFG.chatIdleOpacity);
      };
      const pan = RN.PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: grant,
        onPanResponderMove: (_, g) => queueMove(g.dy),
        onPanResponderRelease: release,
        onPanResponderTerminate: terminate,
      });

      const wake = () => {
        if (!s.awake) { s.awake = true; animate(1); }
        clearTimeout(s.wt);
        s.wt = setTimeout(() => {
          if (!s.drag) { s.awake = false; animate(CFG.chatIdleOpacity); }
        }, CFG.fadeDelay);
      };
      return { list, thumb, total, stopAuto, wake, pan, touch: { grant, move: queueMove, end: release } };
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

        let rows;
        if (s.rows && s.rowsFor > 0) rows = s.rows + (l.length - s.rowsFor);
        else {
          const days = dayInfo(l).days;
          rows = l.length + days + (more ? 0 : 1);
        }
        if (e.isAtBottom && !s.inverted) {
          s.rows = rows = Math.max(first, last) + 1;
          s.rowsFor = l.length;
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
        s.span = Math.max(0, last - first);
        if (!s.drag) {
          fn.wake();
          const nth = fitThumb((s.span + 1) / Math.max(1, rows), s.Hfull);
          if (Math.abs(nth - s.thNow) > 6) refresh();
        }
        if (!s.drag) s.row = first;

        if (e.dragging && !s.drag) cancelSettle();
        if (s.drag) return;

        const above = Math.max(0, first + 1 - pf);
        const below = Math.max(0, rows - last - pl);
        s.id = null;
        if (e.isAtBottom) return fn.thumb(1);
        if (e.isFirstMessageVisible && !more && above < 1) return fn.thumb(0);
        fn.thumb(above / Math.max(0.001, above + below));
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
        fn.stopAuto();
        cancelSettle();
        clearTimeout(s.wt);
        stores.forEach((st) => { if (st && typeof st.removeChangeListener === "function") st.removeChangeListener(onChange); });
      };
    }, []);

    React.useEffect(() => {
      fn.stopAuto();
      cancelSettle();
      cancelScroll();
      lastRow = null;
      lastSmoothAt = 0;
      pending = null;
      Object.assign(s, { cid, id: null, row: null, first: null, oldest: null, rows: 0, rowsFor: 0, inverted: nativeInverted, fetching: false, span: 0, dateId: null });
      fn.thumb(1);
    }, [cid]);

    React.useEffect(() => {
      if (s.drag || !s.id) return;
      const l = fn.list();
      const i = s.id ? l.findIndex((m) => m.id === s.id) : -1;
      if (i >= 0 && l.length > 1) fn.thumb(i / (l.length - 1));
    }, [count]);

    const grab = useGrab(fn.touch, fn.pan);
    const grow = useGrow(drag);
    const anchor = React.useRef(null);
    const [bottom, setBottom] = React.useState(0);
    const measure = React.useCallback(() => {
      const a = anchor.current;
      if (a && typeof a.measureInWindow === "function") {
        a.measureInWindow((_x, y) => {
          if (y > 0) setBottom((prev) => (Math.abs(prev - y) > 2 ? y : prev));
        });
      }
    }, []);
    React.useEffect(() => { if (!s.drag) measure(); });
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
    const th = fitThumb(((s.span || 0) + 1) / Math.max(1, fn.total()), H);
    s.Hfull = H;
    s.thNow = th;
    s.H = Math.max(40, H - th);

    if (!alive) return null;
    if (!canScroll) return h(RN.View, { ref: anchor, collapsable: false, pointerEvents: "none", style: { height: 0, zIndex: 20 } });

    let date = "";
    const dateKey = s.dateId || s.id;
    if (drag && dateKey) {
      const current = fn.list().find((m) => m.id === dateKey);
      if (current) {
        const d = new Date(Number(current.timestamp));
        const locale = getLocale();
        date = d.toLocaleDateString(locale, { day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
      }
    }
    const translate = [{ translateY: pos.interpolate({ inputRange: [0, 1], outputRange: [0, H - th] }) }];

    return h(RN.View, { ref: anchor, collapsable: false, onLayout: measure, pointerEvents: "box-none", style: { height: 0, zIndex: 20, overflow: "visible" } },
      h(RN.View, { pointerEvents: "box-none", style: { position: "absolute", right: 0, bottom: CFG.chatBottom, height: H, width: 220 } },
        grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
          collapsable: false,
          hitSlop: hitSlop(),
          style: { position: "absolute", right: 0, top: 0, height: th, width: CFG.hitW, alignItems: "flex-end", justifyContent: "center", transform: translate },
        }), barView(fade, grow, th, false))),
        date ? h(RN.Animated.View, {
          pointerEvents: "none",
          style: { position: "absolute", right: 56, top: Math.round(th / 2 - 15), height: 30, justifyContent: "center", transform: translate, paddingHorizontal: 12, borderRadius: 15, elevation: 4, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, backgroundColor: color(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_SURFACE_HIGH", "BACKGROUND_FLOATING"], "#2B2D31") },
        }, h(RN.Text, { style: { fontSize: 12, fontWeight: "600", color: color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5") } }, date)) : null));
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

  const orig = {};
  const hook = (key) => (args, original) => {
    if (!orig[key]) orig[key] = original;
    if (!orig.jsx) orig.jsx = original;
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

    if (t === RN.ScrollView && p && !p.horizontal && p.scrollEnabled !== false &&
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
    }),
    probe: () => JSON.stringify(events, null, 1),
    trace: () => "ratio,voulu,ligne,total,span,inverse,extreme\n" + traceLog.join("\n"),
    chat: () => (barState ? JSON.stringify({ inverted: barState.inverted, native: nativeInverted, rows: barState.rows, rowsFor: barState.rowsFor, span: barState.span, first: barState.first, ratio: barState.ratio, msgs: (() => { try { const m = Stores.MessageStore.getMessages(Stores.SelectedChannelStore.getChannelId()); return m && m._array ? m._array.length : 0; } catch (e) { return -1; } })() }) : "(pas de chat)"),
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

const HIT_DEFAULTS = { hitW: 46, hitPad: 4 };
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
const VERSION = "1.2.24";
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
        subLabel: "Glide on slow drags. Turn off for the fastest, instant scrolling.",
        value: Boolean(cache.smoothScroll),
        onValueChange: (value) => api.jsonStorage.set({ smoothScroll: value }),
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
  jsonStorage: { load: true, default: { smoothScroll: false, hitW: 46, hitPad: 4 } },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage, plugin: self }) {
    if (self.startedLate) self.requireReload();
    cleanup(() => { try { self.requireReload(); } catch (e) {} });
    const apply = () => {
      const c = jsonStorage.cache || {};
      CFG.animated = Boolean(c.smoothScroll);
      CFG.hitW = c.hitW || HIT_DEFAULTS.hitW;
      CFG.hitPad = typeof c.hitPad === "number" ? c.hitPad : HIT_DEFAULTS.hitPad;
    };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(apply).catch(() => {});
    startPlugin();
    cleanup(onUnload);
    cleanup(() => { if (DBG.stop) DBG.stop(); DBG.status = "idle"; });
  },
});

return exports;
})({});