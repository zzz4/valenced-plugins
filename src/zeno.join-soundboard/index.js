(function (exports) {
const DEFAULT_CFG = {
  enabled: true,
  sound: null, // { soundId, name, guildId, guildName, emojiId, emojiName, volume, isNitroPack }
  delayMs: 500,
  nitroBlocked: false,
};

const DELAY_OPTIONS = [0, 300, 500, 800, 1200, 2000];
const TWEMOJI_BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.3/assets/72x72/";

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
  SOUNDBOARD_PLAYER: 16393,
};

const COLORS = {
  bgDeep: "#111214",
  railBg: "#141517",
  panelBg: "#1B1C20",
  cardBg: "#2B2D31",
  cardBorder: "rgba(255,255,255,0.06)",
  inputBg: "#111214",
  divider: "#2A2C32",
  blurple: "#5865F2",
  blurpleSoft: "rgba(88, 101, 242, 0.24)",
  textPrimary: "#F2F3F5",
  textSecondary: "#B5BAC1",
  textMuted: "#949BA4",
  amber: "#F0B232",
  amberBg: "rgba(240, 178, 50, 0.14)",
  amberBorder: "rgba(240, 178, 50, 0.45)",
  green: "#23A55A",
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
      tabAll: "Tout",
      hint: "Touche pour choisir · maintiens pour écouter",
      selectedTitle: "Son joué à l'arrivée",
      enabledLabel: "Jouer à l'arrivée en vocal",
      enabledSub: "Aussi au changement de salon",
      noSound: "Aucun son choisi",
      discordDefault: "Les sons Discord",
      favoritesTitle: "Favoris",
      recentTitle: "Récents",
      nitroPack: "Sons Nitro",
      pausedNoNitro: "En pause — Nitro requis",
      delayLabel: "Délai",
      searchPlaceholder: "Trouve le son parfait",
      unavailable: "Indisponible",
      nitroFooter: "Fais du bruit avec Nitro — sons de serveurs verrouillés",
      emptyDefault: "Aucun son chargé. Touche ↻ pour réessayer.",
      emptySearch: "Aucun son trouvé.",
      nitroLostTitle: "Join Soundboard",
      nitroLostBody: (name) =>
        `Tu n'as plus Nitro : le soundboard « ${name} » a été désactivé automatiquement. Il restera coupé tant que Nitro n'est pas actif ou que tu ne choisis pas un son Discord de base.`,
      ignore: "Ignorer",
      openSettings: "Paramètres du plugin",
      openSettingsFallback:
        "Ouvre : Paramètres → Valenced → Plugins → Join Soundboard",
      nitroLockedAlertTitle: "Nitro requis",
      nitroLockedAlertBody:
        "Sans Nitro, seuls les sons Discord de base peuvent être joués automatiquement.",
      previewMutedTitle: "Aperçu muet",
      previewMutedBody:
        "Le volume soundboard est coupé dans les paramètres audio de Discord.",
      previewErrTitle: "Aperçu impossible",
      previewErrBody: (msg) => `Discord n'a pas pu lire ce son localement.\n${msg || ""}`,
      previewBtn: "Aperçu",
      clearBtn: "Retirer",
      refreshBtn: "Rafraîchir",
    }
  : {
      tabAll: "All",
      hint: "Tap to select · hold to preview",
      selectedTitle: "Join sound",
      enabledLabel: "Play on voice join",
      enabledSub: "Also when switching channels",
      noSound: "No sound selected",
      discordDefault: "Discord sounds",
      favoritesTitle: "Favorites",
      recentTitle: "Recent",
      nitroPack: "Nitro sounds",
      pausedNoNitro: "Paused — Nitro required",
      delayLabel: "Delay",
      searchPlaceholder: "Find the perfect sound",
      unavailable: "Unavailable",
      nitroFooter: "Make some noise with Nitro — server sounds locked",
      emptyDefault: "No sounds loaded yet. Tap ↻ to refresh.",
      emptySearch: "No matching sounds.",
      nitroLostTitle: "Join Soundboard",
      nitroLostBody: (name) =>
        `You no longer have Nitro, so "${name}" has been automatically disabled. It will stay paused until you get Nitro again or pick a default Discord sound.`,
      ignore: "Ignore",
      openSettings: "Plugin Settings",
      openSettingsFallback:
        "Go to: Settings → Valenced → Plugins → Join Soundboard",
      nitroLockedAlertTitle: "Nitro required",
      nitroLockedAlertBody:
        "Without Nitro, only default Discord sounds can be selected.",
      previewMutedTitle: "Preview muted",
      previewMutedBody:
        "Soundboard audio is muted in Discord's audio settings.",
      previewErrTitle: "Preview failed",
      previewErrBody: (msg) => `Discord could not play this sound locally.\n${msg || ""}`,
      previewBtn: "Preview",
      clearBtn: "Clear",
      refreshBtn: "Refresh",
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
let restDefaults = [];

const diag = {
  hasNitro: null,
  nitroBlocked: false,
  lastEvent: null,
  lastPlayed: null,
  lastSkip: null,
  lastErr: null,
  lastHttpStatus: null,
  lastPreview: null,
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

const getGuildObj = (guildId) => {
  if (!guildId || String(guildId) === getDefaultGuildId()) return null;
  return safeGet(() => unwrapMod(MOD.GUILD_STORE)?.getGuild?.(guildId)) || null;
};

const getGuildName = (guildId) => {
  if (!guildId || String(guildId) === getDefaultGuildId()) return S.discordDefault;
  const g = getGuildObj(guildId);
  return g?.name || String(guildId);
};

const getGuildIconUrl = (guildId) => {
  const g = getGuildObj(guildId);
  if (!g || !g.icon) return null;
  return `https://cdn.discordapp.com/icons/${g.id || guildId}/${g.icon}.png?size=64`;
};

const getGuildInitials = (name) => {
  const clean = String(name || "?").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
};

const toTwemojiCodePoint = (emoji) => {
  try {
    if (!emoji || typeof emoji !== "string") return "";
    const hasZWJ = emoji.indexOf("\u200d") !== -1;
    const cleaned = hasZWJ ? emoji : emoji.replace(/\uFE0F/g, "");
    const parts = [];
    for (const ch of cleaned) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined) parts.push(cp.toString(16));
    }
    return parts.join("-");
  } catch {
    return "";
  }
};

const getCustomEmojiUrl = (emojiId) => {
  if (!emojiId) return null;
  const emojiStore = safeGet(() => valenced.discord.flux.getStore("EmojiStore"));
  const info = safeGet(() => emojiStore?.getCustomEmojiById?.(emojiId));
  const ext = info?.animated ? "gif" : "png";
  return `https://cdn.discordapp.com/emojis/${emojiId}.${ext}?size=64`;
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
    if (cfg.nitroBlocked) saveConfig(Object.assign({}, cfg, { nitroBlocked: false }));
    return true;
  }

  if (!cfg.nitroBlocked) saveConfig(Object.assign({}, cfg, { nitroBlocked: true }));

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
  return live || Object.assign({ available: true }, soundMeta);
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

const onCurrentUserUpdate = () => checkNitroState(true);
const onConnectionOpen = () => checkNitroState(true);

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

// The store doesn't always hold the default sounds: ask the API for them directly.
const fetchDefaultSounds = async (onDone) => {
  try {
    const rest = getMod(MOD.REST);
    const http = typeof rest?.HTTP?.get === "function" ? rest.HTTP : rest;
    const res = await http?.get?.({ url: "/soundboard-default-sounds", rejectWithError: true });
    if (!Array.isArray(res?.body)) return;
    restDefaults = res.body.map((x) => ({
      soundId: String(x.sound_id),
      name: x.name,
      guildId: getDefaultGuildId(),
      emojiId: x.emoji_id,
      emojiName: x.emoji_name,
      volume: x.volume,
      available: x.available !== false,
    }));
    onDone?.();
  } catch (e) {
    diag.lastErr = "defaults: " + String(e?.body?.message || e?.message || e);
  }
};

const stopPreview = () => {
  if (!lastPreviewSoundId) return;
  try {
    getMod(MOD.SOUNDBOARD_ACTIONS)?.stopSoundLocally?.(lastPreviewSoundId);
  } catch {}
  lastPreviewSoundId = null;
};

const previewSound = (sound, onPlayingChange) => {
  if (!sound) return;
  const Alert = safeGet(() => valenced.react.ReactNative.Alert);
  const store = unwrapMod(MOD.SOUNDBOARD_STORE);
  const acts = getMod(MOD.SOUNDBOARD_ACTIONS);
  const player = unwrapMod(MOD.SOUNDBOARD_PLAYER);
  const chId = getVoiceChannelId() || undefined;
  const localMuted = Boolean(safeGet(() => store?.isLocalSoundboardMuted?.()));
  const volMuted = Boolean(safeGet(() => store?.isSoundboardVolumeMuted?.()));

  const info = {
    soundId: String(sound.soundId),
    inVoice: Boolean(chId),
    localMuted,
    volMuted,
    hasPlayLocally: typeof acts?.playSoundLocally === "function",
    hasPlayer: Boolean(player),
    playerInit: safeGet(() => player?.isInitialized),
    hasPlayerPlay: typeof player?._playSound === "function",
    ret: null,
    err: null,
    step: null,
  };
  diag.lastPreview = info;

  if (localMuted || volMuted) {
    info.step = "muted";
    Alert?.alert?.(S.previewMutedTitle, S.previewMutedBody);
    return;
  }

  stopPreview();
  const live = resolveLiveSound(sound);

  try {
    if (typeof acts?.playSoundLocally === "function") {
      info.step = "m11758.playSoundLocally";
      const ret = acts.playSoundLocally(live, chId);
      info.ret = ret === undefined ? "undefined" : typeof ret;
      lastPreviewSoundId = String(live.soundId ?? sound.soundId);
      if (onPlayingChange) onPlayingChange(lastPreviewSoundId);
      return;
    }
    info.step = "missing";
    Alert?.alert?.(S.previewErrTitle, S.previewErrBody("playSoundLocally introuvable"));
  } catch (e) {
    info.err = String(e?.message || e);
    diag.lastErr = "preview: " + info.err;
    Alert?.alert?.(S.previewErrTitle, S.previewErrBody(info.err));
  }
};

const collectSounds = () => {
  const store = unwrapMod(MOD.SOUNDBOARD_STORE);
  const defaultGid = getDefaultGuildId();
  const byId = new Map();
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

  const register = (raw, fallbackGid, forceNitroPack) => {
    const entry = normalizeEntry(raw, fallbackGid, forceNitroPack);
    if (!entry || byId.has(entry.soundId)) return;
    byId.set(entry.soundId, entry);
    if (entry.guildId === defaultGid) {
      if (entry.isNitroPack) nitroPacks.push(entry);
      else defaults.push(entry);
    } else {
      if (!serversMap.has(entry.guildId)) {
        serversMap.set(entry.guildId, {
          guildId: entry.guildId,
          guildName: getGuildName(entry.guildId),
          iconUrl: getGuildIconUrl(entry.guildId),
          initials: getGuildInitials(getGuildName(entry.guildId)),
          sounds: [],
        });
      }
      serversMap.get(entry.guildId).sounds.push(entry);
    }
  };

  const rawDefaults = safeGet(() => store?.getSoundsForGuild?.(defaultGid));
  if (Array.isArray(rawDefaults)) {
    for (const s of rawDefaults) register(s, defaultGid, false);
  }

  // Duplicates are ignored by register(), so this only fills the gaps.
  for (const s of restDefaults) register(s, defaultGid, false);

  const rawPremium = safeGet(() => store?.getPremiumSounds?.());
  if (Array.isArray(rawPremium)) {
    for (const s of rawPremium) register(s, defaultGid, true);
  }

  const rawMap = safeGet(() => store?.getSounds?.());
  const addGuildSounds = (gid, arr) => {
    if (!Array.isArray(arr) || !arr.length) return;
    for (const s of arr) register(s, String(gid), false);
  };
  if (rawMap instanceof Map) {
    for (const [gid, arr] of rawMap.entries()) addGuildSounds(gid, arr);
  } else if (rawMap && typeof rawMap === "object") {
    for (const gid of Object.keys(rawMap)) addGuildSounds(gid, rawMap[gid]);
  }

  const servers = Array.from(serversMap.values());
  servers.sort((a, b) => a.guildName.localeCompare(b.guildName));
  for (const g of servers) g.sounds.sort((a, b) => a.name.localeCompare(b.name));

  const extractIds = (raw) => {
    const out = [];
    const seen = new Set();
    const push = (x) => {
      if (!x) return;
      const id = String(typeof x === "object" ? x.soundId : x);
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    };
    if (raw instanceof Set) {
      for (const x of raw) push(x);
    } else if (Array.isArray(raw)) {
      for (const x of raw) push(x);
    }
    return out;
  };

  const favorites = extractIds(safeGet(() => store?.getFavorites?.()))
    .map((id) => byId.get(id))
    .filter(Boolean);

  const recent = extractIds(safeGet(() => store?.getFrequentlyUsedSoundIds?.()))
    .map((id) => byId.get(id))
    .filter(Boolean);

  return { favorites, recent, defaults, nitroPacks, servers };
};

// ---------- Pure React Native Icons & Components ----------

function LockIcon({ size = 11, color = "#1E1F22" }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View } = valenced.react.ReactNative;
  const shackleW = Math.max(5, Math.round(size * 0.62));
  const shackleH = Math.max(4, Math.round(size * 0.44));
  const stroke = Math.max(1.5, Math.round(size * 0.16 * 10) / 10);
  const bodyW = size;
  const bodyH = Math.max(5, Math.round(size * 0.62));
  return h(
    View,
    { style: { width: bodyW, alignItems: "center", justifyContent: "center" } },
    h(View, {
      style: {
        width: shackleW,
        height: shackleH,
        borderTopLeftRadius: shackleW / 2,
        borderTopRightRadius: shackleW / 2,
        borderWidth: stroke,
        borderBottomWidth: 0,
        borderColor: color,
        marginBottom: -1,
      },
    }),
    h(View, {
      style: {
        width: bodyW,
        height: bodyH,
        borderRadius: Math.max(2, Math.round(size * 0.18)),
        backgroundColor: color,
      },
    })
  );
}

