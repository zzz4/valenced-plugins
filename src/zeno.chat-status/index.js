(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const DEFAULTS = { platform: false, offline: true, ignoreSelf: false };
const LABELS = {
  en: {
    platform: ["Show platform", "Computer, phone, browser, console or VR icon in the color of the status"],
    offline: ["Show offline", "In big servers, Discord may report people as offline when it doesn't know"],
    ignoreSelf: ["Ignore myself", "Nothing on your own messages"],
  },
  fr: {
    platform: ["Afficher la plateforme", "Icône ordi, téléphone, navigateur, console ou VR, à la couleur du statut"],
    offline: ["Afficher hors ligne", "Dans les gros serveurs, Discord peut annoncer hors ligne quelqu'un dont il ignore le statut"],
    ignoreSelf: ["M'ignorer", "Rien sur tes propres messages"],
  },
};

const ICONS = {
  platform: ["ic_monitor"],
  offline: ["EyeIcon", "ic_eye"],
  ignoreSelf: ["UserIcon", "ic_person"],
};

// Same codes as StatusDot.java, 0 is no dot.
const CODES = { online: 1, idle: 2, dnd: 3, offline: 4, invisible: 4 };
// Someone on several platforms gets the first one here. Same codes as PlatformIcons.java.
// The icons are Discord's own assets: the first name this build has is used.
const PLATFORMS = [
  ["desktop", 1, ["ic_monitor"]],
  ["mobile", 2, ["StatusMobileOnline", "MobilePhoneIcon"]],
  ["web", 3, ["GlobeEarthIcon"]],
  ["embedded", 4, ["GameControllerIcon", "ic_playstation_device_ps5_32px"]],
  ["vr", 5, ["StatusVROnline", "VrHeadsetIcon"]],
];
const COLORS = [
  [["STATUS_ONLINE", "ICON_STATUS_ONLINE"], "#43A25A"],
  [["STATUS_IDLE", "ICON_STATUS_IDLE"], "#CA9654"],
  [["STATUS_DND", "ICON_STATUS_DND"], "#D83A42"],
  [["STATUS_OFFLINE", "ICON_STATUS_OFFLINE"], "#82838B"],
];
const MESSAGE_ROW = 1;
const MAX_MESSAGES = 2000; // must stay below MAX_MESSAGES in StatusHooks.java
const MAX_USERS = 500; // shortcut: the status of older authors stops updating, raise it if that shows

function Settings({ api }) {
  const h = valenced.react.React.createElement;
  const { ScrollView } = valenced.react.ReactNative;
  const { TableRow, TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;
  api.jsonStorage.use();
  const lang = String(valenced.discord.flux.Stores.LocaleStore?.locale).slice(0, 2);
  const labels = LABELS[lang] || LABELS.en;
  const cfg = { ...DEFAULTS, ...api.jsonStorage.cache };
  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(TableRowGroup, { title: "Chat Status" },
      Object.keys(DEFAULTS).map((key) => h(TableSwitchRow, {
        key,
        icon: h(TableRow.Icon, {
          source: ICONS[key].map((name) => valenced.assets.getAssetIdByName(name, "png")).find(Boolean),
        }),
        label: labels[key][0],
        subLabel: labels[key][1],
        value: cfg[key],
        onValueChange: (value) => api.jsonStorage.set({ [key]: value }),
      }))));
}

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULTS },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const RN = valenced.react.ReactNative;
    if (RN.Platform.OS !== "android") return; // plugin.jar draws the dots

    const S = valenced.discord.flux.Stores;
    const finders = valenced.modules.finders;
    const put = (data) =>
      valenced.modules.native.callNativeMethodSync("zeno.chat-status.put", [JSON.stringify(data)]);

    const sent = new Set(); // messages native knows
    const users = new Map(); // userId -> code native shows, least recently seen first
    // A chat that loads sends dozens of messages: they go to native together, just before their rows.
    let batch = null, batching = false, late = null;
    const flush = () => {
      clearTimeout(late);
      late = null;
      const data = batch;
      batch = null;
      if (data) attempt(() => put(data));
    };
    let timer = null;
    let failed = false;

    const attempt = (f) => {
      try { return f(); } catch (e) {
        if (!failed) console.warn("[Chat Status]", e);
        failed = true;
      }
    };

    const platformOf = (id, isMe, status) => {
      // Your own devices are sessions, not presences. This phone is one of them.
      const clients = isMe
        ? [["mobile", status], ...Object.values(S.SessionsStore?.getSessions?.() ?? {}).map((s) => [s?.clientInfo?.client, s?.status])]
        : Object.entries(S.PresenceStore.getClientStatus?.(id) ?? S.PresenceStore.getState?.()?.clientStatuses?.[id] ?? {});
      const on = (name, wanted) => clients.some(([client, state]) =>
        client === name && (wanted ? state === wanted : CODES[state] && CODES[state] < 4));
      return (PLATFORMS.find(([name]) => on(name, status)) ?? PLATFORMS.find(([name]) => on(name)))?.[1] ?? 0;
    };

    const codeOf = (id) => {
      // Webhooks have no user, so no status.
      if (!S.UserStore.getUser(id)) return 0;
      const cfg = { ...DEFAULTS, ...jsonStorage.cache };
      const isMe = id === S.UserStore.getCurrentUser()?.id;
      if (isMe && cfg.ignoreSelf) return 0;
      const status = isMe
        ? S.SelfPresenceStore?.getStatus?.() ?? S.PresenceStore.getStatus(id)
        : S.PresenceStore.getStatus(id);
      const code = CODES[status] || 0;
      if (code === 4) return cfg.offline ? 4 : 0;
      return code && cfg.platform ? code + 8 * platformOf(id, isMe, status) : code;
    };

    // Android has the app's images as drawables, named like their uri. Done at the first message, when assets are ready.
    let iconsSent = false;
    const sendIcons = () => {
      iconsSent = true;
      const icons = {};
      for (const [, code, names] of PLATFORMS) attempt(() => {
        const id = names.map((name) => valenced.assets.getAssetIdByName(name, "png")).find(Boolean);
        const uri = id && RN.Image.resolveAssetSource(id)?.uri;
        if (uri) icons[code] = uri.split("/").pop().replace(/\.\w+$/, "").toLowerCase();
      });
      put({ icons });
    };

    const onMessage = ({ id, authorId }) => {
      if (!iconsSent) attempt(sendIcons);
      const data = batch ?? {};
      if (!sent.has(id)) {
        if (sent.size >= MAX_MESSAGES) sent.clear();
        (data.messages ??= {})[id] = authorId;
      }
      // refresh keeps the known ones up to date
      const code = users.get(authorId) || codeOf(authorId);
      if (users.get(authorId) !== code) (data.users ??= {})[authorId] = code;
      if (data.messages || data.users) {
        batch = data;
        if (!batching) flush();
        else late ??= setTimeout(flush, 0);
      }
      sent.add(id);
      users.delete(authorId);
      users.set(authorId, code);
      if (users.size > MAX_USERS) users.delete(users.keys().next().value);
    };

    const refresh = () => {
      timer = null;
      attempt(() => {
        const changed = {};
        for (const [id, old] of users) {
          const code = codeOf(id);
          if (code !== old) changed[id] = code;
        }
        if (!Object.keys(changed).length) return;
        flush();
        put({ users: changed });
        for (const id in changed) users.set(id, changed[id]);
      });
    };
    // PresenceStore changes many times a second in big servers.
    const schedule = () => { timer ??= setTimeout(refresh, 1000); };

    const sendColors = () => attempt(() => {
      const T = attempt(() => valenced.discord.common.tokens.Tokens.default);
      put({
        colors: [0, ...COLORS.map(([names, fallback]) => {
          const token = names.map((name) => T?.colors?.[name]).find(Boolean);
          const color = token && attempt(() => T.internal.resolveSemanticColor(S.ThemeStore.theme, token));
          return RN.processColor(color) ?? RN.processColor(fallback);
        })],
      });
    });
    sendColors();

    const listen = (store, f) => {
      if (!store) return;
      store.addChangeListener(f);
      cleanup(() => store.removeChangeListener(f));
    };
    listen(S.ThemeStore, sendColors);
    listen(S.PresenceStore, schedule);
    listen(S.SelfPresenceStore, schedule);
    listen(S.SessionsStore, schedule);

    const unsubscribe = jsonStorage.subscribe?.(schedule);
    if (typeof unsubscribe === "function") cleanup(unsubscribe);

    cleanup(
      () => { clearTimeout(timer); clearTimeout(late); },
      finders.getModules(finders.filters.withProps("Commands"), ({ Commands }) => {
        if (batching || typeof Commands?.updateRows !== "function") return;
        batching = true;
        cleanup(valenced.patcher.before(Commands, "updateRows", (args) => { flush(); return args; }));
      }),
      finders.getModules(finders.filters.withName("RowManager"), ({ prototype }) => {
        cleanup(valenced.patcher.after(prototype, "generate", (row) => {
          const message = row?.type === MESSAGE_ROW ? row.message : null;
          if (message?.id && message.authorId) attempt(() => onMessage(message));
          return row;
        }));
      }),
    );
  },
});

return exports;
})({});
