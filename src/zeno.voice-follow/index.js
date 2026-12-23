(function (exports) {
const DEFAULT_CFG = { targetId: "", leaveWithTarget: false };
const CONNECT = BigInt(1 << 20), VIEW = BigInt(1 << 10), MOVE = BigInt(1 << 24);

let cfg = { ...DEFAULT_CFG };
let storage = null;
let following = false;
let lastChannelId = null;
let timer = null;
let logs = [];
const listeners = new Set();

const safe = (fn) => { try { return fn(); } catch { return null; } };
const store = (name) => safe(() => valenced.discord.flux.getStore(name));
const emit = () => listeners.forEach((fn) => fn());
const log = (msg) => {
  logs = [`[${new Date().toTimeString().slice(0, 8)}] ${msg}`, ...logs].slice(0, 30);
  emit();
};
const save = (patch) => {
  cfg = { ...cfg, ...patch };
  safe(() => storage?.set?.(cfg));
  emit();
};

const myId = () => safe(() => store("UserStore").getCurrentUser().id);
const voiceState = (userId) => safe(() => store("VoiceStateStore").getVoiceStateForUser(userId));
const channelOf = (userId) => voiceState(userId)?.channelId ?? null;
const channelLabel = (id) => {
  const channel = safe(() => store("ChannelStore").getChannel(id));
  const guild = channel?.guild_id && safe(() => store("GuildStore").getGuild(channel.guild_id));
  const name = channel?.name || (channel ? "Private call" : id);
  return guild ? `${guild.name} · ${name}` : name;
};

function voiceActions() {
  return safe(() => {
    const f = valenced.modules.finders;
    let fallback = null;
    for (const pair of f.lookupModules(f.filters.withProps("selectVoiceChannel"))) {
      const mod = pair[0]?.selectVoiceChannel ? pair[0] : pair[0]?.default;
      if (!mod?.selectVoiceChannel) continue;
      if (mod.disconnect) return mod;
      fallback = fallback || mod;
    }
    return fallback;
  });
}

function blockReason(channelId) {
  const channel = safe(() => store("ChannelStore").getChannel(channelId));
  if (!channel?.guild_id) return null;
  const perms = store("PermissionStore");
  const can = (p) => safe(() => perms.can(p, channel));
  if (can(VIEW) === false) return "no access";
  if (can(CONNECT) === false) return "no Connect permission";
  const states = safe(() => store("VoiceStateStore").getVoiceStatesForChannel(channelId)) || {};
  const count = Object.keys(states).length;
  if (channel.userLimit > 0 && count >= channel.userLimit && !states[myId()] && !can(MOVE)) {
    return "channel full";
  }
  return null;
}

function join(channelId) {
  if (!channelId || channelOf(myId()) === channelId) return;
  const reason = blockReason(channelId);
  if (reason) return log(`Can't join ${channelLabel(channelId)}: ${reason}`);
  const actions = voiceActions();
  if (!actions) return log("Voice actions not found");
  safe(() => actions.selectVoiceChannel(channelId));
}

function onTarget(channelId) {
  if (!following || channelId === lastChannelId) return;
  lastChannelId = channelId;
  if (channelId) {
    log(`Target → ${channelLabel(channelId)}`);
    join(channelId);
  } else {
    log("Target left voice");
    if (cfg.leaveWithTarget && channelOf(myId())) {
      const actions = voiceActions();
      safe(() => (actions.disconnect ? actions.disconnect() : actions.selectVoiceChannel(null)));
    }
  }
}

const onVoiceStates = ({ voiceStates }) => {
  for (const s of voiceStates || []) {
    if (s.userId === cfg.targetId) onTarget(s.channelId ?? null);
  }
};

function setFollowing(on) {
  following = on && /^\d{17,20}$/.test(cfg.targetId) && cfg.targetId !== myId();
  clearInterval(timer);
  timer = null;
  lastChannelId = null;
  if (following) {
    log("Follow started");
    onTarget(channelOf(cfg.targetId));
    // fallback in case an event is missed
    timer = setInterval(() => onTarget(channelOf(cfg.targetId)), 2000);
  } else {
    log(on ? "Enter a valid user ID (not yours)" : "Follow stopped");
  }
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, TextInput, Pressable, Switch, Image } = valenced.react.ReactNative;
  const [, setTick] = React.useState(0);
  api.jsonStorage.use();
  React.useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    const refresh = setInterval(bump, 2000);
    return () => { listeners.delete(bump); clearInterval(refresh); };
  }, []);

  const id = cfg.targetId;
  const user = safe(() => store("UserStore").getUser(id));
  const channelId = id ? channelOf(id) : null;
  const card = { backgroundColor: "#2B2D31", borderRadius: 12, padding: 14, marginBottom: 12 };
  const text = { color: "#F2F3F5", fontSize: 15 };
  const muted = { color: "#B5BAC1", fontSize: 13 };

  return h(ScrollView, { contentContainerStyle: { padding: 16 }, keyboardShouldPersistTaps: "handled" },
    h(View, { style: card },
      h(Text, { style: muted }, "User ID"),
      h(TextInput, {
        value: id,
        keyboardType: "number-pad",
        placeholder: "Discord user ID",
        placeholderTextColor: "#80848E",
        style: { ...text, backgroundColor: "#1E1F22", borderRadius: 8, padding: 10, marginTop: 6 },
        onChangeText: (value) => {
          if (following) setFollowing(false);
          save({ targetId: value.replace(/\D/g, "") });
        },
      })),
    !!id && h(Pressable, { style: { ...card, flexDirection: "row", alignItems: "center" }, onPress: () => join(channelId) },
      !!user?.avatar && h(Image, {
        source: { uri: `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.png?size=96` },
        style: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
      }),
      h(View, { style: { flex: 1 } },
        h(Text, { style: { ...text, fontWeight: "700" } }, user?.globalName || user?.username || "Unknown user"),
        h(Text, { style: muted }, channelId ? `${channelLabel(channelId)} (tap to join)` : "Not in voice"))),
    h(View, { style: { ...card, flexDirection: "row", alignItems: "center" } },
      h(Text, { style: { ...text, flex: 1 } }, "Disconnect with target"),
      h(Switch, { value: cfg.leaveWithTarget, onValueChange: (v) => save({ leaveWithTarget: v }) })),
    h(Pressable, {
      style: { backgroundColor: following ? "#DA373C" : "#248046", borderRadius: 10, padding: 14, alignItems: "center", marginBottom: 12 },
      onPress: () => setFollowing(!following),
    }, h(Text, { style: { ...text, color: "#FFFFFF", fontWeight: "700" } }, following ? "Stop follow" : "Start follow")),
    h(View, { style: card },
      h(Text, { style: { ...muted, marginBottom: 6 } }, "Logs"),
      h(Text, { style: muted, selectable: true }, logs.join("\n") || "No logs")));
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    storage = jsonStorage;
    const apply = (data) => { cfg = { ...DEFAULT_CFG, ...(data || jsonStorage?.cache) }; emit(); };
    const loaded = safe(() => jsonStorage?.get?.());
    if (loaded?.then) loaded.then(apply).catch(() => {});
    else apply(loaded);

    const flux = store("VoiceStateStore")?._dispatcher;
    safe(() => flux.subscribe("VOICE_STATE_UPDATES", onVoiceStates));

    cleanup(() => {
      safe(() => flux.unsubscribe("VOICE_STATE_UPDATES", onVoiceStates));
      clearInterval(timer);
      timer = null;
      following = false;
      logs = [];
      listeners.clear();
      storage = null;
    });
  },
});

return exports;
})({});