function WaveIcon({ color = COLORS.textSecondary, scale = 1 }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View } = valenced.react.ReactNative;
  const heights = [5, 11, 8, 12, 5];
  return h(
    View,
    { style: { flexDirection: "row", alignItems: "center", justifyContent: "center" } },
    heights.map((ht, i) =>
      h(View, {
        key: i,
        style: {
          width: Math.max(1.5, 1.8 * scale),
          height: ht * scale,
          borderRadius: 1,
          backgroundColor: color,
          marginHorizontal: 0.9 * scale,
        },
      })
    )
  );
}

function SearchIcon({ color = COLORS.textMuted, size = 15 }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View } = valenced.react.ReactNative;
  const ring = Math.round(size * 0.72);
  return h(
    View,
    { style: { width: size, height: size, position: "relative" } },
    h(View, {
      style: {
        width: ring,
        height: ring,
        borderRadius: ring / 2,
        borderWidth: 1.8,
        borderColor: color,
        position: "absolute",
        top: 0,
        left: 0,
      },
    }),
    h(View, {
      style: {
        width: Math.round(size * 0.42),
        height: 1.8,
        backgroundColor: color,
        borderRadius: 1,
        position: "absolute",
        bottom: 1.5,
        right: 0,
        transform: [{ rotate: "45deg" }],
      },
    })
  );
}

