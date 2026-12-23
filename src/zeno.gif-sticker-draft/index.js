(function (exports) {
const DEFAULT_CFG = { gifs: true, stickers: true };
const GIF_URL = /^https?:\/\/(?:(?:www\.)?tenor\.com\/view\/|(?:media\d*|c)\.tenor\.com\/|(?:www\.|media\d*\.)?giphy\.com\/|(?:static\.)?klipy\.com\/|(?:media|cdn)\.discordapp\.(?:net|com)\/\S+\.(?:gif|mp4))\S*$/i;

let cfg = { ...DEFAULT_CFG };
let input = null;
const allowed = new Set(); // GIF links already placed in the input bar
const pending = new Map(); // channelId -> [{ marker, id }]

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

function holdSticker(channelId, id) {
  if (!input) return false;
  const marker = `[sticker: ${safe(() => flux("StickersStore").getStickerById(id).name) || id}]`;
  const draft = safe(() => flux("DraftStore").getDraft(channelId, 0)) || "";
  const list = (pending.get(channelId) || []).filter((s) => s.marker !== marker);
  pending.set(channelId, [...list, { marker, id }]);
  // the sticker picker saves the draft right after this call, so write afterwards
  setTimeout(() => safe(() => {
    const before = draft.replace(marker, "").trim();
    input.setText(before ? `${before} ${marker}` : marker);
    input.flushPendingDraftSave?.();
  }), 300);
  return true;
}

function patchInput() {
  const R = valenced.react.ReactJSXRuntime;
  const hook = (args, orig) => {
    const [type, props] = args;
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
  return [valenced.patcher.instead(R, "jsx", hook), valenced.patcher.instead(R, "jsxs", hook)];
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
  if (typeof actions.sendMessage === "function") {
    unpatch.push(replace(actions, "sendMessage", (args, orig) => {
      const [channelId, message, wait, options] = args;
      let content = message?.content ?? "";
      const ids = options?.stickerIds || message?.stickerIds;
      note("sendMessage", content, ids);
      const queued = (pending.get(channelId) || []).filter((s) => content.includes(s.marker));
      if (queued.length) {
        for (const s of queued) content = content.replace(s.marker, "");
        pending.delete(channelId);
        const stickerIds = queued.map((s) => s.id).slice(0, 3);
        return orig(channelId, { ...message, content: content.trim() }, wait, { ...options, stickerIds });
      }
      // the mobile sticker picker can go straight through sendMessage
      if (cfg.stickers && !content.trim() && ids?.length === 1 && holdSticker(channelId, ids[0])) {
        return Promise.resolve();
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
      row("stickers", "Stickers", "Put the sticker in the input bar", "StickerIcon")),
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
      pending.clear();
    });
  },
});

return exports;
})({});