(function (exports) {
const CFG = {
  debug: false,
  animated: false,          // pilote par le reglage "Smooth scroll"
  smoothRows: 25,           // au-dela de ce saut, saut immediat (evite de ramer sur tout un salon)
  smoothInterval: 45,       // glisse native 1 ligne = ~15-35 ms
  smoothMediumInterval: 80,    // ms mini entre deux glisses natives (evite de couper l'anim a chaque image)
  target: "ChatInputGuardWrapper",
  thumbH: 56,
  guildThumbH: 48,         // liste des serveurs : hauteur fixe de la barre (= bouton Messages)
  idleOpacity: 0.5,
  chatIdleOpacity: 0.5,
  thumbMin: 48,            // hauteur mini de la barre
  thumbMaxShare: 0.5,      // hauteur maxi (part de la piste)
  memberTop: 29,           // liste des membres : marge en haut de la piste (centre la barre sur "Inviter")
  memberBottom: 18,        // liste des membres : marge en bas (la barre finit au niveau du dernier membre)
  guildSide: "right",      // liste des serveurs : "right" (evite le trait blanc du serveur actif) ou "left"
  thumbMax: 88,            // hauteur maxi absolue (px)
  fadeDelay: 1400,
  minView: 140,
  chatBottom: 80,          // bas de la barre du chat (px au-dessus de la zone de saisie)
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
  const HIT_SLOP = { top: 4, bottom: 4, left: 8, right: 8 };
  // liste des serveurs : zone tactile etroite, pour ne pas voler le toucher du bouton Messages / des icones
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
  // hauteur de la barre : proportionnelle a la partie visible, jamais trop petite pour l'attraper
  const fitThumb = (share, track) => {
    const lo = Math.min(CFG.thumbMin, track);
    return Math.round(clamp(share * track, lo, Math.max(lo, Math.min(CFG.thumbMax, track * CFG.thumbMaxShare))));
  };

  // si la barre plante au rendu, elle disparait au lieu de casser la liste
  class SafeBoundary extends React.Component {
    constructor(p) { super(p); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
  }

  // epaisseur animee (4 -> 8 px) sur le thread natif, le bord reste colle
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

  // liste des membres du serveur : liste native (UsersFastList), qui ne se scrolle que par section / membre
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
  let nativeInverted = false, barState = null; // sens de la liste du chat (propre a la version de Discord)
  let commands = null, chatRef = null, quietUntil = 0, mine = false, pending = null, timers = [], lastLookup = 0;
  const cancelSettle = () => { timers.forEach(clearTimeout); timers = []; };
  // Smooth scroll desactive : commande immediate.
  // Active : une commande par image ; petit pas = glisse native, grand pas = immediat
  let frame = null, smoothTimer = null, nextRow = 0, lastRow = null, lastSmoothAt = 0, lastSmoothDist = 0;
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
    const d = lastRow != null ? Math.abs(nextRow - lastRow) : 1;
    lastRow = nextRow;
    if (smooth) { lastSmoothAt = Date.now(); lastSmoothDist = d; }
    else { lastSmoothAt = 0; lastSmoothDist = 0; }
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

    const gap = lastSmoothDist >= 3 ? CFG.smoothMediumInterval : CFG.smoothInterval;
    const wait = gap - (Date.now() - lastSmoothAt);
    if (forceNow === "extreme" || wait <= 0) {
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
        const safeHook = (k, fnHook) => { try { hooks.push(valenced.patcher.instead(c, k, fnHook)); } catch (e) { /* deja patche par autre chose : on continue sans ce hook */ } };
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
        } catch (e) { /* idem */ }
      });
      return;
    }
  };
  findCommands(true);

  // react-native-gesture-handler : une fois actif, le pan annule les autres gestes (liste, tiroir, etc.)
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

  // t : { grant, move, end }. Sans gesture-handler, on retombe sur le PanResponder.
  const useGrab = (t, panResponder, slop = HIT_SLOP) => {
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

  // langue de Discord, puis celle du systeme (comme les autres plugins)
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
    const grab = useGrab(api.touch, api.pan, s.guild ? GUILD_SLOP : HIT_SLOP);

    const list = orig.jsx.call(R, sv.type, Object.assign({}, props, api.handlers, {
      ref: setRef,
      scrollEventThrottle: 16,
      showsVerticalScrollIndicator: false,
    }, drag ? { scrollEnabled: false } : null), "zeno-list");

    const showBar = Boolean(box && alive);
    const bounds = showBar ? api.getBounds() : { top: 0, height: 0 };
    const guild = s.guild;
    const guildLeft = guild && CFG.guildSide === "left";
    const w = guild ? 14 : 44;
    const bar = h(RN.View, {
      key: "zeno-bar",
      collapsable: false,
      pointerEvents: "box-none",
      style: guildLeft
        ? { position: "absolute", left: 2, top: bounds.top, width: w, height: bounds.height, zIndex: 40, elevation: 40 }
        : { position: "absolute", right: 0, top: bounds.top, width: w, height: bounds.height, zIndex: guild ? 40 : 30, elevation: guild ? 40 : 30 },
    }, grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
      collapsable: false,
      hitSlop: guild ? GUILD_SLOP : HIT_SLOP,
      style: {
        height: th, width: w,
        alignItems: guildLeft ? "flex-start" : "flex-end",
        justifyContent: "center",
        transform: [{ translateY: top }],
      },
    }), barView(fade, grow, th, guildLeft, guild))));

    // toujours monte (meme vue, memes cles) : evite d'inserer un voisin apres coup dans le parent de la liste
    const idle = h(RN.View, { key: "zeno-bar", collapsable: false, pointerEvents: "none", style: { position: "absolute", width: 0, height: 0 } });
    return h(React.Fragment, null, list, h(SafeBoundary, { key: "zeno-bar-safe" }, showBar ? bar : idle));
  }

  // ---------- liste des membres ----------
  // lit les hauteurs de ligne / d'en-tete de Discord (elles suivent la taille de police)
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

  // position de la barre -> (section, membre), d'apres un modele de la liste mis a l'echelle du contenu mesure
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
            // Discord charge les membres d'apres les evenements de scroll, que la liste n'emet pas via sa ref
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
        // la liste n'annonce pas ces defilements : on garde la barre ou on l'a laissee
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
        hitSlop: HIT_SLOP,
        style: { position: "absolute", right: 0, top: CFG.memberTop, height: th, width: 46, alignItems: "flex-end", justifyContent: "center", transform: [{ translateY: top }] },
      }), barView(fade, grow, th, false))),
      bubble ? h(RN.Animated.View, {
        pointerEvents: "none",
        style: { position: "absolute", right: 56, top: CFG.memberTop, height: 30, justifyContent: "center", transform: [{ translateY: top.interpolate({ inputRange: [0, range], outputRange: [Math.round(th / 2 - 15), Math.round(th / 2 - 15) + range], extrapolate: "clamp" }) }], paddingHorizontal: 12, borderRadius: 15, elevation: 4, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, backgroundColor: color(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_SURFACE_HIGH", "BACKGROUND_FLOATING"], "#2B2D31") },
      }, h(RN.Text, { style: { fontSize: 12, fontWeight: "600", color: color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5") } }, bubble)) : null);
    return h(React.Fragment, null, list, reader, h(SafeBoundary, { key: "zeno-members-safe" }, bar));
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
      span: 0, dspan: 0, dateId: null, dateText: "", locale: "", atBottom: true, awake: false, wt: null, thNow: 0, Hfull: 300,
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
        const days = new Set(l.map((x) => new Date(Number(x.timestamp)).toDateString())).size;
        return Math.max(1, l.length + days + (more ? 0 : 1));
      };

      // plage reelle de la ligne du haut : la liste ne peut pas defiler plus loin que (total - lignes visibles),
      // sinon la barre bouge sans que le chat suive (zone morte en bas)
      const reach = () => Math.max(0, total() - 1 - (s.dspan || s.span || 0));
      // des que la barre quitte le bas, au moins une ligne de decalage (sinon l'arrondi laisse une zone morte)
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
        traceLog.push([Number(s.ratio.toFixed(3)), Math.round(wanted), row, rows, s.span || 0, s.inverted ? 1 : 0, forceExtreme || ""].join(","));
        if (traceLog.length > 40) traceLog.shift();

        const message = l[idx];
        const span = s.span || 0;
        const topRow = Math.min(row, Math.max(0, rows - 1 - span));
        const frontRow = Math.max(0, Math.min(rows - 1, topRow + Math.round(s.ratio * span)));
        // lignes reelles du chat : en-tete (si debut du salon), separateur de jour, messages
        const table = [];
        if (!(msgs() && msgs().hasMoreBefore)) table.push(0);
        let day = null;
        l.forEach((x, i) => {
          const d = new Date(Number(x.timestamp)).toDateString();
          if (d !== day) { day = d; table.push(i); }
          table.push(i);
        });
        const k = Math.round(frontRow * (table.length - 1) / Math.max(1, rows - 1));
        const frontIdx = table[Math.max(0, Math.min(table.length - 1, k))];
        const frontMsg = l[frontIdx];
        if (frontMsg && s.drag) {
          const d = new Date(Number(frontMsg.timestamp));
          const loc = s.locale || getLocale();
          const nextDate = d.toLocaleDateString(loc, { day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
          if (s.dateText !== nextDate) { s.dateText = nextDate; refresh(); }
        }
        if (row === s.row && s.id === message.id && forceExtreme == null) return;
        quietUntil = Date.now() + 1800;
        findCommands();

        if (commands && chatRef) {
          pending = null;
          if (forceExtreme === "bottom" && typeof commands.scrollToBottom === "function") {
            cancelScroll();
            lastRow = s.inverted ? 0 : Math.max(0, rows - 1);
            lastSmoothAt = Date.now();
            lastSmoothDist = 1;
            s.atBottom = true;
            mine = true;
            try { commands.scrollToBottom(chatRef, CFG.animated); } finally { mine = false; }
          } else {
            s.atBottom = false;
            const target = s.inverted ? Math.max(0, rows - 1 - row) : row;
            send(target, forceExtreme === "top" ? "extreme" : !s.drag);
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
        s.id = message.id;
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
          const span = Math.max(1, Math.round(rows / 16));
          const next = dir < 0 ? Math.max(0, cur - span) : Math.min(rows - 1, cur + span);
          if (next === cur) {
            const m = msgs();
            const more = m && (dir < 0 ? m.hasMoreBefore : m.hasMoreAfter);
            if (!more || s.fetching) return;
          }
          go(next, next === 0 ? "top" : next === rows - 1 ? "bottom" : null);
        };
        stepOnce();
        s.timer = setInterval(stepOnce, 35);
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
        lastSmoothDist = 0;
        cancelSettle();
        pending = null;
        s.cid = Stores.SelectedChannelStore.getChannelId();
        const l = list();
        const curRow = (s.first != null) ? s.first : rowAt(s.ratio);
        s.row = curRow;
        lastRow = s.inverted ? Math.max(0, total() - 1 - curRow) : curRow;
        s.atBottom = s.atBottom || s.ratio >= 0.999;
        s.oldest = (l[0] && l[0].id) ? l[0].id : null;
        s.id = null;
        s.dateId = null;
        s.dateText = "";
        s.locale = getLocale();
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
          if (!s.atBottom && s.row !== total() - 1) go(total() - 1, "bottom");
        } else {
          go(rowAt(s.ratio));
        }
      };
      const release = () => {
        const l = list();
        const edgeDir = s.edge;
        stopAuto();
        s.drag = false;
        s.id = null;
        s.dateText = "";
        if (l.length > 0) {
          s.last = 0;
          if (edgeDir < 0 || s.ratio <= 0) { thumb(0); go(0, "top"); }
          else if (edgeDir > 0 || s.ratio >= 1) { thumb(1); if (!s.atBottom) go(total() - 1, "bottom"); }
          else if (l.length > 1) { s.row = null; go(rowAt(s.ratio)); }
        }
        s.dspan = 0;
        settle();
        setDrag(false);
        animate(CFG.chatIdleOpacity);
      };
      const terminate = () => {
        stopAuto();
        s.drag = false;
        s.id = null;
        s.dateText = "";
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
        onPanResponderMove: (_, g) => move(g.dy),
        onPanResponderRelease: release,
        onPanResponderTerminate: terminate,
      });

      // gesture-handler signale aussi les annulations par end : release gere les deux
      const wake = () => {
        if (!s.awake) { s.awake = true; animate(1); }
        clearTimeout(s.wt);
        s.wt = setTimeout(() => {
          if (!s.drag) { s.awake = false; animate(CFG.chatIdleOpacity); }
        }, CFG.fadeDelay);
      };
      return { list, thumb, total, stopAuto, wake, pan, touch: { grant, move, end: release } };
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
          // l'index 0 est en bas => liste inversee. Sur un salon court (<= 10 messages), on le voit a la
          // visibilite des extremites : le bas est entier, le haut est coupe
          const lowPct = first === 0 ? pf : pl;
          const highPct = first === 0 ? pl : pf;
          if (l.length > 10 || (first !== last && lowPct >= 0.98 && highPct < 0.98)) { s.inverted = true; nativeInverted = true; }
        }

        let rows;
        if (s.rows && s.rowsFor > 0) rows = s.rows + (l.length - s.rowsFor);
        else {
          const days = new Set(l.map((m) => new Date(Number(m.timestamp)).toDateString())).size;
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

        s.atBottom = Boolean(e.isAtBottom);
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
        cancelScroll();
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
      lastSmoothDist = 0;
      pending = null;
      Object.assign(s, { cid, id: null, row: null, first: null, oldest: null, rows: 0, rowsFor: 0, inverted: nativeInverted, fetching: false, span: 0, dateId: null, dateText: "", atBottom: true });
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
    React.useEffect(() => { measure(); });
    React.useEffect(() => {
      const subs = ["keyboardDidShow", "keyboardDidHide"].map((n) =>
        (RN.Keyboard && typeof RN.Keyboard.addListener === "function")
          ? RN.Keyboard.addListener(n, () => setTimeout(measure, 100))
          : null);
      return () => subs.forEach((x) => { if (x && typeof x.remove === "function") x.remove(); });
    }, []);

    const sbH = (RN.StatusBar && RN.StatusBar.currentHeight != null) ? RN.StatusBar.currentHeight : 40;
    const topY = sbH + 64;
    const winH = RN.Dimensions.get("window").height;
    const baseBottom = bottom ? (bottom - 52) : (winH - 150);
    const H = Math.max(140, Math.round(baseBottom - 12 - topY));
    const th = fitThumb(((s.span || 0) + 1) / Math.max(1, fn.total()), H);
    s.Hfull = H;
    s.thNow = th;
    s.H = Math.max(40, H - th);

    if (!alive) return null;
    // ancre toujours montee : monter/demonter la barre selon le salon deplace les vues voisines (crash Fabric)
    if (!canScroll) return h(RN.View, { ref: anchor, collapsable: false, pointerEvents: "none", style: { height: 0, zIndex: 20 } });

    const date = drag ? s.dateText : "";
    const translate = [{ translateY: pos.interpolate({ inputRange: [0, 1], outputRange: [0, H - th] }) }];

    return h(RN.View, { ref: anchor, collapsable: false, onLayout: measure, pointerEvents: "box-none", style: { height: 0, zIndex: 20, overflow: "visible" } },
      h(RN.View, { pointerEvents: "box-none", style: { position: "absolute", right: 0, bottom: CFG.chatBottom, height: H, width: 220 } },
        grab.wrap(h(RN.Animated.View, Object.assign({}, grab.handlers, {
          collapsable: false,
          hitSlop: HIT_SLOP,
          style: { position: "absolute", right: 0, top: 0, height: th, width: 46, alignItems: "flex-end", justifyContent: "center", transform: translate },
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

function Settings({ api }) {
  const h = valenced.react.React.createElement;
  const { ScrollView } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;
  api.jsonStorage.use();
  const enabled = Boolean(api.jsonStorage.cache?.smoothScroll);

  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(TableRowGroup, { title: "Chat" },
      h(TableSwitchRow, {
        label: "Smooth scroll",
        subLabel: "Glide on slow drags. Turn off for the fastest, instant scrolling.",
        value: enabled,
        onValueChange: (value) => api.jsonStorage.set({ smoothScroll: value }),
      })));
}

exports.default = plugin({
  jsonStorage: { load: true, default: { smoothScroll: false } },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage, plugin: self }) {
    if (self.startedLate) self.requireReload(); // restart needed when enabled
    cleanup(() => { try { self.requireReload(); } catch (e) {} }); // restart needed when disabled
    const apply = () => { CFG.animated = Boolean(jsonStorage.cache?.smoothScroll); };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(apply).catch(() => {});
    startPlugin();
    cleanup(onUnload);
  },
});

return exports;
})({});