function DiscordBadge({ size = 20, bg = COLORS.blurple }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View } = valenced.react.ReactNative;
  const w = Math.round(size * 0.62);
  const ht = Math.round(size * 0.44);
  const eye = Math.max(2, Math.round(size * 0.14));
  return h(
    View,
    {
      style: {
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.34),
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      },
    },
    h(
      View,
      {
        style: {
          width: w,
          height: ht,
          borderRadius: Math.round(ht * 0.42),
          backgroundColor: "#FFFFFF",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-evenly",
        },
      },
      h(View, { style: { width: eye, height: eye, borderRadius: eye / 2, backgroundColor: bg } }),
      h(View, { style: { width: eye, height: eye, borderRadius: eye / 2, backgroundColor: bg } })
    )
  );
}

function ServerAvatar({ iconUrl, initials, size = 34 }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, Image } = valenced.react.ReactNative;
  const [err, setErr] = React.useState(false);

  React.useEffect(() => {
    setErr(false);
  }, [iconUrl]);

  if (iconUrl && !err && typeof Image === "function") {
    return h(Image, {
      key: iconUrl,
      source: { uri: iconUrl },
      onError: () => setErr(true),
      style: {
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: COLORS.cardBg,
      },
    });
  }
  return h(
    View,
    {
      style: {
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: COLORS.cardBg,
        alignItems: "center",
        justifyContent: "center",
      },
    },
    h(
      Text,
      {
        numberOfLines: 1,
        style: {
          color: COLORS.textPrimary,
          fontSize: Math.max(9, Math.round(size * 0.34)),
          fontWeight: "700",
        },
      },
      initials || "?"
    )
  );
}

