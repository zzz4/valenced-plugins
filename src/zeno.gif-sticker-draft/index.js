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

const flux = (name) => safe(() => valenced.discord.flux.Stores[name]);

const STICKER_FILE = /^sticker-(\d+)\.(png|gif)$/;
const stickerFormat = (id) => safe(() => flux("StickersStore").getStickerById(id).format_type);
const lottieCache = new Map();

const ownValue = (o, key) => safe(() => Object.getOwnPropertyDescriptor(o, key)?.value);
const compName = (type) => {
  if (!type || typeof type === "string") return type || "";
  for (const target of [type, ownValue(type, "type"), ownValue(type, "render")]) {
    const name = target && (ownValue(target, "displayName") || ownValue(target, "name"));
    if (name) return name;
  }
  return "";
};

function moduleExports(id) {
  const metro = valenced.modules.metro;
  return safe(() => (metro.isModuleInitialized(id) ? metro.getInitializedModuleExports(id) : null));
}

// a native view can only be registered once, so reuse whatever already registered it
function lottieView() {
  const cached = globalThis.__lottieHostComp;
  if (cached) return cached;
  const comp = safe(() => valenced.react.ReactNative.requireNativeComponent("LottieAnimationView"));
  if (comp) return (globalThis.__lottieHostComp = comp);
  return moduleExports(8441)?.default || safe(() => globalThis.__r(8441).default);
}

function loadLottie(id, sticker) {
  if (!lottieCache.has(id)) {
    lottieCache.set(id, (async () => {
      const urls = [`https://discord.com/stickers/${id}.json`, `https://cdn.discordapp.com/stickers/${id}.json`];
      const own = safe(() => moduleExports(6503).getStickerAssetUrl(sticker));
      if (typeof own === "string" && own.includes(".json")) urls.unshift(own);
      for (const url of urls) {
        const res = await fetch(url).catch(() => null);
        const text = res?.ok ? await res.text() : "";
        if (!text.trim().startsWith("{")) continue;
        const meta = safe(() => JSON.parse(text)) || {};
        const fr = Number(meta.fr) || 60;
        const frames = (Number(meta.op) || 0) - (Number(meta.ip) || 0);
        return { text, fr, duration: frames > 0 ? (frames / fr) * 1000 : 2000 };
      }
      lottieCache.delete(id);
      return null;
    })());
  }
  return lottieCache.get(id);
}

