(function (exports) {
const DEFAULT_CFG = { gifs: true, stickers: true };
const GIF_URL = /^https?:\/\/(?:(?:www\.)?tenor\.com\/view\/|(?:media\d*|c)\.tenor\.com\/|(?:www\.|media\d*\.)?giphy\.com\/|(?:static\.)?klipy\.com\/|(?:media|cdn)\.discordapp\.(?:net|com)\/\S+\.(?:gif|mp4))\S*$/i;

let cfg = { ...DEFAULT_CFG };
let input = null;
let lastEvent = "Nothing intercepted yet";
const allowed = new Set(); // GIF links already placed in the input bar
const pending = new Map(); // channelId -> [{ marker, id }]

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
  for (const pair of f.lookupModules(f.filters.withProps("sendMessage", "sendStickers"))) {
    const mod = pair[0]?.sendMessage ? pair[0] : pair[0]?.default;
    if (mod?.sendMessage && mod?.sendStickers) return mod;
  }
  return null;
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
function replace(obj, key, hook) {
  const orig = obj[key];
  const wrapper = function (...args) { return hook(args, orig); };
  const set = (value) => {
    safe(() => { obj[key] = value; });
    if (obj[key] !== value) Object.defineProperty(obj, key, { configurable: true, writable: true, value });
  };
  set(wrapper);
  return () => { if (obj[key] === wrapper) set(orig); };
}

function patchSends(actions) {
  const sendMessage = replace(actions, "sendMessage", (args, orig) => {
    const [channelId, message, wait, options] = args;
    let content = message?.content ?? "";
    const queued = (pending.get(channelId) || []).filter((s) => content.includes(s.marker));
    if (queued.length) {
      for (const s of queued) content = content.replace(s.marker, "");
      pending.delete(channelId);
      const stickerIds = queued.map((s) => s.id).slice(0, 3);
      return Reflect.apply(orig, actions, [channelId, { ...message, content: content.trim() }, wait, { ...options, stickerIds }]);
    }
    const url = content.trim();
    if (cfg.gifs && GIF_URL.test(url) && !allowed.has(url) && insert(url + " ")) {
      allowed.add(url);
      lastEvent = "GIF placed in the input bar";
      return Promise.resolve();
    }
    return Reflect.apply(orig, actions, args);
  });

  const sendStickers = replace(actions, "sendStickers", (args, orig) => {
    const [channelId, ids, message] = args;
    // messages that already carry text (e.g. QuickMessages) are sent as usual
    if (cfg.stickers && !message?.content && ids?.length === 1) {
      const id = ids[0];
      const sticker = safe(() => valenced.discord.flux.getStore("StickersStore").getStickerById(id));
      const marker = `[sticker: ${sticker?.name || id}]`;
      if (insert(marker)) {
        const list = (pending.get(channelId) || []).filter((s) => s.marker !== marker);
        pending.set(channelId, [...list, { marker, id }]);
        lastEvent = "Sticker placed in the input bar";
        return Promise.resolve();
      }
    }
    return Reflect.apply(orig, actions, args);
  });
  return [sendMessage, sendStickers];
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, Switch } = valenced.react.ReactNative;
  const [, setTick] = React.useState(0);
  api.jsonStorage.use();
  const row = (key, label) =>
    h(View, { style: { flexDirection: "row", alignItems: "center", padding: 16 } },
      h(Text, { style: { flex: 1, color: "#F2F3F5", fontSize: 16 } }, label),
      h(Switch, {
        value: cfg[key],
        onValueChange: (v) => {
          cfg = { ...cfg, [key]: v };
          safe(() => api.jsonStorage.set(cfg));
          setTick((n) => n + 1);
        },
      }));
  return h(View, null,
    row("gifs", "Hold GIFs"),
    row("stickers", "Hold stickers"),
    h(Text, { style: { color: "#B5BAC1", padding: 16 } },
      `${lastEvent}. Input bar ${input ? "found" : "not found, open a chat first"}.`));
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

    const actions = findMessageActions();
    const unpatch = [...patchInput(), ...(actions ? patchSends(actions) : [])];
    if (!actions) lastEvent = "Message functions not found";

    cleanup(() => {
      unpatch.forEach((fn) => safe(fn));
      input = null;
      allowed.clear();
      pending.clear();
    });
  },
});

return exports;
})({});