function SoundEmoji({ emojiId, emojiName, size = 18 }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { Text, Image } = valenced.react.ReactNative;
  const [failed, setFailed] = React.useState(false);

  const customUrl = emojiId ? getCustomEmojiUrl(emojiId) : null;
  const cp = !customUrl && emojiName ? toTwemojiCodePoint(emojiName) : "";
  const twemojiUrl = cp ? `${TWEMOJI_BASE}${cp}.png` : null;
  const uri = customUrl || twemojiUrl;

  React.useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!emojiId && !emojiName) return null;

  if (uri && !failed && typeof Image === "function") {
    return h(Image, {
      key: uri,
      source: { uri },
      resizeMode: "contain",
      onError: () => setFailed(true),
      style: { width: size, height: size },
    });
  }

  if (emojiName) {
    return h(
      Text,
      { style: { fontSize: Math.max(12, size - 2), lineHeight: size + 2 } },
      emojiName
    );
  }
  return null;
}

function TogglePill({ value, onToggle }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { Pressable, View } = valenced.react.ReactNative;
  return h(
    Pressable,
    {
      onPress: () => onToggle(!value),
      hitSlop: 8,
      style: {
        width: 44,
        height: 24,
        borderRadius: 12,
        backgroundColor: value ? COLORS.green : "#4E5058",
        justifyContent: "center",
        paddingHorizontal: 3,
        alignItems: value ? "flex-end" : "flex-start",
      },
    },
    h(View, {
      style: {
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: "#FFFFFF",
      },
    })
  );
}

