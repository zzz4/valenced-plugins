(function (exports) {
const MIN_SPACING = 0;
const MAX_SPACING = 24;
const NATIVE_GAP = 10;
const BTN_SIZE = 32;
const HOLD_MS = 180;
const QM_ICON = "✦";

const DEFAULT_CFG = {
  anchor: "__start__",
  side: "before",
  index: 0,
  spacing: NATIVE_GAP,
};

const DEFAULT_STORAGE = Object.assign({}, DEFAULT_CFG, { shortcuts: [] });

let alive = false;
let un = [];
let storageApi = null;
let placeCfg = Object.assign({}, DEFAULT_CFG);
let shortcuts = [];
let detectedButtons = [];
let detectedStructSig = "";
let transitionMetaBySlot = Object.create(null);
const uiListeners = new Set();

const chatInputRefs = new Set();
let lastSendBtnRef = null;
let lastCounterRef = null;

const dbg = {
  inputHookHits: 0,
  mountCount: 0,
  pressCount: 0,
  openCount: 0,
  chatInputRefs: 0,
  lastFill: null,
  lastError: null,
  lastInputTarget: null,
  detectedCount: 0,
};

const logs = [];
const log = (level, ...args) => {
  const line = `[${new Date().toISOString().slice(11, 23)}] [${level}] ${args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    .join(" ")}`;
  logs.push(line);
  if (logs.length > 500) logs.shift();
  console.log("[QM]", line);
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const safe = (fn, d) => {
  try { return fn(); }
  catch (e) { dbg.lastError = String(e).slice(0, 160); return d; }
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const uid = () => "qm_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1e5).toString(36);
const emitUi = () => { uiListeners.forEach((fn) => safe(fn)); };

const normalizeCfg = (raw) => {
  const r = raw && typeof raw === "object" ? raw : {};
  let spacing = NATIVE_GAP;
  if (typeof r.spacing === "number" && Number.isFinite(r.spacing)) {
    spacing = clamp(Math.round(r.spacing), MIN_SPACING, MAX_SPACING);
  }
  return {
    anchor: typeof r.anchor === "string" ? r.anchor : "__start__",
    side: r.side === "after" ? "after" : "before",
    index: (typeof r.index === "number" && Number.isFinite(r.index)) ? Math.max(0, Math.round(r.index)) : 0,
    spacing,
  };
};

const persistShortcuts = (next) => {
  shortcuts = Array.isArray(next) ? next : [];
  const payload = Object.assign({}, placeCfg, { shortcuts });
  safe(() => storageApi?.set?.(payload));
  emitUi();
};

const nameOf = (t) => {
  if (!t) return null;
  if (typeof t === "string") return t;
  return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null;
};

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

let SVG = null;
const resolveSvg = (m) => {
  if (SVG?.Svg) return;
  const cand = m?.Svg ? m : m?.default;
  if (cand?.Svg && cand?.Path) SVG = cand;
};
const getSvg = () => {
  if (SVG?.Svg) return SVG;
  safe(() => {
    const f = valenced.modules.finders;
    for (const pair of f.lookupModules(f.filters.withProps("Svg", "Path"))) {
      resolveSvg(pair[0]);
      if (SVG?.Svg) break;
    }
  });
  return SVG;
};

function EditIcon({ color }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const svgMod = getSvg();
  if (svgMod?.Svg && svgMod?.Path) {
    return h(
      svgMod.Svg,
      { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none" },
      h(svgMod.Path, {
        d: "M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
        stroke: color,
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      })
    );
  }
  return h(RN.Text, { style: { color, fontSize: 13, fontWeight: "700" } }, "✎");
}

function makeButtonSig(list) {
  return list
    .map((m) => `${m.id}:${m.label}:${!!m.icon}:${!!m.source}:${!!m.leafType}:${!!m.empty}:${!!m.exprComp}`)
    .join("|");
}

function inferTransitionLabel(elProps, parentProps) {
  const item = elProps?.item;
  const raw = typeof item === "string"
    ? item
    : (typeof item?.name === "string" ? item.name : (typeof item?.type === "string" ? item.type : (typeof item?.key === "string" ? item.key : "")));
  const low = raw.toLowerCase();
  if (/gift|cadeau|nitro/.test(low)) return "Gift";
  if (/emoji|express|smil/.test(low)) return "Emoji";
  if (/sticker/.test(low)) return "Sticker";
  if (/gif/.test(low)) return "GIF";
  if (/voice|mic|audio/.test(low)) return "Voice";
  if (/app|command|activit/.test(low)) return "Apps";
  if (parentProps?.shouldShowGiftButton) return "Gift";
  if (Array.isArray(parentProps?.suggestedExpressions) && parentProps.suggestedExpressions.length > 0) return "Expression";
  return "Action";
}

function extractDeepInfo(root) {
  if (root == null || typeof root === "boolean") {
    return { empty: true };
  }
  let label = null;
  let candidateName = null;
  let icon = undefined;
  let source = undefined;
  let iconComp = null;
  let leafType = null;
  let leafProps = null;
  let variant = null;
  let size = null;
  let visited = 0;

  const walk = (node, depth) => {
    if (node == null || typeof node === "boolean" || visited > 24 || depth > 5) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) walk(node[i], depth);
      return;
    }
    if (typeof node !== "object" || !node.$$typeof) return;
    visited++;
    const nm = nameOf(node.type);
    const p = node.props || {};
    if (!label && typeof p.accessibilityLabel === "string" && p.accessibilityLabel.trim()) {
      label = p.accessibilityLabel.trim();
    }
    if (
      !candidateName &&
      nm &&
      !/^(View|Pressable|TouchableOpacity|TouchableHighlight|Animated\.View|Fragment|ContextMenu|TransitionItem|Symbol\()/i.test(nm)
    ) {
      candidateName = nm;
    }
    if (p.icon !== undefined && icon === undefined) {
      icon = p.icon;
      if (node.type && typeof node.type !== "string") iconComp = node.type;
      variant = p.variant || variant;
      size = p.size || size;
    }
    if (p.source !== undefined && source === undefined) {
      if (typeof p.source === "number" || (p.source && typeof p.source === "object" && p.source.uri)) {
        source = p.source;
      }
    }
    if (!leafType && nm && /(Icon|Glyph|Svg)$/i.test(nm) && typeof node.type !== "string") {
      leafType = node.type;
      leafProps = {};
      for (const k of ["size", "color", "width", "height", "style", "active", "variant", "fill"]) {
        if (p[k] !== undefined) leafProps[k] = p[k];
      }
    }
    if (p.children != null) walk(p.children, depth + 1);
  };

  walk(root, 0);

  let rawEl = null;
  if (
    root &&
    typeof root === "object" &&
    root.$$typeof &&
    typeof root.type !== "string" &&
    root.props?.channel === undefined &&
    !/(ContextMenu|TransitionItem)/i.test(nameOf(root.type) || "")
  ) {
    rawEl = { type: root.type, props: Object.assign({}, root.props, { onPress: () => {}, onLongPress: undefined }) };
  }

  return {
    empty: false,
    label: label || candidateName || null,
    icon,
    source,
    iconComp,
    leafType,
    leafProps,
    rawEl,
    variant,
    size,
  };
}

const renderSpyMap = new WeakMap();
const getRenderItemSpy = (origRender, slotKey) => {
  if (typeof origRender !== "function") return origRender;
  let perSlot = renderSpyMap.get(origRender);
  if (!perSlot) {
    perSlot = new Map();
    renderSpyMap.set(origRender, perSlot);
  }
  let spy = perSlot.get(slotKey);
  if (!spy) {
    spy = function QmRenderItemSpy() {
      const rendered = origRender.apply(this, arguments);
      safe(() => {
        const info = extractDeepInfo(rendered);
        const prev = transitionMetaBySlot[slotKey] || {};
        transitionMetaBySlot[slotKey] = Object.assign({}, prev, info);
        const target = detectedButtons.find((b) => b.id === slotKey);
        if (target) {
          const before = makeButtonSig(detectedButtons);
          if (info.empty) {
            target.empty = true;
          } else {
            target.empty = false;
            if (info.label) target.label = info.label;
            if (info.icon !== undefined) target.icon = info.icon;
            if (info.source !== undefined) target.source = info.source;
            if (info.iconComp) target.iconComp = info.iconComp;
            if (info.leafType) { target.leafType = info.leafType; target.leafProps = info.leafProps; }
            if (info.rawEl) target.rawEl = info.rawEl;
            if (info.variant) target.variant = info.variant;
            if (info.size) target.size = info.size;
          }
          const after = makeButtonSig(detectedButtons);
          if (after !== before) {
            detectedStructSig = after;
            setTimeout(emitUi, 0);
          }
        }
      });
      return rendered;
    };
    perSlot.set(slotKey, spy);
  }
  return spy;
};

function startPlugin() {
  const v = valenced, f = v.modules.finders, React = v.react.React, RN = v.react.ReactNative, R = v.react.ReactJSXRuntime;
  const Fragment = React.Fragment;
  const Stores = v.discord.flux.Stores, h = React.createElement;

  const CFG = { target: "ChatInputRightActions", size: BTN_SIZE };
  SharedSafe = getSafeComponent();

  getSvg();
  const unSvg = safe(() => f.getModules(f.filters.withProps("Svg", "Path"), resolveSvg, { max: 1 }));
  if (typeof unSvg === "function") un.push(unSvg);

  const extractPart = (m) => {
    let content = typeof m?.content === "string" ? m.content : "";
    for (const e of Array.isArray(m?.embeds) ? m.embeds : []) {
      if (e?.type === "gifv" && e.url && !content.includes(e.url)) {
        content = content ? content + "\n" + e.url : e.url;
      }
    }
    const rawStickers = m?.stickerItems || m?.sticker_items || m?.stickers || [];
    const seen = new Set();
    const stickers = [];
    for (const st of rawStickers) {
      if (!st || st.id == null) continue;
      const id = String(st.id);
      if (seen.has(id)) continue;
      seen.add(id);
      stickers.push({ id, name: st.name || "Sticker" });
    }
    return { content: content.trim(), stickers };
  };

  const parseMessageLink = (raw) => {
    const s = String(raw || "").trim();
    const m = s.match(/(?:https?:\/\/)?(?:ptb\.|canary\.)?discord\.com\/channels\/(@me|\d+)\/(\d+)\/(\d+)/i);
    if (!m) return null;
    return { guildId: m[1], channelId: m[2], messageId: m[3] };
  };

  const restApiSafe = () => {
    let api = null;
    safe(() => {
      for (const pair of f.lookupModules(f.filters.withProps("get", "post", "put", "patch", "del"))) {
        const m = pair?.[0];
        if (m && typeof m.post === "function" && typeof m.get === "function" && typeof m.getAPIBaseURL === "function") {
          api = m;
          return;
        }
      }
    });
    return api;
  };

  const fetchMessageByLink = async (rawLink) => {
    const parsed = parseMessageLink(rawLink);
    if (!parsed) return { error: "Invalid Discord message link" };
    const cached = safe(() => Stores.MessageStore.getMessage?.(parsed.channelId, parsed.messageId), null);
    if (cached) return { part: extractPart(cached) };
    const restApi = restApiSafe();
    if (!restApi?.get) return { error: "Message not cached and REST API unavailable" };
    try {
      const res = await restApi.get({
        url: `/channels/${parsed.channelId}/messages/${parsed.messageId}`,
        rejectWithError: true,
      });
      const body = res?.body || res;
      if (!body || (!body.content && !body.sticker_items && !body.embeds?.length)) {
        return { error: "Message is empty or inaccessible" };
      }
      return { part: extractPart(body) };
    } catch (e) {
      return { error: String(e?.body?.message || e?.message || "Failed to fetch message") };
    }
  };

  const attachRef = (ref, kind) => {
    const record = (inst) => {
      if (!inst) return;
      if (kind === "input" && typeof inst.setText === "function") {
        chatInputRefs.add(inst);
        dbg.chatInputRefs = chatInputRefs.size;
        globalThis.__zenoQM_chatInput = inst;
      } else if (kind === "send" && typeof inst.setHasText === "function") {
        lastSendBtnRef = inst;
      } else if (kind === "counter" && typeof inst.onMessageLengthChanged === "function") {
        lastCounterRef = inst;
      }
    };
    if (!ref) return (inst) => record(inst);
    if (typeof ref === "function") {
      return (inst) => { record(inst); return safe(() => ref(inst)); };
    }
    if (typeof ref === "object" && "current" in ref) record(ref.current);
    return ref;
  };

  const fillInput = (text, { append = false } = {}) => {
    const content = String(text || "");
    if (!content) return { ok: false, error: "Empty text" };

    const candidates = [
      globalThis.__zenoQM_chatInput,
      ...Array.from(chatInputRefs).reverse(),
    ].filter((inst) => inst && typeof inst.setText === "function");

    for (const inst of candidates) {
      try {
        if (append && typeof inst.insertText === "function") {
          inst.insertText(content);
          dbg.lastFill = "ChatInput.insertText";
        } else {
          inst.setText(content);
          dbg.lastFill = "ChatInput.setText";
        }
        safe(() => inst.flushPendingDraftSave?.());
        safe(() => lastSendBtnRef?.setHasText?.(true));
        safe(() => lastCounterRef?.onMessageLengthChanged?.(content.length));
        dbg.lastError = null;
        log("INFO", "Inserted into input (" + dbg.lastFill + ")");
        return { ok: true, method: dbg.lastFill };
      } catch (e) {
        dbg.lastError = String(e).slice(0, 140);
        log("ERR", "fillInput ref error: " + dbg.lastError);
      }
    }

    const clip =
      RN.Clipboard ||
      safe(() => f.lookupModules(f.filters.withProps("setString"))?.[0]?.[0], null);
    if (clip && typeof clip.setString === "function") {
      safe(() => clip.setString(content));
      dbg.lastFill = "clipboard";
      dbg.lastError = null;
      log("INFO", "Copied to clipboard (no ChatInput ref yet)");
      return { ok: true, method: "clipboard" };
    }

    return { ok: false, error: "ChatInput ref not mounted yet" };
  };

  const fillCombo = (combo) => {
    const parts = Array.isArray(combo?.parts) ? combo.parts : [];
    if (!parts.length) return log("INFO", "Empty shortcut");
    const mergedText = parts.map((p) => (p.content || "").trim()).filter(Boolean).join("\n");
    if (!mergedText) return log("INFO", "Shortcut has no text");
    const res = fillInput(mergedText);
    if (!res.ok) dbg.lastError = res.error;
  };

  const summarize = (combo) => {
    const parts = combo.parts || [];
    const stickers = parts.reduce((acc, p) => acc + (p.stickers?.length || 0), 0);
    const hasGif = parts.some((p) => /tenor\.com|giphy\.com|klipy\.com|\.gif(\?|$)/i.test(p.content || ""));
    const fullText = parts.map((p) => (p.content || "").trim()).filter(Boolean).join("\n");
    const charCount = fullText.length;
    const tags = [`${charCount} char${charCount === 1 ? "" : "s"}`];
    if (hasGif) tags.push("GIF");
    if (stickers) tags.push(`${stickers} sticker${stickers > 1 ? "s" : ""}`);
    const preview = fullText.replace(/\s+/g, " ").slice(0, 44);
    return { badge: tags.join(" · "), preview };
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

  const isInteractiveOrLeaf = (el) => {
    if (!el || typeof el !== "object") return true;
    const p = el.props;
    if (!p) return true;
    if (typeof p.onPress === "function" || typeof p.onLongPress === "function") return true;
    if (typeof p.accessibilityLabel === "string" && p.accessibilityLabel.trim()) return true;
    if (p.accessibilityRole === "button" || p.accessibilityRole === "switch") return true;
    return false;
  };

  const unwrapContainer = (res) => {
    if (Array.isArray(res) || (res && typeof res === "object" && res.type === Fragment)) {
      const items = flattenElements(res, []);
      if (items.length) return { outer: null, container: null, items };
    }
    if (res && typeof res === "object" && res.$$typeof && !isInteractiveOrLeaf(res) && res.props?.children != null) {
      const items = flattenElements(res.props.children, []);
      if (items.length >= 2) return { outer: null, container: res, items };
      if (items.length === 1 && !isInteractiveOrLeaf(items[0]) && items[0].props?.children != null) {
        const innerItems = flattenElements(items[0].props.children, []);
        if (innerItems.length >= 2) return { outer: res, container: items[0], items: innerItems };
      }
      if (items.length === 1) return { outer: null, container: res, items };
    }
    return { outer: null, container: null, items: [] };
  };

  const extractMeta = (items, parentProps) => {
    const used = Object.create(null);
    return items.map((el, i) => {
      const inner = el?.props?.children;
      const innerEl = (inner && typeof inner === "object" && inner.$$typeof)
        ? inner
        : (Array.isArray(inner) ? inner.find((c) => c && typeof c === "object" && c.$$typeof) : null);
      const ep = el?.props || {};
      const ip = innerEl?.props || ep;
      const rawName = nameOf(el?.type);
      const rawKey = el?.key != null && String(el.key) !== "" ? String(el.key) : null;

      let baseId = rawKey;
      let label = (typeof ep.accessibilityLabel === "string" && ep.accessibilityLabel.trim())
        ? ep.accessibilityLabel.trim()
        : (typeof ip.accessibilityLabel === "string" && ip.accessibilityLabel.trim())
        ? ip.accessibilityLabel.trim()
        : null;
      let exprComp = null;

      if (rawName === "ExpressionButton") {
        if (!baseId) baseId = "chat-emoji";
        if (!label) label = "Emoji";
        exprComp = el?.type || null;
      } else if (rawName === "TransitionItem") {
        if (!baseId) baseId = "chat-transition";
        if (!label) label = inferTransitionLabel(ep, parentProps);
      } else {
        if (!label) label = nameOf(innerEl?.type) || rawName || ("Button " + (i + 1));
        if (!baseId) {
          const low = label.toLowerCase();
          if (/emoji|émoti|express|smiley/.test(low)) baseId = "chat-emoji";
          else if (/sticker|autocoll/.test(low)) baseId = "chat-sticker";
          else if (/gif/.test(low)) baseId = "chat-gif";
          else if (/gift|cadeau|nitro/.test(low)) baseId = "chat-gift";
          else if (/mic|voice|audio|vocal/.test(low)) baseId = "chat-voice";
          else if (/app|command|activit/.test(low)) baseId = "chat-apps";
          else if (/send|envoyer/.test(low)) baseId = "chat-send";
          else baseId = "label:" + label;
        }
      }

      const count = (used[baseId] || 0) + 1;
      used[baseId] = count;
      const id = count === 1 ? baseId : (baseId + "#" + count);

      const iconVal = ip.icon !== undefined ? ip.icon : ep.icon;
      const sourceVal = ip.source !== undefined ? ip.source : ep.source;
      const iconComp = (innerEl?.type && (iconVal !== undefined || sourceVal !== undefined))
        ? innerEl.type
        : (ep.icon !== undefined && el?.type ? el.type : null);

      const meta = {
        id,
        rawName,
        label,
        icon: iconVal,
        source: sourceVal,
        iconComp,
        exprComp,
        leafType: null,
        leafProps: null,
        rawEl: null,
        empty: false,
        variant: ip.variant || ep.variant || "tertiary",
        size: ip.size || ep.size || "sm",
      };

      const cached = transitionMetaBySlot[id];
      if (cached) {
        if (cached.empty) meta.empty = true;
        if (cached.label) meta.label = cached.label;
        if (cached.icon !== undefined) meta.icon = cached.icon;
        if (cached.source !== undefined) meta.source = cached.source;
        if (cached.iconComp) meta.iconComp = cached.iconComp;
        if (cached.leafType) { meta.leafType = cached.leafType; meta.leafProps = cached.leafProps; }
        if (cached.rawEl) meta.rawEl = cached.rawEl;
        if (cached.variant) meta.variant = cached.variant;
        if (cached.size) meta.size = cached.size;
      }

      return meta;
    });
  };

  const recordDetected = (meta) => {
    detectedButtons = meta;
    dbg.detectedCount = meta.length;
    const sig = makeButtonSig(meta);
    if (sig !== detectedStructSig) {
      detectedStructSig = sig;
      setTimeout(emitUi, 0);
    }
  };

  function QmBtn({ pos = 0, total = 0 }) {
    const [, rerender] = React.useReducer((x) => x + 1, 0);
    const [open, setOpen] = React.useState(false);
    const [view, setView] = React.useState("list");
    const [linkInput, setLinkInput] = React.useState("");
    const [loadingLink, setLoadingLink] = React.useState(false);
    const [draft, setDraft] = React.useState(null);
    const [kbHeight, setKbHeight] = React.useState(0);

    React.useEffect(() => {
      dbg.mountCount++;
      uiListeners.add(rerender);
      globalThis.__zenoQM_open = () => { setOpen((o) => !o); setView("list"); };

      const s1 = RN.Keyboard?.addListener?.("keyboardWillShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s2 = RN.Keyboard?.addListener?.("keyboardDidShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s3 = RN.Keyboard?.addListener?.("keyboardWillHide", () => setKbHeight(0));
      const s4 = RN.Keyboard?.addListener?.("keyboardDidHide", () => setKbHeight(0));

      return () => {
        uiListeners.delete(rerender);
        if (globalThis.__zenoQM_open) delete globalThis.__zenoQM_open;
        s1?.remove?.(); s2?.remove?.(); s3?.remove?.(); s4?.remove?.();
      };
    }, []);

    const S = CFG.size;
    const delta = placeCfg.spacing - NATIVE_GAP;
    const hasLeft = pos > 0;
    const hasRight = pos < total;

    const bg = getColor(["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING"], "#232428");
    const cardBg = getColor(["BACKGROUND_TERTIARY", "BACKGROUND_SECONDARY_ALT"], "#1A1B1E");
    const inputBg = getColor(["BACKGROUND_PRIMARY", "INPUT_BACKGROUND"], "#111214");
    const fg = getColor(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5");
    const muted = getColor(["TEXT_MUTED", "INTERACTIVE_MUTED"], "#949BA4");
    const accent = getColor(["BRAND_500", "BUTTON_PRIMARY_BACKGROUND"], "#5865F2");
    const danger = getColor(["TEXT_DANGER", "STATUS_DANGER"], "#DA373C");
    const border = getColor(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.10)");

    const winW = RN.Dimensions.get("window").width;
    const panelW = Math.min(352, Math.max(272, winW - 24));

    const toggle = () => {
      dbg.pressCount++;
      setOpen((prev) => {
        const next = !prev;
        if (next) { dbg.openCount++; setView("list"); }
        return next;
      });
    };

    const submitLink = async () => {
      if (loadingLink) return;
      setLoadingLink(true);
      const res = await fetchMessageByLink(linkInput);
      setLoadingLink(false);
      if (res.error) return log("ERR", res.error);
      setLinkInput("");
      const part = res.part;
      if (draft) {
        setDraft((prev) => {
          const next = clone(prev);
          next.parts.push({ content: part.content, stickers: part.stickers });
          return next;
        });
      } else {
        setDraft({ id: uid(), name: "", parts: [{ content: part.content, stickers: part.stickers }] });
      }
      setView("edit");
    };

    const saveDraft = () => {
      if (!draft) return;
      const cleanParts = (draft.parts || [])
        .map((p) => ({ content: (p.content || "").trim(), stickers: p.stickers || [] }))
        .filter((p) => p.content || p.stickers.length);
      if (!cleanParts.length) return;
      const shortcutName = (draft.name || "").trim() || `shortcut-${shortcuts.length + 1}`;
      const saved = { id: draft.id, name: shortcutName, parts: cleanParts };
      const list = shortcuts.slice();
      const idx = list.findIndex((c) => c.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.push(saved);
      persistShortcuts(list);
      setDraft(null);
      setView("list");
    };

    const headerNode = h(
      RN.View,
      { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 } },
      h(
        RN.Text,
        { style: { color: fg, fontSize: 15, fontWeight: "800" } },
        view === "edit" ? "Edit Shortcut" : view === "link" ? "Import from link" : "Quick Messages"
      ),
      h(
        RN.TouchableOpacity,
        {
          onPress: () => { if (view === "link") setView(draft ? "edit" : "list"); else setOpen(false); },
          style: { paddingHorizontal: 6, paddingVertical: 2 },
        },
        h(RN.Text, { style: { color: muted, fontSize: 15, fontWeight: "700" } }, view === "link" ? "Back" : "✕")
      )
    );

    const listBody = h(
      Fragment,
      null,
      h(
        RN.ScrollView,
        { style: { maxHeight: 268 }, keyboardShouldPersistTaps: "handled" },
        shortcuts.length === 0
          ? h(
              RN.View,
              { style: { backgroundColor: cardBg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: border } },
              h(RN.Text, { style: { color: fg, fontSize: 13, fontWeight: "700", marginBottom: 4 } }, "No shortcuts yet"),
              h(
                RN.Text,
                { style: { color: muted, fontSize: 12, lineHeight: 17 } },
                "Tap Add manually to create one, or Import from link to import a Discord message."
              )
            )
          : shortcuts.map((c) => {
              const info = summarize(c);
              return h(
                RN.View,
                {
                  key: c.id,
                  style: {
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: cardBg,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: border,
                    marginBottom: 8,
                    overflow: "hidden",
                  },
                },
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => { setOpen(false); fillCombo(c); },
                    style: { flex: 1, paddingVertical: 10, paddingHorizontal: 12 },
                  },
                  h(
                    RN.View,
                    { style: { flexDirection: "row", alignItems: "center" } },
                    h(RN.Text, { numberOfLines: 1, style: { color: fg, fontSize: 14, fontWeight: "700", marginRight: 6 } }, c.name),
                    h(
                      RN.View,
                      { style: { backgroundColor: inputBg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 } },
                      h(RN.Text, { style: { color: muted, fontSize: 10, fontWeight: "600" } }, info.badge)
                    )
                  ),
                  info.preview
                    ? h(RN.Text, { numberOfLines: 1, style: { color: muted, fontSize: 11, marginTop: 3 } }, info.preview)
                    : null
                ),
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => { setDraft(clone(c)); setView("edit"); },
                    style: { paddingHorizontal: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
                  },
                  h(EditIcon, { color: muted })
                ),
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => persistShortcuts(shortcuts.filter((x) => x.id !== c.id)),
                    style: { paddingHorizontal: 10, paddingVertical: 12 },
                  },
                  h(RN.Text, { style: { color: danger, fontSize: 14, fontWeight: "700" } }, "✕")
                )
              );
            })
      ),
      h(
        RN.View,
        { style: { flexDirection: "row", marginTop: 10 } },
        h(
          RN.TouchableOpacity,
          {
            onPress: () => { setDraft(null); setView("link"); },
            style: { flex: 1, backgroundColor: accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center", marginRight: 6 },
          },
          h(RN.Text, { numberOfLines: 1, style: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" } }, "Import from link")
        ),
        h(
          RN.TouchableOpacity,
          {
            onPress: () => { setDraft({ id: uid(), name: "", parts: [{ content: "", stickers: [] }] }); setView("edit"); },
            style: { flex: 1, backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center" },
          },
          h(RN.Text, { numberOfLines: 1, style: { color: fg, fontSize: 12, fontWeight: "700" } }, "Add manually")
        )
      )
    );

    const linkBody = h(
      Fragment,
      null,
      h(RN.Text, { style: { color: muted, fontSize: 11, marginBottom: 6 } }, "Paste a Discord message link (https://discord.com/channels/...)"),
      h(RN.TextInput, {
        value: linkInput,
        placeholder: "https://discord.com/channels/...",
        placeholderTextColor: muted,
        autoCapitalize: "none",
        autoCorrect: false,
        onChangeText: setLinkInput,
        style: {
          backgroundColor: inputBg,
          color: fg,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: border,
          paddingHorizontal: 10,
          paddingVertical: 9,
          fontSize: 12,
          marginBottom: 10,
        },
      }),
      h(
        RN.TouchableOpacity,
        {
          onPress: submitLink,
          style: { backgroundColor: accent, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
        },
        h(RN.Text, { style: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" } }, loadingLink ? "Fetching…" : "Import from link")
      )
    );

    const editBody = draft
      ? h(
          Fragment,
          null,
          h(
            RN.ScrollView,
            { style: { maxHeight: 300 }, keyboardShouldPersistTaps: "handled" },
            h(RN.Text, { style: { color: muted, fontSize: 11, fontWeight: "700", marginBottom: 4 } }, "SHORTCUT NAME"),
            h(RN.TextInput, {
              value: draft.name || "",
              placeholder: "e.g. gn, gm, greet",
              placeholderTextColor: muted,
              onChangeText: (t) => setDraft((p) => Object.assign({}, p, { name: t })),
              style: {
                backgroundColor: inputBg,
                color: fg,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: border,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 13,
                marginBottom: 10,
              },
            }),
            (draft.parts || []).map((part, idx) =>
              h(
                RN.View,
                {
                  key: "part-" + idx,
                  style: { backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, padding: 8, marginBottom: 8 },
                },
                draft.parts.length > 1
                  ? h(
                      RN.View,
                      { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 } },
                      h(RN.Text, { style: { color: muted, fontSize: 10, fontWeight: "700" } }, `PART ${idx + 1}`),
                      h(
                        RN.TouchableOpacity,
                        { onPress: () => setDraft((p) => { const next = clone(p); next.parts.splice(idx, 1); return next; }) },
                        h(RN.Text, { style: { color: danger, fontSize: 11, fontWeight: "700" } }, "Remove")
                      )
                    )
                  : null,
                h(RN.TextInput, {
                  value: part.content || "",
                  multiline: true,
                  placeholder: "Text, emojis, GIF URL…",
                  placeholderTextColor: muted,
                  onChangeText: (t) => setDraft((p) => { const next = clone(p); next.parts[idx].content = t; return next; }),
                  style: { backgroundColor: inputBg, color: fg, borderRadius: 8, padding: 8, fontSize: 13, minHeight: 54, textAlignVertical: "top" },
                }),
                part.stickers?.length
                  ? h(
                      RN.View,
                      { style: { flexDirection: "row", flexWrap: "wrap", marginTop: 6 } },
                      part.stickers.map((st, si) =>
                        h(
                          RN.TouchableOpacity,
                          {
                            key: st.id + "-" + si,
                            onPress: () => setDraft((p) => { const next = clone(p); next.parts[idx].stickers.splice(si, 1); return next; }),
                            style: { backgroundColor: inputBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginTop: 4 },
                          },
                          h(RN.Text, { style: { color: fg, fontSize: 11 } }, `Sticker: ${st.name} ✕`)
                        )
                      )
                    )
                  : null
              )
            )
          ),
          h(
            RN.View,
            { style: { flexDirection: "row", marginTop: 10 } },
            h(
              RN.TouchableOpacity,
              {
                onPress: () => { setDraft(null); setView("list"); },
                style: { flex: 1, backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, paddingVertical: 10, alignItems: "center", marginRight: 8 },
              },
              h(RN.Text, { style: { color: fg, fontSize: 13, fontWeight: "700" } }, "Cancel")
            ),
            h(
              RN.TouchableOpacity,
              {
                onPress: saveDraft,
                style: { flex: 1, backgroundColor: accent, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
              },
              h(RN.Text, { style: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" } }, "Save")
            )
          )
        )
      : null;

    const panelContent = h(
      RN.View,
      {
        style: {
          width: panelW,
          maxHeight: 430,
          backgroundColor: bg,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: border,
          padding: 14,
        },
      },
      headerNode,
      view === "edit" ? editBody : view === "link" ? linkBody : listBody
    );

    const modalNode = h(
      RN.Modal,
      {
        visible: open,
        transparent: true,
        animationType: "fade",
        statusBarTranslucent: true,
        onRequestClose: () => setOpen(false),
      },
      h(
        RN.Pressable,
        {
          style: {
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            justifyContent: "flex-end",
            alignItems: "flex-end",
            paddingHorizontal: 14,
            paddingBottom: 90 + kbHeight,
          },
          onPress: () => setOpen(false),
        },
        h(RN.Pressable, { onPress: (e) => e.stopPropagation?.() }, panelContent)
      )
    );

    return h(
      Fragment,
      null,
      h(
        RN.Pressable,
        {
          onPress: toggle,
          hitSlop: 8,
          accessibilityRole: "button",
          accessibilityLabel: "Quick Messages",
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
        },
        h(RN.Text, { style: { color: muted, fontSize: 20, fontWeight: "400" } }, QM_ICON)
      ),
      modalNode
    );
  }

  const wrappedCache = new WeakMap();
  const wrappedSet = new WeakSet();

  const wrapCIRA = (origType) => {
    if (wrappedCache.has(origType)) return wrappedCache.get(origType);
    const makeFn = (fn) => function QmChatBarHost() {
      const [, rerender] = React.useReducer((x) => x + 1, 0);
      React.useEffect(() => {
        uiListeners.add(rerender);
        return () => { uiListeners.delete(rerender); };
      }, []);
      const hostProps = arguments[0];
      const res = fn.apply(this, arguments);
      if (!alive || !res) return res;
      return safe(() => {
        const { outer, container, items } = unwrapContainer(res);
        if (!items.length) return res;
        const meta = extractMeta(items, hostProps);
        recordDetected(meta);
        const ids = meta.map((m) => m.id);
        const pos = getInsertIndex(ids, placeCfg);
        const out = [];
        for (let i = 0; i < items.length; i++) {
          if (i === pos) {
            out.push(h(SafeBox, { key: "qm-safe" }, h(QmBtn, { key: "qm", pos, total: items.length })));
          }
          const el = items[i];
          const k = (el.key != null && String(el.key) !== "") ? el.key : ("qm-ci-" + meta[i].id);
          if (meta[i].rawName === "TransitionItem" && typeof el.props?.renderItem === "function") {
            out.push(React.cloneElement(el, { key: k, renderItem: getRenderItemSpy(el.props.renderItem, meta[i].id) }));
          } else {
            out.push(React.cloneElement(el, { key: k }));
          }
        }
        if (pos >= items.length) {
          out.push(h(SafeBox, { key: "qm-safe" }, h(QmBtn, { key: "qm", pos, total: items.length })));
        }
        if (container) {
          const nextContainer = React.cloneElement(container, null, ...out);
          return outer ? React.cloneElement(outer, null, nextContainer) : nextContainer;
        }
        return h(Fragment, null, out);
      }, res);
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
    let props = args[1];
    const name = nameOf(t);

    if (props && typeof props === "object") {
      if (name === "ChatInput") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "input") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputSendButton") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "send") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputCharCounter") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "counter") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      }
    }

    if (t && (typeof t === "function" || typeof t === "object") && !wrappedSet.has(t) && name === CFG.target) {
      dbg.inputHookHits++;
      dbg.lastInputTarget = name;
      const spy = wrapCIRA(t);
      if (spy !== t) {
        const next = args.slice();
        next[0] = spy;
        return Reflect.apply(orig, R, next);
      }
      const el = Reflect.apply(orig, R, args);
      const isEnd = placeCfg.anchor === "__end__";
      const btn = orig.call(R, SafeBox, { children: orig.call(R, QmBtn, { pos: isEnd ? 1 : 0, total: 1 }, "qm") }, "qm-safe");
      return orig.call(R, Fragment, { children: isEnd ? [el, btn] : [btn, el] }, args[2]);
    }
    return Reflect.apply(orig, R, args);
  };
  un.push(v.patcher.instead(R, "jsx", hook), v.patcher.instead(R, "jsxs", hook));

  globalThis.__zenoQM = {
    get cfg() { return placeCfg; },
    list: () => JSON.stringify(shortcuts, null, 2),
    detected: () => JSON.stringify(detectedButtons.map((b) => ({
      id: b.id, label: b.label, rawName: b.rawName, empty: b.empty,
      hasIcon: b.icon !== undefined, hasSource: b.source !== undefined,
      hasLeaf: !!b.leafType, hasExpr: !!b.exprComp,
    })), null, 2),
    logs: () => logs.join("\n"),
    open: () => globalThis.__zenoQM_open?.(),
    fill: (txt, opts) => fillInput(txt, opts),
    probe: () => JSON.stringify(dbg, null, 2),
  };
  log("INIT", "QuickMessages plugin loaded");
}

function onUnload() {
  alive = false;
  emitUi();
  chatInputRefs.clear();
  lastSendBtnRef = null;
  lastCounterRef = null;
  detectedButtons = [];
  detectedStructSig = "";
  transitionMetaBySlot = Object.create(null);
  delete globalThis.__zenoQM_chatInput;
  delete globalThis.__zenoQM_open;
  delete globalThis.__zenoQM;
  un.forEach((u) => { try { u(); } catch (e) {} });
  un = [];
  uiListeners.clear();
}

function FallbackGlyph({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const key = ((item?.id || "") + " " + (item?.label || "") + " " + (item?.rawName || "")).toLowerCase();
  const dim = item?.empty ? 0.45 : 1;

  if (/gif/.test(key)) {
    return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
      h(RN.View, { style: { borderWidth: 1.5, borderColor: tint, borderRadius: 4, paddingHorizontal: 3, paddingVertical: 1 } },
        h(RN.Text, { style: { color: tint, fontSize: 8, fontWeight: "800" } }, "GIF")));
  }

  const svgMod = getSvg();
  if (svgMod?.Svg && svgMod?.Path) {
    const { Svg, Path } = svgMod;
    if (/emoji|émoti|express|smil/.test(key)) {
      return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
        h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none" },
          h(Path, { d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", stroke: tint, strokeWidth: 2 }),
          h(Path, { d: "M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01", stroke: tint, strokeWidth: 2, strokeLinecap: "round" })));
    }
    if (/gift|cadeau|nitro/.test(key)) {
      return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
        h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none" },
          h(Path, { d: "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7ZM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7Z", stroke: tint, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" })));
    }
    if (/mic|voice|audio|vocal/.test(key)) {
      return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
        h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none" },
          h(Path, { d: "M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8", stroke: tint, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" })));
    }
    if (/sticker|autocoll/.test(key)) {
      return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
        h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none" },
          h(Path, { d: "M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10l6-6V5a2 2 0 0 0-2-2ZM15 21v-6h6", stroke: tint, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" })));
    }
    if (/app|command|activit/.test(key)) {
      return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
        h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none" },
          h(Path, { d: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", stroke: tint, strokeWidth: 2, strokeLinejoin: "round" })));
    }
    return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
      h(Svg, { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none" },
        h(Path, { d: "M12 5v14M5 12h14", stroke: tint, strokeWidth: 2, strokeLinecap: "round" })));
  }

  let glyph = "\u2727";
  if (/emoji|émoti|express|smil/.test(key)) glyph = "\uD83D\uDE0A";
  else if (/sticker|autocoll/.test(key)) glyph = "\uD83C\uDFF7";
  else if (/gift|cadeau|nitro/.test(key)) glyph = "\uD83C\uDF81";
  else if (/mic|voice|audio|vocal/.test(key)) glyph = "\uD83C\uDFA4";
  else if (/app|command|activit/.test(key)) glyph = "\uD83E\uDDE9";
  return h(RN.View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", opacity: dim } },
    h(RN.Text, { style: { color: tint, fontSize: 16 } }, glyph));
}

function PreviewNativeBtn({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const fb = h(FallbackGlyph, { item, tint });
  const wrap = (child) => h(RN.View, {
    pointerEvents: "none",
    style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", overflow: "hidden", opacity: item.empty ? 0.45 : 1 },
  }, h(SafeBox, { fallback: fb }, child));

  if (item.iconComp && item.icon !== undefined) {
    return wrap(h(item.iconComp, {
      icon: item.icon,
      variant: item.variant || "tertiary",
      size: item.size || "sm",
      accessibilityLabel: item.label,
      onPress: () => {},
    }));
  }
  if (typeof item.icon === "function") {
    return wrap(h(item.icon, { size: 22, color: tint }));
  }
  if (item.source && (typeof item.source === "number" || (typeof item.source === "object" && item.source.uri))) {
    return wrap(h(RN.Image, { source: item.source, resizeMode: "contain", style: { width: 20, height: 20, tintColor: tint } }));
  }
  if (typeof item.icon === "number") {
    return wrap(h(RN.Image, { source: item.icon, resizeMode: "contain", style: { width: 20, height: 20, tintColor: tint } }));
  }
  if (item.leafType && item.leafProps) {
    const lp = Object.assign({ size: "sm", color: tint }, item.leafProps);
    return wrap(h(item.leafType, lp));
  }
  if (item.exprComp) {
    return wrap(h(item.exprComp, { active: false, showKeyboardIcon: false, onPress: () => {} }));
  }
  if (!item.empty && item.rawEl?.type) {
    return wrap(h(item.rawEl.type, item.rawEl.props));
  }
  return fb;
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
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable, Animated, PanResponder } = RN;

  api.jsonStorage.use();
  const [, rerender] = React.useReducer((x) => x + 1, 0);
  const [sliderLock, setSliderLock] = React.useState(false);
  const [dragLock, setDragLock] = React.useState(false);
  const [dragSlot, setDragSlot] = React.useState(null);
  const [dragSpacing, setDragSpacing] = React.useState(null);

  React.useEffect(() => {
    uiListeners.add(rerender);
    return () => { uiListeners.delete(rerender); };
  }, []);

  const cfg = normalizeCfg(api.jsonStorage.cache);
  const spacing = dragSpacing !== null ? dragSpacing : cfg.spacing;

  const updateCfg = (patch) => {
    const nextCfg = normalizeCfg(Object.assign({}, cfg, patch));
    placeCfg = nextCfg;
    const curShortcuts = Array.isArray(api.jsonStorage.cache?.shortcuts)
      ? api.jsonStorage.cache.shortcuts
      : shortcuts;
    shortcuts = curShortcuts;
    api.jsonStorage.set(Object.assign({}, nextCfg, { shortcuts: curShortcuts }));
    emitUi();
  };

  const hasDetected = detectedButtons.length > 0;
  const list = hasDetected
    ? detectedButtons
    : [
        { id: "chat-transition", label: "Gift", placeholder: true },
        { id: "chat-emoji", label: "Emoji", placeholder: true },
      ];
  const n = list.length;
  const ids = list.map((b) => b.id);
  const pos = getInsertIndex(ids, cfg);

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
  const brand = getColor(["BRAND_500", "BUTTON_FILLED_BRAND_BACKGROUND"], "#5865F2");

  const isDraggingCtrl = dragSlot !== null;
  const delta = spacing - NATIVE_GAP;

  const ctrlEl = h(Animated.View, Object.assign({
    key: "p-qm",
    collapsable: false,
    accessibilityRole: "adjustable",
    accessibilityLabel: "Hold and drag to reorder Quick Messages button",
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
    h(Text, { style: { color: tint, fontSize: 18, fontWeight: "400" } }, QM_ICON));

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
  const liveLabel = isDraggingCtrl ? describeSlot(list, dragSlot) : "Hold & drag the icon to reorder";
  const detectedLabels = list.map((b) => b.empty ? `${b.label} (hidden)` : b.label).join(", ");

  return h(ScrollView, {
    scrollEnabled: !(sliderLock || dragLock),
    contentContainerStyle: { padding: 16, gap: 16 },
  },
    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 0.4, marginLeft: 4 } }, "CHAT INPUT BAR POSITION"),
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
            borderRadius: 26,
            height: 52,
            paddingLeft: 16,
            paddingRight: 10,
            flexDirection: "row",
            alignItems: "center",
            borderWidth: 1,
            borderColor: isDraggingCtrl ? brand : pillBorder,
            gap: 8,
          },
        },
          h(Text, { numberOfLines: 1, style: { flex: 1, minWidth: 0, color: textMuted, fontSize: 14 } }, "Message #general"),
          h(View, { style: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: NATIVE_GAP } }, previewBtns)),

        h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
          h(View, { style: { flex: 1, gap: 2 } },
            h(Text, { style: { color: isDraggingCtrl ? brand : textPrimary, fontSize: 13, fontWeight: "600" } }, liveLabel),
            h(Text, { style: { color: textMuted, fontSize: 11 } },
              hasDetected
                ? (n + " button" + (n > 1 ? "s" : "") + " detected: " + detectedLabels)
                : "Default layout shown. Open a chat once to detect your exact buttons.")),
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
  jsonStorage: { load: true, default: DEFAULT_STORAGE },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    storageApi = jsonStorage;
    const apply = () => {
      const raw = jsonStorage.cache;
      placeCfg = normalizeCfg(raw);
      if (Array.isArray(raw?.shortcuts)) shortcuts = raw.shortcuts;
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