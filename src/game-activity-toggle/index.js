(function (exports) {
const ICON_ON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAB/klEQVR42u3c262EIBCAYQuxEQuhEBuhEAqhEQvh+GBO3KwXhBlW4J9knjbZXT/RGRQdQggDmZ4gAAgggACSAAIIIIAkgAB2B2jWdGv6UF/47b+b0oDjmja0F3bbNlXAObQfswbguA33XsLFjsZYvCX0F0sMYgxgj3h7xCxAFwiXCmiw+w+TArjgdn8o99yuiLQ3Z4Aer8OZSxTgiNVpjDGAksXjbIRrnKOm3fdPSudwEwNoKwNcChZCGwPoKgOcLn5n0u4JtfdaCcC7yYDqaP/VxtUKGFoELHkI3wKaCgFLFpGvSiwBKH2f4c1tzC2grRSwZNgrQAfgs1ZGYg7cG6C/AgwAPtvmXgCli8whoNHcUz8cZRptjukJUKPRPgS0jQJqnDLsEaAD8Hkro30Zv9VD2B8BhkYBtebK3QBqzZU/ALmJnliJARQC5Eb685j3gCwiSmxlABQCJBIrMYACgBMO6bMcWpjMVoYWJrOVoQJnVmIABQBLTeYfP0aVkcWebRkaxCuKODSKVwxRc0H5r/FKIHqtIvIWPG1Ep9FIvw1PE9FIr6N7K54G4hKEr0i/HU8a8eOKdO65sBY8KcTD+8KpiL4yvD2iz8ELJ4vMn1xcsBXC5azK/Xrg8GrvzCcj0m2fjQ3gZW8vL8/hzUUAAgggCSCAAAJIAggggL3lH39/jQaYUmXYAAAAAElFTkSuQmCC";
const ICON_OFF = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAACq0lEQVR42u3c0ZGEIAwAUAuhEQqhEBuxEAuhEQrJOTfuzrrgGiBANGGGX0/fBROD6wQAk87yqQgKqICcp9nmss11m7MC5k23zQDHsSogHu9szApYjhdFoYLl4cF+T1TAQrywJxYFLMSzmkTK8ZyWMWV4kIo8KkC3ZyUPvEZ0r2qBVwr4qs65DgyepcArAZyB96CKvIDBywE0+1KVgucomwkm8UwoPvJyAKXgQS4eBlDSsjVA3A90umwPt7FswKCRd+gLZgHOQvBcxnGyOtJel210HI8FNDfHw9x6bOE/wWAAKZPH2QlyLlV+HcdhABdmgCOX7c9u9BngyghwVMJA7YecAQYmgD27Ki7jnC4BgQEgp2X785o4AlJFHmXiQQO6wYC9nzBKhqMGHP26RU+8S8CFMeDoyEuWMhQljCS8qJSheAaWhBc9E1NkYEl40TVzBqTu59mvMihQA7boQGd3eHs2QysQ3WjAnsvWEjwKogAXBoAt7nlXf7OqlGm9A8chYbQAXFOAfiBgy2zbYgn7FCAMAmxdqrRIItADMDCq86jLmAjQNcCj2AAaUSRnZeIWJ8G9n9cEcO4ceXfHg91soixhMO1z+xC8dylDBSgp8pKArSPvaXjvTFwLKDHyIkCreMXDlp6clFLlspQpKWE08j5KmZIMjClVggC8/0ycA6iRdwLIrUim+lhEl3e8J2aRdzvEiSDysF0VC31fA+mCeNWJpno/zwzA64Hoz5LIsN+e3QxxTUFQJQxggtcS0X3vDdw1YYxADN8d6bsnjN6Ih4709PDIo0ZM7gtLwftE9DV4WMAn4pW+0hL94FA63mc0zicl3evbgclrVLxGX7BUvApAxasANEDTDBULuCheHeCqeHWAs+LVJ5FV8erLmFdRuSiefslcARXwwfMPn0R3uou96BMAAAAASUVORK5CYII=";

const MIN_SPACING = 0;
const MAX_SPACING = 24;
const NATIVE_GAP = 12;
const BTN_SIZE = 32;
const HOLD_MS = 180;

const DEFAULT_CFG = {
  anchor: "__start__",
  side: "before",
  index: 0,
  spacing: NATIVE_GAP,
};

let alive = false;
let un = [];
let placeCfg = Object.assign({}, DEFAULT_CFG);
let detectedButtons = [];
let detectedStructSig = "";
const uiListeners = new Set();

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const safe = (fn, d) => { try { return fn(); } catch (e) { return d; } };
const emitUi = () => { uiListeners.forEach((fn) => safe(fn)); };

const normalizeCfg = (raw) => {
  const r = raw && typeof raw === "object" ? raw : {};
  let spacing = NATIVE_GAP;
  if (typeof r.spacing === "number" && Number.isFinite(r.spacing)) {
    spacing = clamp(Math.round(r.spacing), MIN_SPACING, MAX_SPACING);
  } else if (r.nativeSpacing === false) {
    spacing = 16;
  }
  return {
    anchor: typeof r.anchor === "string" ? r.anchor : "__start__",
    side: r.side === "after" ? "after" : "before",
    index: (typeof r.index === "number" && Number.isFinite(r.index)) ? Math.max(0, Math.round(r.index)) : 0,
    spacing,
  };
};

const nameOf = (t) => {
  if (!t) return null;
  if (typeof t === "string") return t;
  return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null;
};

const isShowingGame = () => safe(() => {
  return valenced.discord.flux.Stores.UserSettingsProtoStore?.settings?.status?.showCurrentGame?.value !== false;
}, true);

const getColor = (names, fb) => safe(() => {
  const T = valenced.discord.common.tokens.Tokens.default;
  const th = valenced.discord.flux.Stores.ThemeStore.theme;
  for (let i = 0; i < names.length; i++) {
    if (T.colors[names[i]]) return T.internal.resolveSemanticColor(th, T.colors[names[i]]);
  }
  return fb;
}, fb);

const getInsertIndex = (ids, cfg) => {
  const n = ids.length;
  if (n === 0) return 0;
  const anchor = cfg?.anchor ?? "__start__";
  const side = cfg?.side === "after" ? "after" : "before";
  if (anchor === "__start__") return 0;
  if (anchor === "__end__") return n;
  const idx = ids.indexOf(anchor);
  if (idx >= 0) return clamp(idx + (side === "after" ? 1 : 0), 0, n);
  if (typeof cfg?.index === "number" && Number.isFinite(cfg.index)) {
    return clamp(Math.round(cfg.index), 0, n);
  }
  return 0;
};

const slotToConfig = (ids, k) => {
  const n = ids.length;
  if (k <= 0) return { anchor: "__start__", side: "before", index: 0 };
  if (k >= n) return { anchor: "__end__", side: "after", index: n };
  return { anchor: ids[k - 1], side: "after", index: k };
};

const describeSlot = (list, k) => {
  if (!list.length) return "Leftmost";
  if (k <= 0) return "Before " + list[0].label;
  if (k >= list.length) return "After " + list[list.length - 1].label;
  return "Between " + list[k - 1].label + " and " + list[k].label;
};

const computeLayout = (n, k, spacing) => {
  const xs = new Array(n + 1);
  xs[n] = -BTN_SIZE;
  for (let i = n - 1; i >= 0; i--) {
    const g = (i === k || i + 1 === k) ? spacing : NATIVE_GAP;
    xs[i] = xs[i + 1] - g - BTN_SIZE;
  }
  return xs;
};

const arrIdx = (bi, k) => (bi < k ? bi : bi + 1);

const getSafeComponent = () => {
  const React = valenced.react.React;
  class Safe extends React.Component {
    constructor(p) { super(p); this.state = { bad: false }; }
    static getDerivedStateFromError() { return { bad: true }; }
    render() { return this.state.bad ? (this.props.fallback ?? null) : this.props.children; }
  }
  return Safe;
};

let SharedSafe = null;
const SafeBox = (props) => {
  if (!SharedSafe) SharedSafe = getSafeComponent();
  return valenced.react.React.createElement(SharedSafe, props);
};

function ControllerIcon({ on, tint, red, size, svgMod }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const px = size || 20;
  if (svgMod?.Svg && svgMod?.Path) {
    const { Svg, Path, Mask, Rect } = svgMod;
    const GAME = "M3.06 20.4q-1.53 0-2.37-1.065T.06 16.74l1.26-9q.27-1.8 1.605-2.97T6.06 3.6h11.88q1.8 0 3.135 1.17t1.605 2.97l1.26 9q.21 1.53-.63 2.595T20.94 20.4q-.63 0-1.17-.225T18.78 19.5l-2.7-2.7H7.92l-2.7 2.7q-.45.45-.99.675t-1.17.225Zm14.94-7.2q.51 0 .855-.345T19.2 12q0-.51-.345-.855T18 10.8q-.51 0-.855.345T16.8 12q0 .51.345.855T18 13.2Zm-2.4-3.6q.51 0 .855-.345T16.8 8.4q0-.51-.345-.855T15.6 7.2q-.51 0-.855.345T14.4 8.4q0 .51.345.855T15.6 9.6ZM6.9 13.2h1.8v-2.1h2.1v-1.8h-2.1v-2.1h-1.8v2.1h-2.1v1.8h2.1v2.1Z";
    const RED_LINE = "M22.7 2.7a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4Z";
    const MASK_BLACK = "M23.27 4.73 19.27 .73 -.27 20.27 3.73 24.27Z";
    return h(Svg, { width: px, height: px, viewBox: "0 0 24 24" },
      h(Path, { d: GAME, fill: on ? tint : red, mask: !on && Mask ? "url(#gameActivityMask)" : undefined }),
      on ? null : [
        h(Path, { key: "l", d: RED_LINE, fill: red }),
        Mask ? h(Mask, { key: "m", id: "gameActivityMask" },
          h(Rect, { fill: "white", x: 0, y: 0, width: 24, height: 24 }),
          h(Path, { fill: "black", d: MASK_BLACK })) : null,
      ]);
  }
  return h(RN.Image, {
    source: { uri: on ? ICON_ON : ICON_OFF },
    resizeMode: "contain",
    style: { width: px, height: px, tintColor: on ? tint : red },
  });
}

function startPlugin() {
  const v = valenced, f = v.modules.finders, React = v.react.React, RN = v.react.ReactNative, R = v.react.ReactJSXRuntime;
  const Fragment = React.Fragment;
  const Stores = v.discord.flux.Stores, h = React.createElement;
  const toast = (text, variant) => safe(() => v.discord.actions.ToastActionCreators.open("gat", { text, variant: variant || "default", duration: 2200 }));

  const CFG = { target: "YouBarNotificationsButton", size: BTN_SIZE, last: null };
  SharedSafe = getSafeComponent();

  let M = null;
  const resolveMod = (m) => {
    if (!M && typeof m?.PreloadedUserSettingsActionCreators?.updateAsync === "function") M = m;
  };
  const getMod = () => {
    if (M) return M;
    safe(() => {
      for (const pair of f.lookupModules(f.filters.withProps("PreloadedUserSettingsActionCreators"))) {
        resolveMod(pair[0]);
        if (M) break;
      }
    });
    return M;
  };

  let SVG = null;
  const resolveSvg = (m) => {
    if (SVG?.Svg) return;
    const cand = m?.Svg ? m : m?.default;
    if (cand?.Svg && cand?.Path) SVG = cand;
  };
  const getSvg = () => {
    if (SVG?.Svg) return SVG;
    safe(() => {
      for (const pair of f.lookupModules(f.filters.withProps("Svg", "Path", "Mask", "Rect"))) {
        resolveSvg(pair[0]);
        if (SVG?.Svg) break;
      }
    });
    return SVG;
  };

  getMod();
  getSvg();
  const unMod = safe(() => f.getModules(f.filters.withProps("PreloadedUserSettingsActionCreators"), resolveMod, { max: 1 }));
  const unSvg = safe(() => f.getModules(f.filters.withProps("Svg", "Path", "Mask", "Rect"), resolveSvg, { max: 1 }));
  if (typeof unMod === "function") un.push(unMod);
  if (typeof unSvg === "function") un.push(unSvg);

  const upd = (next) => (s) => { if (s.showCurrentGame) s.showCurrentGame.value = next; else s.showCurrentGame = { value: next }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let goodPath = null;

  const setShowing = async (next) => {
    const mod = getMod();
    if (!mod) throw new Error("settings module not found");
    const delay = mod.UserSettingsDelay?.INFREQUENT_USER_ACTION ?? 0;
    const paths = [
      ["Preloaded.updateAsync", () => mod.PreloadedUserSettingsActionCreators.updateAsync("status", upd(next), delay)],
      ["Preloaded.updateAsync(0)", () => mod.PreloadedUserSettingsActionCreators.updateAsync("status", upd(next), 0)],
    ];
    if (typeof mod.UserSettingsProtoActionCreators?.updateAsync === "function") {
      paths.push(["Proto.updateAsync", () => mod.UserSettingsProtoActionCreators.updateAsync("status", upd(next), 0)]);
    }
    if (typeof mod.UserSettingsActionCreatorsByType?.status?.updateAsync === "function") {
      paths.push(["ByType.status.updateAsync", () => mod.UserSettingsActionCreatorsByType.status.updateAsync("status", upd(next), 0)]);
    }
    const ordered = goodPath ? paths.filter((p) => p[0] === goodPath).concat(paths) : paths;
    for (const [label, run] of ordered) {
      try { await run(); } catch (e) { CFG.last = label + " -> " + String(e).slice(0, 120); continue; }
      await wait(500);
      if (isShowingGame() === next) { goodPath = label; CFG.last = "OK " + label; return; }
      CFG.last = label + " -> no effect";
    }
    throw new Error(CFG.last || "no working path found");
  };

  const toggle = async () => {
    const next = !isShowingGame();
    try { await setShowing(next); }
    catch (e) { toast("Game Activity: " + (e?.message || "error"), "error"); }
  };

  const flattenElements = (node, out) => {
    if (node == null || typeof node === "boolean") return out;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) flattenElements(node[i], out);
      return out;
    }
    if (typeof node === "object" && node.type === Fragment && node.props?.children != null) {
      return flattenElements(node.props.children, out);
    }
    if (typeof node === "object" && node.$$typeof) out.push(node);
    return out;
  };

  const extractMeta = (items) => {
    const used = Object.create(null);
    return items.map((el, i) => {
      const inner = el?.props?.children;
      const innerEl = (inner && typeof inner === "object" && inner.$$typeof) ? inner : null;
      const ip = innerEl?.props || el?.props || {};
      const rawKey = el?.key != null && String(el.key) !== "" ? String(el.key) : null;
      const label = (typeof ip.accessibilityLabel === "string" && ip.accessibilityLabel.trim())
        ? ip.accessibilityLabel.trim()
        : (nameOf(innerEl?.type) || nameOf(el?.type) || ("Button " + (i + 1)));
      let baseId = rawKey;
      if (!baseId) {
        if (Array.isArray(ip.accessibilityActions) && ip.accessibilityActions.length > 0) baseId = "youbar-notifications";
        else if (/notif/i.test(label)) baseId = "youbar-notifications";
        else if (/setting|param/i.test(label)) baseId = "youbar-showSettingsButton";
        else baseId = "label:" + label;
      }
      const count = (used[baseId] || 0) + 1;
      used[baseId] = count;
      const id = count === 1 ? baseId : (baseId + "#" + count);
      return {
        id,
        label,
        icon: ip.icon,
        iconComp: innerEl?.type || null,
        variant: ip.variant || "tertiary",
        size: ip.size || "sm",
      };
    });
  };

  const recordDetected = (meta) => {
    detectedButtons = meta;
    const structSig = meta.map((m) => m.id + ":" + m.label).join("|");
    if (structSig !== detectedStructSig) {
      detectedStructSig = structSig;
      setTimeout(emitUi, 0);
    }
  };

  function Btn({ pos, total }) {
    const [, rerender] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => {
      const s = Stores.UserSettingsProtoStore;
      s.addChangeListener(rerender);
      return () => s.removeChangeListener(rerender);
    }, []);
    const on = isShowingGame();
    const S = CFG.size;
    const delta = placeCfg.spacing - NATIVE_GAP;
    const hasLeft = pos > 0;
    const hasRight = pos < total;
    const tint = getColor(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_NORMAL"], "#fff");
    const red = getColor(["STATUS_DANGER", "TEXT_DANGER"], "#f23f43");
    return h(RN.Pressable, {
      onPress: toggle,
      hitSlop: 8,
      accessibilityRole: "switch",
      accessibilityLabel: on ? "Disable Game Activity" : "Enable Game Activity",
      accessibilityState: { checked: !on },
      style: ({ pressed }) => ({
        minWidth: 0, width: S, height: S, borderRadius: S / 2,
        alignItems: "center", justifyContent: "center",
        marginLeft: hasLeft ? delta : 0,
        marginRight: hasRight ? delta : 0,
        marginTop: 0,
        backgroundColor: "transparent",
        borderWidth: 0,
        opacity: pressed ? 0.6 : 1,
      }),
    }, h(ControllerIcon, { on, tint, red, size: 20, svgMod: getSvg() }));
  }

  // Composant séparé (sa propre fiber) : abonnement aux changements de config + injection du bouton.
  function GatLayout({ res }) {
    const [, rerender] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => {
      uiListeners.add(rerender);
      return () => { uiListeners.delete(rerender); };
    }, []);
    if (!alive || !res) return res === undefined ? null : res;
    return safe(() => {
      const items = flattenElements(res, []);
      if (!items.length) return res;
      const meta = extractMeta(items);
      recordDetected(meta);
      const ids = meta.map((m) => m.id);
      const pos = getInsertIndex(ids, placeCfg);
      const out = [];
      for (let i = 0; i < items.length; i++) {
        if (i === pos) {
          out.push(h(SafeBox, { key: "gat-safe" }, h(Btn, { key: "gat", pos, total: items.length })));
        }
        const el = items[i];
        const k = (el.key != null && String(el.key) !== "") ? el.key : ("gat-yb-" + meta[i].id);
        out.push(React.cloneElement(el, { key: k }));
      }
      if (pos >= items.length) {
        out.push(h(SafeBox, { key: "gat-safe" }, h(Btn, { key: "gat", pos, total: items.length })));
      }
      return h(Fragment, null, out);
    }, res);
  }

  const wrappedCache = new WeakMap();
  const wrappedSet = new WeakSet();

  const wrapYBNB = (origType) => {
    if (wrappedCache.has(origType)) return wrappedCache.get(origType);
    const makeFn = (fn) => function GatYouBarHost() {
      // IMPORTANT: ce wrapper n'a AUCUN hook à lui. Ses hooks sont exactement ceux du composant d'origine,
      // donc passer du composant wrappé au composant natif (ou l'inverse) sur la même fiber React ne
      // décale jamais la liste des hooks. Toute la logique à hooks est dans GatLayout (fiber séparée).
      const res = fn.apply(this, arguments);
      if (!alive || !res) return res;
      return h(SafeBox, { fallback: res }, h(GatLayout, { res }));
    };

    let spy = origType;
    if (typeof origType === "function" && !(origType.prototype && origType.prototype.isReactComponent)) {
      spy = makeFn(origType);
    } else if (origType && typeof origType === "object") {
      if (typeof origType.render === "function") {
        spy = Object.assign({}, origType, { render: makeFn(origType.render) });
      } else if (typeof origType.type === "function") {
        spy = Object.assign({}, origType, { type: makeFn(origType.type) });
      } else if (origType.type && typeof origType.type.render === "function") {
        spy = Object.assign({}, origType, { type: Object.assign({}, origType.type, { render: makeFn(origType.type.render) }) });
      }
    }
    if (spy !== origType) wrappedSet.add(spy);
    wrappedCache.set(origType, spy);
    return spy;
  };

  alive = true;
  const hook = (args, orig) => {
    if (!alive) return Reflect.apply(orig, R, args);
    const t = args[0];
    if (t && (typeof t === "function" || typeof t === "object") && !wrappedSet.has(t) && nameOf(t) === CFG.target) {
      const spy = wrapYBNB(t);
      if (spy !== t) {
        const next = args.slice();
        next[0] = spy;
        return Reflect.apply(orig, R, next);
      }
      const el = Reflect.apply(orig, R, args);
      const btn = orig.call(R, SafeBox, { children: orig.call(R, Btn, { pos: placeCfg.anchor === "__end__" ? 1 : 0, total: 1 }, "gat") }, "gat-safe");
      return orig.call(R, Fragment, { children: placeCfg.anchor === "__end__" ? [el, btn] : [btn, el] }, args[2]);
    }
    return Reflect.apply(orig, R, args);
  };
  un.push(v.patcher.instead(R, "jsx", hook), v.patcher.instead(R, "jsxs", hook));
}