// replaces the thumbnail of a held Lottie sticker with its animation
function createPreview(createElement) {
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
      const sticker = safe(() => flux("StickersStore").getStickerById(stickerId));
      loadLottie(stickerId, sticker).then((loaded) => { if (alive) setData(loaded); }, () => lottieCache.delete(stickerId));
      return () => { alive = false; };
    }, [stickerId]);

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
    return createElement(Boundary, { key: stickerId, fallback },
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

function define(obj, key, value) {
  Object.defineProperty(obj, key, { configurable: true, writable: true, value });
}

// jsx, jsxs and createElement: captures the input bar and swaps Lottie thumbnails
function patchRender() {
  const React = valenced.react.React;
  const createElement = React.createElement;
  let Preview = null;
  const undo = [];

  const hook = (obj, key) => {
    const orig = obj?.[key];
    if (typeof orig !== "function") return;
    const wrapped = function (...args) {
      try {
        const [type, props] = args;
        if (props && typeof props.fileName === "string") {
          const id = props.fileName.match(STICKER_FILE)?.[1];
          if (id && compName(type) === "ImageThumbnail" && stickerFormat(id) === 3) {
            Preview = Preview || createPreview(createElement);
            args[0] = Preview;
            args[1] = { stickerId: id, type, props };
          }
        } else if (props && compName(type) === "ChatInput") {
          const ref = props.ref;
          args[1] = {
            ...props,
            ref: (inst) => {
              if (inst?.setText) input = inst;
              if (typeof ref === "function") return ref(inst);
              if (ref) ref.current = inst;
            },
          };
        }
      } catch {}
      return orig.apply(this, args);
    };
    safe(() => {
      define(obj, key, wrapped);
      undo.push(() => { if (obj[key] === wrapped) define(obj, key, orig); });
    });
  };

  for (const runtime of new Set([valenced.react.jsxRuntime, valenced.react.ReactJSXRuntime])) {
    hook(runtime, "jsx");
    hook(runtime, "jsxs");
  }
  hook(React, "createElement");
  return undo;
}

function addStickerAttachment(channelId, id) {
  const format = stickerFormat(id);
  const ext = format === 4 ? "gif" : "png";
  // Lottie has no image: this placeholder is replaced by the animation
  const uri = format === 3
    ? "https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.3/assets/72x72/1f3f7.png"
    : `https://cdn.discordapp.com/stickers/${id}.${ext}`;
  // the sticker picker saves the draft right after sending, so add the file afterwards
  setTimeout(() => safe(() => flux("UserStore")._dispatcher.dispatch({
    type: "UPLOAD_ATTACHMENT_ADD_FILES",
    channelId,
    draftType: 0,
    files: [{
      id: `sticker-${id}-${Date.now()}`, origin: 0, platform: 0,
      uri, originalUri: uri, mimeType: `image/${ext}`, width: 160, height: 160,
      filename: `sticker-${id}.${ext}`, playableDuration: 0, createdUsingInAppCamera: false,
    }],
  })), 300);
}

const patched = new Map(); // module -> our sendStickers
let passing = false; // set while we call Discord, so nothing is intercepted twice

function pass(fn, self, args) {
  passing = true;
  try { return fn.apply(self, args); } finally { passing = false; }
}

function patchModule(actions, unpatch) {
  const sendStickersNow = actions.sendStickers;
  const sendMessageNow = actions.sendMessage;

  const sendStickers = (...args) => {
    if (passing) return sendStickersNow.apply(actions, args);
    const [channelId, ids, message] = args;
    note("sendStickers", message?.content, ids);
    if (!cfg.stickers || message?.content || ids?.length !== 1) return pass(sendStickersNow, actions, args);
    addStickerAttachment(channelId, ids[0]);
    return Promise.resolve();
  };

  const sendMessage = (...args) => {
    if (passing) return sendMessageNow.apply(actions, args);
    const [channelId, message, wait, options] = args;
    const content = message?.content ?? "";
    const uploads = options?.attachmentsToUpload || [];
    note("sendMessage", content, options?.stickerIds);
    const held = uploads.filter((u) => STICKER_FILE.test(u.filename));
    if (held.length) {
      const stickerIds = held.slice(0, 3).map((u) => u.filename.match(STICKER_FILE)[1]);
      const rest = uploads.filter((u) => !held.includes(u));
      if (rest.length) {
        return pass(sendMessageNow, actions, [channelId, message, wait, { ...options, stickerIds, attachmentsToUpload: rest }]);
      }
      const { attachmentsToUpload, onAttachmentUploadError, ...next } = options;
      return pass(sendStickersNow, actions, [channelId, stickerIds, message, next]);
    }
    const url = content.trim();
    if (!allowed.delete(url)) {
      for (const link of allowed) if (content.includes(link)) allowed.delete(link);
      if (cfg.gifs && !uploads.length && GIF_URL.test(url) && insert(url + " ")) {
        allowed.add(url);
        return Promise.resolve();
      }
    }
    return pass(sendMessageNow, actions, args);
  };

  define(actions, "sendStickers", sendStickers);
  define(actions, "sendMessage", sendMessage);
  patched.set(actions, sendStickers);
  unpatch.push(
    () => { if (actions.sendStickers === sendStickers) define(actions, "sendStickers", sendStickersNow); },
    () => { if (actions.sendMessage === sendMessage) define(actions, "sendMessage", sendMessageNow); });
}

// called several times: the send module may not be loaded yet when Discord starts
function patchSends(unpatch) {
  safe(() => {
    const f = valenced.modules.finders;
    for (const pair of f.lookupModules(f.filters.withProps("sendStickers"))) {
      safe(() => {
        const mod = typeof pair[0]?.sendStickers === "function" ? pair[0] : pair[0]?.default;
        if (mod?.sendStickers && mod?.sendMessage && !patched.has(mod)) patchModule(mod, unpatch);
      });
    }
  });
}

function status() {
  const active = [...patched].filter(([mod, fn]) => mod.sendStickers === fn).length;
  return [
    `version=1.0.7 gifs=${cfg.gifs} stickers=${cfg.stickers}`,
    `send modules=${patched.size} active=${active} input=${!!input}`,
    ...calls,
  ].join("\n");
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

    const unpatch = [...patchRender()];
    patchSends(unpatch);
    let tries = 0;
    const retry = setInterval(() => {
      patchSends(unpatch);
      if (++tries >= 30) clearInterval(retry);
    }, 2000);
    globalThis.__gsd = status;

    cleanup(() => {
      clearInterval(retry);
      patched.clear();
      delete globalThis.__gsd;
      unpatch.forEach((fn) => safe(fn));
      input = null;
      calls.length = 0;
      allowed.clear();
      lottieCache.clear();
    });
  },
});

return exports;
})({});