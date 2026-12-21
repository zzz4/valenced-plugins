(function (exports) {
const DEFAULT_CFG = {
  enabled: true,
  sound: null, // { soundId, name, guildId, guildName, emojiId, emojiName, volume, isNitroPack }
  delayMs: 500,
  nitroBlocked: false,
};

const DELAY_OPTIONS = [0, 300, 500, 800, 1200, 2000];

const MOD = {
  USER_STORE: 1389,
  GUILD_STORE: 5059,
  SELECTED_CHANNEL_STORE: 5091,
  SOUNDBOARD_STORE: 5397,
  RTC_STORE: 5398,
  FLUX: 572,
  REST: 1287,
  PREMIUM_UTILS: 2179,
  SOUNDBOARD_CONST: 6690,
  SOUNDBOARD_NITRO: 6693,
  SOUNDBOARD_ACTIONS: 11758,
  CAN_USE_EVERYWHERE_ALT: 13905,
  SOUNDBOARD_UTILS: 14370,
};

const isFrench = () => {
  try {
    return /^fr/i.test(Intl.DateTimeFormat().resolvedOptions().locale || "");
  } catch {
    return false;
  }
};

const S = isFrench()
  ? {
      general: "Général",
      enabledLabel: "Jouer à l'arrivée en vocal",
      enabledSub: "Se déclenche aussi en changeant de salon vocal",
      selectedTitle: "Son sélectionné",
      noSound: "Aucun son sélectionné",
      discordDefault: "Discord (de base)",
      nitroPack: "Pack Nitro",
      pausedNoNitro: "En pause — Nitro requis",
      preview: "Écouter (preview)",
      previewStop: "Arrêter l'aperçu",
      clear: "Retirer le son",
      refresh: "Rafraîchir les sons",
      refreshSub: "Recharge la liste des soundboards",
      delayLabel: "Délai après connexion",
      searchPlaceholder: "Rechercher un son ou un serveur...",
      defaultGroup: "Sons Discord de base",
      nitroGroup: "Packs Nitro",
      serverGroup: "Sons de serveurs",
      showLockedServers: "Afficher les sons de serveurs (verrouillés sans Nitro)",
      unavailable: "Indisponible",
      nitroRequiredBadge: "Nitro",
      loading: "Chargement des sons...",
      emptyDefault: "Aucun son chargé. Clique sur « Rafraîchir les sons ».",
      emptySearch: "Aucun résultat.",
      nitroLostTitle: "Join Soundboard",
      nitroLostBody: (name) =>
        `Tu n'as plus Nitro : le soundboard « ${name} » a été désactivé automatiquement. Il restera coupé tant que Nitro n'est pas actif ou que tu ne choisis pas un son de base Discord.`,
      ignore: "Ignorer",
      openSettings: "Paramètres du plugin",
      openSettingsFallback:
        "Ouvre : Paramètres → Valenced → Plugins → Join Soundboard",
      nitroLockedAlertTitle: "Nitro requis",
      nitroLockedAlertBody:
        "Sans Nitro, seuls les sons de base Discord peuvent être joués.",
      previewErrTitle: "Aperçu impossible",
      previewErrBody: "Discord n'a pas pu lire ce son localement.",
      selectedTag: "Actif",
      countSounds: (n) => `${n} son${n > 1 ? "s" : ""}`,
    }
  : {
      general: "General",
      enabledLabel: "Play on voice join",
      enabledSub: "Also triggers when switching voice channels",
      selectedTitle: "Selected sound",
      noSound: "No sound selected",
      discordDefault: "Discord (default)",
      nitroPack: "Nitro Pack",
      pausedNoNitro: "Paused — Nitro required",
      preview: "Preview sound",
      previewStop: "Stop preview",
      clear: "Clear sound",
      refresh: "Refresh sounds",
      refreshSub: "Reload soundboard list",
      delayLabel: "Delay after connect",
      searchPlaceholder: "Search sound or server...",
      defaultGroup: "Default Discord sounds",
      nitroGroup: "Nitro packs",
      serverGroup: "Server sounds",
      showLockedServers: "Show server sounds (locked without Nitro)",
      unavailable: "Unavailable",
      nitroRequiredBadge: "Nitro",
      loading: "Loading sounds...",
      emptyDefault: "No sounds loaded yet. Tap \"Refresh sounds\".",
      emptySearch: "No matches.",
      nitroLostTitle: "Join Soundboard",
      nitroLostBody: (name) =>
        `You no longer have Nitro, so "${name}" has been automatically disabled. It will stay paused until you get Nitro again or pick a default Discord sound.`,
      ignore: "Ignore",
      openSettings: "Plugin Settings",
      openSettingsFallback:
        "Go to: Settings → Valenced → Plugins → Join Soundboard",
      nitroLockedAlertTitle: "Nitro required",
      nitroLockedAlertBody:
        "Without Nitro, only default Discord sounds can be used.",
      previewErrTitle: "Preview failed",
      previewErrBody: "Discord could not play this sound locally.",
      selectedTag: "Active",
      countSounds: (n) => `${n} sound${n === 1 ? "" : "s"}`,
    };

let cfg = Object.assign({}, DEFAULT_CFG);
let storageHandle = null;
let storageReady = false;
let nitroAlertShown = false;
let nitroCheckTimer = null;
let nitroPollTimer = null;
let playTimer = null;
let pendingChannelId = null;
let lastJoinedChannelId = null;
let lastPreviewSoundId = null;

const diag = {
  hasNitro: null,
  nitroBlocked: false,
  lastEvent: null,
  lastPlayed: null,
  lastSkip: null,
  lastErr: null,
  lastHttpStatus: null,
};

const safeGet = (fn) => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};

const getMod = (id) =>
  safeGet(() => valenced.modules.metro.getInitializedModuleExports(id));

const unwrapMod = (id) => {
  const m = getMod(id);
  if (!m) return undefined;
  const d = safeGet(() => Object.getOwnPropertyDescriptor(m, "default")?.value);
  return d !== undefined ? d : m;
};

const getDefaultGuildId = () =>
  String(getMod(MOD.SOUNDBOARD_CONST)?.DEFAULT_SOUND_GUILD_ID ?? "0");

const getCurrentUser = () =>
  safeGet(() => unwrapMod(MOD.USER_STORE)?.getCurrentUser?.()) || null;

const getVoiceChannelId = () =>
  safeGet(() => unwrapMod(MOD.SELECTED_CHANNEL_STORE)?.getVoiceChannelId?.()) || null;

const getChannelById = (channelId) => {
  if (!channelId) return null;
  return (
    safeGet(() => valenced.discord.flux.getStore("ChannelStore")?.getChannel?.(channelId)) ||
    null
  );
};

const getGuildName = (guildId) => {
  if (!guildId || String(guildId) === getDefaultGuildId()) return S.discordDefault;
  const g = safeGet(() => unwrapMod(MOD.GUILD_STORE)?.getGuild?.(guildId));
  return g?.name || String(guildId);
};

const normalizeConfig = (raw) => {
  const src = raw && typeof raw === "object" ? raw : {};
  let sound = null;
  if (src.sound && typeof src.sound === "object" && src.sound.soundId) {
    sound = {
      soundId: String(src.sound.soundId),
      name: String(src.sound.name || src.sound.soundId),
      guildId: String(src.sound.guildId ?? getDefaultGuildId()),
      guildName: src.sound.guildName ? String(src.sound.guildName) : "",
      emojiId: src.sound.emojiId ? String(src.sound.emojiId) : null,
      emojiName: src.sound.emojiName ? String(src.sound.emojiName) : null,
      volume: typeof src.sound.volume === "number" ? src.sound.volume : 1,
      isNitroPack: Boolean(src.sound.isNitroPack),
    };
  }
  const delayMs =
    typeof src.delayMs === "number" && src.delayMs >= 0 && src.delayMs <= 10000
      ? Math.round(src.delayMs)
      : DEFAULT_CFG.delayMs;
  return {
    enabled: src.enabled !== false,
    sound,
    delayMs,
    nitroBlocked: Boolean(src.nitroBlocked),
  };
};

const saveConfig = (next) => {
  cfg = normalizeConfig(next);
  diag.nitroBlocked = cfg.nitroBlocked;
  try {
    const res = storageHandle?.set?.(cfg);
    if (res && typeof res.catch === "function") res.catch(() => {});
  } catch (e) {
    diag.lastErr = "save: " + String(e?.message || e);
  }
};

const hasNitroForSoundboard = (user) => {
  const u = user || getCurrentUser();
  if (!u || !u.id) return null;

  const prem = unwrapMod(MOD.PREMIUM_UTILS);
  const alt = getMod(MOD.CAN_USE_EVERYWHERE_ALT);

  const fnEvery = prem?.canUseSoundboardEverywhere || alt?.canUseSoundboardEverywhere;
  if (typeof fnEvery === "function") {
    const r = safeGet(() => fnEvery(u));
    if (typeof r === "boolean") return r;
  }

  if (typeof prem?.isPremium === "function") {
    const r = safeGet(() => prem.isPremium(u));
    if (typeof r === "boolean") return r;
  }

  if (typeof u.premiumType === "number") return u.premiumType > 0;
  if (u.premiumType === null) return false;
  return null;
};

const isNitroPackSound = (sound) => {
  if (!sound) return false;
  const nMod = getMod(MOD.SOUNDBOARD_NITRO);
  if (typeof nMod?.isNitroPremiumSound === "function") {
    if (safeGet(() => nMod.isNitroPremiumSound(sound))) return true;
  }
  if (nMod?.NitroPremiumSoundIds) {
    const vals = Object.values(nMod.NitroPremiumSoundIds).map(String);
    if (vals.includes(String(sound.soundId))) return true;
  }
  return Boolean(sound.isNitroPack);
};

const soundRequiresNitro = (sound) => {
  if (!sound) return false;
  if (String(sound.guildId ?? getDefaultGuildId()) !== getDefaultGuildId()) return true;
  return isNitroPackSound(sound);
};

const showNitroLostAlert = (soundName) => {
  const Alert = safeGet(() => valenced.react.ReactNative.Alert);
  if (!Alert || typeof Alert.alert !== "function") return;
  Alert.alert(S.nitroLostTitle, S.nitroLostBody(soundName), [
    { text: S.ignore, style: "cancel" },
    {
      text: S.openSettings,
      onPress: () => {
        Alert.alert(S.openSettings, S.openSettingsFallback);
      },
    },
  ]);
};

const checkNitroState = (allowAlert) => {
  if (!storageReady) return null;
  const user = getCurrentUser();
  const hasNitro = hasNitroForSoundboard(user);
  diag.hasNitro = hasNitro;
  if (hasNitro === null) return null;

  if (!cfg.sound) {
    if (cfg.nitroBlocked) saveConfig(Object.assign({}, cfg, { nitroBlocked: false }));
    return hasNitro;
  }

  const needsNitro = soundRequiresNitro(cfg.sound);
  if (!needsNitro) {
    if (cfg.nitroBlocked) saveConfig(Object.assign({}, cfg, { nitroBlocked: false }));
    return hasNitro;
  }

  if (hasNitro) {
    if (cfg.nitroBlocked) {
      saveConfig(Object.assign({}, cfg, { nitroBlocked: false }));
    }
    return true;
  }

  if (!cfg.nitroBlocked) {
    saveConfig(Object.assign({}, cfg, { nitroBlocked: true }));
  }

  if (allowAlert && !nitroAlertShown) {
    nitroAlertShown = true;
    const soundName = cfg.sound.name;
    if (nitroCheckTimer !== null) clearTimeout(nitroCheckTimer);
    nitroCheckTimer = setTimeout(() => {
      nitroCheckTimer = null;
      showNitroLostAlert(soundName);
    }, 450);
  }
  return false;
};

const resolveLiveSound = (soundMeta) => {
  if (!soundMeta) return null;
  const store = unwrapMod(MOD.SOUNDBOARD_STORE);
  const live = safeGet(() => store?.getSoundById?.(soundMeta.soundId));
  return live || soundMeta;
};

const clearPlayTimer = () => {
  if (playTimer !== null) {
    clearTimeout(playTimer);
    playTimer = null;
  }
};

const sendSoundToChannel = (channelId) => {
  if (!cfg.enabled) {
    diag.lastSkip = "disabled";
    return;
  }
  if (!cfg.sound) {
    diag.lastSkip = "no-sound";
    return;
  }
  if (getVoiceChannelId() !== channelId) {
    diag.lastSkip = "left-before-delay";
    return;
  }

  const user = getCurrentUser();
  const hasNitro = hasNitroForSoundboard(user);
  diag.hasNitro = hasNitro;

  if (soundRequiresNitro(cfg.sound) && hasNitro === false) {
    diag.lastSkip = "nitro-lost";
    checkNitroState(true);
    return;
  }
  if (cfg.nitroBlocked) {
    if (soundRequiresNitro(cfg.sound) && hasNitro === true) {
      saveConfig(Object.assign({}, cfg, { nitroBlocked: false }));
    } else {
      diag.lastSkip = "nitro-blocked";
      return;
    }
  }

  const live = resolveLiveSound(cfg.sound);
  if (live && live.available === false) {
    diag.lastSkip = "unavailable";
    return;
  }

  const channelObj = getChannelById(channelId);
  const utils = getMod(MOD.SOUNDBOARD_UTILS);
  if (user && channelObj && typeof utils?.canUseSoundboardSound === "function") {
    const allowed = safeGet(() => utils.canUseSoundboardSound(user, live, channelObj));
    if (allowed === false) {
      diag.lastSkip = "cannot-use-sound";
      return;
    }
  }

  const defaultGid = getDefaultGuildId();
  const soundGid = String(live.guildId ?? cfg.sound.guildId ?? defaultGid);
  const body = {
    sound_id: String(live.soundId ?? cfg.sound.soundId),
    emoji_id: live.emojiId ?? cfg.sound.emojiId ?? null,
    emoji_name: live.emojiName ?? cfg.sound.emojiName ?? null,
  };
  if (soundGid && soundGid !== defaultGid) {
    body.source_guild_id = soundGid;
  }

  const rest = getMod(MOD.REST);
  const postFn =
    typeof rest?.HTTP?.post === "function"
      ? (opts) => rest.HTTP.post(opts)
      : typeof rest?.post === "function"
      ? (opts) => rest.post(opts)
      : null;

  if (!postFn) {
    diag.lastErr = "rest unavailable";
    return;
  }

  const url = `/channels/${channelId}/send-soundboard-sound`;
  diag.lastPlayed = `${body.sound_id}@${channelId}`;
  diag.lastSkip = null;
  diag.lastErr = null;

  try {
    const p = postFn({ url, body, rejectWithError: true });
    if (p && typeof p.then === "function") {
      p.then((res) => {
        diag.lastHttpStatus = res?.status ?? 200;
      }).catch((err) => {
        diag.lastHttpStatus = err?.status ?? null;
        diag.lastErr = "http: " + String(err?.body?.message || err?.message || err);
      });
    }
  } catch (e) {
    diag.lastErr = "post: " + String(e?.message || e);
  }
};

const schedulePlay = (channelId) => {
  clearPlayTimer();
  if (!cfg.enabled || !cfg.sound) return;
  const delay = Math.max(0, cfg.delayMs || 0);
  if (delay === 0) {
    sendSoundToChannel(channelId);
  } else {
    playTimer = setTimeout(() => {
      playTimer = null;
      sendSoundToChannel(channelId);
    }, delay);
  }
};

const onVoiceChannelSelect = (event) => {
  if (!event || event.channelId === undefined) return;
  diag.lastEvent = `VCS:${event.currentVoiceChannelId || "null"}->${event.channelId || "null"}`;
  if (!event.channelId) {
    clearPlayTimer();
    pendingChannelId = null;
    lastJoinedChannelId = null;
    return;
  }
  if (event.channelId !== event.currentVoiceChannelId) {
    clearPlayTimer();
    pendingChannelId = event.channelId;
    lastJoinedChannelId = null;
  }
};

const onRtcConnectionState = (event) => {
  if (!event) return;
  if (event.context && event.context !== "default") return;
  diag.lastEvent = `RTC:${event.state}@${event.channelId || "null"}`;

  if (event.state === "DISCONNECTED" && !event.willReconnect) {
    clearPlayTimer();
    if (!getVoiceChannelId() || event.channelId === lastJoinedChannelId) {
      lastJoinedChannelId = null;
      pendingChannelId = null;
    }
    return;
  }

  if (event.state === "RTC_CONNECTED" && event.channelId) {
    const isExpectedJoin =
      pendingChannelId === event.channelId || lastJoinedChannelId !== event.channelId;
    if (isExpectedJoin) {
      lastJoinedChannelId = event.channelId;
      pendingChannelId = null;
      schedulePlay(event.channelId);
    }
  }
};

const onCurrentUserUpdate = () => {
  checkNitroState(true);
};

const onConnectionOpen = () => {
  checkNitroState(true);
};

const fetchSounds = () => {
  try {
    const acts = getMod(MOD.SOUNDBOARD_ACTIONS);
    if (typeof acts?.maybeFetchSoundboardSounds === "function") {
      acts.maybeFetchSoundboardSounds();
    }
    const flux = unwrapMod(MOD.FLUX);
    const gs = unwrapMod(MOD.GUILD_STORE);
    const gids = safeGet(() => Object.keys(gs?.getGuilds?.() || {})) || [];
    if (gids.length && typeof flux?.dispatch === "function") {
      flux.dispatch({ type: "REQUEST_SOUNDBOARD_SOUNDS", guildIds: gids });
    }
  } catch (e) {
    diag.lastErr = "fetch: " + String(e?.message || e);
  }
};

const stopPreview = () => {
  if (!lastPreviewSoundId) return;
  try {
    getMod(MOD.SOUNDBOARD_ACTIONS)?.stopSoundLocally?.(lastPreviewSoundId);
  } catch {}
  lastPreviewSoundId = null;
};

const previewSound = (sound) => {
  if (!sound) return;
  const acts = getMod(MOD.SOUNDBOARD_ACTIONS);
  const Alert = safeGet(() => valenced.react.ReactNative.Alert);
  stopPreview();
  try {
    const live = resolveLiveSound(sound);
    if (typeof acts?.playSoundLocally !== "function") {
      Alert?.alert?.(S.previewErrTitle, S.previewErrBody);
      return;
    }
    const chId = getVoiceChannelId() || undefined;
    acts.playSoundLocally(live, chId);
    lastPreviewSoundId = String(live.soundId ?? sound.soundId);
  } catch (e) {
    diag.lastErr = "preview: " + String(e?.message || e);
    Alert?.alert?.(S.previewErrTitle, S.previewErrBody);
  }
};

const collectSounds = () => {
  const store = unwrapMod(MOD.SOUNDBOARD_STORE);
  const defaultGid = getDefaultGuildId();
  const seen = new Set();
  const defaults = [];
  const nitroPacks = [];
  const serversMap = new Map();

  const normalizeEntry = (raw, fallbackGid, forceNitroPack) => {
    if (!raw || !raw.soundId) return null;
    const gid = String(raw.guildId ?? fallbackGid ?? defaultGid);
    const isPack = Boolean(forceNitroPack) || isNitroPackSound(raw);
    return {
      soundId: String(raw.soundId),
      name: String(raw.name || raw.soundId),
      guildId: gid,
      guildName: gid === defaultGid ? (isPack ? S.nitroPack : S.discordDefault) : getGuildName(gid),
      emojiId: raw.emojiId ? String(raw.emojiId) : null,
      emojiName: raw.emojiName ? String(raw.emojiName) : null,
      volume: typeof raw.volume === "number" ? raw.volume : 1,
      available: raw.available !== false,
      isNitroPack: isPack,
    };
  };

  const rawDefaults = safeGet(() => store?.getSoundsForGuild?.(defaultGid));
  if (Array.isArray(rawDefaults)) {
    for (const s of rawDefaults) {
      const entry = normalizeEntry(s, defaultGid, false);
      if (!entry || seen.has(entry.soundId)) continue;
      seen.add(entry.soundId);
      if (entry.isNitroPack) nitroPacks.push(entry);
      else defaults.push(entry);
    }
  }

  const rawPremium = safeGet(() => store?.getPremiumSounds?.());
  if (Array.isArray(rawPremium)) {
    for (const s of rawPremium) {
      const entry = normalizeEntry(s, defaultGid, true);
      if (!entry || seen.has(entry.soundId)) continue;
      seen.add(entry.soundId);
      nitroPacks.push(entry);
    }
  }

  const rawMap = safeGet(() => store?.getSounds?.());
  const addGuildSounds = (gid, arr) => {
    if (!Array.isArray(arr) || !arr.length) return;
    const gidStr = String(gid);
    for (const s of arr) {
      const entry = normalizeEntry(s, gidStr, false);
      if (!entry || seen.has(entry.soundId)) continue;
      seen.add(entry.soundId);
      if (gidStr === defaultGid) {
        if (entry.isNitroPack) nitroPacks.push(entry);
        else defaults.push(entry);
      } else {
        if (!serversMap.has(gidStr)) {
          serversMap.set(gidStr, {
            guildId: gidStr,
            guildName: getGuildName(gidStr),
            sounds: [],
          });
        }
        serversMap.get(gidStr).sounds.push(entry);
      }
    }
  };

  if (rawMap instanceof Map) {
    for (const [gid, arr] of rawMap.entries()) addGuildSounds(gid, arr);
  } else if (rawMap && typeof rawMap === "object") {
    for (const gid of Object.keys(rawMap)) addGuildSounds(gid, rawMap[gid]);
  }

  const servers = Array.from(serversMap.values());
  servers.sort((a, b) => a.guildName.localeCompare(b.guildName));
  for (const g of servers) {
    g.sounds.sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    defaults,
    nitroPacks,
    servers,
    hasFetchedDefault: Boolean(safeGet(() => store?.hasFetchedDefaultSounds?.())),
  };
};

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable, TextInput, Image, Alert } =
    valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow, TableRow } = valenced.discord.design.Design;

  api.jsonStorage.use();
  const current = normalizeConfig(api.jsonStorage.cache);

  const [rev, setRev] = React.useState(0);
  const [query, setQuery] = React.useState("");
  const [showLocked, setShowLocked] = React.useState(false);
  const [expanded, setExpanded] = React.useState(() => {
    const init = { __defaults: true, __nitro: true };
    if (current.sound?.guildId && current.sound.guildId !== getDefaultGuildId()) {
      init[current.sound.guildId] = true;
    }
    return init;
  });

  React.useEffect(() => {
    const bump = () => setRev((x) => x + 1);
    const store = unwrapMod(MOD.SOUNDBOARD_STORE);
    const flux = unwrapMod(MOD.FLUX);

    try {
      store?.addChangeListener?.(bump);
    } catch {}
    try {
      flux?.subscribe?.("SOUNDBOARD_FETCH_DEFAULT_SOUNDS_SUCCESS", bump);
      flux?.subscribe?.("SOUNDBOARD_SOUNDS_RECEIVED", bump);
    } catch {}

    fetchSounds();

    return () => {
      stopPreview();
      try {
        store?.removeChangeListener?.(bump);
      } catch {}
      try {
        flux?.unsubscribe?.("SOUNDBOARD_FETCH_DEFAULT_SOUNDS_SUCCESS", bump);
        flux?.unsubscribe?.("SOUNDBOARD_SOUNDS_RECEIVED", bump);
      } catch {}
    };
  }, []);

  const hasNitro = Boolean(hasNitroForSoundboard(getCurrentUser()));
  const catalog = React.useMemo(() => collectSounds(), [rev]);
  const q = query.trim().toLowerCase();

  const matches = (sound) => {
    if (!q) return true;
    return (
      sound.name.toLowerCase().includes(q) ||
      (sound.guildName && sound.guildName.toLowerCase().includes(q))
    );
  };

  const filteredDefaults = catalog.defaults.filter(matches);
  const filteredNitro = catalog.nitroPacks.filter(matches);
  const filteredServers = catalog.servers
    .map((g) => ({
      guildId: g.guildId,
      guildName: g.guildName,
      sounds: q ? g.sounds.filter(matches) : g.sounds,
    }))
    .filter((g) => g.sounds.length > 0);

  const updateCfg = (patch) => {
    const next = normalizeConfig(Object.assign({}, current, patch));
    cfg = next;
    diag.nitroBlocked = next.nitroBlocked;
    try {
      const res = api.jsonStorage.set(next);
      if (res && typeof res.catch === "function") res.catch(() => {});
    } catch {}
  };

  const selectSound = (sound) => {
    const locked = !hasNitro && soundRequiresNitro(sound);
    if (locked) {
      Alert?.alert?.(S.nitroLockedAlertTitle, S.nitroLockedAlertBody);
      return;
    }
    if (!sound.available) return;
    updateCfg({
      sound: {
        soundId: sound.soundId,
        name: sound.name,
        guildId: sound.guildId,
        guildName: sound.guildName,
        emojiId: sound.emojiId,
        emojiName: sound.emojiName,
        volume: sound.volume,
        isNitroPack: sound.isNitroPack,
      },
      nitroBlocked: false,
    });
  };

  const toggleGroup = (key) => {
    setExpanded((prev) => Object.assign({}, prev, { [key]: !prev[key] }));
  };

  const renderEmoji = (sound, size = 20) => {
    if (sound.emojiId && typeof Image === "function") {
      return h(Image, {
        source: { uri: `https://cdn.discordapp.com/emojis/${sound.emojiId}.png?size=48` },
        style: { width: size, height: size, borderRadius: 4 },
      });
    }
    return h(
      Text,
      { style: { fontSize: size - 2, color: "#DBDEE1", textAlign: "center", width: size + 2 } },
      sound.emojiName || "🔊"
    );
  };

  const renderSoundRow = (sound, idx, total) => {
    const isSelected = current.sound?.soundId === sound.soundId;
    const lockedByNitro = !hasNitro && soundRequiresNitro(sound);
    const unavailable = !sound.available;
    const dimmed = lockedByNitro || unavailable;

    return h(
      Pressable,
      {
        key: sound.soundId,
        onPress: () => selectSound(sound),
        style: {
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderBottomWidth: idx < total - 1 ? 1 : 0,
          borderBottomColor: "#2B2D31",
          backgroundColor: isSelected ? "rgba(88, 101, 242, 0.16)" : "transparent",
          opacity: dimmed ? 0.55 : 1,
        },
      },
      renderEmoji(sound, 22),
      h(
        View,
        { style: { flex: 1, marginLeft: 10, marginRight: 8 } },
        h(
          Text,
          {
            numberOfLines: 1,
            style: { color: "#F2F3F5", fontSize: 15, fontWeight: isSelected ? "700" : "500" },
          },
          sound.name
        ),
        (unavailable || lockedByNitro) &&
          h(
            Text,
            { style: { color: lockedByNitro ? "#F0B232" : "#B5BAC1", fontSize: 12, marginTop: 1 } },
            lockedByNitro ? `🔒 ${S.nitroRequiredBadge}` : S.unavailable
          )
      ),
      !unavailable &&
        h(
          Pressable,
          {
            onPress: (e) => {
              e?.stopPropagation?.();
              previewSound(sound);
            },
            hitSlop: 8,
            style: {
              paddingHorizontal: 9,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: "#2B2D31",
              marginRight: 8,
            },
          },
          h(Text, { style: { color: "#DBDEE1", fontSize: 13, fontWeight: "700" } }, "▶")
        ),
      h(
        Text,
        {
          style: {
            width: 20,
            textAlign: "center",
            fontSize: 16,
            fontWeight: "800",
            color: isSelected ? "#5865F2" : "transparent",
          },
        },
        "✓"
      )
    );
  };

  const renderSectionCard = (groupKey, title, sounds, forceOpen) => {
    if (!sounds.length && groupKey !== "__defaults") return null;
    const isOpen = forceOpen || Boolean(q) || Boolean(expanded[groupKey]);
    return h(
      View,
      {
        key: groupKey,
        style: {
          marginHorizontal: 16,
          marginTop: 12,
          borderRadius: 14,
          backgroundColor: "#1E1F22",
          overflow: "hidden",
        },
      },
      h(
        Pressable,
        {
          onPress: () => toggleGroup(groupKey),
          style: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderBottomWidth: isOpen && sounds.length ? 1 : 0,
            borderBottomColor: "#2B2D31",
          },
        },
        h(
          Text,
          { numberOfLines: 1, style: { color: "#B5BAC1", fontSize: 13, fontWeight: "700", flex: 1 } },
          title
        ),
        h(
          Text,
          { style: { color: "#949BA4", fontSize: 12, marginLeft: 8 } },
          `${S.countSounds(sounds.length)}  ${isOpen ? "▾" : "▸"}`
        )
      ),
      isOpen &&
        (sounds.length
          ? sounds.map((s, i) => renderSoundRow(s, i, sounds.length))
          : h(
              Text,
              { style: { color: "#949BA4", fontSize: 13, paddingHorizontal: 14, paddingVertical: 12 } },
              q ? S.emptySearch : S.emptyDefault
            ))
    );
  };

  const selectedSub = current.sound
    ? `${current.sound.emojiName || "🔊"} ${current.sound.name} — ${
        current.sound.guildName || getGuildName(current.sound.guildId)
      }${current.nitroBlocked ? ` (${S.pausedNoNitro})` : ""}`
    : S.noSound;

  const shouldRenderServers = hasNitro || showLocked || Boolean(q);

  return h(
    ScrollView,
    { contentContainerStyle: { paddingBottom: 32 } },
    current.nitroBlocked &&
      current.sound &&
      h(
        View,
        {
          style: {
            marginHorizontal: 16,
            marginTop: 12,
            padding: 12,
            borderRadius: 12,
            backgroundColor: "rgba(240, 178, 50, 0.14)",
            borderWidth: 1,
            borderColor: "rgba(240, 178, 50, 0.45)",
          },
        },
        h(
          Text,
          { style: { color: "#F0B232", fontSize: 14, fontWeight: "700", marginBottom: 4 } },
          S.pausedNoNitro
        ),
        h(
          Text,
          { style: { color: "#DBDEE1", fontSize: 13, lineHeight: 18 } },
          S.nitroLostBody(current.sound.name)
        )
      ),
    h(
      TableRowGroup,
      { title: S.general },
      h(TableSwitchRow, {
        label: S.enabledLabel,
        subLabel: S.enabledSub,
        value: current.enabled,
        onValueChange: (val) => updateCfg({ enabled: val }),
      }),
      h(TableRow, {
        label: S.selectedTitle,
        subLabel: selectedSub,
      }),
      current.sound &&
        h(TableRow, {
          label: S.preview,
          onPress: () => previewSound(current.sound),
        }),
      current.sound &&
        h(TableRow, {
          label: S.clear,
          onPress: () => {
            stopPreview();
            updateCfg({ sound: null, nitroBlocked: false });
          },
        }),
      h(TableRow, {
        label: S.refresh,
        subLabel: S.refreshSub,
        onPress: () => {
          fetchSounds();
          setRev((x) => x + 1);
        },
      })
    ),
    h(
      View,
      {
        style: {
          marginHorizontal: 16,
          marginTop: 12,
          padding: 12,
          borderRadius: 14,
          backgroundColor: "#1E1F22",
        },
      },
      h(
        Text,
        { style: { color: "#B5BAC1", fontSize: 13, fontWeight: "700", marginBottom: 10 } },
        `${S.delayLabel} : ${current.delayMs} ms`
      ),
      h(
        View,
        { style: { flexDirection: "row", flexWrap: "wrap" } },
        DELAY_OPTIONS.map((ms) => {
          const active = current.delayMs === ms;
          return h(
            Pressable,
            {
              key: String(ms),
              onPress: () => updateCfg({ delayMs: ms }),
              style: {
                paddingHorizontal: 11,
                paddingVertical: 6,
                borderRadius: 10,
                marginRight: 8,
                marginBottom: 8,
                backgroundColor: active ? "#5865F2" : "#2B2D31",
              },
            },
            h(
              Text,
              { style: { color: active ? "#FFFFFF" : "#DBDEE1", fontSize: 13, fontWeight: "600" } },
              `${ms} ms`
            )
          );
        })
      )
    ),
    h(
      View,
      { style: { marginHorizontal: 16, marginTop: 14 } },
      h(TextInput, {
        value: query,
        onChangeText: setQuery,
        placeholder: S.searchPlaceholder,
        placeholderTextColor: "#949BA4",
        style: {
          backgroundColor: "#1E1F22",
          color: "#F2F3F5",
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 10,
          fontSize: 14,
        },
      })
    ),
    renderSectionCard("__defaults", S.defaultGroup, filteredDefaults, true),
    (hasNitro || filteredNitro.length > 0) &&
      renderSectionCard("__nitro", S.nitroGroup, filteredNitro, false),
    !hasNitro &&
      catalog.servers.length > 0 &&
      !q &&
      h(
        TableRowGroup,
        { title: S.serverGroup },
        h(TableSwitchRow, {
          label: S.showLockedServers,
          value: showLocked,
          onValueChange: (val) => setShowLocked(val),
        })
      ),
    shouldRenderServers &&
      filteredServers.map((g) => renderSectionCard(g.guildId, g.guildName, g.sounds, false)),
    q &&
      !filteredDefaults.length &&
      !filteredNitro.length &&
      !filteredServers.length &&
      h(
        Text,
        { style: { color: "#949BA4", fontSize: 14, textAlign: "center", marginTop: 20 } },
        S.emptySearch
      )
  );
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    storageHandle = jsonStorage;
    storageReady = false;
    nitroAlertShown = false;
    pendingChannelId = null;
    lastJoinedChannelId = getVoiceChannelId();
    globalThis.__zenoJoinSoundboard = diag;

    const apply = (loaded, isReady) => {
      try {
        const raw = loaded !== undefined ? loaded : jsonStorage?.cache;
        cfg = normalizeConfig(raw);
        diag.nitroBlocked = cfg.nitroBlocked;
        if (isReady) {
          storageReady = true;
          checkNitroState(true);
        }
      } catch (e) {
        diag.lastErr = "apply: " + String(e?.message || e);
      }
    };

    apply(undefined, false);

    try {
      const res = jsonStorage?.get?.();
      if (res && typeof res.then === "function") {
        res
          .then((loaded) => apply(loaded, true))
          .catch(() => apply(undefined, true));
      } else {
        apply(undefined, true);
      }
    } catch {
      apply(undefined, true);
    }

    try {
      const unsub = jsonStorage?.subscribe?.(() => apply(undefined, storageReady));
      if (typeof unsub === "function") cleanup(unsub);
    } catch {}

    let tries = 0;
    nitroPollTimer = setInterval(() => {
      tries++;
      if (storageReady && getCurrentUser()?.id) {
        clearInterval(nitroPollTimer);
        nitroPollTimer = null;
        checkNitroState(true);
      } else if (tries >= 40) {
        clearInterval(nitroPollTimer);
        nitroPollTimer = null;
      }
    }, 500);

    const flux = unwrapMod(MOD.FLUX);
    try {
      flux?.subscribe?.("VOICE_CHANNEL_SELECT", onVoiceChannelSelect);
      flux?.subscribe?.("RTC_CONNECTION_STATE", onRtcConnectionState);
      flux?.subscribe?.("CURRENT_USER_UPDATE", onCurrentUserUpdate);
      flux?.subscribe?.("CONNECTION_OPEN", onConnectionOpen);
    } catch (e) {
      diag.lastErr = "fluxSub: " + String(e?.message || e);
    }

    cleanup(() => {
      clearPlayTimer();
      stopPreview();
      if (nitroCheckTimer !== null) {
        clearTimeout(nitroCheckTimer);
        nitroCheckTimer = null;
      }
      if (nitroPollTimer !== null) {
        clearInterval(nitroPollTimer);
        nitroPollTimer = null;
      }
      try {
        flux?.unsubscribe?.("VOICE_CHANNEL_SELECT", onVoiceChannelSelect);
        flux?.unsubscribe?.("RTC_CONNECTION_STATE", onRtcConnectionState);
        flux?.unsubscribe?.("CURRENT_USER_UPDATE", onCurrentUserUpdate);
        flux?.unsubscribe?.("CONNECTION_OPEN", onConnectionOpen);
      } catch {}
      storageHandle = null;
      storageReady = false;
      pendingChannelId = null;
      lastJoinedChannelId = null;
      if (globalThis.__zenoJoinSoundboard === diag) {
        delete globalThis.__zenoJoinSoundboard;
      }
    });
  },
});

return exports;
})({});
