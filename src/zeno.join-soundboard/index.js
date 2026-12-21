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

// ---------- Translations (follows the Discord language, English otherwise) ----------

const STRING_KEYS = ["enabledLabel", "enabledSub", "noSound", "discordDefault", "favoritesTitle", "recentTitle", "nitroPack", "pausedNoNitro", "delayLabel", "searchPlaceholder", "nitroFooter", "emptyDefault", "emptySearch", "nitroLostBody", "openSettings", "openSettingsFallback", "ignore", "nitroLockedAlertTitle", "nitroLockedAlertBody", "previewMutedTitle", "previewMutedBody", "previewErrTitle", "previewErrBody", "tabAll", "hint", "selectedTitle", "listen", "gotIt"];

const LOCALES = {
  en: ["Play on voice join", "Also when switching channels", "No sound selected", "Discord sounds", "Favorites", "Recent", "Nitro sounds", "Paused: Nitro required", "Delay", "Find the perfect sound", "Server sounds require Nitro", "No sounds loaded. Tap ↻ to retry.", "No matching sounds.", "You no longer have Nitro, so \"{name}\" is paused. Get Nitro again or pick a default Discord sound.", "Plugin settings", "Go to: Settings → Valenced → Plugins → Join Soundboard", "Ignore", "Nitro required", "Without Nitro, only default Discord sounds can be selected.", "Preview muted", "Soundboard audio is muted in Discord's audio settings.", "Preview failed", "Discord could not play this sound locally.", "All", "Tap to select · hold to preview", "Join sound", "Listen", "Got it"],
  fr: ["Jouer à l'arrivée en vocal", "Aussi au changement de salon", "Aucun son choisi", "Les sons Discord", "Favoris", "Récents", "Sons Nitro", "En pause : Nitro requis", "Délai", "Trouve le son parfait", "Les sons de serveurs nécessitent Nitro", "Aucun son chargé. Touche ↻ pour réessayer.", "Aucun son trouvé.", "Tu n'as plus Nitro : « {name} » est en pause. Reprends Nitro ou choisis un son Discord de base.", "Paramètres du plugin", "Ouvre : Paramètres → Valenced → Plugins → Join Soundboard", "Ignorer", "Nitro requis", "Sans Nitro, seuls les sons Discord de base peuvent être choisis.", "Aperçu muet", "Le soundboard est coupé dans les paramètres audio de Discord.", "Aperçu impossible", "Discord n'a pas pu lire ce son localement.", "Tout", "Touche pour choisir · maintiens pour écouter", "Son joué à l'arrivée", "Écouter", "Compris"],
  es: ["Sonar al entrar en voz", "También al cambiar de canal", "Ningún sonido elegido", "Sonidos de Discord", "Favoritos", "Recientes", "Sonidos Nitro", "En pausa: requiere Nitro", "Retraso", "Encuentra el sonido perfecto", "Los sonidos de servidores requieren Nitro", "No hay sonidos cargados. Toca ↻ para reintentar.", "No se encontraron sonidos.", "Ya no tienes Nitro: «{name}» está en pausa. Recupera Nitro o elige un sonido de Discord.", "Ajustes del plugin", "Ve a: Ajustes → Valenced → Plugins → Join Soundboard", "Ignorar", "Requiere Nitro", "Sin Nitro solo puedes elegir los sonidos básicos de Discord.", "Vista previa silenciada", "El soundboard está silenciado en los ajustes de audio de Discord.", "No se puede escuchar", "Discord no pudo reproducir este sonido localmente.", "Todo", "Toca para elegir · mantén para escuchar", "Sonido de entrada", "Escuchar", "Entendido"],
  de: ["Beim Sprachbeitritt abspielen", "Auch beim Kanalwechsel", "Kein Sound ausgewählt", "Discord-Sounds", "Favoriten", "Zuletzt", "Nitro-Sounds", "Pausiert: Nitro erforderlich", "Verzögerung", "Finde den perfekten Sound", "Server-Sounds erfordern Nitro", "Keine Sounds geladen. Tippe auf ↻.", "Keine Sounds gefunden.", "Du hast kein Nitro mehr: „{name}“ ist pausiert. Hole Nitro oder wähle einen Discord-Sound.", "Plugin-Einstellungen", "Öffne: Einstellungen → Valenced → Plugins → Join Soundboard", "Ignorieren", "Nitro erforderlich", "Ohne Nitro sind nur die Standard-Sounds wählbar.", "Vorschau stumm", "Das Soundboard ist in den Audioeinstellungen stummgeschaltet.", "Vorschau nicht möglich", "Discord konnte diesen Sound nicht lokal abspielen.", "Alle", "Tippen zum Wählen · halten zum Anhören", "Beitritts-Sound", "Anhören", "Verstanden"],
  it: ["Riproduci quando entri in vocale", "Anche cambiando canale", "Nessun suono scelto", "Suoni di Discord", "Preferiti", "Recenti", "Suoni Nitro", "In pausa: serve Nitro", "Ritardo", "Trova il suono perfetto", "I suoni dei server richiedono Nitro", "Nessun suono caricato. Tocca ↻ per riprovare.", "Nessun suono trovato.", "Non hai più Nitro: «{name}» è in pausa. Riattiva Nitro o scegli un suono di Discord.", "Impostazioni del plugin", "Vai su: Impostazioni → Valenced → Plugins → Join Soundboard", "Ignora", "Serve Nitro", "Senza Nitro puoi scegliere solo i suoni base di Discord.", "Anteprima muta", "La soundboard è disattivata nelle impostazioni audio.", "Anteprima non riuscita", "Discord non ha potuto riprodurre il suono in locale.", "Tutti", "Tocca per scegliere · tieni premuto per ascoltare", "Suono d'ingresso", "Ascolta", "Ho capito"],
  pt: ["Tocar ao entrar na voz", "Também ao trocar de canal", "Nenhum som escolhido", "Sons do Discord", "Favoritos", "Recentes", "Sons Nitro", "Pausado: requer Nitro", "Atraso", "Encontre o som perfeito", "Sons de servidores requerem Nitro", "Nenhum som carregado. Toque em ↻.", "Nenhum som encontrado.", "Você não tem mais Nitro: «{name}» está pausado. Assine Nitro ou escolha um som do Discord.", "Configurações do plugin", "Abra: Configurações → Valenced → Plugins → Join Soundboard", "Ignorar", "Requer Nitro", "Sem Nitro, só os sons básicos do Discord podem ser escolhidos.", "Prévia sem som", "O soundboard está silenciado nas configurações de áudio.", "Falha na prévia", "O Discord não conseguiu tocar este som localmente.", "Tudo", "Toque para escolher · segure para ouvir", "Som de entrada", "Ouvir", "Entendi"],
  nl: ["Afspelen bij deelnemen aan spraak", "Ook bij wisselen van kanaal", "Geen geluid gekozen", "Discord-geluiden", "Favorieten", "Recent", "Nitro-geluiden", "Gepauzeerd: Nitro vereist", "Vertraging", "Vind het perfecte geluid", "Servergeluiden vereisen Nitro", "Geen geluiden geladen. Tik op ↻.", "Geen geluiden gevonden.", "Je hebt geen Nitro meer: ‘{name}’ is gepauzeerd. Neem Nitro of kies een Discord-geluid.", "Plugin-instellingen", "Ga naar: Instellingen → Valenced → Plugins → Join Soundboard", "Negeren", "Nitro vereist", "Zonder Nitro kun je alleen standaardgeluiden kiezen.", "Voorbeeld gedempt", "Het soundboard is gedempt in de audio-instellingen.", "Voorbeeld mislukt", "Discord kon dit geluid niet lokaal afspelen.", "Alles", "Tik om te kiezen · houd vast om te luisteren", "Geluid bij deelnemen", "Beluisteren", "Begrepen"],
  pl: ["Odtwarzaj po wejściu na głosowy", "Także przy zmianie kanału", "Nie wybrano dźwięku", "Dźwięki Discorda", "Ulubione", "Ostatnie", "Dźwięki Nitro", "Wstrzymane: wymagane Nitro", "Opóźnienie", "Znajdź idealny dźwięk", "Dźwięki serwerów wymagają Nitro", "Brak dźwięków. Dotknij ↻.", "Nie znaleziono dźwięków.", "Nie masz już Nitro: „{name}” jest wstrzymany. Kup Nitro lub wybierz dźwięk Discorda.", "Ustawienia wtyczki", "Otwórz: Ustawienia → Valenced → Plugins → Join Soundboard", "Ignoruj", "Wymagane Nitro", "Bez Nitro możesz wybrać tylko domyślne dźwięki.", "Podgląd wyciszony", "Soundboard jest wyciszony w ustawieniach dźwięku.", "Błąd podglądu", "Discord nie mógł odtworzyć dźwięku lokalnie.", "Wszystko", "Dotknij, aby wybrać · przytrzymaj, aby odsłuchać", "Dźwięk wejścia", "Odsłuchaj", "Rozumiem"],
  ru: ["Играть при входе в голосовой", "И при смене канала", "Звук не выбран", "Звуки Discord", "Избранное", "Недавние", "Звуки Nitro", "Пауза: нужен Nitro", "Задержка", "Найдите идеальный звук", "Звуки серверов требуют Nitro", "Звуки не загружены. Нажмите ↻.", "Звуки не найдены.", "Nitro больше нет: «{name}» приостановлен. Оформите Nitro или выберите звук Discord.", "Настройки плагина", "Откройте: Настройки → Valenced → Plugins → Join Soundboard", "Пропустить", "Нужен Nitro", "Без Nitro доступны только стандартные звуки Discord.", "Звук выключен", "Саундборд выключен в настройках звука Discord.", "Не удалось прослушать", "Discord не смог воспроизвести звук локально.", "Все", "Нажмите для выбора · удерживайте для прослушивания", "Звук при входе", "Прослушать", "Понятно"],
  tr: ["Sese katılınca çal", "Kanal değiştirince de", "Ses seçilmedi", "Discord sesleri", "Favoriler", "Son kullanılanlar", "Nitro sesleri", "Duraklatıldı: Nitro gerekli", "Gecikme", "Mükemmel sesi bul", "Sunucu sesleri Nitro gerektirir", "Ses yüklenmedi. ↻ simgesine dokun.", "Ses bulunamadı.", "Artık Nitro'n yok: \"{name}\" duraklatıldı. Nitro al veya bir Discord sesi seç.", "Eklenti ayarları", "Aç: Ayarlar → Valenced → Plugins → Join Soundboard", "Yoksay", "Nitro gerekli", "Nitro olmadan yalnızca varsayılan sesler seçilebilir.", "Önizleme sessiz", "Soundboard, Discord ses ayarlarında kapalı.", "Önizleme başarısız", "Discord bu sesi yerel olarak çalamadı.", "Tümü", "Seçmek için dokun · dinlemek için basılı tut", "Katılma sesi", "Dinle", "Anladım"],
  ja: ["ボイス参加時に再生", "チャンネル移動時も再生", "サウンド未選択", "Discordのサウンド", "お気に入り", "最近", "Nitroサウンド", "停止中：Nitroが必要", "遅延", "サウンドを検索", "サーバーのサウンドにはNitroが必要", "サウンドがありません。↻で再試行。", "見つかりません。", "Nitroがないため「{name}」は停止中です。Nitroに加入するか標準サウンドを選んでください。", "プラグイン設定", "設定 → Valenced → Plugins → Join Soundboard", "無視", "Nitroが必要", "Nitroなしでは標準サウンドのみ選択できます。", "プレビュー無音", "サウンドボードは音声設定でミュートされています。", "プレビュー失敗", "このサウンドを再生できませんでした。", "すべて", "タップで選択・長押しで試聴", "参加時のサウンド", "試聴", "OK"],
  ko: ["음성 참여 시 재생", "채널을 옮길 때도 재생", "선택한 사운드 없음", "Discord 사운드", "즐겨찾기", "최근", "Nitro 사운드", "일시정지: Nitro 필요", "지연", "사운드 검색", "서버 사운드는 Nitro가 필요해요", "사운드가 없어요. ↻를 눌러 주세요.", "검색 결과가 없어요.", "Nitro가 없어 \"{name}\"이(가) 일시정지됐어요. Nitro를 구독하거나 기본 사운드를 선택하세요.", "플러그인 설정", "설정 → Valenced → Plugins → Join Soundboard", "무시", "Nitro 필요", "Nitro 없이는 기본 사운드만 선택할 수 있어요.", "미리듣기 음소거", "오디오 설정에서 사운드보드가 음소거되어 있어요.", "미리듣기 실패", "이 사운드를 재생하지 못했어요.", "전체", "눌러서 선택 · 길게 눌러 듣기", "참여 사운드", "듣기", "확인"],
  zh: ["加入语音时播放", "切换频道时也播放", "未选择声音", "Discord 声音", "收藏", "最近", "Nitro 声音", "已暂停：需要 Nitro", "延迟", "查找声音", "服务器声音需要 Nitro", "暂无声音，点按 ↻ 重试。", "没有匹配的声音。", "你已没有 Nitro，「{name}」已暂停。请开通 Nitro 或选择默认声音。", "插件设置", "设置 → Valenced → Plugins → Join Soundboard", "忽略", "需要 Nitro", "没有 Nitro 时只能选择默认声音。", "试听已静音", "声音板已在音频设置中静音。", "无法试听", "Discord 无法在本地播放此声音。", "全部", "点按选择 · 长按试听", "加入时的声音", "试听", "知道了"],
};

