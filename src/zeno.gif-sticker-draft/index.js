(function (exports) {
const DEFAULT_CFG = { gifs: true, stickers: true };
const GIF_URL = /^https?:\/\/(?:(?:www\.)?tenor\.com\/view\/|(?:media\d*|c)\.tenor\.com\/|(?:www\.|media\d*\.)?giphy\.com\/|(?:static\.)?klipy\.com\/|(?:media|cdn)\.discordapp\.(?:net|com)\/\S+\.(?:gif|mp4))\S*$/i;

let cfg = { ...DEFAULT_CFG };
let input = null;
const allowed = new Set(); // GIF links already placed in the input bar

const calls = []; // shapes only, never message text
const note = (name, content, ids) => {
  calls.unshift(`${name}: text=${content ? "yes" : "no"} stickers=${ids?.length || 0}`);
  calls.length = Math.min(calls.length, 8);
};

const safe = (fn) => { try { return fn(); } catch { return null; } };

function insert(text) {
  if (!input) return false;
  return safe(() => {
    if (input.insertText) input.insertText(text);
    else input.setText(text);
    safe(() => input.flushPendingDraftSave?.());
    return true;
  }) === true;
}

function findMessageActions() {
  const f = valenced.modules.finders;
  const found = new Set();
  for (const key of ["sendMessage", "sendStickers"]) {
    for (const pair of f.lookupModules(f.filters.withProps(key))) {
      const mod = typeof pair[0]?.[key] === "function" ? pair[0] : pair[0]?.default;
      if (typeof mod?.[key] === "function") found.add(mod);
    }
  }
  return [...found];
}

const flux = (name) => safe(() => valenced.discord.flux.Stores[name]);

const STICKER_FILE = /^sticker-(\d+)\.(png|gif)$/;

// shows the sticker as an attachment; it is swapped for the real sticker on send
function holdSticker(channelId, id) {
  const dispatcher = flux("UserStore")?._dispatcher;
  if (!dispatcher) return false;
  const format = safe(() => flux("StickersStore").getStickerById(id).format_type);
  const ext = format === 4 ? "gif" : "png";
  // Lottie has no image: this placeholder is replaced by the animation (see thumbnail)
  const uri = format === 3
    ? "https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.3/assets/72x72/1f3f7.png"
    : `https://cdn.discordapp.com/stickers/${id}.${ext}`;
  // the sticker picker saves the draft right after this call, so add the file afterwards
  setTimeout(() => safe(() => dispatcher.dispatch({
    type: "UPLOAD_ATTACHMENT_ADD_FILES",
    channelId,
    draftType: 0,
    files: [{
      id: `sticker-${id}-${Date.now()}`, origin: 0, platform: 0,
      uri, originalUri: uri, mimeType: `image/${ext}`, width: 160, height: 160,
      filename: `sticker-${id}.${ext}`, playableDuration: 0, createdUsingInAppCamera: false,
    }],
  })), 300);
  return true;
}

// ---------- animated preview for Lottie stickers ----------

let createElement = null; // the original one, taken before patching
let LottiePreview = null;
const lottieJson = new Map();

function lottieView() {
  // registering a native view twice throws, so keep it across plugin restarts
  return globalThis.__zenoLottieView
    || (globalThis.__zenoLottieView = safe(() => valenced.react.ReactNative.requireNativeComponent("LottieAnimationView")))
    || safe(() => valenced.modules.metro.getInitializedModuleExports(8441).default);
}

function loadLottie(id) {
  if (!lottieJson.has(id)) {
    lottieJson.set(id, (async () => {
      for (const host of ["https://discord.com", "https://cdn.discordapp.com"]) {
        const res = await fetch(`${host}/stickers/${id}.json`).catch(() => null);
        const text = res?.ok ? await res.text() : "";
        if (text.trim().startsWith("{")) {
          const meta = safe(() => JSON.parse(text)) || {};
          const fr = Number(meta.fr) || 60;
          const frames = (Number(meta.op) || 0) - (Number(meta.ip) || 0);
          return { text, fr, duration: frames > 0 ? (frames / fr) * 1000 : 2000 };
        }
      }
      lottieJson.delete(id);
      return null;
    })());
  }
  return lottieJson.get(id);
}

function createPreview() {
  const React = valenced.react.React;
  const { View } = valenced.react.ReactNative;
  const Lottie = lottieView();

  class Boundary extends React.Component {
    constructor(props) { super(props); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch() {}
    render() { return this.state.failed ? this.props.fallback : this.props.children; }
  }

  return function Preview({ stickerId, type, props }) {
    const [data, setData] = React.useState(null);
    const [progress, setProgress] = React.useState(0);
    React.useEffect(() => {
      let alive = true;
      setData(null);
      setProgress(0);
      loadLottie(stickerId).then((loaded) => { if (alive) setData(loaded); }, () => lottieJson.delete(stickerId));
      return () => { alive = false; };
    }, [stickerId]);

    // autoPlay does not animate here, so the progress is driven frame by frame
    React.useEffect(() => {
      if (!data) return;
      const duration = Math.max(200, data.duration);
      const step = Math.max(16, Math.round(1000 / Math.min(60, Math.max(15, data.fr))));
      const start = Date.now();
      let last = 0;
      let frame = null;
      const tick = () => {
        const now = Date.now();
        if (now - last >= step) {
          last = now;
          setProgress(((now - start) % duration) / duration);
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }, [data]);

    const fallback = createElement(type, props);
    if (!Lottie || !data) return fallback;
    const width = props.width || 60;
    const height = props.height || 60;
    const box = { width, height, borderRadius: props.borderRadius ?? 12, overflow: "hidden", backgroundColor: "#2B2D31" };
    return createElement(Boundary, { fallback },
      createElement(View, { style: [props.style, box] },
        createElement(Lottie, {
          style: { width, height },
          sourceJson: data.text,
          progress,
          autoPlay: false,
          loop: false,
          resizeMode: "contain",
          cacheComposition: true,
          enableSafeModeAndroid: true,
        })));
  };
}

// returns [Preview, props] for the thumbnail of a held Lottie sticker, otherwise null
function thumbnail(type, props) {
  const id = typeof props?.fileName === "string" && props.fileName.match(STICKER_FILE)?.[1];
  if (!id) return null;
  const name = type?.displayName || type?.name || type?.type?.name || type?.render?.name;
  if (name !== "ImageThumbnail") return null;
  if (safe(() => flux("StickersStore").getStickerById(id).format_type) !== 3) return null;
  LottiePreview = LottiePreview || createPreview();
  return [LottiePreview, { stickerId: id, type, props }];
}

function patchInput() {
  const R = valenced.react.ReactJSXRuntime;
  const hook = (args, orig) => {
    const [type, props] = args;
    const preview = safe(() => thumbnail(type, props));
    if (preview) return Reflect.apply(orig, R, [...preview, args[2]]);
    const name = type?.displayName || type?.name || type?.type?.name || type?.render?.name;
    if (name === "ChatInput" && props) {
      const ref = props.ref;
      args = [...args];
      args[1] = {
        ...props,
        ref: (inst) => {
          if (inst?.setText) input = inst;
          if (typeof ref === "function") return ref(inst);
          if (ref) ref.current = inst;
        },
      };
    }
    return Reflect.apply(orig, R, args);
  };
  const React = valenced.react.React;
  createElement = React.createElement;
  const patched = (type, props, ...children) => {
    const preview = safe(() => thumbnail(type, props));
    if (preview) return createElement(...preview, ...children);
    return createElement(type, props, ...children);
  };
  const set = (value) => Object.defineProperty(React, "createElement", { configurable: true, writable: true, value });
  safe(() => set(patched));
  return [
    valenced.patcher.instead(R, "jsx", hook),
    valenced.patcher.instead(R, "jsxs", hook),
    () => { if (React.createElement === patched) set(createElement); },
  ];
}

// Valenced's patcher cannot wrap these functions (proxy error), so replace them by hand
let passing = false;
function replace(obj, key, hook) {
  const orig = obj[key];
  const wrapper = function (...args) {
    if (passing) return Reflect.apply(orig, obj, args);
    return hook(args, (...next) => {
      passing = true;
      try { return Reflect.apply(orig, obj, next); } finally { passing = false; }
    });
  };
  const set = (value) => {
    safe(() => { obj[key] = value; });
    if (obj[key] !== value) Object.defineProperty(obj, key, { configurable: true, writable: true, value });
  };
  set(wrapper);
  return () => { if (obj[key] === wrapper) set(orig); };
}

function patchSends(actions) {
  const unpatch = [];
  const sendStickersNow = actions.sendStickers;
  if (typeof actions.sendMessage === "function") {
    unpatch.push(replace(actions, "sendMessage", (args, orig) => {
      const [channelId, message, wait, options] = args;
      const content = message?.content ?? "";
      const uploads = options?.attachmentsToUpload || [];
      note("sendMessage", content, options?.stickerIds);
      const held = uploads.filter((u) => STICKER_FILE.test(u.filename));
      if (held.length && sendStickersNow) {
        const stickerIds = held.slice(0, 3).map((u) => u.filename.match(STICKER_FILE)[1]);
        const rest = uploads.filter((u) => !held.includes(u));
        if (rest.length) {
          return orig(channelId, message, wait, { ...options, stickerIds, attachmentsToUpload: rest });
        }
        const { attachmentsToUpload, onAttachmentUploadError, ...next } = options;
        return sendStickersNow.call(actions, channelId, stickerIds, message, next);
      }
      const url = content.trim();
      if (allowed.delete(url)) return orig(...args);
      for (const link of allowed) if (content.includes(link)) allowed.delete(link);
      if (cfg.gifs && GIF_URL.test(url) && insert(url + " ")) {
        allowed.add(url);
        return Promise.resolve();
      }
      return orig(...args);
    }));
  }
  if (typeof actions.sendStickers === "function") {
    unpatch.push(replace(actions, "sendStickers", (args, orig) => {
      const [channelId, ids, message, options] = args;
      note("sendStickers", message?.content, ids);
      // "sticker_reply" is what QuickMessages sends: leave it alone
      if (cfg.stickers && options?.location !== "sticker_reply" && ids?.length === 1 && holdSticker(channelId, ids[0])) {
        return Promise.resolve();
      }
      return orig(...args);
    }));
  }
  return unpatch;
}

function disableSelf() {
  safe(() => valenced.modules.native.callNativeMethod(
    "valenced.plugins.setEnabled", ["zeno.gif-sticker-draft", false, false]));
}

function offerDisable() {
  const title = "Nothing left to intercept";
  const body = "GIFs and stickers are both off. Do you want to disable the plugin instead?";
  const { AlertModal, AlertActionButton } = valenced.discord.design.Design;
  const alerts = valenced.discord.actions?.AlertActionCreators;
  if (!AlertModal || !AlertActionButton || !alerts?.openAlert) {
    valenced.react.ReactNative.Alert.alert(title, body, [
      { text: "Keep enabled", style: "cancel" },
      { text: "Disable plugin", onPress: disableSelf },
    ]);
    return;
  }
  const { jsx, jsxs, Fragment } = valenced.react.ReactJSXRuntime;
  const key = "gif-sticker-draft-off";
  const button = (text, variant, run) => jsx(AlertActionButton, {
    text,
    variant,
    onPress: () => {
      safe(() => (alerts.dismissAlert || alerts.closeAlert).call(alerts, key));
      run?.();
    },
  }, text);
  alerts.openAlert(key, jsx(AlertModal, {
    title,
    content: body,
    actions: jsxs(Fragment, {
      children: [button("Disable plugin", "primary", disableSelf), button("Keep enabled", "secondary")],
    }),
  }));
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, Pressable, Alert } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow, TableRow } = valenced.discord.design.Design;
  const [, setTick] = React.useState(0);
  api.jsonStorage.use();
  // on leaving the settings page
  React.useEffect(() => () => {
    if (!cfg.gifs && !cfg.stickers) setTimeout(offerDisable, 300);
  }, []);

  const row = (key, label, subLabel, icon) => {
    const source = safe(() => valenced.assets.getAssetIdByName(icon));
    return h(TableSwitchRow, {
      label,
      subLabel,
      icon: source ? h(TableRow.Icon, { source }) : undefined,
      value: cfg[key],
      onValueChange: (v) => {
        cfg = { ...cfg, [key]: v };
        safe(() => api.jsonStorage.set(cfg));
        setTick((n) => n + 1);
      },
    });
  };

  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(TableRowGroup, { title: "Intercept" },
      row("gifs", "GIFs", "Put the GIF in the input bar", "GifIcon"),
      row("stickers", "Stickers", "Add the sticker as an attachment", "StickerIcon")),
    // hidden diagnostic: long press the empty area under the switches
    h(Pressable, {
      style: { height: 120 },
      onLongPress: () => Alert.alert("Last calls", calls.join("\n") || "None"),
    }));
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const apply = (data) => { cfg = { ...DEFAULT_CFG, ...(data || jsonStorage?.cache) }; };
    const loaded = safe(() => jsonStorage?.get?.());
    if (loaded?.then) loaded.then(apply).catch(() => {});
    else apply(loaded);

    const unpatch = [...patchInput(), ...findMessageActions().flatMap(patchSends)];

    cleanup(() => {
      unpatch.forEach((fn) => safe(fn));
      input = null;
      calls.length = 0;
      allowed.clear();
      lottieJson.clear();
      LottiePreview = null;
    });
  },
});

return exports;
})({});