function onUnload() {
  alive = false;
  emitUi();
  un.forEach((u) => { try { u(); } catch (e) {} });
  un = [];
  uiListeners.clear();
}

function FallbackGlyph({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const key = ((item?.id || "") + " " + (item?.label || "")).toLowerCase();
  let glyph = "\u2022";
  if (/setting|param/.test(key)) glyph = "\u2699";
  else if (/notif|bell/.test(key)) glyph = "\uD83D\uDD14";
  else if (/shop|boutique|store/.test(key)) glyph = "\uD83D\uDED2";
  else if (/quest|qu/.test(key)) glyph = "\uD83C\uDFAF";
  return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
    h(RN.Text, { style: { color: tint, fontSize: 16 } }, glyph));
}

function PreviewNativeBtn({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  if (item.iconComp && item.icon !== undefined) {
    return h(RN.View, { pointerEvents: "none", style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
      h(SafeBox, { fallback: h(FallbackGlyph, { item, tint }) },
        h(item.iconComp, {
          icon: item.icon,
          variant: item.variant || "tertiary",
          size: item.size || "sm",
          accessibilityLabel: item.label,
          onPress: () => {},
        })));
  }
  if (typeof item.icon === "number") {
    return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
      h(RN.Image, { source: item.icon, resizeMode: "contain", style: { width: 20, height: 20, tintColor: tint } }));
  }
  return h(FallbackGlyph, { item, tint });
}

function SpacingSlider({ value, min, max, nativeVal, onChange, onCommit, onDragChange, brand, trackBg, thumbBg, textPrimary, textMuted }) {
  const React = valenced.react.React;
  const RN = valenced.react.ReactNative;
  const h = React.createElement;
  const { View, Text, Pressable, PanResponder } = RN;

  const [dragging, setDragging] = React.useState(false);
  const trackWRef = React.useRef(260);
  const stateRef = React.useRef({ startX: 0, lastVal: value });
  const latestRef = React.useRef({ value, min, max, onChange, onCommit, onDragChange });
  latestRef.current = { value, min, max, onChange, onCommit, onDragChange };

  const xToVal = (x) => {
    const cur = latestRef.current;
    const w = Math.max(1, trackWRef.current);
    const ratio = clamp(x / w, 0, 1);
    return Math.round(cur.min + ratio * (cur.max - cur.min));
  };

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const cur = latestRef.current;
      const w = Math.max(1, trackWRef.current);
      const lx = clamp(e?.nativeEvent?.locationX ?? 0, 0, w);
      const next = xToVal(lx);
      stateRef.current = { startX: lx, lastVal: next };
      setDragging(true);
      cur.onDragChange(true);
      cur.onChange(next);
    },
    onPanResponderMove: (_, g) => {
      const cur = latestRef.current;
      const w = Math.max(1, trackWRef.current);
      const x = clamp(stateRef.current.startX + g.dx, 0, w);
      const next = xToVal(x);
      if (next !== stateRef.current.lastVal) {
        stateRef.current.lastVal = next;
        cur.onChange(next);
      }
    },
    onPanResponderRelease: () => {
      const cur = latestRef.current;
      setDragging(false);
      cur.onDragChange(false);
      cur.onCommit(stateRef.current.lastVal);
    },
    onPanResponderTerminate: () => {
      const cur = latestRef.current;
      setDragging(false);
      cur.onDragChange(false);
      cur.onCommit(stateRef.current.lastVal);
    },
  }), []);

  const pct = clamp(((value - min) / Math.max(1, max - min)) * 100, 0, 100);
  const nativePct = clamp(((nativeVal - min) / Math.max(1, max - min)) * 100, 0, 100);
  const thumbSize = dragging ? 26 : 22;

  return h(View, { style: { gap: 4 } },
    h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
      h(Text, { style: { color: textPrimary, fontSize: 14, fontWeight: "600" } }, "Spacing"),
      h(Text, { style: { color: value === nativeVal ? textMuted : brand, fontSize: 13, fontWeight: "700" } },
        value === nativeVal ? (value + " px (native)") : (value + " px"))),

    h(View, Object.assign({
      collapsable: false,
      onLayout: (e) => {
        const w = e?.nativeEvent?.layout?.width;
        if (typeof w === "number" && w > 0) trackWRef.current = w;
      },
      style: { height: 40, justifyContent: "center" },
    }, pan.panHandlers),
      h(View, {
        pointerEvents: "none",
        style: { height: 6, borderRadius: 3, backgroundColor: trackBg, width: "100%", overflow: "hidden" },
      },
        h(View, { style: { height: 6, width: pct + "%", backgroundColor: brand, borderRadius: 3 } })),
      h(View, {
        pointerEvents: "none",
        style: {
          position: "absolute",
          left: nativePct + "%",
          marginLeft: -1,
          width: 2,
          height: 14,
          borderRadius: 1,
          backgroundColor: value >= nativeVal ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.3)",
        },
      }),
      h(View, {
        pointerEvents: "none",
        style: {
          position: "absolute",
          left: pct + "%",
          marginLeft: -(thumbSize / 2),
          width: thumbSize,
          height: thumbSize,
          borderRadius: thumbSize / 2,
          backgroundColor: thumbBg,
          borderWidth: 2,
          borderColor: brand,
          elevation: dragging ? 6 : 3,
          shadowColor: "#000",
          shadowOpacity: dragging ? 0.35 : 0.22,
          shadowRadius: dragging ? 5 : 3,
          shadowOffset: { width: 0, height: 2 },
        },
      })),

    h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
      h(Text, { style: { color: textMuted, fontSize: 11 } }, min + " px"),
      h(Pressable, {
        hitSlop: 8,
        onPress: () => { onChange(nativeVal); onCommit(nativeVal); },
      }, h(Text, { style: { color: value === nativeVal ? textMuted : brand, fontSize: 11, fontWeight: "600" } },
        nativeVal + " px \u00B7 native")),
      h(Text, { style: { color: textMuted, fontSize: 11 } }, max + " px")));
}