// ---------- Settings UI ----------

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable, TextInput, Alert, Dimensions } =
    valenced.react.ReactNative;

  api.jsonStorage.use();
  const current = normalizeConfig(api.jsonStorage.cache);

  const [rev, setRev] = React.useState(0);
  const [query, setQuery] = React.useState("");
  const [collapsed, setCollapsed] = React.useState({});
  const [tab, setTab] = React.useState("__all");
  const [playingId, setPlayingId] = React.useState(null);
  const playingTimerRef = React.useRef(null);

  const bump = React.useCallback(() => setRev((x) => x + 1), []);
  const refresh = () => {
    fetchSounds();
    fetchDefaultSounds(bump);
    bump();
  };

  React.useEffect(() => {
    const store = unwrapMod(MOD.SOUNDBOARD_STORE);
    const flux = unwrapMod(MOD.FLUX);
    const events = ["SOUNDBOARD_FETCH_DEFAULT_SOUNDS_SUCCESS", "SOUNDBOARD_SOUNDS_RECEIVED"];

    try { store?.addChangeListener?.(bump); } catch {}
    try { events.forEach((e) => flux?.subscribe?.(e, bump)); } catch {}

    fetchSounds();
    fetchDefaultSounds(bump);

    return () => {
      stopPreview();
      if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
      try { store?.removeChangeListener?.(bump); } catch {}
      try { events.forEach((e) => flux?.unsubscribe?.(e, bump)); } catch {}
    };
  }, []);

  const hasNitro = Boolean(hasNitroForSoundboard(getCurrentUser()));
  const catalog = React.useMemo(() => collectSounds(), [rev]);
  const q = query.trim().toLowerCase();
  const matches = (sound) =>
    !q ||
    sound.name.toLowerCase().includes(q) ||
    sound.guildName.toLowerCase().includes(q);

  const winW = safeGet(() => Dimensions?.get?.("window")?.width) || 390;
  const columns = winW >= 370 ? 3 : 2;

  const updateCfg = (patch) => {
    const next = normalizeConfig(Object.assign({}, current, patch));
    cfg = next;
    diag.nitroBlocked = next.nitroBlocked;
    try {
      const res = api.jsonStorage.set(next);
      if (res && typeof res.catch === "function") res.catch(() => {});
    } catch {}
  };

  const triggerPreview = (sound) => {
    previewSound(sound, (id) => {
      setPlayingId(id);
      if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
      playingTimerRef.current = setTimeout(() => {
        playingTimerRef.current = null;
        setPlayingId(null);
      }, 2200);
    });
  };

  const selectSound = (sound) => {
    if (!hasNitro && soundRequiresNitro(sound)) {
      Alert?.alert?.(S.nitroLockedAlertTitle, S.nitroLockedAlertBody);
      return;
    }
    if (!sound.available) return;
    const { available, ...meta } = sound;
    updateCfg({ sound: meta, nitroBlocked: false });
    triggerPreview(sound);
  };

  const ripple = { color: "rgba(255,255,255,0.10)" };
  const card = {
    marginHorizontal: 12,
    marginBottom: 16,
    borderRadius: 16,
    backgroundColor: COLORS.cardBg,
    overflow: "hidden",
  };
  const label = (text) =>
    h(
      Text,
      {
        style: {
          color: COLORS.textSecondary,
          fontSize: 13,
          fontWeight: "600",
          marginHorizontal: 16,
          marginBottom: 8,
        },
      },
      text
    );
  const separator = h(View, { style: { height: 1, marginLeft: 16, backgroundColor: COLORS.cardBorder } });

  const roundButton = (key, onPress, child, bg) =>
    h(
      Pressable,
      {
        key,
        onPress,
        hitSlop: 6,
        android_ripple: ripple,
        style: ({ pressed }) => ({
          width: 40,
          height: 40,
          borderRadius: 20,
          marginLeft: 8,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: bg || "#3F4147",
          opacity: pressed ? 0.7 : 1,
        }),
      },
      child
    );

  const renderSound = (sound, key) => {
    const selected = current.sound?.soundId === sound.soundId;
    const playing = playingId === sound.soundId;
    const locked = !hasNitro && soundRequiresNitro(sound);
    return h(
      View,
      { key, style: { width: `${100 / columns}%`, padding: 4 } },
      h(
        Pressable,
        {
          onPress: () => selectSound(sound),
          onLongPress: () => sound.available && triggerPreview(sound),
          delayLongPress: 250,
          android_ripple: ripple,
          style: ({ pressed }) => ({
            height: 52,
            borderRadius: 12,
            overflow: "hidden",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 8,
            borderWidth: 2,
            borderColor: selected ? COLORS.blurple : "transparent",
            backgroundColor: selected || playing ? COLORS.blurpleSoft : COLORS.cardBg,
            opacity: locked || !sound.available ? 0.45 : pressed ? 0.7 : 1,
          }),
        },
        (sound.emojiId || sound.emojiName) &&
          h(
            View,
            { style: { marginRight: 6 } },
            h(SoundEmoji, { emojiId: sound.emojiId, emojiName: sound.emojiName, size: 18 })
          ),
        h(
          Text,
          {
            numberOfLines: 2,
            style: {
              color: COLORS.textPrimary,
              fontSize: 13,
              fontWeight: "600",
              flexShrink: 1,
              textAlign: "center",
            },
          },
          sound.name
        ),
        locked &&
          h(
            View,
            { style: { position: "absolute", top: 4, right: 4 } },
            h(LockIcon, { size: 9, color: "#FFFFFF" })
          )
      )
    );
  };

  // Every section available, in Discord's order. Locked ones go last.
  const sections = [
    { key: "__favs", title: S.favoritesTitle, sounds: catalog.favorites, icon: "★" },
    { key: "__recent", title: S.recentTitle, sounds: catalog.recent, icon: "◷" },
    { key: "__defaults", title: S.discordDefault, sounds: catalog.defaults, discord: true },
    { key: "__nitro", title: S.nitroPack, sounds: catalog.nitroPacks, icon: "N", locked: !hasNitro },
    ...catalog.servers.map((g) => ({
      key: g.guildId,
      title: g.guildName,
      sounds: g.sounds,
      guild: g,
      locked: !hasNitro,
    })),
  ].filter((x) => x.sounds.length || x.key === "__defaults");

  const activeTab = sections.some((x) => x.key === tab) ? tab : "__all";

  // A search always covers everything, without duplicating favorites/recent.
  const visible = sections
    .filter((x) =>
      q ? x.key !== "__favs" && x.key !== "__recent" : activeTab === "__all" || x.key === activeTab
    )
    .map((x) => Object.assign({}, x, { sounds: x.sounds.filter(matches) }))
    .filter((x) => x.sounds.length || (!q && x.key === "__defaults"));

  const sectionIcon = (x, size) => {
    if (x.discord) return h(DiscordBadge, { size });
    if (x.guild) return h(ServerAvatar, { iconUrl: x.guild.iconUrl, initials: x.guild.initials, size });
    return h(
      Text,
      { style: { color: COLORS.textPrimary, fontSize: Math.round(size * 0.65), fontWeight: "700" } },
      x.icon
    );
  };

  const renderTab = (x) => {
    const active = !q && activeTab === x.key;
    return h(
      Pressable,
      {
        key: `tab:${x.key}`,
        onPress: () => {
          setQuery("");
          setTab(x.key);
        },
        accessibilityLabel: x.title,
        android_ripple: ripple,
        style: {
          width: 44,
          height: 44,
          marginRight: 8,
          borderRadius: 14,
          borderWidth: 2,
          borderColor: active ? COLORS.blurple : "transparent",
          backgroundColor: COLORS.cardBg,
          alignItems: "center",
          justifyContent: "center",
        },
      },
      x.key === "__all"
        ? h(Text, { style: { color: COLORS.textPrimary, fontSize: 12, fontWeight: "700" } }, x.title)
        : sectionIcon(x, 30),
      x.locked &&
        h(
          View,
          { style: { position: "absolute", right: 1, bottom: 1 } },
          h(LockIcon, { size: 9, color: "#FFFFFF" })
        )
    );
  };

  const renderSection = (x) => {
    const open = Boolean(q) || activeTab !== "__all" || !collapsed[x.key];
    return h(
      View,
      { key: x.key, style: { marginBottom: 12 } },
      h(
        Pressable,
        {
          onPress: () => setCollapsed((prev) => Object.assign({}, prev, { [x.key]: !prev[x.key] })),
          style: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingVertical: 6 },
        },
        sectionIcon(x, 20),
        h(
          Text,
          {
            numberOfLines: 1,
            style: {
              color: COLORS.textSecondary,
              fontSize: 14,
              fontWeight: "700",
              marginLeft: 8,
              flexShrink: 1,
            },
          },
          x.title
        ),
        h(Text, { style: { color: COLORS.textMuted, fontSize: 14, marginLeft: 6 } }, open ? "⌄" : "›")
      ),
      open &&
        (x.sounds.length
          ? h(
              View,
              { style: { flexDirection: "row", flexWrap: "wrap" } },
              x.sounds.map((s) => renderSound(s, `${x.key}:${s.soundId}`))
            )
          : h(
              Text,
              { style: { color: COLORS.textMuted, fontSize: 13, padding: 4 } },
              S.emptyDefault
            ))
    );
  };

  const selected = current.sound;

  return h(
    ScrollView,
    {
      keyboardShouldPersistTaps: "handled",
      contentContainerStyle: { paddingTop: 12, paddingBottom: 32 },
    },
    current.nitroBlocked &&
      selected &&
      h(
        View,
        {
          style: Object.assign({}, card, {
            padding: 14,
            backgroundColor: COLORS.amberBg,
            borderWidth: 1,
            borderColor: COLORS.amberBorder,
          }),
        },
        h(Text, { style: { color: COLORS.amber, fontSize: 14, fontWeight: "700", marginBottom: 4 } }, S.pausedNoNitro),
        h(Text, { style: { color: COLORS.textPrimary, fontSize: 13, lineHeight: 18 } }, S.nitroLostBody(selected.name))
      ),

    // Settings rows
    h(
      View,
      { style: card },
      h(
        Pressable,
        {
          onPress: () => updateCfg({ enabled: !current.enabled }),
          android_ripple: ripple,
          style: { flexDirection: "row", alignItems: "center", padding: 16 },
        },
        h(
          View,
          { style: { flex: 1, paddingRight: 12 } },
          h(Text, { style: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "600" } }, S.enabledLabel),
          h(Text, { style: { color: COLORS.textMuted, fontSize: 13, marginTop: 2 } }, S.enabledSub)
        ),
        h(TogglePill, { value: current.enabled, onToggle: (v) => updateCfg({ enabled: v }) })
      ),
      separator,
      h(
        View,
        { style: { flexDirection: "row", alignItems: "center", padding: 16 } },
        selected && (selected.emojiId || selected.emojiName)
          ? h(
              View,
              { style: { marginRight: 12 } },
              h(SoundEmoji, { emojiId: selected.emojiId, emojiName: selected.emojiName, size: 28 })
            )
          : null,
        h(
          View,
          { style: { flex: 1 } },
          h(Text, { style: { color: COLORS.textMuted, fontSize: 12 } }, S.selectedTitle),
          h(
            Text,
            {
              numberOfLines: 1,
              style: {
                color: selected ? COLORS.textPrimary : COLORS.textMuted,
                fontSize: 16,
                fontWeight: "600",
                marginTop: 2,
              },
            },
            selected ? selected.name : S.noSound
          )
        ),
        selected &&
          roundButton(
            "play",
            () => triggerPreview(selected),
            h(WaveIcon, { color: "#FFFFFF" }),
            COLORS.blurple
          ),
        selected &&
          roundButton(
            "clear",
            () => {
              stopPreview();
              updateCfg({ sound: null, nitroBlocked: false });
            },
            h(Text, { style: { color: COLORS.textPrimary, fontSize: 18 } }, "✕")
          )
      )
    ),

    // Delay, as a segmented control
    label(S.delayLabel),
    h(
      View,
      { style: Object.assign({}, card, { flexDirection: "row", padding: 4 }) },
      DELAY_OPTIONS.map((ms) => {
        const active = current.delayMs === ms;
        return h(
          Pressable,
          {
            key: String(ms),
            onPress: () => updateCfg({ delayMs: ms }),
            style: {
              flex: 1,
              height: 36,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? COLORS.blurple : "transparent",
            },
          },
          h(
            Text,
            { style: { color: active ? "#FFFFFF" : COLORS.textSecondary, fontSize: 13, fontWeight: "600" } },
            `${ms / 1000} s`
          )
        );
      })
    ),

    // Soundboard: same page scroll, no nested vertical list
    label(S.hint),
    h(
      View,
      { style: { flexDirection: "row", alignItems: "center", marginHorizontal: 12, marginBottom: 12 } },
      h(
        View,
        {
          style: {
            flex: 1,
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 14,
            borderRadius: 22,
            backgroundColor: COLORS.cardBg,
          },
        },
        h(SearchIcon, { size: 15 }),
        h(TextInput, {
          value: query,
          onChangeText: setQuery,
          placeholder: S.searchPlaceholder,
          placeholderTextColor: COLORS.textMuted,
          underlineColorAndroid: "transparent",
          style: { flex: 1, color: COLORS.textPrimary, fontSize: 15, marginLeft: 10, paddingVertical: 0 },
        }),
        q
          ? h(
              Pressable,
              { onPress: () => setQuery(""), hitSlop: 10 },
              h(Text, { style: { color: COLORS.textMuted, fontSize: 16 } }, "✕")
            )
          : null
      ),
      roundButton(
        "refresh",
        refresh,
        h(Text, { style: { color: COLORS.textPrimary, fontSize: 20 } }, "↻"),
        COLORS.cardBg
      )
    ),
    h(
      ScrollView,
      {
        horizontal: true,
        showsHorizontalScrollIndicator: false,
        keyboardShouldPersistTaps: "handled",
        style: { marginBottom: 8 },
        contentContainerStyle: { paddingHorizontal: 12 },
      },
      [{ key: "__all", title: S.tabAll }, ...sections].map(renderTab)
    ),
    h(
      View,
      { style: { paddingHorizontal: 8 } },
      visible.map(renderSection),
      q && !visible.length
        ? h(Text, { style: { color: COLORS.textMuted, textAlign: "center", marginTop: 24 } }, S.emptySearch)
        : null
    ),
    !hasNitro &&
      h(
        Text,
        { style: { color: COLORS.textMuted, fontSize: 12, textAlign: "center", marginTop: 8 } },
        S.nitroFooter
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
        res.then((loaded) => apply(loaded, true)).catch(() => apply(undefined, true));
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