let S = {};
const loadStrings = () => {
  let locale = "";
  try {
    locale = valenced.discord.flux.getStore("LocaleStore")?.locale || "";
  } catch {}
  try {
    locale = locale || Intl.DateTimeFormat().resolvedOptions().locale || "";
  } catch {}
  const list = LOCALES[String(locale).slice(0, 2).toLowerCase()] || LOCALES.en;
  S = Object.fromEntries(STRING_KEYS.map((key, i) => [key, list[i]]));
  const lost = S.nitroLostBody;
  S.nitroLostBody = (name) => lost.replace("{name}", name);
  S.nitroLostTitle = "Join Soundboard";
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

const cleanId = (id) => (id && String(id) !== "0" ? String(id) : null);

const getCustomEmojiUrls = (emojiId) => {
  if (!emojiId) return [];
  const emojiStore = safeGet(() => valenced.discord.flux.getStore("EmojiStore"));
  const info = safeGet(() => emojiStore?.getCustomEmojiById?.(emojiId));
  const exts = info?.animated ? ["gif", "png", "webp"] : ["png", "webp", "gif"];
  return exts.map((ext) => `https://cdn.discordapp.com/emojis/${emojiId}.${ext}?size=64`);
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
        // Discord only plays your own sound through this action.
        safeGet(() => unwrapMod(MOD.FLUX).dispatch({ type: "GUILD_SOUNDBOARD_SOUND_PLAY_LOCALLY", sound: live, channelId }));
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

// Local playback only: nothing is sent to the channel.
const previewSound = (sound, onPlayingChange, silent) => {
  if (!sound) return;
  const Alert = safeGet(() => valenced.react.ReactNative.Alert);
  const store = unwrapMod(MOD.SOUNDBOARD_STORE);
  const fail = (title, message) => {
    diag.lastPreview = message;
    if (!silent) Alert?.alert?.(title, message);
  };

  if (safeGet(() => store?.isLocalSoundboardMuted?.()) || safeGet(() => store?.isSoundboardVolumeMuted?.())) {
    fail(S.previewMutedTitle, S.previewMutedBody);
    return;
  }

  try {
    const live = resolveLiveSound(sound);
    const soundId = String(live.soundId ?? sound.soundId);
    const channelId = getVoiceChannelId();
    if (channelId) {
      unwrapMod(MOD.FLUX).dispatch({ type: "GUILD_SOUNDBOARD_SOUND_PLAY_LOCALLY", sound: live, channelId });
    } else {
      unwrapMod(MOD.SOUNDBOARD_PLAYER)._playSound(soundId, live.volume ?? 1, getCurrentUser()?.id, null);
    }
    onPlayingChange?.(soundId);
  } catch (e) {
    diag.lastErr = "preview: " + String(e?.message || e);
    fail(S.previewErrTitle, `${S.previewErrBody}\n${e?.message || e}`);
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
      emojiId: cleanId(raw.emojiId ?? raw.emoji_id ?? raw.emoji?.id),
      emojiName: raw.emojiName || raw.emoji_name || raw.emoji?.name || null,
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
  // Which URL we're on; keyed by emoji so a recycled card starts over.
  const key = emojiId || emojiName || "";
  const [fail, setFail] = React.useState({ key, count: 0 });
  const count = fail.key === key ? fail.count : 0;

  let urls = [];
  if (emojiId) urls = getCustomEmojiUrls(emojiId);
  else if (emojiName) {
    const cp = toTwemojiCodePoint(emojiName);
    if (cp) urls = [`${TWEMOJI_BASE}${cp}.png`];
  }

  if (Image && urls[count]) {
    return h(Image, {
      key: urls[count],
      source: { uri: urls[count] },
      resizeMode: "contain",
      onError: () => setFail({ key, count: count + 1 }),
      style: { width: size, height: size },
    });
  }

  // Unicode emoji as text if its image fails; no emoji means nothing at all.
  if (emojiId || !emojiName) return null;
  return h(
    Text,
    { style: { fontSize: size - 2, lineHeight: size + 4 } },
    emojiName
  );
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

function SoundCardView({ sound, selected, playing, locked, columns, actions }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, Pressable } = valenced.react.ReactNative;
  return h(
    View,
    { style: { width: `${100 / columns}%`, padding: 4 } },
    h(
      Pressable,
      {
        onPress: () => actions.current.select(sound),
        onLongPress: () => sound.available && actions.current.preview(sound),
        delayLongPress: 250,
        android_ripple: { color: "rgba(255,255,255,0.10)" },
        style: {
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
          opacity: locked || !sound.available ? 0.45 : 1,
        },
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
          style: { color: COLORS.textPrimary, fontSize: 13, fontWeight: "600", flexShrink: 1, textAlign: "center" },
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
}
let SoundCard = null;

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, FlatList, View, Text, Pressable, TextInput, Alert, Dimensions, PanResponder, Animated, Modal } =
    valenced.react.ReactNative;
  loadStrings();
  if (!SoundCard) SoundCard = React.memo(SoundCardView);

  api.jsonStorage.use();
  const current = normalizeConfig(api.jsonStorage.cache);

  const [catalog, setCatalog] = React.useState(() => collectSounds());
  const signatureRef = React.useRef("");
  const reloadTimerRef = React.useRef(null);
  const actionsRef = React.useRef(null);
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState("__defaults");
  const listRef = React.useRef(null);
  const barRef = React.useRef(null);
  const scrollYRef = React.useRef(0);
  const headerHeightRef = React.useRef(0);
  const pagerRef = React.useRef({ keys: [], active: null, enabled: false, go: null });
  const dragX = React.useRef(null);
  if (!dragX.current) dragX.current = new Animated.Value(0);
  const [playingId, setPlayingId] = React.useState(null);
  const [lockedSound, setLockedSound] = React.useState(null);
  const playingTimerRef = React.useRef(null);

  // Store events come in bursts: group them, and only re-render if the sounds changed.
  const bump = React.useCallback(() => {
    if (reloadTimerRef.current) return;
    reloadTimerRef.current = setTimeout(() => {
      reloadTimerRef.current = null;
      const next = collectSounds();
      const signature = JSON.stringify(next);
      if (signature === signatureRef.current) return;
      signatureRef.current = signature;
      setCatalog(next);
    }, 250);
  }, []);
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
      if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      try { store?.removeChangeListener?.(bump); } catch {}
      try { events.forEach((e) => flux?.unsubscribe?.(e, bump)); } catch {}
    };
  }, []);

  const hasNitro = Boolean(hasNitroForSoundboard(getCurrentUser()));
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

  const triggerPreview = (sound, silent) => {
    previewSound(sound, (id) => {
      setPlayingId(id);
      if (playingTimerRef.current) clearTimeout(playingTimerRef.current);
      playingTimerRef.current = setTimeout(() => {
        playingTimerRef.current = null;
        setPlayingId(null);
      }, 2200);
    }, silent);
  };

  const selectSound = (sound) => {
    if (!hasNitro && soundRequiresNitro(sound)) {
      setLockedSound(sound);
      return;
    }
    if (!sound.available) return;
    const { available, ...meta } = sound;
    updateCfg({ sound: meta, nitroBlocked: false });
    triggerPreview(sound, true);
  };
  actionsRef.current = { select: selectSound, preview: triggerPreview };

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

  // One page per source: favorites, recent, Discord, Nitro, then each server.
  const activeTab = sections.some((x) => x.key === tab) ? tab : "__defaults";
  const activeIndex = sections.findIndex((x) => x.key === activeTab);
  const page = sections[activeIndex];

  // A search covers every page, without duplicating favorites/recent.
  const visible = q
    ? sections
        .filter((x) => x.key !== "__favs" && x.key !== "__recent")
        .map((x) => Object.assign({}, x, { sounds: x.sounds.filter(matches) }))
        .filter((x) => x.sounds.length)
    : [page];

  const slide = (toValue, duration, done) =>
    Animated.timing(dragX.current, { toValue, duration, useNativeDriver: true }).start(done);

  // direction: 1 = next page (content leaves to the left), -1 = previous.
  const goTo = (key, direction) => {
    const show = () => {
      setQuery("");
      setTab(key);
      // Keep the server bar stuck and start the new page at its top.
      if (scrollYRef.current > headerHeightRef.current) {
        listRef.current?.scrollToOffset?.({ offset: headerHeightRef.current, animated: false });
      }
      const index = sections.findIndex((x) => x.key === key);
      barRef.current?.scrollTo?.({ x: Math.max(0, index * 52 - winW / 2 + 34), animated: true });
      dragX.current.setValue(direction * winW);
      slide(0, 180);
    };
    if (key !== activeTab) slide(-direction * winW, 120, show);
  };
  pagerRef.current = { keys: sections.map((x) => x.key), active: activeTab, enabled: !q, go: goTo };

  // Only claims clearly horizontal gestures, so vertical scrolling and taps still work.
  const panRef = React.useRef(null);
  if (!panRef.current) {
    const isSwipe = (_, g) =>
      pagerRef.current.enabled && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2;
    const neighbour = (dx) => {
      const { keys, active } = pagerRef.current;
      return keys[keys.indexOf(active) + (dx < 0 ? 1 : -1)];
    };
    panRef.current = PanResponder.create({
      onMoveShouldSetPanResponder: isSwipe,
      onMoveShouldSetPanResponderCapture: isSwipe,
      onPanResponderTerminationRequest: () => false,
      // Resists at the first and last page.
      onPanResponderMove: (_, g) => dragX.current.setValue(neighbour(g.dx) ? g.dx : g.dx / 4),
      onPanResponderRelease: (_, g) => {
        const key = neighbour(g.dx);
        if (key && (Math.abs(g.dx) > 30 || Math.abs(g.vx) > 0.2)) {
          pagerRef.current.go(key, g.dx < 0 ? 1 : -1);
        } else slide(0, 150);
      },
      onPanResponderTerminate: () => slide(0, 150),
    });
  }
  const swipeable = (child, style) =>
    h(
      View,
      Object.assign({ collapsable: false, style }, panRef.current.panHandlers),
      h(Animated.View, { style: { transform: [{ translateX: dragX.current }] } }, child)
    );
  const fill = { flexGrow: 1 };

  const sectionIcon = (x, size) => {
    if (x.discord) return h(DiscordBadge, { size });
    if (x.guild) return h(ServerAvatar, { iconUrl: x.guild.iconUrl, initials: x.guild.initials, size });
    return h(
      Text,
      { style: { color: COLORS.textPrimary, fontSize: Math.round(size * 0.65), fontWeight: "700" } },
      x.icon
    );
  };

  const renderTab = (x, index) => {
    const active = !q && activeTab === x.key;
    return h(
      Pressable,
      {
        key: `tab:${x.key}`,
        onPress: () => {
          setQuery("");
          goTo(x.key, index > activeIndex ? 1 : -1);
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
      sectionIcon(x, 30),
      x.locked &&
        h(
          View,
          { style: { position: "absolute", right: 1, bottom: 1 } },
          h(LockIcon, { size: 9, color: "#FFFFFF" })
        )
    );
  };

  // The first row is the server bar; it sticks to the top while scrolling.
  const rows = [{ key: "bar", bar: true }];
  for (const x of visible) {
    rows.push({ key: `h:${x.key}`, section: x });
    if (!x.sounds.length) rows.push({ key: `e:${x.key}` });
    for (let i = 0; i < x.sounds.length; i += columns) {
      rows.push({ key: `r:${x.key}:${i}`, sounds: x.sounds.slice(i, i + columns) });
    }
  }

  const renderRow = ({ item }) => {
    if (item.bar) {
      return h(
        View,
        {
          style: {
            paddingVertical: 8,
            backgroundColor: COLORS.panelBg,
            borderBottomWidth: 1,
            borderBottomColor: COLORS.divider,
          },
        },
        h(
          ScrollView,
          {
            ref: barRef,
            horizontal: true,
            showsHorizontalScrollIndicator: false,
            keyboardShouldPersistTaps: "handled",
            contentContainerStyle: { paddingHorizontal: 12 },
          },
          sections.map(renderTab)
        )
      );
    }
    if (item.sounds) {
      return swipeable(
        h(
          View,
          { style: { flexDirection: "row", paddingHorizontal: 8 } },
          item.sounds.map((sound) =>
            h(SoundCard, {
              key: sound.soundId,
              sound,
              columns,
              actions: actionsRef,
              selected: current.sound?.soundId === sound.soundId,
              playing: playingId === sound.soundId,
              locked: !hasNitro && soundRequiresNitro(sound),
            })
          )
        )
      );
    }
    const x = item.section;
    if (!x) {
      return swipeable(
        h(Text, { style: { color: COLORS.textMuted, fontSize: 13, paddingHorizontal: 12 } }, S.emptyDefault)
      );
    }
    return swipeable(
      h(
        View,
        { style: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 14, paddingBottom: 6 } },
        sectionIcon(x, 20),
        h(
          Text,
          {
            numberOfLines: 1,
            style: { color: COLORS.textSecondary, fontSize: 14, fontWeight: "700", marginLeft: 8, flexShrink: 1 },
          },
          x.title
        )
      )
    );
  };

  const selected = current.sound;

  // An element (not a component) so the search field keeps focus between renders.
  const header = h(
    View,
    {
      onLayout: (e) => {
        headerHeightRef.current = e.nativeEvent.layout.height + 12;
      },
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
  );

  const closeSheet = () => setLockedSound(null);
  const sheetButton = (text, onPress, primary, icon) =>
    h(
      Pressable,
      {
        onPress,
        android_ripple: ripple,
        style: {
          height: 48,
          marginTop: 10,
          borderRadius: 24,
          overflow: "hidden",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: primary ? COLORS.blurple : "#3F4147",
        },
      },
      icon,
      h(Text, { style: { color: "#FFFFFF", fontSize: 16, fontWeight: "600", marginLeft: icon ? 8 : 0 } }, text)
    );

  // Discord-style bottom sheet. Closes on backdrop tap and Android back.
  const lockedSheet = h(
    Modal,
    {
      visible: Boolean(lockedSound),
      transparent: true,
      animationType: "fade",
      statusBarTranslucent: true,
      onRequestClose: closeSheet,
    },
    h(
      View,
      { style: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.7)" } },
      h(Pressable, { style: { flex: 1 }, onPress: closeSheet }),
      lockedSound &&
        h(
          View,
          {
            style: {
              paddingHorizontal: 20,
              paddingTop: 10,
              paddingBottom: 32,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              backgroundColor: COLORS.cardBg,
            },
          },
          h(View, {
            style: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: "#4E5058" },
          }),
          h(
            View,
            {
              style: {
                alignSelf: "center",
                width: 72,
                height: 72,
                marginTop: 20,
                borderRadius: 36,
                backgroundColor: COLORS.blurpleSoft,
                alignItems: "center",
                justifyContent: "center",
              },
            },
            lockedSound.emojiId || lockedSound.emojiName
              ? h(SoundEmoji, { emojiId: lockedSound.emojiId, emojiName: lockedSound.emojiName, size: 36 })
              : h(LockIcon, { size: 26, color: "#FFFFFF" })
          ),
          h(
            Text,
            {
              numberOfLines: 1,
              style: { color: COLORS.textMuted, fontSize: 14, textAlign: "center", marginTop: 10 },
            },
            lockedSound.name
          ),
          h(
            Text,
            {
              style: {
                color: COLORS.textPrimary,
                fontSize: 22,
                fontWeight: "700",
                textAlign: "center",
                marginTop: 12,
              },
            },
            S.nitroLockedAlertTitle
          ),
          h(
            Text,
            {
              style: {
                color: COLORS.textSecondary,
                fontSize: 15,
                lineHeight: 21,
                textAlign: "center",
                marginTop: 6,
                marginBottom: 14,
              },
            },
            S.nitroLockedAlertBody
          ),
          lockedSound.available &&
            sheetButton(S.listen, () => triggerPreview(lockedSound), true, h(WaveIcon, { color: "#FFFFFF" })),
          sheetButton(S.gotIt, closeSheet, false)
        )
    )
  );

  // FlatList only mounts the rows near the screen, which is what keeps scrolling smooth.
  const list = h(FlatList, {
    ref: listRef,
    data: rows,
    stickyHeaderIndices: [1], // 0 is the settings header
    removeClippedSubviews: false,
    onScroll: (e) => {
      scrollYRef.current = e.nativeEvent.contentOffset.y;
    },
    scrollEventThrottle: 32,
    renderItem: renderRow,
    keyExtractor: (item) => item.key,
    ListHeaderComponent: header,
    // Fills the visible space under short pages so it can be swiped, without adding scroll.
    ListFooterComponent: swipeable(
      h(
        View,
        null,
        q && !visible.length
          ? h(Text, { style: { color: COLORS.textMuted, textAlign: "center", marginTop: 24 } }, S.emptySearch)
          : null,
        !hasNitro
          ? h(Text, { style: { color: COLORS.textMuted, fontSize: 12, textAlign: "center", marginTop: 12 } }, S.nitroFooter)
          : null
      ),
      fill
    ),
    ListFooterComponentStyle: fill,
    initialNumToRender: 8,
    maxToRenderPerBatch: 6,
    windowSize: 7,
    keyboardShouldPersistTaps: "handled",
    contentContainerStyle: { flexGrow: 1, paddingTop: 12, paddingBottom: 16 },
  });

  return h(React.Fragment, null, list, lockedSheet);
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    loadStrings();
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