function Settings({ api }) {
  const React = valenced.react.React;
  const RN = valenced.react.ReactNative;
  const Stores = valenced.discord.flux.Stores;
  const h = React.createElement;
  const { ScrollView, View, Text, Image, Pressable, Animated, PanResponder } = RN;

  api.jsonStorage.use();
  const [, rerender] = React.useReducer((x) => x + 1, 0);
  const [sliderLock, setSliderLock] = React.useState(false);
  const [dragLock, setDragLock] = React.useState(false);
  const [dragSlot, setDragSlot] = React.useState(null);
  const [dragSpacing, setDragSpacing] = React.useState(null);

  React.useEffect(() => {
    uiListeners.add(rerender);
    const s = Stores.UserSettingsProtoStore;
    if (s && typeof s.addChangeListener === "function") s.addChangeListener(rerender);
    return () => {
      uiListeners.delete(rerender);
      if (s && typeof s.removeChangeListener === "function") s.removeChangeListener(rerender);
    };
  }, []);

  const cfg = normalizeCfg(api.jsonStorage.cache);
  const spacing = dragSpacing !== null ? dragSpacing : cfg.spacing;

  const updateCfg = (patch) => {
    const next = normalizeCfg(Object.assign({}, cfg, patch));
    placeCfg = next;
    api.jsonStorage.set(next);
    emitUi();
  };

  const hasDetected = detectedButtons.length > 0;
  const list = hasDetected
    ? detectedButtons
    : [
        { id: "youbar-showSettingsButton", label: "User Settings", placeholder: true },
        { id: "youbar-notifications", label: "Notification", placeholder: true },
      ];
  const n = list.length;
  const ids = list.map((b) => b.id);
  const pos = getInsertIndex(ids, cfg);
  const on = isShowingGame();

  const panX = React.useRef(new Animated.Value(0)).current;
  const scaleAnim = React.useRef(new Animated.Value(1)).current;
  const nativeAnimsRef = React.useRef([]);
  if (nativeAnimsRef.current.length !== n) {
    nativeAnimsRef.current = list.map(() => new Animated.Value(0));
  }

  const holdTimerRef = React.useRef(null);
  const dragBtnRef = React.useRef({
    active: false, startSlot: pos, hoverSlot: pos, originDx: 0, lastDx: 0,
    baseXs: [], minDx: 0, maxDx: 0, spacing,
  });

  React.useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);

  React.useLayoutEffect(() => {
    if (!dragBtnRef.current.active) {
      panX.stopAnimation();
      panX.setValue(0);
      nativeAnimsRef.current.forEach((a) => {
        a.stopAnimation();
        a.setValue(0);
      });
    }
  }, [pos, ids.join("|")]);

  const latestRef = React.useRef({ pos, spacing, ids, n, updateCfg });
  latestRef.current = { pos, spacing, ids, n, updateCfg };

  const dragPan = React.useMemo(() => {
    const clearHold = () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
    const finish = () => {
      clearHold();
      const st = dragBtnRef.current;
      if (!st.active) return;
      const cur = latestRef.current;
      st.active = false;
      setDragLock(false);
      setDragSlot(null);
      Animated.timing(scaleAnim, { toValue: 1, duration: 110, useNativeDriver: true }).start();
      if (st.hoverSlot !== st.startSlot) {
        panX.stopAnimation();
        panX.setValue(0);
        nativeAnimsRef.current.forEach((a) => {
          a.stopAnimation();
          a.setValue(0);
        });
        cur.updateCfg(slotToConfig(cur.ids, st.hoverSlot));
      } else {
        Animated.timing(panX, { toValue: 0, duration: 120, useNativeDriver: true }).start();
        nativeAnimsRef.current.forEach((a) => {
          Animated.timing(a, { toValue: 0, duration: 120, useNativeDriver: true }).start();
        });
      }
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => dragBtnRef.current.active,
      onPanResponderTerminationRequest: () => !dragBtnRef.current.active,
      onShouldBlockNativeResponder: () => dragBtnRef.current.active,
      onPanResponderGrant: () => {
        clearHold();
        dragBtnRef.current.active = false;
        dragBtnRef.current.lastDx = 0;
        holdTimerRef.current = setTimeout(() => {
          holdTimerRef.current = null;
          const cur = latestRef.current;
          const baseXs = computeLayout(cur.n, cur.pos, cur.spacing);
          const minDx = computeLayout(cur.n, 0, cur.spacing)[0] - baseXs[cur.pos];
          const maxDx = computeLayout(cur.n, cur.n, cur.spacing)[cur.n] - baseXs[cur.pos];
          dragBtnRef.current = {
            active: true,
            startSlot: cur.pos,
            hoverSlot: cur.pos,
            originDx: dragBtnRef.current.lastDx,
            lastDx: dragBtnRef.current.lastDx,
            baseXs,
            minDx,
            maxDx,
            spacing: cur.spacing,
          };
          setDragSlot(cur.pos);
          setDragLock(true);
          safe(() => RN.Vibration?.vibrate?.(18));
          Animated.timing(scaleAnim, { toValue: 1.18, duration: 110, useNativeDriver: true }).start();
        }, HOLD_MS);
      },
      onPanResponderMove: (_, g) => {
        const st = dragBtnRef.current;
        st.lastDx = g.dx;
        if (!st.active) {
          if (Math.abs(g.dy) > 10 || Math.abs(g.dx) > 14) clearHold();
          return;
        }
        const cur = latestRef.current;
        const dx = clamp(g.dx - st.originDx, st.minDx - 8, st.maxDx + 8);
        panX.setValue(dx);

        const liveCtrlX = st.baseXs[st.startSlot] + dx;
        let bestSlot = st.hoverSlot;
        let bestDist = Math.abs(liveCtrlX - computeLayout(cur.n, bestSlot, st.spacing)[bestSlot]);
        for (let k = 0; k <= cur.n; k++) {
          if (k === st.hoverSlot) continue;
          const d = Math.abs(liveCtrlX - computeLayout(cur.n, k, st.spacing)[k]);
          if (d + 2 < bestDist) {
            bestDist = d;
            bestSlot = k;
          }
        }
        if (bestSlot !== st.hoverSlot) {
          st.hoverSlot = bestSlot;
          setDragSlot(bestSlot);
          safe(() => RN.Vibration?.vibrate?.(8));
          const targetXs = computeLayout(cur.n, bestSlot, st.spacing);
          for (let bi = 0; bi < cur.n; bi++) {
            const anim = nativeAnimsRef.current[bi];
            if (!anim) continue;
            const off = targetXs[arrIdx(bi, bestSlot)] - st.baseXs[arrIdx(bi, st.startSlot)];
            Animated.timing(anim, { toValue: off, duration: 110, useNativeDriver: true }).start();
          }
        }
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  const cardBg = getColor(["CARD_PRIMARY_BG", "BACKGROUND_SECONDARY", "BACKGROUND_SURFACE_HIGH"], "#1E1F22");
  const pillBg = getColor(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_FLOATING", "BACKGROUND_TERTIARY"], "#2B2D31");
  const pillBorder = getColor(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.08)");
  const trackBg = getColor(["BACKGROUND_MODIFIER_ACCENT", "BORDER_STRONG"], "rgba(255,255,255,0.16)");
  const textPrimary = getColor(["TEXT_DEFAULT", "TEXT_NORMAL", "HEADER_PRIMARY"], "#F2F3F5");
  const textMuted = getColor(["TEXT_MUTED", "CHANNEL_ICON"], "#949BA4");
  const tint = getColor(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_NORMAL"], "#FFFFFF");
  const red = getColor(["STATUS_DANGER", "TEXT_DANGER"], "#F23F43");
  const brand = getColor(["BRAND_500", "BUTTON_FILLED_BRAND_BACKGROUND"], "#5865F2");

  const user = safe(() => Stores.UserStore?.getCurrentUser?.(), null);
  const displayName = user?.globalName || user?.username || "User";
  const avatarUri = safe(() => {
    if (user && typeof user.getAvatarURL === "function") {
      const u = user.getAvatarURL(undefined, 128, false);
      if (typeof u === "string" && /^https?:\/\//.test(u)) return u;
    }
    if (user?.id && user?.avatar) {
      return "https://cdn.discordapp.com/avatars/" + user.id + "/" + user.avatar + ".png?size=128";
    }
    return null;
  }, null);

  const status = safe(() => {
    return Stores.SelfPresenceStore?.getStatus?.() || Stores.PresenceStore?.getStatus?.(user?.id) || "online";
  }, "online");
  const statusMap = {
    online: ["#23A55A", "Online"],
    idle: ["#F0B232", "Idle"],
    dnd: ["#F23F43", "Do Not Disturb"],
    invisible: ["#80848E", "Invisible"],
    offline: ["#80848E", "Offline"],
  };
  const [statusColor, statusLabel] = statusMap[status] || statusMap.online;

  const isDraggingCtrl = dragSlot !== null;
  const delta = spacing - NATIVE_GAP;

  const ctrlEl = h(Animated.View, Object.assign({
    key: "p-gat",
    collapsable: false,
    accessibilityRole: "adjustable",
    accessibilityLabel: "Hold and drag to reorder Game Activity button",
    style: {
      width: BTN_SIZE, height: BTN_SIZE, borderRadius: BTN_SIZE / 2,
      alignItems: "center", justifyContent: "center",
      marginLeft: pos > 0 ? delta : 0,
      marginRight: pos < n ? delta : 0,
      borderWidth: 1.5,
      borderColor: brand,
      backgroundColor: isDraggingCtrl ? "rgba(88,101,242,0.34)" : "rgba(88,101,242,0.18)",
      zIndex: isDraggingCtrl ? 50 : 2,
      elevation: isDraggingCtrl ? 10 : 0,
      transform: [{ translateX: panX }, { scale: scaleAnim }],
    },
  }, dragPan.panHandlers),
    h(ControllerIcon, { on, tint, red, size: 20 }));

  const previewBtns = [];
  for (let i = 0; i < n; i++) {
    if (i === pos) previewBtns.push(ctrlEl);
    previewBtns.push(h(Animated.View, {
      key: "p-" + list[i].id,
      pointerEvents: "none",
      style: {
        zIndex: 1,
        transform: [{ translateX: nativeAnimsRef.current[i] }],
      },
    }, h(PreviewNativeBtn, { item: list[i], tint })));
  }
  if (pos >= n) previewBtns.push(ctrlEl);

  const isDefault = pos === 0 && cfg.spacing === NATIVE_GAP;
  const liveLabel = isDraggingCtrl ? describeSlot(list, dragSlot) : "Hold & drag the controller to reorder";

  return h(ScrollView, {
    scrollEnabled: !(sliderLock || dragLock),
    contentContainerStyle: { padding: 16, gap: 16 },
  },
    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 0.4, marginLeft: 4 } }, "YOUBAR POSITION"),
      h(View, {
        style: {
          backgroundColor: cardBg,
          borderRadius: 16,
          padding: 14,
          gap: 12,
          borderWidth: 1,
          borderColor: pillBorder,
        },
      },
        h(View, {
          style: {
            backgroundColor: pillBg,
            borderRadius: 32,
            height: 62,
            paddingLeft: 10,
            paddingRight: 14,
            flexDirection: "row",
            alignItems: "center",
            borderWidth: 1,
            borderColor: isDraggingCtrl ? brand : pillBorder,
            gap: 10,
          },
        },
          h(View, { style: { width: 42, height: 42, position: "relative" } },
            avatarUri
              ? h(Image, { source: { uri: avatarUri }, style: { width: 42, height: 42, borderRadius: 21 } })
              : h(View, {
                  style: { width: 42, height: 42, borderRadius: 21, backgroundColor: brand, alignItems: "center", justifyContent: "center" },
                }, h(Text, { style: { color: "#fff", fontSize: 18, fontWeight: "700" } }, String(displayName).charAt(0).toUpperCase())),
            h(View, {
              style: {
                position: "absolute", right: -1, bottom: -1,
                width: 14, height: 14, borderRadius: 7,
                backgroundColor: statusColor,
                borderWidth: 2.5, borderColor: pillBg,
              },
            })),
          h(View, { style: { flex: 1, minWidth: 0 } },
            h(Text, { numberOfLines: 1, style: { color: textPrimary, fontSize: 15, fontWeight: "700" } }, displayName + " \u2304"),
            h(Text, { numberOfLines: 1, style: { color: textMuted, fontSize: 12 } }, statusLabel)),
          h(View, { style: { flexDirection: "row", alignItems: "center", gap: NATIVE_GAP } }, previewBtns)),

        h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
          h(View, { style: { flex: 1, gap: 2 } },
            h(Text, { style: { color: isDraggingCtrl ? brand : textPrimary, fontSize: 13, fontWeight: "600" } }, liveLabel),
            h(Text, { style: { color: textMuted, fontSize: 11 } },
              hasDetected
                ? (n + " button" + (n > 1 ? "s" : "") + " detected: " + list.map((b) => b.label).join(", "))
                : "Default layout shown. Open the main tab once to detect your exact buttons.")),
          !isDefault ? h(Pressable, {
            onPress: () => { setDragSpacing(null); updateCfg(DEFAULT_CFG); },
            hitSlop: 8,
          }, h(Text, { style: { color: brand, fontSize: 12, fontWeight: "600", marginLeft: 10 } }, "Reset")) : null))),

    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 0.4, marginLeft: 4 } }, "SPACING"),
      h(View, {
        style: {
          backgroundColor: cardBg,
          borderRadius: 16,
          padding: 14,
          borderWidth: 1,
          borderColor: pillBorder,
        },
      }, h(SpacingSlider, {
        value: spacing,
        min: MIN_SPACING,
        max: MAX_SPACING,
        nativeVal: NATIVE_GAP,
        brand,
        trackBg,
        thumbBg: textPrimary,
        textPrimary,
        textMuted,
        onDragChange: setSliderLock,
        onChange: (val) => {
          setDragSpacing(val);
          placeCfg = normalizeCfg(Object.assign({}, placeCfg, { spacing: val }));
          emitUi();
        },
        onCommit: (val) => {
          setDragSpacing(null);
          updateCfg({ spacing: val });
        },
      }))));
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const apply = () => {
      placeCfg = normalizeCfg(jsonStorage.cache);
      emitUi();
    };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(apply).catch(() => {});
    startPlugin();
    cleanup(onUnload);
  },
});

return exports;
})({});