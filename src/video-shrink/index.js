(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs, Fragment } = jsxRuntime;
  const MB = 1024 * 1024;
  const CHUNK = 32 * 256 * 1024; // 8 MB (multiple of 256 KB required by GCS/Discord)
  const AHEAD = 4;               // segments prefetched ahead

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.)?(?:tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|instagram\.com\/(?:reel|p|tv)\/|instagr\.am\/(?:reel|p|tv)\/|(?:twitter|x)\.com\/[^/]+\/status\/|reddit\.com\/(?:r\/[^/]+\/(?:comments|s)\/|user\/[^/]+\/comments\/)|redd\.it\/|v\.redd\.it\/|youtube\.com\/(?:shorts\/|watch\?|live\/)|youtu\.be\/|pixiv\.net\/(?:(?:[a-z]{2}\/)?artworks\/|member_illust\.php\?[^\s<>]*illust_id=))[^\s<>]+/i;

  const TIKTOK_REGEX = /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s<>]+/i;
  const INSTAGRAM_REGEX = /https?:\/\/(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/(?:reel|p|tv)\/[^\s<>]+/i;
  const TWITTER_REGEX = /https?:\/\/(?:www\.|m\.)?(?:twitter|x)\.com\/([^/]+)\/status\/(\d+)/i;
  const YOUTUBE_REGEX = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:shorts\/|live\/|watch\?(?:[^\s<>]*&)?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;
  const REDDIT_REGEX = /https?:\/\/(?:www\.|m\.|old\.)?(?:reddit\.com\/[^\s<>]+|redd\.it\/[^\s<>]+|v\.redd\.it\/[^\s<>]+)/i;
  const PIXIV_REGEX = /https?:\/\/(?:www\.|m\.)?pixiv\.net\/(?:(?:[a-z]{2}\/)?artworks\/(\d+)|member_illust\.php\?[^\s<>]*illust_id=(\d+))/i;
  const PIXIV_REFERER = "https://www.pixiv.net/";
  const PIXIV_MIRRORS = ["i.pixiv.re", "i.pixiv.cat", "i.pixiv.nl"];

  const PLATFORMS = [
    { id: "tiktok", label: "TikTok", desc: "tiktok.com, vm.tiktok.com, vt.tiktok.com", regex: TIKTOK_REGEX },
    { id: "instagram", label: "Instagram", desc: "instagram.com, instagr.am (reel, p, tv)", regex: INSTAGRAM_REGEX },
    { id: "twitter", label: "X / Twitter", desc: "x.com, twitter.com", regex: TWITTER_REGEX },
    { id: "reddit", label: "Reddit", desc: "reddit.com, redd.it, v.redd.it", regex: REDDIT_REGEX },
    { id: "youtube", label: "YouTube", desc: "youtube.com, youtu.be (videos, shorts, live)", regex: YOUTUBE_REGEX },
    { id: "pixiv", label: "Pixiv", desc: "pixiv.net (artworks, member_illust.php)", regex: PIXIV_REGEX },
  ];
  const DEFAULT_PLATFORMS = {
    tiktok: true,
    instagram: true,
    twitter: true,
    reddit: true,
    youtube: true,
    pixiv: true,
    pixivUgoiraVideo: false,
    askQuality: false,
  };
  const VIDEO_URL_REGEX_GLOBAL = new RegExp(VIDEO_URL_REGEX.source, "gi");
  let pluginJsonStorage = null;
  let enabledPlatforms = { ...DEFAULT_PLATFORMS };
  const settingsSubs = new Set();

  function normalizePlatforms(raw) {
    const out = { ...DEFAULT_PLATFORMS };
    if (raw && typeof raw === "object") {
      for (const p of PLATFORMS) {
        if (typeof raw[p.id] === "boolean") out[p.id] = raw[p.id];
      }
      if (typeof raw.pixivUgoiraVideo === "boolean") out.pixivUgoiraVideo = raw.pixivUgoiraVideo;
      if (typeof raw.askQuality === "boolean") out.askQuality = raw.askQuality;
    }
    return out;
  }

  function notifySettings() {
    for (const fn of settingsSubs) {
      try {
        fn();
      } catch (_) {}
    }
  }

  const askQualityOn = () => enabledPlatforms.askQuality === true;

  function isPlatformEnabled(platformId) {
    return enabledPlatforms[platformId] !== false;
  }

  function detectPlatform(url) {
    if (!url) return null;
    for (const p of PLATFORMS) {
      if (p.regex.test(url)) return p.id;
    }
    return null;
  }

  function findEnabledVideoUrl(content) {
    if (typeof content !== "string") return null;
    const matches = content.match(VIDEO_URL_REGEX_GLOBAL);
    if (!matches) return null;
    for (const url of matches) {
      const pid = detectPlatform(url);
      if (pid && isPlatformEnabled(pid)) return url;
    }
    return null;
  }
  const BOT_UA = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
  const activeJobs = new Map(); // channelId:url -> job
  const MAX_FILES = 10;
  const CANCELLED = "video-shrink-cancelled";

  function createJob() {
    let abort;
    const job = { cancelled: false, xhrs: new Set() };
    job.whenCancelled = new Promise((_, reject) => (abort = reject));
    job.whenCancelled.catch(() => {});
    job.cancel = () => {
      if (job.cancelled) return;
      job.cancelled = true;
      for (const xhr of Array.from(job.xhrs)) {
        try {
          xhr.abort();
        } catch (_) {}
      }
      abort(new Error(CANCELLED));
    };
    job.check = () => {
      if (job.cancelled) throw new Error(CANCELLED);
    };
    return job;
  }

  const getLang = () => {
    try {
      const stores = valenced.discord?.flux?.Stores;
      const loc =
        stores?.LocaleStore?.locale ||
        stores?.UserSettingsProtoStore?.settings?.localization?.locale?.value ||
        Intl?.DateTimeFormat?.().resolvedOptions?.().locale ||
        "en";
      return String(loc).toLowerCase().split(/[-_]/)[0];
    } catch (_) {
      return "en";
    }
  };

  const I18N = {
    en: {
      preparing: "Preparing...", readingIndex: "Reading index...", preparingUpload: "Preparing upload...",
      downloading: (p) => `Downloading ${p}%`, uploading: (p) => `Uploading ${p}%`, uploadingDots: "Uploading...",
      cancel: "Cancel", cancelled: "Cancelled", sent: "Sent", sentWithNotes: (n) => `Sent (${n})`,
      sentLink: "Sent link", sentLinkCopied: "Sent link (error copied)",
      sendFailed: "Send failed", sendFailedCopied: "Send failed (error copied)",
      tooLarge: (n) => `${n} too large`, firstOnly: (n) => `first ${n} only`,
      tooLargeSentLink: "Too large - sent link instead",
      runningTitle: "Already uploading", runningBody: "This link is still being uploaded in this channel.",
      cancelUpload: "Cancel Upload", sendLink: "Send Link", keepUploading: "Keep Uploading",
      chooseQualityTitle: "Choose quality", chooseQualityBody: (l, tier) => `Pick a quality that fits your upload limit (${l}, ${tier}):`,
      bestTooLargeTitle: "Best quality too large", mediaTooLargeTitle: "Media too large",
      bestTooLargeBody: (s, l, tier) => `Best quality${s} exceeds your upload limit (${l}, ${tier}). Choose a lower quality that fits or send the link instead:`,
      mediaTooLargeBody: (s, l, tier) => `This media${s} is bigger than your upload limit (${l}, ${tier}), so it can't be uploaded as a file. Send the link instead?`,
      uploadAlt: (lbl) => `Upload ${lbl}`,
      detectTitle: "Media Link Detected", detectBody: "Upload this video/photo directly as a file, or send the link normally?",
      uploadMedia: "Upload Media", sendLinkNormally: "Send Link Normally",
      settingsTitle: "Supported Platforms", qualityTitle: "Upload quality", settingsNote: "Disable a platform to send its links normally without showing the upload popup.",
    },
    fr: {
      preparing: "PrÃ©paration...", readingIndex: "Lecture de l'index...", preparingUpload: "PrÃ©paration de l'envoi...",
      downloading: (p) => `TÃ©lÃ©chargement ${p}%`, uploading: (p) => `Envoi ${p}%`, uploadingDots: "Envoi...",
      cancel: "Annuler", cancelled: "AnnulÃ©", sent: "EnvoyÃ©", sentWithNotes: (n) => `EnvoyÃ© (${n})`,
      sentLink: "Lien envoyÃ©", sentLinkCopied: "Lien envoyÃ© (erreur copiÃ©e)",
      sendFailed: "Ã‰chec de l'envoi", sendFailedCopied: "Ã‰chec de l'envoi (erreur copiÃ©e)",
      tooLarge: (n) => `${n} trop lourd(s)`, firstOnly: (n) => `${n} premiers seulement`,
      tooLargeSentLink: "Trop lourd - lien envoyÃ©",
      runningTitle: "Envoi dÃ©jÃ  en cours", runningBody: "Ce lien est dÃ©jÃ  en cours d'envoi dans ce salon.",
      cancelUpload: "Annuler l'envoi", sendLink: "Envoyer le lien", keepUploading: "Continuer",
      chooseQualityTitle: "Choisir la qualitÃ©", chooseQualityBody: (l, tier) => `Choisissez une qualitÃ© qui tient dans votre limite (${l}, ${tier}) :`,
      bestTooLargeTitle: "Meilleure qualitÃ© trop lourde", mediaTooLargeTitle: "MÃ©dia trop lourd",
      bestTooLargeBody: (s, l, tier) => `La meilleure qualitÃ©${s} dÃ©passe votre limite d'envoi (${l}, ${tier}). Choisissez une qualitÃ© infÃ©rieure ou envoyez le lien :`,
      mediaTooLargeBody: (s, l, tier) => `Ce mÃ©dia${s} dÃ©passe votre limite d'envoi (${l}, ${tier}) et ne peut pas Ãªtre envoyÃ© en fichier. Envoyer le lien ?`,
      uploadAlt: (lbl) => `Envoyer ${lbl}`,
      detectTitle: "Lien mÃ©dia dÃ©tectÃ©", detectBody: "Envoyer cette vidÃ©o/photo directement en fichier, ou envoyer le lien normalement ?",
      uploadMedia: "Envoyer le mÃ©dia", sendLinkNormally: "Envoyer le lien",
      settingsTitle: "Plateformes prises en charge", qualityTitle: "Qualit\u00e9 d'envoi", settingsNote: "D\u00e9sactive une plateforme pour envoyer ses liens normalement sans afficher le popup.",
    },
    es: {
      preparing: "Preparando...", readingIndex: "Leyendo Ã­ndice...", preparingUpload: "Preparando subida...",
      downloading: (p) => `Descargando ${p}%`, uploading: (p) => `Subiendo ${p}%`, uploadingDots: "Subiendo...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Enlace enviado", sentLinkCopied: "Enlace enviado (error copiado)",
      sendFailed: "Error al enviar", sendFailedCopied: "Error al enviar (error copiado)",
      tooLarge: (n) => `${n} demasiado grande(s)`, firstOnly: (n) => `solo los primeros ${n}`,
      tooLargeSentLink: "Demasiado grande - enlace enviado",
      runningTitle: "Ya se estÃ¡ subiendo", runningBody: "Este enlace todavÃ­a se estÃ¡ subiendo en este canal.",
      cancelUpload: "Cancelar subida", sendLink: "Enviar enlace", keepUploading: "Seguir subiendo",
      bestTooLargeTitle: "La mejor calidad pesa demasiado", mediaTooLargeTitle: "Archivo demasiado grande",
      bestTooLargeBody: (s, l, tier) => `La mejor calidad${s} supera tu lÃ­mite (${l}, ${tier}). Elige una calidad inferior o envÃ­a el enlace:`,
      mediaTooLargeBody: (s, l, tier) => `Este archivo${s} supera tu lÃ­mite (${l}, ${tier}). Â¿Enviar el enlace?`,
      uploadAlt: (lbl) => `Subir ${lbl}`,
      detectTitle: "Enlace multimedia detectado", detectBody: "Â¿Subir este video/foto directamente como archivo o enviar el enlace?",
      uploadMedia: "Subir archivo", sendLinkNormally: "Enviar enlace",
    },
    de: {
      preparing: "Vorbereitung...", readingIndex: "Index wird gelesen...", preparingUpload: "Upload wird vorbereitet...",
      downloading: (p) => `Herunterladen ${p}%`, uploading: (p) => `Hochladen ${p}%`, uploadingDots: "Hochladen...",
      cancel: "Abbrechen", cancelled: "Abgebrochen", sent: "Gesendet", sentWithNotes: (n) => `Gesendet (${n})`,
      sentLink: "Link gesendet", sentLinkCopied: "Link gesendet (Fehler kopiert)",
      sendFailed: "Senden fehlgeschlagen", sendFailedCopied: "Senden fehlgeschlagen (Fehler kopiert)",
      tooLarge: (n) => `${n} zu groÃŸ`, firstOnly: (n) => `nur die ersten ${n}`,
      tooLargeSentLink: "Zu groÃŸ - Link gesendet",
      runningTitle: "Upload lÃ¤uft bereits", runningBody: "Dieser Link wird in diesem Kanal bereits hochgeladen.",
      cancelUpload: "Upload abbrechen", sendLink: "Link senden", keepUploading: "Weiter hochladen",
      bestTooLargeTitle: "Beste QualitÃ¤t zu groÃŸ", mediaTooLargeTitle: "Datei zu groÃŸ",
      bestTooLargeBody: (s, l, tier) => `Beste QualitÃ¤t${s} Ã¼berschreitet dein Limit (${l}, ${tier}). WÃ¤hle eine niedrigere QualitÃ¤t oder sende den Link:`,
      mediaTooLargeBody: (s, l, tier) => `Diese Datei${s} ist grÃ¶ÃŸer als dein Limit (${l}, ${tier}). Link stattdessen senden?`,
      uploadAlt: (lbl) => `${lbl} hochladen`,
      detectTitle: "Medienlink erkannt", detectBody: "Dieses Video/Foto direkt als Datei hochladen oder den Link normal senden?",
      uploadMedia: "Datei hochladen", sendLinkNormally: "Link normal senden",
    },
    pt: {
      preparing: "Preparando...", readingIndex: "Lendo Ã­ndice...", preparingUpload: "Preparando envio...",
      downloading: (p) => `Baixando ${p}%`, uploading: (p) => `Enviando ${p}%`, uploadingDots: "Enviando...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Link enviado", sentLinkCopied: "Link enviado (erro copiado)",
      sendFailed: "Falha ao enviar", sendFailedCopied: "Falha ao enviar (erro copiado)",
      tooLarge: (n) => `${n} muito grande(s)`, firstOnly: (n) => `apenas os ${n} primeiros`,
      tooLargeSentLink: "Muito grande - link enviado",
      runningTitle: "JÃ¡ estÃ¡ enviando", runningBody: "Este link ainda estÃ¡ sendo enviado neste canal.",
      cancelUpload: "Cancelar envio", sendLink: "Enviar link", keepUploading: "Continuar enviando",
      bestTooLargeTitle: "Melhor qualidade muito grande", mediaTooLargeTitle: "MÃ­dia muito grande",
      bestTooLargeBody: (s, l, tier) => `A melhor qualidade${s} excede seu limite (${l}, ${tier}). Escolha uma qualidade menor ou envie o link:`,
      mediaTooLargeBody: (s, l, tier) => `Esta mÃ­dia${s} Ã© maior que seu limite (${l}, ${tier}). Enviar o link?`,
      uploadAlt: (lbl) => `Enviar ${lbl}`,
      detectTitle: "Link de mÃ­dia detectado", detectBody: "Enviar este vÃ­deo/foto diretamente como arquivo ou enviar o link normalmente?",
      uploadMedia: "Enviar mÃ­dia", sendLinkNormally: "Enviar link",
    },
    it: {
      preparing: "Preparazione...", readingIndex: "Lettura indice...", preparingUpload: "Preparazione caricamento...",
      downloading: (p) => `Download ${p}%`, uploading: (p) => `Caricamento ${p}%`, uploadingDots: "Caricamento...",
      cancel: "Annulla", cancelled: "Annullato", sent: "Inviato", sentWithNotes: (n) => `Inviato (${n})`,
      sentLink: "Link inviato", sentLinkCopied: "Link inviato (errore copiato)",
      sendFailed: "Invio fallito", sendFailedCopied: "Invio fallito (errore copiato)",
      tooLarge: (n) => `${n} troppo grande/i`, firstOnly: (n) => `solo i primi ${n}`,
      tooLargeSentLink: "Troppo grande - link inviato",
      runningTitle: "Caricamento giÃ  in corso", runningBody: "Questo link Ã¨ giÃ  in fase di caricamento in questo canale.",
      cancelUpload: "Annulla caricamento", sendLink: "Invia link", keepUploading: "Continua",
      bestTooLargeTitle: "QualitÃ  migliore troppo grande", mediaTooLargeTitle: "File troppo grande",
      bestTooLargeBody: (s, l, tier) => `La qualitÃ  migliore${s} supera il limite (${l}, ${tier}). Scegli una qualitÃ  inferiore o invia il link:`,
      mediaTooLargeBody: (s, l, tier) => `Questo file${s} supera il limite (${l}, ${tier}). Inviare il link?`,
      uploadAlt: (lbl) => `Carica ${lbl}`,
      detectTitle: "Link multimediale rilevato", detectBody: "Caricare questo video/foto come file o inviare il link normalmente?",
      uploadMedia: "Carica file", sendLinkNormally: "Invia link",
    },
    nl: {
      preparing: "Voorbereiden...", readingIndex: "Index lezen...", preparingUpload: "Upload voorbereiden...",
      downloading: (p) => `Downloaden ${p}%`, uploading: (p) => `Uploaden ${p}%`, uploadingDots: "Uploaden...",
      cancel: "Annuleren", cancelled: "Geannuleerd", sent: "Verzonden", sentWithNotes: (n) => `Verzonden (${n})`,
      sentLink: "Link verzonden", sentLinkCopied: "Link verzonden (fout gekopieerd)",
      sendFailed: "Verzenden mislukt", sendFailedCopied: "Verzenden mislukt (fout gekopieerd)",
      tooLarge: (n) => `${n} te groot`, firstOnly: (n) => `alleen eerste ${n}`,
      tooLargeSentLink: "Te groot - link verzonden",
      runningTitle: "Al bezig met uploaden", runningBody: "Deze link wordt nog geÃ¼pload in dit kanaal.",
      cancelUpload: "Upload annuleren", sendLink: "Link verzenden", keepUploading: "Doorgaan",
      bestTooLargeTitle: "Beste kwaliteit te groot", mediaTooLargeTitle: "Media te groot",
      bestTooLargeBody: (s, l, tier) => `Beste kwaliteit${s} overschrijdt je limiet (${l}, ${tier}). Kies een lagere kwaliteit of stuur de link:`,
      mediaTooLargeBody: (s, l, tier) => `Dit bestand${s} is groter dan je limiet (${l}, ${tier}). Toch de link sturen?`,
      uploadAlt: (lbl) => `Upload ${lbl}`,
      detectTitle: "Medialink gedetecteerd", detectBody: "Deze video/foto direct als bestand uploaden of de link normaal verzenden?",
      uploadMedia: "Media uploaden", sendLinkNormally: "Link verzenden",
    },
    ru: {
      preparing: "ÐŸÐ¾Ð´Ð³Ð¾Ñ‚Ð¾Ð²ÐºÐ°...", readingIndex: "Ð§Ñ‚ÐµÐ½Ð¸Ðµ Ð¸Ð½Ð´ÐµÐºÑÐ°...", preparingUpload: "ÐŸÐ¾Ð´Ð³Ð¾Ñ‚Ð¾Ð²ÐºÐ° Ð·Ð°Ð³Ñ€ÑƒÐ·ÐºÐ¸...",
      downloading: (p) => `Ð¡ÐºÐ°Ñ‡Ð¸Ð²Ð°Ð½Ð¸Ðµ ${p}%`, uploading: (p) => `Ð—Ð°Ð³Ñ€ÑƒÐ·ÐºÐ° ${p}%`, uploadingDots: "Ð—Ð°Ð³Ñ€ÑƒÐ·ÐºÐ°...",
      cancel: "ÐžÑ‚Ð¼ÐµÐ½Ð°", cancelled: "ÐžÑ‚Ð¼ÐµÐ½ÐµÐ½Ð¾", sent: "ÐžÑ‚Ð¿Ñ€Ð°Ð²Ð»ÐµÐ½Ð¾", sentWithNotes: (n) => `ÐžÑ‚Ð¿Ñ€Ð°Ð²Ð»ÐµÐ½Ð¾ (${n})`,
      sentLink: "Ð¡ÑÑ‹Ð»ÐºÐ° Ð¾Ñ‚Ð¿Ñ€Ð°Ð²Ð»ÐµÐ½Ð°", sentLinkCopied: "Ð¡ÑÑ‹Ð»ÐºÐ° Ð¾Ñ‚Ð¿Ñ€Ð°Ð²Ð»ÐµÐ½Ð° (Ð¾ÑˆÐ¸Ð±ÐºÐ° ÑÐºÐ¾Ð¿Ð¸Ñ€Ð¾Ð²Ð°Ð½Ð°)",
      sendFailed: "ÐžÑˆÐ¸Ð±ÐºÐ° Ð¾Ñ‚Ð¿Ñ€Ð°Ð²ÐºÐ¸", sendFailedCopied: "ÐžÑˆÐ¸Ð±ÐºÐ° Ð¾Ñ‚Ð¿Ñ€Ð°Ð²ÐºÐ¸ (Ð¾ÑˆÐ¸Ð±ÐºÐ° ÑÐºÐ¾Ð¿Ð¸Ñ€Ð¾Ð²Ð°Ð½Ð°)",
      tooLarge: (n) => `${n} ÑÐ»Ð¸ÑˆÐºÐ¾Ð¼ Ð±Ð¾Ð»ÑŒÑˆÐ¾Ð¹`, firstOnly: (n) => `Ñ‚Ð¾Ð»ÑŒÐºÐ¾ Ð¿ÐµÑ€Ð²Ñ‹Ðµ ${n}`,
      tooLargeSentLink: "Ð¡Ð»Ð¸ÑˆÐºÐ¾Ð¼ Ð±Ð¾Ð»ÑŒÑˆÐ¾Ð¹ - Ð¾Ñ‚Ð¿Ñ€Ð°Ð²Ð»ÐµÐ½Ð° ÑÑÑ‹Ð»ÐºÐ°",
      runningTitle: "Ð£Ð¶Ðµ Ð·Ð°Ð³Ñ€ÑƒÐ¶Ð°ÐµÑ‚ÑÑ", runningBody: "Ð­Ñ‚Ð° ÑÑÑ‹Ð»ÐºÐ° ÑƒÐ¶Ðµ Ð·Ð°Ð³Ñ€ÑƒÐ¶Ð°ÐµÑ‚ÑÑ Ð² ÑÑ‚Ð¾Ð¼ ÐºÐ°Ð½Ð°Ð»Ðµ.",
      cancelUpload: "ÐžÑ‚Ð¼ÐµÐ½Ð¸Ñ‚ÑŒ Ð·Ð°Ð³Ñ€ÑƒÐ·ÐºÑƒ", sendLink: "ÐžÑ‚Ð¿Ñ€Ð°Ð²Ð¸Ñ‚ÑŒ ÑÑÑ‹Ð»ÐºÑƒ", keepUploading: "ÐŸÑ€Ð¾Ð´Ð¾Ð»Ð¶Ð¸Ñ‚ÑŒ",
      bestTooLargeTitle: "Ð›ÑƒÑ‡ÑˆÐµÐµ ÐºÐ°Ñ‡ÐµÑÑ‚Ð²Ð¾ ÑÐ»Ð¸ÑˆÐºÐ¾Ð¼ Ð²ÐµÐ»Ð¸ÐºÐ¾", mediaTooLargeTitle: "Ð¤Ð°Ð¹Ð» ÑÐ»Ð¸ÑˆÐºÐ¾Ð¼ Ð±Ð¾Ð»ÑŒÑˆÐ¾Ð¹",
      bestTooLargeBody: (s, l, tier) => `Ð›ÑƒÑ‡ÑˆÐµÐµ ÐºÐ°Ñ‡ÐµÑÑ‚Ð²Ð¾${s} Ð¿Ñ€ÐµÐ²Ñ‹ÑˆÐ°ÐµÑ‚ Ð»Ð¸Ð¼Ð¸Ñ‚ (${l}, ${tier}). Ð’Ñ‹Ð±ÐµÑ€Ð¸Ñ‚Ðµ ÐºÐ°Ñ‡ÐµÑÑ‚Ð²Ð¾ Ð½Ð¸Ð¶Ðµ Ð¸Ð»Ð¸ Ð¾Ñ‚Ð¿Ñ€Ð°Ð²ÑŒÑ‚Ðµ ÑÑÑ‹Ð»ÐºÑƒ:`,
      mediaTooLargeBody: (s, l, tier) => `Ð­Ñ‚Ð¾Ñ‚ Ñ„Ð°Ð¹Ð»${s} Ð±Ð¾Ð»ÑŒÑˆÐµ Ð»Ð¸Ð¼Ð¸Ñ‚Ð° (${l}, ${tier}). ÐžÑ‚Ð¿Ñ€Ð°Ð²Ð¸Ñ‚ÑŒ ÑÑÑ‹Ð»ÐºÑƒ?`,
      uploadAlt: (lbl) => `Ð—Ð°Ð³Ñ€ÑƒÐ·Ð¸Ñ‚ÑŒ ${lbl}`,
      detectTitle: "ÐžÐ±Ð½Ð°Ñ€ÑƒÐ¶ÐµÐ½Ð° Ð¼ÐµÐ´Ð¸Ð°-ÑÑÑ‹Ð»ÐºÐ°", detectBody: "Ð—Ð°Ð³Ñ€ÑƒÐ·Ð¸Ñ‚ÑŒ Ð²Ð¸Ð´ÐµÐ¾/Ñ„Ð¾Ñ‚Ð¾ Ñ„Ð°Ð¹Ð»Ð¾Ð¼ Ð¸Ð»Ð¸ Ð¾Ñ‚Ð¿Ñ€Ð°Ð²Ð¸Ñ‚ÑŒ Ð¾Ð±Ñ‹Ñ‡Ð½ÑƒÑŽ ÑÑÑ‹Ð»ÐºÑƒ?",
      uploadMedia: "Ð—Ð°Ð³Ñ€ÑƒÐ·Ð¸Ñ‚ÑŒ", sendLinkNormally: "ÐžÑ‚Ð¿Ñ€Ð°Ð²Ð¸Ñ‚ÑŒ ÑÑÑ‹Ð»ÐºÑƒ",
    },
    pl: {
      preparing: "Przygotowywanie...", readingIndex: "Odczytywanie indeksu...", preparingUpload: "Przygotowywanie wysyÅ‚ania...",
      downloading: (p) => `Pobieranie ${p}%`, uploading: (p) => `WysyÅ‚anie ${p}%`, uploadingDots: "WysyÅ‚anie...",
      cancel: "Anuluj", cancelled: "Anulowano", sent: "WysÅ‚ano", sentWithNotes: (n) => `WysÅ‚ano (${n})`,
      sentLink: "WysÅ‚ano link", sentLinkCopied: "WysÅ‚ano link (bÅ‚Ä…d skopiowany)",
      sendFailed: "BÅ‚Ä…d wysyÅ‚ania", sendFailedCopied: "BÅ‚Ä…d wysyÅ‚ania (bÅ‚Ä…d skopiowany)",
      tooLarge: (n) => `${n} za duÅ¼y`, firstOnly: (n) => `tylko pierwsze ${n}`,
      tooLargeSentLink: "Za duÅ¼y - wysÅ‚ano link",
      runningTitle: "JuÅ¼ trwa wysyÅ‚anie", runningBody: "Ten link jest nadal wysyÅ‚any na tym kanale.",
      cancelUpload: "Anuluj wysyÅ‚anie", sendLink: "WyÅ›lij link", keepUploading: "Kontynuuj",
      bestTooLargeTitle: "Najlepsza jakoÅ›Ä‡ jest za duÅ¼a", mediaTooLargeTitle: "Plik za duÅ¼y",
      bestTooLargeBody: (s, l, tier) => `Najlepsza jakoÅ›Ä‡${s} przekracza limit (${l}, ${tier}). Wybierz niÅ¼szÄ… jakoÅ›Ä‡ lub wyÅ›lij link:`,
      mediaTooLargeBody: (s, l, tier) => `Ten plik${s} przekracza limit (${l}, ${tier}). WysÅ‚aÄ‡ link?`,
      uploadAlt: (lbl) => `WyÅ›lij ${lbl}`,
      detectTitle: "Wykryto link do mediÃ³w", detectBody: "WysÅ‚aÄ‡ to wideo/zdjÄ™cie jako plik czy wysÅ‚aÄ‡ sam link?",
      uploadMedia: "WyÅ›lij plik", sendLinkNormally: "WyÅ›lij link",
    },
    tr: {
      preparing: "HazÄ±rlanÄ±yor...", readingIndex: "Dizin okunuyor...", preparingUpload: "YÃ¼kleme hazÄ±rlanÄ±yor...",
      downloading: (p) => `Ä°ndiriliyor ${p}%`, uploading: (p) => `YÃ¼kleniyor ${p}%`, uploadingDots: "YÃ¼kleniyor...",
      cancel: "Ä°ptal", cancelled: "Ä°ptal edildi", sent: "GÃ¶nderildi", sentWithNotes: (n) => `GÃ¶nderildi (${n})`,
      sentLink: "BaÄŸlantÄ± gÃ¶nderildi", sentLinkCopied: "BaÄŸlantÄ± gÃ¶nderildi (hata kopyalandÄ±)",
      sendFailed: "GÃ¶nderilemedi", sendFailedCopied: "GÃ¶nderilemedi (hata kopyalandÄ±)",
      tooLarge: (n) => `${n} Ã§ok bÃ¼yÃ¼k`, firstOnly: (n) => `yalnÄ±zca ilk ${n}`,
      tooLargeSentLink: "Ã‡ok bÃ¼yÃ¼k - baÄŸlantÄ± gÃ¶nderildi",
      runningTitle: "Zaten yÃ¼kleniyor", runningBody: "Bu baÄŸlantÄ± bu kanalda zaten yÃ¼kleniyor.",
      cancelUpload: "YÃ¼klemeyi iptal et", sendLink: "BaÄŸlantÄ±yÄ± gÃ¶nder", keepUploading: "Devam et",
      bestTooLargeTitle: "En iyi kalite Ã§ok bÃ¼yÃ¼k", mediaTooLargeTitle: "Medya Ã§ok bÃ¼yÃ¼k",
      bestTooLargeBody: (s, l, tier) => `En iyi kalite${s} yÃ¼kleme limitinizi (${l}, ${tier}) aÅŸÄ±yor. Daha dÃ¼ÅŸÃ¼k kalite seÃ§in veya baÄŸlantÄ±yÄ± gÃ¶nderin:`,
      mediaTooLargeBody: (s, l, tier) => `Bu dosya${s} yÃ¼kleme limitinizden (${l}, ${tier}) bÃ¼yÃ¼k. BaÄŸlantÄ±yÄ± gÃ¶nder?`,
      uploadAlt: (lbl) => `${lbl} yÃ¼kle`,
      detectTitle: "Medya baÄŸlantÄ±sÄ± algÄ±landÄ±", detectBody: "Bu video/fotoÄŸrafÄ± dosya olarak mÄ± yoksa normal baÄŸlantÄ± olarak mÄ± gÃ¶ndermek istersiniz?",
      uploadMedia: "Medya yÃ¼kle", sendLinkNormally: "BaÄŸlantÄ±yÄ± gÃ¶nder",
    },
    ja: {
      preparing: "æº–å‚™ä¸­...", readingIndex: "ã‚¤ãƒ³ãƒ‡ãƒƒã‚¯ã‚¹èª­ã¿è¾¼ã¿ä¸­...", preparingUpload: "ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰æº–å‚™ä¸­...",
      downloading: (p) => `ãƒ€ã‚¦ãƒ³ãƒ­ãƒ¼ãƒ‰ä¸­ ${p}%`, uploading: (p) => `ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ä¸­ ${p}%`, uploadingDots: "ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ä¸­...",
      cancel: "ã‚­ãƒ£ãƒ³ã‚»ãƒ«", cancelled: "ã‚­ãƒ£ãƒ³ã‚»ãƒ«æ¸ˆã¿", sent: "é€ä¿¡å®Œäº†", sentWithNotes: (n) => `é€ä¿¡å®Œäº† (${n})`,
      sentLink: "ãƒªãƒ³ã‚¯ã‚’é€ä¿¡", sentLinkCopied: "ãƒªãƒ³ã‚¯ã‚’é€ä¿¡ (ã‚¨ãƒ©ãƒ¼ã‚’ã‚³ãƒ”ãƒ¼)",
      sendFailed: "é€ä¿¡å¤±æ•—", sendFailedCopied: "é€ä¿¡å¤±æ•— (ã‚¨ãƒ©ãƒ¼ã‚’ã‚³ãƒ”ãƒ¼)",
      tooLarge: (n) => `${n}ä»¶ã‚µã‚¤ã‚ºè¶…éŽ`, firstOnly: (n) => `æœ€åˆã®${n}ä»¶ã®ã¿`,
      tooLargeSentLink: "ã‚µã‚¤ã‚ºè¶…éŽ - ãƒªãƒ³ã‚¯ã‚’é€ä¿¡",
      runningTitle: "ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ä¸­", runningBody: "ã“ã®ãƒªãƒ³ã‚¯ã¯ã™ã§ã«ã“ã®ãƒãƒ£ãƒ³ãƒãƒ«ã§ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ä¸­ã§ã™ã€‚",
      cancelUpload: "ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ä¸­æ­¢", sendLink: "ãƒªãƒ³ã‚¯ã‚’é€ä¿¡", keepUploading: "ç¶šè¡Œ",
      bestTooLargeTitle: "æœ€é«˜ç”»è³ªã¯ã‚µã‚¤ã‚ºè¶…éŽ", mediaTooLargeTitle: "ã‚µã‚¤ã‚ºè¶…éŽ",
      bestTooLargeBody: (s, l, tier) => `æœ€é«˜ç”»è³ª${s}ã¯ä¸Šé™(${l}, ${tier})ã‚’è¶…ãˆã¦ã„ã¾ã™ã€‚ä½Žç”»è³ªã‚’é¸ã¶ã‹ãƒªãƒ³ã‚¯ã‚’é€ä¿¡ã—ã¦ãã ã•ã„:`,
      mediaTooLargeBody: (s, l, tier) => `ã“ã®ãƒ¡ãƒ‡ã‚£ã‚¢${s}ã¯ä¸Šé™(${l}, ${tier})ã‚’è¶…ãˆã¦ã„ã¾ã™ã€‚ãƒªãƒ³ã‚¯ã‚’é€ä¿¡ã—ã¾ã™ã‹ï¼Ÿ`,
      uploadAlt: (lbl) => `${lbl}ã‚’ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰`,
      detectTitle: "ãƒ¡ãƒ‡ã‚£ã‚¢ãƒªãƒ³ã‚¯ã‚’æ¤œå‡º", detectBody: "ã“ã®å‹•ç”»/ç”»åƒã‚’ç›´æŽ¥ãƒ•ã‚¡ã‚¤ãƒ«ã¨ã—ã¦ã‚¢ãƒƒãƒ—ãƒ­ãƒ¼ãƒ‰ã—ã¾ã™ã‹ï¼Ÿ",
      uploadMedia: "ãƒ•ã‚¡ã‚¤ãƒ«é€ä¿¡", sendLinkNormally: "ãƒªãƒ³ã‚¯é€ä¿¡",
    },
    ko: {
      preparing: "ì¤€ë¹„ ì¤‘...", readingIndex: "ì¸ë±ìŠ¤ ì½ëŠ” ì¤‘...", preparingUpload: "ì—…ë¡œë“œ ì¤€ë¹„ ì¤‘...",
      downloading: (p) => `ë‹¤ìš´ë¡œë“œ ${p}%`, uploading: (p) => `ì—…ë¡œë“œ ${p}%`, uploadingDots: "ì—…ë¡œë“œ ì¤‘...",
      cancel: "ì·¨ì†Œ", cancelled: "ì·¨ì†Œë¨", sent: "ì „ì†¡ë¨", sentWithNotes: (n) => `ì „ì†¡ë¨ (${n})`,
      sentLink: "ë§í¬ ì „ì†¡ë¨", sentLinkCopied: "ë§í¬ ì „ì†¡ë¨ (ì˜¤ë¥˜ ë³µì‚¬ë¨)",
      sendFailed: "ì „ì†¡ ì‹¤íŒ¨", sendFailedCopied: "ì „ì†¡ ì‹¤íŒ¨ (ì˜¤ë¥˜ ë³µì‚¬ë¨)",
      tooLarge: (n) => `${n}ê°œ ìš©ëŸ‰ ì´ˆê³¼`, firstOnly: (n) => `ì²˜ìŒ ${n}ê°œë§Œ`,
      tooLargeSentLink: "ìš©ëŸ‰ ì´ˆê³¼ - ë§í¬ ì „ì†¡ë¨",
      runningTitle: "ì´ë¯¸ ì—…ë¡œë“œ ì¤‘", runningBody: "ì´ ë§í¬ëŠ” ì´ë¯¸ ì´ ì±„ë„ì—ì„œ ì—…ë¡œë“œ ì¤‘ìž…ë‹ˆë‹¤.",
      cancelUpload: "ì—…ë¡œë“œ ì·¨ì†Œ", sendLink: "ë§í¬ ì „ì†¡", keepUploading: "ê³„ì† ì—…ë¡œë“œ",
      bestTooLargeTitle: "ìµœê³  í™”ì§ˆ ìš©ëŸ‰ ì´ˆê³¼", mediaTooLargeTitle: "íŒŒì¼ ìš©ëŸ‰ ì´ˆê³¼",
      bestTooLargeBody: (s, l, tier) => `ìµœê³  í™”ì§ˆ${s}ì´(ê°€) ì œí•œ(${l}, ${tier})ì„ ì´ˆê³¼í•©ë‹ˆë‹¤. ë‚®ì€ í™”ì§ˆì„ ì„ íƒí•˜ê±°ë‚˜ ë§í¬ë¥¼ ë³´ë‚´ì„¸ìš”:`,
      mediaTooLargeBody: (s, l, tier) => `ì´ íŒŒì¼${s}ì´(ê°€) ì œí•œ(${l}, ${tier})ë³´ë‹¤ í½ë‹ˆë‹¤. ë§í¬ë¥¼ ë³´ë‚¼ê¹Œìš”?`,
      uploadAlt: (lbl) => `${lbl} ì—…ë¡œë“œ`,
      detectTitle: "ë¯¸ë””ì–´ ë§í¬ ê°ì§€ë¨", detectBody: "ì´ ë™ì˜ìƒ/ì‚¬ì§„ì„ íŒŒì¼ë¡œ ì§ì ‘ ì—…ë¡œë“œí• ê¹Œìš”?",
      uploadMedia: "íŒŒì¼ ì—…ë¡œë“œ", sendLinkNormally: "ë§í¬ ì „ì†¡",
    },
    zh: {
      preparing: "å‡†å¤‡ä¸­...", readingIndex: "è¯»å–ç´¢å¼•ä¸­...", preparingUpload: "å‡†å¤‡ä¸Šä¼ ...",
      downloading: (p) => `ä¸‹è½½ä¸­ ${p}%`, uploading: (p) => `ä¸Šä¼ ä¸­ ${p}%`, uploadingDots: "ä¸Šä¼ ä¸­...",
      cancel: "å–æ¶ˆ", cancelled: "å·²å–æ¶ˆ", sent: "å·²å‘é€", sentWithNotes: (n) => `å·²å‘é€ (${n})`,
      sentLink: "å·²å‘é€é“¾æŽ¥", sentLinkCopied: "å·²å‘é€é“¾æŽ¥ï¼ˆå·²å¤åˆ¶é”™è¯¯ï¼‰",
      sendFailed: "å‘é€å¤±è´¥", sendFailedCopied: "å‘é€å¤±è´¥ï¼ˆå·²å¤åˆ¶é”™è¯¯ï¼‰",
      tooLarge: (n) => `${n}ä¸ªè¿‡å¤§`, firstOnly: (n) => `ä»…å‰${n}ä¸ª`,
      tooLargeSentLink: "æ–‡ä»¶è¿‡å¤§ - å·²å‘é€é“¾æŽ¥",
      runningTitle: "æ­£åœ¨ä¸Šä¼ ä¸­", runningBody: "æ­¤é“¾æŽ¥æ­£åœ¨æ­¤é¢‘é“ä¸­ä¸Šä¼ ã€‚",
      cancelUpload: "å–æ¶ˆä¸Šä¼ ", sendLink: "å‘é€é“¾æŽ¥", keepUploading: "ç»§ç»­ä¸Šä¼ ",
      bestTooLargeTitle: "æœ€é«˜ç”»è´¨è¿‡å¤§", mediaTooLargeTitle: "æ–‡ä»¶è¿‡å¤§",
      bestTooLargeBody: (s, l, tier) => `æœ€é«˜ç”»è´¨${s}è¶…è¿‡ä¸Šä¼ é™åˆ¶ï¼ˆ${l}ï¼Œ${tier}ï¼‰ã€‚è¯·é€‰æ‹©è¾ƒä½Žç”»è´¨æˆ–å‘é€é“¾æŽ¥ï¼š`,
      mediaTooLargeBody: (s, l, tier) => `æ­¤æ–‡ä»¶${s}è¶…è¿‡ä¸Šä¼ é™åˆ¶ï¼ˆ${l}ï¼Œ${tier}ï¼‰ï¼Œæ˜¯å¦æ”¹å‘é“¾æŽ¥ï¼Ÿ`,
      uploadAlt: (lbl) => `ä¸Šä¼  ${lbl}`,
      detectTitle: "æ£€æµ‹åˆ°åª’ä½“é“¾æŽ¥", detectBody: "å°†æ­¤è§†é¢‘/å›¾ç‰‡ç›´æŽ¥ä½œä¸ºæ–‡ä»¶ä¸Šä¼ ï¼Œè¿˜æ˜¯æŒ‰æ™®é€šé“¾æŽ¥å‘é€ï¼Ÿ",
      uploadMedia: "ä¸Šä¼ æ–‡ä»¶", sendLinkNormally: "å‘é€é“¾æŽ¥",
    },
  };

  const getDict = () => I18N[getLang()] || I18N.en;

  const t = {
    preparing: () => getDict().preparing,
    readingIndex: () => getDict().readingIndex,
    preparingUpload: () => getDict().preparingUpload,
    downloading: (p) => getDict().downloading(p),
    uploading: (p) => getDict().uploading(p),
    uploadingDots: () => getDict().uploadingDots,
    cancel: () => getDict().cancel,
    cancelled: () => getDict().cancelled,
    sent: () => getDict().sent,
    sentWithNotes: (n) => getDict().sentWithNotes(n),
    sentLink: () => getDict().sentLink,
    sentLinkCopied: () => getDict().sentLinkCopied,
    sendFailed: () => getDict().sendFailed,
    sendFailedCopied: () => getDict().sendFailedCopied,
    tooLarge: (n) => getDict().tooLarge(n),
    firstOnly: (n) => getDict().firstOnly(n),
    tooLargeSentLink: () => getDict().tooLargeSentLink,
    runningTitle: () => getDict().runningTitle,
    runningBody: () => getDict().runningBody,
    cancelUpload: () => getDict().cancelUpload,
    sendLink: () => getDict().sendLink,
    keepUploading: () => getDict().keepUploading,
    bestTooLargeTitle: () => getDict().bestTooLargeTitle,
    chooseQualityTitle: () => getDict().chooseQualityTitle || I18N.en.chooseQualityTitle,
    chooseQualityBody: (l, tier) => (getDict().chooseQualityBody || I18N.en.chooseQualityBody)(l, tier),
    mediaTooLargeTitle: () => getDict().mediaTooLargeTitle,
    bestTooLargeBody: (s, l, tier) => getDict().bestTooLargeBody(s, l, tier),
    mediaTooLargeBody: (s, l, tier) => getDict().mediaTooLargeBody(s, l, tier),
    uploadAlt: (lbl) => getDict().uploadAlt(lbl),
    detectTitle: () => getDict().detectTitle,
    detectBody: () => getDict().detectBody,
    uploadMedia: () => getDict().uploadMedia,
    sendLinkNormally: () => getDict().sendLinkNormally,
    settingsTitle: () => getDict().settingsTitle || I18N.en.settingsTitle,
    qualityTitle: () => getDict().qualityTitle || I18N.en.qualityTitle,
    settingsNote: () => getDict().settingsNote || I18N.en.settingsNote,
  };
  let progressText = "";
  const progressSubs = new Set();
  function setProgress(text) {
    if (text === progressText) return;
    progressText = text;
    for (const fn of progressSubs) {
      try {
        fn(text);
      } catch (_) {}
    }
  }

  function formatMB(bytes) {
    return `${(Number(bytes || 0) / MB).toFixed(1)} MB`;
  }

  // Upload limit: takes the max between user Nitro tier and server boost level.
  function getUploadProfile(UserStore, channelId) {
    let tierName = "Free";
    let userMax = 19.8 * MB;
    try {
      const user = UserStore?.getCurrentUser?.();
      const premiumType = Number(user?.premiumType || 0);
      if (premiumType === 2) {
        tierName = "Nitro";
        userMax = 1000 * MB;
      } else if (premiumType === 1 || premiumType === 3) {
        tierName = premiumType === 3 ? "Nitro Basic" : "Nitro Classic";
        userMax = 49.5 * MB;
      }
    } catch (_) {}

    let boostMax = 0;
    let boostLevel = 0;
    try {
      const stores = valenced.discord?.flux?.Stores;
      const guildId = stores?.ChannelStore?.getChannel?.(channelId)?.guild_id;
      boostLevel = Number((guildId && stores?.GuildStore?.getGuild?.(guildId)?.premiumTier) || 0);
      if (boostLevel === 3) boostMax = 99.5 * MB;
      else if (boostLevel === 2) boostMax = 49.5 * MB;
    } catch (_) {}

    const maxBytes = Math.max(userMax, boostMax);
    const labelMB = maxBytes >= 900 * MB ? "1GB" : `${Math.round(maxBytes / MB)}MB`;
    if (boostMax > userMax) {
      tierName = `Boost Lv.${boostLevel}`;
    }

    return { tierName, labelMB, maxBytes };
  }

  function normalizeUrl(rawUrl, baseHost = "https://www.tikwm.com") {
    if (typeof rawUrl !== "string" || !rawUrl) return null;
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
    if (rawUrl.startsWith("//")) return `https:${rawUrl}`;
    if (rawUrl.startsWith("/")) return `${baseHost}${rawUrl}`;
    return null;
  }

  function inferMimeAndExt(url, contentType, isImageHint = false) {
    const ct = String(contentType || "").toLowerCase();
    const clean = String(url || "").split("?")[0].toLowerCase();

    if (ct.includes("image/png") || clean.endsWith(".png")) {
      return { mimeType: "image/png", ext: "png", isImage: true };
    }
    if (ct.includes("image/webp") || clean.endsWith(".webp")) {
      return { mimeType: "image/webp", ext: "webp", isImage: true };
    }
    if (ct.includes("image/gif") || clean.endsWith(".gif")) {
      return { mimeType: "image/gif", ext: "gif", isImage: true };
    }
    if (ct.includes("image/jpeg") || ct.includes("image/jpg") || clean.endsWith(".jpg") || clean.endsWith(".jpeg") || isImageHint) {
      return { mimeType: "image/jpeg", ext: "jpg", isImage: true };
    }
    return { mimeType: "video/mp4", ext: "mp4", isImage: false };
  }

  function extractOgTags(html) {
    const tags = {};
    const metaRegex = /<meta\s+([^>]+)>/gi;
    let m;
    while ((m = metaRegex.exec(html)) !== null) {
      const attrs = m[1];
      const prop = attrs.match(/(?:property|name)=["']([^"']+)["']/i);
      const cont = attrs.match(/content=["']([^"']+)["']/i);
      if (prop && cont) {
        const key = prop[1].toLowerCase();
        const val = cont[1].replace(/&amp;/g, "&");
        if (!tags[key]) tags[key] = [];
        tags[key].push(val);
      }
    }
    return tags;
  }

  async function probeStreamSize(streamUrl, qualityLabel, baseName, isImageHint = false) {
    if (typeof streamUrl !== "string" || !/^https?:\/\//i.test(streamUrl)) {
      return null;
    }

    try {
      const head = await fetch(streamUrl, { method: "HEAD" });
      if (head.ok) {
        const len = Number(head.headers.get("content-length") || 0);
        const info = inferMimeAndExt(head.url || streamUrl, head.headers.get("content-type"), isImageHint);
        return {
          streamUrl: head.url || streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          mimeType: info.mimeType,
          isImage: info.isImage,
          filename: `${baseName}.${info.ext}`,
        };
      }
    } catch (_) {}

    try {
      const probe = await fetch(streamUrl, {
        method: "GET",
        headers: { Range: "bytes=0-1" },
      });
      if (probe.ok || probe.status === 206) {
        const cr = probe.headers.get("content-range") || "";
        const totalMatch = cr.match(/\/(\d+)$/);
        const len = totalMatch
          ? Number(totalMatch[1])
          : Number(probe.headers.get("content-length") || 0);
        const info = inferMimeAndExt(probe.url || streamUrl, probe.headers.get("content-type"), isImageHint);
        return {
          streamUrl: probe.url || streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          mimeType: info.mimeType,
          isImage: info.isImage,
          filename: `${baseName}.${info.ext}`,
        };
      }
    } catch (_) {}

    const fallbackInfo = inferMimeAndExt(streamUrl, "", isImageHint);
    return {
      streamUrl,
      sizeBytes: 0,
      quality: qualityLabel,
      mimeType: fallbackInfo.mimeType,
      isImage: fallbackInfo.isImage,
      filename: `${baseName}.${fallbackInfo.ext}`,
    };
  }

  async function checkMediaStream(streamUrl, qualityLabel, baseName, maxBytes, isImageHint = false) {
    const probed = await probeStreamSize(streamUrl, qualityLabel, baseName, isImageHint);
    if (!probed) return null;
    if (probed.sizeBytes > 0 && probed.sizeBytes > maxBytes) {
      return { tooLarge: true, sizeBytes: probed.sizeBytes, quality: qualityLabel };
    }
    return probed;
  }

  // Builds a "too large with lower quality options" payload for the choice modal.
  function makeTooLargeWithOptions(bestLabel, bestSizeBytes, alternatives, choose = false) {
    return {
      tooLarge: true,
      choose,
      bestLabel,
      bestSizeBytes,
      alternatives: alternatives || [],
    };
  }

  async function collectMedia(entries, baseName, maxBytes, errorsLog, label) {
    const out = [];
    let skipped = 0;
    for (const e of entries.slice(0, MAX_FILES)) {
      const name = entries.length > 1 ? `${baseName}_${out.length + 1}` : baseName;
      const checked = await checkMediaStream(e.url, e.quality, name, maxBytes, e.isImage);
      if (checked && !checked.tooLarge) out.push(checked);
      else if (checked?.tooLarge) skipped++;
    }
    if (!out.length) {
      if (skipped) errorsLog?.push(`${label}: media exceeds size limit`);
      return null;
    }
    out.skipped = skipped;
    out.truncated = entries.length > MAX_FILES;
    return out;
  }

  // --- 1. TIKTOK (with SD fallback option if HD exceeds the limit) ---
  async function resolveTikTok(videoUrl, maxBytes, errorsLog) {
    try {
      const res = await fetch("https://www.tikwm.com/api/", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `url=${encodeURIComponent(videoUrl)}&hd=1`,
      });

      if (res.ok) {
        const json = await res.json();
        const d = json?.data;
        if (d) {
          if (Array.isArray(d.images) && d.images.length > 0) {
            const entries = d.images
              .map((img) => ({ url: normalizeUrl(img), quality: "IMG", isImage: true }))
              .filter((e) => e.url);
            return await collectMedia(entries, `tiktok_${d.id || Date.now()}`, maxBytes, errorsLog, "TikTok");
          }

          const rawCandidates = [
            { url: normalizeUrl(d.hdplay), size: Number(d.hdsize || 0), q: "HD" },
            { url: normalizeUrl(d.play), size: Number(d.size || 0), q: "SD" },
          ].filter((c) => Boolean(c.url));

          const probedList = [];
          for (const c of rawCandidates) {
            const probed = await probeStreamSize(c.url, c.q, `tiktok_${d.id || Date.now()}`, false);
            if (!probed) continue;
            if (!probed.sizeBytes && c.size > 0) probed.sizeBytes = c.size;
            probedList.push(probed);
          }

          if (probedList.length) {
            const top = probedList[0];
            const fitting = probedList.filter((p) => !p.sizeBytes || p.sizeBytes <= maxBytes);
            if (askQualityOn() && top.sizeBytes <= maxBytes && fitting.length > 1) {
              return makeTooLargeWithOptions(
                top.quality,
                top.sizeBytes,
                fitting.map((f) => ({ label: `${f.quality} (~${formatMB(f.sizeBytes)})`, media: f })),
                true
              );
            }
            // If best quality (HD) exceeds the limit while SD fits, offer the choice
            if (top.sizeBytes > maxBytes) {
              if (fitting.length > 0) {
                return makeTooLargeWithOptions(
                  top.quality,
                  top.sizeBytes,
                  fitting.map((f) => ({
                    label: `${f.quality} (~${formatMB(f.sizeBytes)})`,
                    media: f,
                  }))
                );
              }
              errorsLog?.push("TikTok: video exceeds size limit");
              return null;
            }
            return top;
          }
        }
      }
    } catch (_) {}

    try {
      const res2 = await fetch("https://lovetik.com/api/ajax/search", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `query=${encodeURIComponent(videoUrl)}`,
      });

      if (res2.ok) {
        const data2 = await res2.json();
        const links = Array.isArray(data2?.links) ? data2.links : [];
        const mp4Links = links.filter(
          (l) => typeof l?.a === "string" && l.a.startsWith("http") && /mp4/i.test(l.t || "")
        );
        for (const item of mp4Links) {
          const checked = await checkMediaStream(
            item.a,
            item.t?.includes("HD") ? "HD" : "SD",
            `tiktok_${Date.now()}`,
            maxBytes,
            false
          );
          if (checked && !checked.tooLarge) return checked;
        }
      }
    } catch (_) {}

    return null;
  }

  // --- 2. INSTAGRAM ---
  const IG_ID_REGEX = /(?:instagram\.com|instagr\.am)\/(reel|p|tv)\/([A-Za-z0-9_-]+)/i;

  async function probeMedia(url) {
    try {
      const res = await fetch(url, { method: "GET", headers: { Range: "bytes=0-1", "User-Agent": BOT_UA } });
      const type = String(res.headers.get("content-type") || "").toLowerCase();
      if (!res.ok && res.status !== 206) return null;
      if (!/^(image|video)\//.test(type)) return null;
      return { url: res.url || url, isImage: type.startsWith("image/") };
    } catch (_) {
      return null;
    }
  }

  async function resolveInstagramCarousel(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(IG_ID_REGEX);
    if (!m || m[1].toLowerCase() === "reel") return null;
    const entries = [];
    const seen = new Set();
    for (let n = 1; n <= MAX_FILES; n++) {
      const media =
        (await probeMedia(`https://www.eeinstagram.com/videos/${m[2]}/${n}`)) ||
        (await probeMedia(`https://www.eeinstagram.com/images/${m[2]}/${n}`));
      if (!media) break;
      const key = media.url.split("?")[0];
      if (seen.has(key)) break;
      seen.add(key);
      entries.push({ url: media.url, quality: "IG", isImage: media.isImage });
    }
    if (entries.length < 2) return null;
    return await collectMedia(entries, `instagram_${Date.now()}`, maxBytes, errorsLog, "Instagram");
  }

  async function resolveInstagramEmbed(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(IG_ID_REGEX);
    if (!m) return null;
    try {
      const res = await fetch(`https://www.instagram.com/p/${m[2]}/embed/captioned/`, {
        headers: { Accept: "text/html" },
      });
      if (!res.ok) {
        errorsLog?.push(`Instagram (embed): HTTP ${res.status}`);
        return null;
      }
      const text = (await res.text())
        .replace(/\\+u0026/gi, "&")
        .replace(/\\+\//g, "/")
        .replace(/\\+"/g, '"')
        .replace(/&amp;/g, "&");
      const find = (regex) => {
        const byPath = new Map();
        for (const x of text.matchAll(regex)) byPath.set(x[1].split("?")[0], x[1]);
        return Array.from(byPath.values());
      };
      let isImage = false;
      let urls = find(/"video_url":"(https:[^"]+)"/g);
      if (!urls.length) {
        isImage = true;
        urls = find(/"display_url":"(https:[^"]+)"/g);
      }
      if (!urls.length) urls = find(/class="EmbeddedMediaImage"[^>]*?\ssrc="(https:[^"]+)"/g);
      if (!urls.length) {
        errorsLog?.push("Instagram (embed): no media found");
        return null;
      }
      const entries = urls.map((url) => ({ url, quality: "IG", isImage }));
      return await collectMedia(entries, `instagram_${Date.now()}`, maxBytes, errorsLog, "Instagram");
    } catch (e) {
      errorsLog?.push(`Instagram (embed): ${e?.message || String(e)}`);
      return null;
    }
  }

  async function resolveInstagramOg(videoUrl, maxBytes, errorsLog) {
    try {
      const cleanUrl = videoUrl.split("?")[0].replace(/\/?$/, "/");
      const altUrl = cleanUrl.replace(/^https?:\/\/(?:www\.|m\.)?(?:instagram\.com|instagr\.am)/i, "https://www.eeinstagram.com");
      const res = await fetch(altUrl, {
        headers: {
          "User-Agent": BOT_UA,
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (!res.ok) {
        errorsLog?.push(`Instagram (eeinstagram): HTTP ${res.status}`);
        return null;
      }

      const html = await res.text();
      const tags = extractOgTags(html);

      const videoCandidates = [
        ...(tags["og:video:secure_url"] || []),
        ...(tags["og:video"] || []),
        ...(tags["twitter:player:stream"] || []),
      ];

      for (const raw of videoCandidates) {
        const fullUrl = normalizeUrl(raw, "https://www.eeinstagram.com");
        if (!fullUrl) continue;
        const checked = await checkMediaStream(
          fullUrl,
          "IG",
          `instagram_${Date.now()}`,
          maxBytes,
          false
        );
        if (checked && !checked.tooLarge) return checked;
        if (checked?.tooLarge) errorsLog?.push("Instagram: video exceeds size limit");
      }

      const imageCandidates = tags["og:image"] || [];
      for (const raw of imageCandidates) {
        const fullUrl = normalizeUrl(raw, "https://www.eeinstagram.com");
        if (!fullUrl) continue;
        const checked = await checkMediaStream(
          fullUrl,
          "IMG",
          `instagram_${Date.now()}`,
          maxBytes,
          true
        );
        if (checked && !checked.tooLarge) return checked;
      }

      errorsLog?.push("Instagram: no video or image tag found");
    } catch (e) {
      errorsLog?.push(`Instagram: ${e?.message || String(e)}`);
    }
    return null;
  }

  async function resolveInstagram(videoUrl, maxBytes, errorsLog) {
    return (
      (await resolveInstagramCarousel(videoUrl, maxBytes, errorsLog)) ||
      (await resolveInstagramOg(videoUrl, maxBytes, errorsLog)) ||
      (await resolveInstagramEmbed(videoUrl, maxBytes, errorsLog))
    );
  }

  // --- 3. TWITTER / X (offers lower quality options if HD exceeds the limit) ---
  async function resolveTwitter(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(TWITTER_REGEX);
    if (!m) return null;
    const user = m[1];
    const statusId = m[2];

    try {
      const res = await fetch(`https://api.fxtwitter.com/${user}/status/${statusId}`, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const data = await res.json();
        const media = data?.tweet?.media || {};

        // If a single video has multiple formats/bitrates, offer lower qualities
        const videos = Array.isArray(media.videos) ? media.videos : [];
        const photos = Array.isArray(media.photos) ? media.photos : [];
        if (videos.length === 1 && photos.length === 0 && Array.isArray(videos[0]?.formats) && videos[0].formats.length > 1) {
          const mp4Formats = videos[0].formats
            .filter((f) => f?.url && /mp4/i.test(f.container || f.mimeType || "mp4"))
            .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

          const probedVariants = [];
          for (const fmt of mp4Formats) {
            const label = fmt.height ? `${fmt.height}p` : fmt.bitrate ? `${Math.round(fmt.bitrate / 1000)}kbps` : "TW";
            const p = await probeStreamSize(fmt.url, label, `twitter_${statusId}`, false);
            if (p) probedVariants.push(p);
          }

          if (probedVariants.length) {
            const top = probedVariants[0];
            const fitting = probedVariants.filter((p) => !p.sizeBytes || p.sizeBytes <= maxBytes);
            if (askQualityOn() && top.sizeBytes <= maxBytes && fitting.length > 1) {
              return makeTooLargeWithOptions(
                top.quality,
                top.sizeBytes,
                fitting.map((f) => ({ label: `${f.quality} (~${formatMB(f.sizeBytes)})`, media: f })),
                true
              );
            }
            if (top.sizeBytes > maxBytes) {
              if (fitting.length > 0) {
                return makeTooLargeWithOptions(
                  top.quality,
                  top.sizeBytes,
                  fitting.map((f) => ({
                    label: `${f.quality} (~${formatMB(f.sizeBytes)})`,
                    media: f,
                  }))
                );
              }
              errorsLog?.push("Twitter: video exceeds size limit");
              return null;
            }
            return top;
          }
        }

        const all = Array.isArray(media.all)
          ? media.all
          : [...videos, ...photos.map((p) => ({ ...p, type: "photo" }))];
        const entries = all
          .filter((x) => x?.url)
          .map((x) => ({ url: x.url, quality: x.type === "photo" ? "IMG" : "TW", isImage: x.type === "photo" }));
        const found = await collectMedia(entries, `twitter_${statusId}`, maxBytes, errorsLog, "Twitter");
        if (found) return found;
      } else {
        errorsLog?.push(`FxTwitter: HTTP ${res.status}`);
      }
    } catch (e) {
      errorsLog?.push(`FxTwitter: ${e?.message || String(e)}`);
    }

    try {
      const res2 = await fetch(`https://api.vxtwitter.com/${user}/status/${statusId}`, {
        headers: { Accept: "application/json" },
      });
      if (res2.ok) {
        const data2 = await res2.json();
        const list = Array.isArray(data2?.media_extended) ? data2.media_extended : [];
        const entries = list
          .filter((x) => x?.url)
          .map((x) => ({ url: x.url, quality: x.type === "image" ? "IMG" : "TW", isImage: x.type === "image" }));
        const found = await collectMedia(entries, `twitter_${statusId}`, maxBytes, errorsLog, "Twitter");
        if (found) return found;
      }
    } catch (e) {
      errorsLog?.push(`VxTwitter: ${e?.message || String(e)}`);
    }

    return null;
  }

  // --- 4. REDDIT ---
  async function resolveReddit(videoUrl, maxBytes, errorsLog) {
    const hosts = ["www.vxreddit.com", "www.redditez.com"];
    const cleanUrl = videoUrl.split("?")[0];

    for (const host of hosts) {
      try {
        const altUrl = cleanUrl.replace(/^https?:\/\/(?:www\.|m\.|old\.)?reddit\.com/i, `https://${host}`);
        const res = await fetch(altUrl, {
          headers: {
            "User-Agent": BOT_UA,
            Accept: "text/html,application/xhtml+xml",
          },
        });
        if (!res.ok) {
          errorsLog?.push(`${host}: HTTP ${res.status}`);
          continue;
        }

        const html = await res.text();
        const tags = extractOgTags(html);

        const videoCandidates = [
          ...(tags["og:video:secure_url"] || []),
          ...(tags["og:video"] || []),
          ...(tags["twitter:player:stream"] || []),
        ];

        for (const raw of videoCandidates) {
          const fullUrl = normalizeUrl(raw, `https://${host}`);
          if (!fullUrl) continue;
          const checked = await checkMediaStream(
            fullUrl,
            "RD",
            `reddit_${Date.now()}`,
            maxBytes,
            false
          );
          if (checked && !checked.tooLarge) return checked;
          if (checked?.tooLarge) errorsLog?.push(`${host}: video exceeds size limit`);
        }

        const imageCandidates = tags["og:image"] || [];
        for (const raw of imageCandidates) {
          const fullUrl = normalizeUrl(raw, `https://${host}`);
          if (!fullUrl) continue;
          const checked = await checkMediaStream(
            fullUrl,
            "IMG",
            `reddit_${Date.now()}`,
            maxBytes,
            true
          );
          if (checked && !checked.tooLarge) return checked;
        }
      } catch (e) {
        errorsLog?.push(`${host}: ${e?.message || String(e)}`);
      }
    }

    return null;
  }

  // ===================== YOUTUBE: sidx parsing + 8 MB chunked streaming =====================
  const rd32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const rd64 = (b, o) => rd32(b, o) * 4294967296 + rd32(b, o + 4);
  const wr32 = (b, o, v) => {
    b[o] = (v >>> 24) & 255;
    b[o + 1] = (v >>> 16) & 255;
    b[o + 2] = (v >>> 8) & 255;
    b[o + 3] = v & 255;
  };
  const u32 = (n) => {
    const a = new Uint8Array(4);
    wr32(a, 0, n);
    return a;
  };
  const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

  function parseBoxes(b, start, end) {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = rd32(b, p);
      let hdr = 8;
      if (size === 1) {
        if (p + 16 > end) throw new Error("MP4 box truncated");
        size = rd64(b, p + 8);
        hdr = 16;
      } else if (size === 0) {
        size = end - p;
      }
      if (size < hdr || p + size > end) throw new Error("MP4 box truncated");
      out.push({
        type: String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]),
        start: p,
        hdr,
        end: p + size,
      });
      p += size;
    }
    return out;
  }

  function findKids(b, box, type) {
    return parseBoxes(b, box.start + box.hdr, box.end).filter((x) => x.type === type);
  }

  function findKid(b, box, type) {
    const k = findKids(b, box, type)[0];
    if (!k) throw new Error(`MP4: ${type} missing`);
    return k;
  }

  function makeBox(type, parts) {
    const out = new Uint8Array(8 + parts.reduce((n, p) => n + p.length, 0));
    wr32(out, 0, out.length);
    out.set(ascii(type), 4);
    let o = 8;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  function tkhdIdOffset(b, trak) {
    const t = findKid(b, trak, "tkhd");
    const p = t.start + t.hdr;
    return b[p] === 1 ? p + 20 : p + 12;
  }

  // YouTube stream header: moov (track) + sidx (offset, size, and timestamp of each segment).
  function readStreamHead(b) {
    const top = parseBoxes(b, 0, b.length);
    const moov = top.find((x) => x.type === "moov");
    const sidx = top.find((x) => x.type === "sidx");
    if (!moov || !sidx) throw new Error(`MP4: moov/sidx missing (${top.map((x) => x.type).join(",")})`);
    const mvhd = findKid(b, moov, "mvhd");
    const trak = findKid(b, moov, "trak");
    const mvex = findKid(b, moov, "mvex");
    const trackId = rd32(b, tkhdIdOffset(b, trak));
    const trex = findKids(b, mvex, "trex").find((t) => rd32(b, t.start + t.hdr + 4) === trackId);
    if (!trex) throw new Error("MP4: trex missing");

    let p = sidx.start + sidx.hdr;
    const version = b[p];
    const scale = rd32(b, p + 8);
    p += 12;
    let time = version ? rd64(b, p) : rd32(b, p);
    let offset = sidx.end + (version ? rd64(b, p + 8) : rd32(b, p + 4));
    p += version ? 16 : 8;
    const count = (b[p + 2] << 8) | b[p + 3];
    p += 4;
    const segs = [];
    for (let i = 0; i < count; i++, p += 12) {
      const size = rd32(b, p);
      if (size > 0x7fffffff) throw new Error("MP4: hierarchical sidx unsupported");
      segs.push({ offset, size, time: time / scale });
      offset += size;
      time += rd32(b, p + 4);
    }
    return { b, mvhd, trak, trex, trackId, segs };
  }

  // Adjusts segment moof boxes: track ID and explicit base_data_offset if present.
  function patchSegment(seg, trackId, delta) {
    for (const moof of parseBoxes(seg, 0, seg.length).filter((x) => x.type === "moof")) {
      for (const traf of findKids(seg, moof, "traf")) {
        const th = findKid(seg, traf, "tfhd");
        const q = th.start + th.hdr;
        if (trackId) wr32(seg, q + 4, trackId);
        if (rd32(seg, q) & 1) {
          const v = rd64(seg, q + 8) + delta;
          wr32(seg, q + 8, Math.floor(v / 4294967296));
          wr32(seg, q + 12, v >>> 0);
        }
      }
    }
  }

  function xhrRequest(method, url, { headers = {}, body, binary } = {}, job) {
    return new Promise((resolve, reject) => {
      job?.check();
      const x = new XMLHttpRequest();
      job?.xhrs.add(x);
      x.onloadend = () => job?.xhrs.delete(x);
      x.onabort = () => reject(new Error(CANCELLED));
      x.open(method, url);
      if (binary) x.responseType = "arraybuffer";
      for (const k of Object.keys(headers)) {
        try {
          x.setRequestHeader(k, headers[k]);
        } catch (_) {}
      }
      x.onload = () => resolve(x);
      x.onerror = () => reject(new Error("Network error"));
      x.ontimeout = () => reject(new Error("Request timed out"));
      x.send(body);
    });
  }

  async function retryAsync(fn, job) {
    for (let i = 1; ; i++) {
      job?.check();
      try {
        return await fn();
      } catch (e) {
        if (job?.cancelled || e?.message === CANCELLED || i === 4) throw e;
        await new Promise((r) => setTimeout(r, 1200 * i));
      }
    }
  }

  function fetchRange(url, from, to, ua, job) {
    return retryAsync(async () => {
      const x = await xhrRequest(
        "GET",
        url,
        { headers: { Range: `bytes=${from}-${to}`, "User-Agent": ua }, binary: true },
        job
      );
      const out = new Uint8Array(x.response);
      if ((x.status !== 206 && x.status !== 200) || out.length !== to - from + 1) {
        throw new Error(`Range HTTP ${x.status} (${out.length}/${to - from + 1} bytes)`);
      }
      return out;
    }, job);
  }

  const YT_CLIENTS = [
    {
      name: "VISIONOS",
      id: "101",
      ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
      client: {
        clientName: "VISIONOS",
        clientVersion: "1.02",
        deviceMake: "Apple",
        deviceModel: "RealityDevice17,1",
        osName: "visionOS",
        osVersion: "26.5.23O471",
        hl: "en",
        gl: "US",
      },
    },
    {
      name: "ANDROID",
      id: "3",
      ua: "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip",
      client: {
        clientName: "ANDROID",
        clientVersion: "20.10.38",
        androidSdkVersion: 30,
        osName: "Android",
        osVersion: "11",
        hl: "en",
        gl: "US",
      },
    },
    {
      name: "IOS",
      id: "5",
      ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
      client: {
        clientName: "IOS",
        clientVersion: "20.10.4",
        deviceMake: "Apple",
        deviceModel: "iPhone16,2",
        osName: "iPhone",
        osVersion: "18.3.2.22D82",
        hl: "en",
        gl: "US",
      },
    },
  ];

  async function resolveYouTube(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(YOUTUBE_REGEX);
    if (!m) return null;
    const videoId = m[1];
    let visitor = null;

    for (const c of YT_CLIENTS) {
      try {
        const callPlayer = async () => {
          const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
            method: "POST",
            headers: {
              "User-Agent": c.ua,
              "Content-Type": "application/json",
              Origin: "https://www.youtube.com",
              "X-YouTube-Client-Name": c.id,
              "X-YouTube-Client-Version": c.client.clientVersion,
              ...(visitor ? { "X-Goog-Visitor-Id": visitor } : {}),
            },
            body: JSON.stringify({
              context: {
                client: {
                  ...c.client,
                  userAgent: c.ua,
                  ...(visitor ? { visitorData: visitor } : {}),
                },
              },
              videoId,
              contentCheckOk: true,
              racyCheckOk: true,
            }),
          });
          return { res, data: res.ok ? await res.json() : null };
        };

        let { res, data } = await callPlayer();
        if (data?.playabilityStatus?.status !== "OK" && !visitor && data?.responseContext?.visitorData) {
          visitor = data.responseContext.visitorData;
          ({ res, data } = await callPlayer());
        }

        if (!res.ok) {
          errorsLog?.push(`YouTube ${c.name}: HTTP ${res.status}`);
          continue;
        }
        const status = data?.playabilityStatus?.status;
        if (status !== "OK") {
          errorsLog?.push(`YouTube ${c.name}: ${status} ${data?.playabilityStatus?.reason || ""}`.trim());
          continue;
        }

        const all = (data?.streamingData?.adaptiveFormats || []).filter(
          (f) => f?.url && f?.indexRange && Number(f.contentLength) > 0
        );
        const audios = all.filter(
          (f) => /^audio\/mp4/i.test(f.mimeType || "") && !/descriptive/i.test(f.audioTrack?.displayName || "")
        );
        let pool = audios.filter((f) => /original/i.test(f.audioTrack?.displayName || ""));
        if (!pool.length) pool = audios.filter((f) => f.audioTrack?.audioIsDefault);
        if (!pool.length) pool = audios;

        // Deduplicate by height (keep highest bitrate per resolution)
        const rawVideos = all
          .filter((f) => /^video\/mp4/i.test(f.mimeType || "") && /avc1/i.test(f.mimeType || ""))
          .filter((f) => Number(f.height || 0) <= 1080)
          .sort((a, b) => Number(b.height || 0) - Number(a.height || 0) || Number(b.bitrate || 0) - Number(a.bitrate || 0));

        const videos = [];
        const seenHeights = new Set();
        for (const v of rawVideos) {
          const h = Number(v.height || 0);
          if (h && seenHeights.has(h)) continue;
          if (h) seenHeights.add(h);
          videos.push(v);
        }

        if (!pool.length || !videos.length) {
          errorsLog?.push(`YouTube ${c.name}: no H.264/AAC mp4 streams with indexRange`);
          continue;
        }

        const bestAudio =
          pool.find((f) => Number(f.itag) === 140) ||
          pool.slice().sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0];
        const lightAudio = pool.slice().sort((a, b) => Number(a.contentLength) - Number(b.contentLength))[0];

        const makeStreamSpec = (vFmt, aFmt) => ({
          youtubeStream: true,
          ua: c.ua,
          maxBytes,
          video: {
            url: vFmt.url,
            size: Number(vFmt.contentLength),
            itag: vFmt.itag,
            indexEnd: Number(vFmt.indexRange.end),
          },
          audio: {
            url: aFmt.url,
            size: Number(aFmt.contentLength),
            itag: aFmt.itag,
            indexEnd: Number(aFmt.indexRange.end),
          },
          quality: vFmt.qualityLabel || `${vFmt.height}p`,
          estimatedBytes: Number(vFmt.contentLength) + Number(aFmt.contentLength),
          filename: `youtube_${videoId}.mp4`,
          mimeType: "video/mp4",
          isImage: false,
        });

        // Build all qualities that fit within the upload limit
        const fittingSpecs = [];
        for (const vFmt of videos) {
          let chosenAudio = null;
          for (const candidateAudio of [bestAudio, lightAudio]) {
            if (!candidateAudio) continue;
            if (Number(vFmt.contentLength) <= (maxBytes - Number(candidateAudio.contentLength)) * 0.99) {
              chosenAudio = candidateAudio;
              break;
            }
          }
          if (chosenAudio) {
            fittingSpecs.push(makeStreamSpec(vFmt, chosenAudio));
          }
        }

        const topVideo = videos[0];
        const topTotalBytes = Number(topVideo.contentLength) + Number(bestAudio.contentLength);

        if (!fittingSpecs.length) {
          errorsLog?.push("YouTube: video exceeds size limit");
          return null;
        }

        // If max quality exceeds the limit, return compatible lower qualities for selection
        if (topTotalBytes > maxBytes * 0.99) {
          return makeTooLargeWithOptions(
            topVideo.qualityLabel || `${topVideo.height}p`,
            topTotalBytes,
            fittingSpecs.map((spec) => ({
              label: `${spec.quality} (~${formatMB(spec.estimatedBytes)})`,
              media: spec,
            }))
          );
        }

        if (askQualityOn() && fittingSpecs.length > 1) {
          return makeTooLargeWithOptions(
            topVideo.qualityLabel || `${topVideo.height}p`,
            topTotalBytes,
            fittingSpecs.map((spec) => ({
              label: `${spec.quality} (~${formatMB(spec.estimatedBytes)})`,
              media: spec,
            })),
            true
          );
        }
        return fittingSpecs[0];
      } catch (e) {
        errorsLog?.push(`YouTube ${c.name}: ${e?.message || String(e)}`);
      }
    }
    return null;
  }

  // --- 5. PIXIV (/touch API + R-18 + multi-pages + direct i.pximg.net + Ugoira->GIF89a) ---
  const PIXIV_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  let lastPixivMirror = "i.pximg.net";

  const isPixivPlaceholder = (url) =>
    !url ||
    !/^https?:\/\//i.test(url) ||
    /^https?:\/\/s\.pximg\.net\//i.test(url) ||
    /pixiv_logo/i.test(url);

  function pixivXhrGet(url, { headers = {}, timeoutMs = 8000, headersOnly = false, job = null } = {}) {
    return new Promise((resolve) => {
      if (job?.cancelled) {
        return resolve({ ok: false, aborted: true, status: 0, text: "", headers: {}, error: CANCELLED });
      }
      let settled = false;
      const xhr = new XMLHttpRequest();
      job?.xhrs?.add(xhr);

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        job?.xhrs?.delete(xhr);
        try { xhr.abort(); } catch (_) {}
        resolve({ ok: false, status: 0, headers: {}, text: "", error: "Timeout" });
      }, timeoutMs + 400);

      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        job?.xhrs?.delete(xhr);
        resolve(res);
      };

      const snap = () => ({
        ct: String(xhr.getResponseHeader("Content-Type") || "").toLowerCase(),
        cr: xhr.getResponseHeader("Content-Range") || "",
        cl: xhr.getResponseHeader("Content-Length") || "",
        url: xhr.responseURL || url,
      });

      xhr.open("GET", url);
      xhr.timeout = timeoutMs;
      for (const k of Object.keys(headers)) {
        try { xhr.setRequestHeader(k, headers[k]); } catch (_) {}
      }

      if (headersOnly) {
        xhr.onreadystatechange = () => {
          if (xhr.readyState === 2 && xhr.status > 0 && !settled) {
            const st = xhr.status;
            const h = snap();
            finish({ ok: st === 200 || st === 206, status: st, headers: h, text: "" });
            try { xhr.abort(); } catch (_) {}
          }
        };
      }

      xhr.onload = () => {
        const st = xhr.status;
        finish({
          ok: (st >= 200 && st < 300) || st === 206,
          status: st,
          headers: snap(),
          text: headersOnly ? "" : String(xhr.responseText || ""),
        });
      };
      xhr.onerror = () => finish({ ok: false, status: xhr.status || 0, headers: {}, text: "", error: "Network error" });
      xhr.ontimeout = () => finish({ ok: false, status: xhr.status || 0, headers: {}, text: "", error: "Timeout" });
      xhr.onabort = () => finish({ ok: false, aborted: true, status: 0, headers: {}, text: "", error: CANCELLED });
      try {
        xhr.send();
      } catch (e) {
        finish({ ok: false, status: 0, headers: {}, text: "", error: String(e) });
      }
    });
  }

  function pixivMirrorUrls(pxUrl) {
    if (!pxUrl) return [];
    if (!/^https?:\/\/i(?:-cf)?\.pximg\.net/i.test(pxUrl)) {
      return [{ host: null, url: pxUrl, referer: false }];
    }
    const hosts = ["i.pximg.net", ...PIXIV_MIRRORS];
    const order = lastPixivMirror && hosts.includes(lastPixivMirror)
      ? [lastPixivMirror, ...hosts.filter((h) => h !== lastPixivMirror)]
      : hosts;
    return order.map((host) => ({
      host,
      url: host === "i.pximg.net"
        ? pxUrl
        : pxUrl.replace(/^https?:\/\/i(?:-cf)?\.pximg\.net/i, `https://${host}`),
      referer: host === "i.pximg.net",
    }));
  }

  async function probePixivSize(pxUrl, qualityLabel, baseName, job) {
    for (const cand of pixivMirrorUrls(pxUrl)) {
      job?.check();
      const hdrs = { Range: "bytes=0-1", "User-Agent": PIXIV_UA };
      if (cand.referer) hdrs.Referer = PIXIV_REFERER;
      const r = await pixivXhrGet(cand.url, {
        headers: hdrs,
        timeoutMs: 5000,
        headersOnly: true,
        job,
      });
      const ct = r.headers?.ct || "";
      if (r.ok && ct.startsWith("image/")) {
        const cr = r.headers.cr || "";
        const totalMatch = cr.match(/\/(\d+)$/);
        const len = totalMatch
          ? Number(totalMatch[1])
          : (r.status === 200 ? Number(r.headers.cl || 0) : 0);
        if (cand.host) lastPixivMirror = cand.host;
        const finalUrl = r.headers.url || cand.url;
        const info = inferMimeAndExt(finalUrl, ct, true);
        return {
          sizeBytes: len,
          quality: qualityLabel,
          mimeType: info.mimeType,
          filename: `${baseName}.${info.ext}`,
          url: finalUrl,
        };
      }
    }
    return null;
  }

  async function downloadPixivBytes(pxUrl, baseName, maxBytes, job, onProgress, ua = PIXIV_UA, expectZip = false) {
    let lastErr = null;
    for (const cand of pixivMirrorUrls(pxUrl)) {
      job?.check();
      const res = await new Promise((resolve) => {
        if (job?.cancelled) return resolve({ aborted: true });
        let settled = false;
        let expectedTotal = 0;
        let ct = "";
        let lastUi = 0;
        const xhr = new XMLHttpRequest();
        job?.xhrs?.add(xhr);

        const timeoutMs = expectZip ? 35000 : 22000;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          job?.xhrs?.delete(xhr);
          try { xhr.abort(); } catch (_) {}
          resolve({ error: "Timeout" });
        }, timeoutMs + 1000);

        const finish = (obj) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          job?.xhrs?.delete(xhr);
          resolve(obj);
        };

        xhr.open("GET", cand.url);
        xhr.responseType = "arraybuffer";
        xhr.timeout = timeoutMs;
        try { xhr.setRequestHeader("User-Agent", ua); } catch (_) {}
        if (cand.referer) {
          try { xhr.setRequestHeader("Referer", PIXIV_REFERER); } catch (_) {}
        }

        xhr.onreadystatechange = () => {
          if (xhr.readyState === 2 && !settled) {
            const st = xhr.status;
            ct = String(xhr.getResponseHeader("Content-Type") || "").toLowerCase();
            const cl = Number(xhr.getResponseHeader("Content-Length") || 0);
            expectedTotal = cl > 0 ? cl : 0;
            if (st < 200 || st >= 300) {
              finish({ error: `HTTP ${st}` });
              try { xhr.abort(); } catch (_) {}
              return;
            }
            if (expectZip) {
              if (!ct.includes("zip") && !ct.includes("octet-stream")) {
                finish({ error: `Unexpected type ${ct || "unknown"}` });
                try { xhr.abort(); } catch (_) {}
                return;
              }
            } else if (!ct.startsWith("image/")) {
              finish({ error: `Unexpected type ${ct || "unknown"}` });
              try { xhr.abort(); } catch (_) {}
              return;
            }
            if (expectedTotal > 0 && expectedTotal > maxBytes) {
              finish({ tooLarge: true, sizeBytes: expectedTotal });
              try { xhr.abort(); } catch (_) {}
            }
          }
        };

        xhr.onprogress = (e) => {
          if (settled) return;
          if (e && e.loaded > maxBytes) {
            finish({ tooLarge: true, sizeBytes: e.total > 0 ? e.total : e.loaded });
            try { xhr.abort(); } catch (_) {}
            return;
          }
          const tot = (e && e.total > 0) ? e.total : expectedTotal;
          if (onProgress && tot > 0 && e && e.loaded >= 0) {
            const now = Date.now();
            if (now - lastUi >= 120 || e.loaded >= tot) {
              lastUi = now;
              onProgress(Math.min(99, Math.floor((e.loaded * 100) / tot)));
            }
          }
        };

        xhr.onload = () => {
          if (settled) return;
          if (xhr.status < 200 || xhr.status >= 300) {
            return finish({ error: `HTTP ${xhr.status}` });
          }
          const buf = xhr.response;
          const bytes = buf ? new Uint8Array(buf) : new Uint8Array(0);
          if (!bytes.length) return finish({ error: "Empty body" });
          if (bytes.length > maxBytes) return finish({ tooLarge: true, sizeBytes: bytes.length });
          if (cand.host) lastPixivMirror = cand.host;
          if (expectZip) {
            return finish({ ok: true, bytes, size: bytes.length, mimeType: "application/zip", filename: `${baseName}.zip` });
          }
          const finalUrl = xhr.responseURL || cand.url;
          const finalCt = ct || String(xhr.getResponseHeader("Content-Type") || "").toLowerCase();
          const info = inferMimeAndExt(finalUrl, finalCt, true);
          finish({
            ok: true,
            bytes,
            size: bytes.length,
            mimeType: info.mimeType,
            filename: `${baseName}.${info.ext}`,
          });
        };

        xhr.onerror = () => finish({ error: "Network error" });
        xhr.ontimeout = () => finish({ error: "Timeout" });
        xhr.onabort = () => finish({ aborted: true });
        try {
          xhr.send();
        } catch (e) {
          finish({ error: String(e) });
        }
      });

      if (res.aborted) {
        job?.check();
        lastErr = "Aborted";
        continue;
      }
      if (res.tooLarge) return res;
      if (res.ok) return res;
      lastErr = res.error || "Mirror error";
    }
    return { ok: false, error: lastErr || "Mirror unavailable" };
  }

  // --- ZIP reader (STORE + DEFLATE via DecompressionStream) ---
  const _u16le = (b, o) => b[o] | (b[o + 1] << 8);
  const _u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  async function inflateRaw(data) {
    if (typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw");
      const writer = ds.writable.getWriter();
      writer.write(data);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error("DEFLATE unsupported");
  }

  async function parseZipStoreMap(buf) {
    let eocd = -1;
    const minOff = Math.max(0, buf.length - 65558);
    for (let i = buf.length - 22; i >= minOff; i--) {
      if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const count = _u16le(buf, eocd + 10);
    let p = _u32le(buf, eocd + 16);
    const map = new Map();
    for (let i = 0; i < count; i++) {
      if (p + 46 > buf.length || _u32le(buf, p) !== 0x02014b50) return null;
      const method = _u16le(buf, p + 10), compSize = _u32le(buf, p + 20);
      const fnLen = _u16le(buf, p + 28), exLen = _u16le(buf, p + 30), cmLen = _u16le(buf, p + 32);
      const lhOff = _u32le(buf, p + 42);
      if (p + 46 + fnLen > buf.length || lhOff + 30 > buf.length) return null;
      let name = "";
      for (let j = 0; j < fnLen; j++) name += String.fromCharCode(buf[p + 46 + j]);
      const dataStart = lhOff + 30 + _u16le(buf, lhOff + 26) + _u16le(buf, lhOff + 28);
      if (dataStart + compSize > buf.length) return null;
      const raw = buf.subarray(dataStart, dataStart + compSize);
      const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
      if (data) map.set(name, { method: 0, data });
      p += 46 + fnLen + exLen + cmLen;
    }
    return map;
  }

  const _ZZ = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
  const _ZZ_KEEP = new Uint8Array(64);
  for (let k = 0; k < 64; k++) { const r = _ZZ[k] >> 3, c = _ZZ[k] & 7; _ZZ_KEEP[k] = r < 4 && c < 4 ? (r << 2) | c : 255; }
  const _K0 = 0.3535533905932738, _K1 = 0.4619397662556434, _K2 = 0.3535533905932738, _K3 = 0.1913417161825449;
  const _idctTmp = new Float32Array(16), _idctBlk = new Float32Array(16);

  function idct4x4(inp, out, bw, baseOff) {
    for (let r = 0; r < 4; r++) {
      const i = r << 2, x0 = inp[i], x1 = inp[i+1], x2 = inp[i+2], x3 = inp[i+3];
      const e0 = _K0*x0 + _K2*x2, e1 = _K0*x0 - _K2*x2, o0 = _K1*x1 + _K3*x3, o1 = _K3*x1 - _K1*x3;
      _idctTmp[i] = e0+o0; _idctTmp[i+1] = e1+o1; _idctTmp[i+2] = e1-o1; _idctTmp[i+3] = e0-o0;
    }
    for (let c = 0; c < 4; c++) {
      const x0 = _idctTmp[c], x1 = _idctTmp[c+4], x2 = _idctTmp[c+8], x3 = _idctTmp[c+12];
      const e0 = _K0*x0 + _K2*x2, e1 = _K0*x0 - _K2*x2, o0 = _K1*x1 + _K3*x3, o1 = _K3*x1 - _K1*x3;
      out[baseOff+c] = e0+o0; out[baseOff+bw+c] = e1+o1; out[baseOff+bw*2+c] = e1-o1; out[baseOff+bw*3+c] = e0-o0;
    }
  }

  function buildHuff(counts, syms) {
    const minCode = new Int32Array(17), maxCode = new Int32Array(17), valPtr = new Int32Array(17), lut = new Int16Array(256).fill(-1);
    let code = 0, ptr = 0;
    for (let len = 1; len <= 16; len++) {
      const c = counts[len - 1];
      if (!c) { maxCode[len] = -1; } else {
        valPtr[len] = ptr; minCode[len] = code; maxCode[len] = code + c - 1;
        if (len <= 8) { const shift = 8 - len, span = 1 << shift; for (let i = 0; i < c; i++) { const entry = (len << 8) | syms[ptr + i]; const base = (code + i) << shift; for (let j = 0; j < span; j++) lut[base + j] = entry; } }
        ptr += c; code += c;
      }
      code <<= 1;
    }
    return { minCode, maxCode, valPtr, syms, lut };
  }

  function decodeJpegHalf(data, reusedRgb) {
    const dataLen = data.length;
    if (dataLen < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw new Error("Not JPEG");
    const qts = [], huffDC = [], huffAC = [];
    let w = 0, h = 0, comps = [], scanComps = [], dri = 0, p = 2, maxH = 1, maxV = 1, sof = 0;
    while (p < dataLen) {
      if (data[p] !== 0xff) { p++; continue; }
      while (p < dataLen && data[p] === 0xff) p++;
      if (p >= dataLen) break;
      const marker = data[p++];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (p + 2 > dataLen) break;
      const segLen = (data[p] << 8) | data[p + 1], segEnd = Math.min(dataLen, p + segLen);
      p += 2;
      if (marker === 0xdb) {
        while (p < segEnd) { const info = data[p++], pq = info >> 4, tq = info & 15, qt = new Int32Array(64); for (let i = 0; i < 64 && p < segEnd; i++) { qt[i] = pq && p + 1 < segEnd ? (data[p] << 8) | data[p + 1] : data[p]; p += pq ? 2 : 1; } qts[tq] = qt; }
      } else if (marker === 0xc4) {
        while (p < segEnd) { const info = data[p++], tc = info >> 4, th = info & 15, counts = new Uint8Array(16); let tot = 0; for (let i = 0; i < 16 && p < segEnd; i++) { counts[i] = data[p++]; tot += counts[i]; } const syms = data.subarray(p, Math.min(segEnd, p + tot)); p = Math.min(segEnd, p + tot); (tc === 0 ? huffDC : huffAC)[th] = buildHuff(counts, syms); }
      } else if (marker === 0xc0 || marker === 0xc2) {
        sof = marker; p++; h = (data[p] << 8) | data[p + 1]; w = (data[p + 2] << 8) | data[p + 3]; const nf = data[p + 4]; p += 5;
        comps = []; maxH = 1; maxV = 1;
        for (let i = 0; i < nf && p + 2 < segEnd; i++) { const id = data[p++], hv = data[p++], tq = data[p++], ch = Math.max(1, hv >> 4), cv = Math.max(1, hv & 15); if (ch > maxH) maxH = ch; if (cv > maxV) maxV = cv; comps.push({ id, h: ch, v: cv, tq, dcId: 0, acId: 0, pred: 0, bw: ch * 4, buf: new Float32Array(ch * cv * 16) }); }
      } else if (marker === 0xdd) dri = (data[p] << 8) | data[p + 1];
      else if (marker === 0xda) {
        const ns = data[p++]; scanComps = [];
        for (let i = 0; i < ns && p + 1 < segEnd; i++) { const id = data[p++], tbl = data[p++], c = comps.find((x) => x.id === id) || comps[i]; if (!c) continue; c.dcId = tbl >> 4; c.acId = tbl & 15; scanComps.push(c); }
        p = segEnd; break;
      }
      p = segEnd;
    }
    if (!sof || !w || !h || !comps.length || !scanComps.length) throw new Error("Invalid JPEG");
    const outW = Math.max(2, (w + 1) >> 1), outH = Math.max(2, (h + 1) >> 1), needBytes = outW * outH * 3;
    const rgb = reusedRgb && reusedRgb.length === needBytes ? reusedRgb : new Uint8Array(needBytes);
    const mcuOutW = maxH * 4, mcuOutH = maxV * 4, mcusX = Math.ceil(w / (maxH * 8)), mcusY = Math.ceil(h / (maxV * 8));
    const c0 = comps[0], c1 = comps[1], c2 = comps[2];
    const is444 = !!(c1 && c2 && c0.h === 1 && c0.v === 1 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1);
    const is420 = !!(c1 && c2 && c0.h === 2 && c0.v === 2 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1);
    let bitBuf = 0, bitCnt = 0, markerHit = false;
    const fillBits = () => { while (bitCnt <= 24 && !markerHit) { if (p >= dataLen) { markerHit = true; break; } const b = data[p++]; if (b === 0xff) { while (p < dataLen && data[p] === 0xff) p++; if (p >= dataLen) { markerHit = true; break; } const nb = data[p++]; if (nb !== 0) { p -= 2; markerHit = true; break; } } bitBuf = (bitBuf << 8) | b; bitCnt += 8; } };
    const decodeH = (t) => { if (!t) return 0; if (bitCnt < 8) fillBits(); if (bitCnt >= 8) { const e = t.lut[(bitBuf >>> (bitCnt - 8)) & 0xff]; if (e >= 0) { bitCnt -= e >>> 8; return e & 255; } } let code = 0; for (let len = 1; len <= 16; len++) { if (!bitCnt) fillBits(); if (!bitCnt) return 0; code = (code << 1) | ((bitBuf >>> --bitCnt) & 1); if (t.maxCode[len] >= 0 && code <= t.maxCode[len]) return t.syms[t.valPtr[len] + (code - t.minCode[len])]; } return 0; };
    const recv = (n) => { if (!n) return 0; if (bitCnt < n) fillBits(); if (bitCnt < n) return 0; bitCnt -= n; const v = (bitBuf >>> bitCnt) & ((1 << n) - 1); return v < (1 << (n - 1)) ? v - ((1 << n) - 1) : v; };
    const fallbackQt = new Int32Array(64).fill(1);
    let mcuIdx = 0;
    for (let my = 0; my < mcusY; my++) for (let mx = 0; mx < mcusX; mx++) {
      if (dri > 0 && mcuIdx > 0 && mcuIdx % dri === 0) { bitBuf = 0; bitCnt = 0; markerHit = false; while (p + 1 < dataLen && !(data[p] === 0xff && data[p + 1] >= 0xd0 && data[p + 1] <= 0xd7)) p++; if (p + 1 < dataLen) p += 2; for (const c of scanComps) c.pred = 0; }
      mcuIdx++;
      for (const c of scanComps) {
        const qt = qts[c.tq] || fallbackQt, dcT = huffDC[c.dcId], acT = huffAC[c.acId], bw = c.bw;
        for (let by = 0; by < c.v; by++) for (let bx = 0; bx < c.h; bx++) {
          _idctBlk.fill(0); c.pred += recv(decodeH(dcT)); const dcVal = c.pred * qt[0]; _idctBlk[0] = dcVal;
          let hasAc = false;
          for (let k = 1; k < 64;) { const rs = decodeH(acT), run = rs >> 4, sz = rs & 15; if (!sz) { if (run === 15) { k += 16; continue; } break; } k += run; if (k >= 64) break; const val = recv(sz), dst = _ZZ_KEEP[k]; if (dst !== 255) { _idctBlk[dst] = val * qt[k]; hasAc = true; } k++; }
          const baseOff = (by << 2) * bw + (bx << 2);
          if (!hasAc) { const dc = dcVal * 0.125; for (let ry = 0; ry < 4; ry++) c.buf.fill(dc, baseOff + ry * bw, baseOff + ry * bw + 4); } else idct4x4(_idctBlk, c.buf, bw, baseOff);
        }
      }
      const ox0 = mx * mcuOutW, oy0 = my * mcuOutH, maxLy = Math.min(mcuOutH, outH - oy0), maxLx = Math.min(mcuOutW, outW - ox0);
      for (let ly = 0; ly < maxLy; ly++) {
        let rowOff = ((oy0 + ly) * outW + ox0) * 3;
        for (let lx = 0; lx < maxLx; lx++) {
          const y = (is444 ? c0.buf[(ly << 2) + lx] : is420 ? c0.buf[ly * c0.bw + lx] : c0.buf[(((ly * c0.v) / maxV) | 0) * c0.bw + (((lx * c0.h) / maxH) | 0)]) + 128;
          const cb = c1 ? (is444 ? c1.buf[(ly << 2) + lx] : is420 ? c1.buf[(ly >> 1) * 4 + (lx >> 1)] : c1.buf[(((ly * c1.v) / maxV) | 0) * c1.bw + (((lx * c1.h) / maxH) | 0)]) : 0;
          const cr = c2 ? (is444 ? c2.buf[(ly << 2) + lx] : is420 ? c2.buf[(ly >> 1) * 4 + (lx >> 1)] : c2.buf[(((ly * c2.v) / maxV) | 0) * c2.bw + (((lx * c2.h) / maxH) | 0)]) : 0;
          const r = (y + 1.402 * cr) | 0, g = (y - 0.344136 * cb - 0.714136 * cr) | 0, bl = (y + 1.772 * cb) | 0;
          rgb[rowOff++] = r < 0 ? 0 : r > 255 ? 255 : r; rgb[rowOff++] = g < 0 ? 0 : g > 255 ? 255 : g; rgb[rowOff++] = bl < 0 ? 0 : bl > 255 ? 255 : bl;
        }
      }
    }
    return { w: outW, h: outH, rgb };
  }

  // --- H.264 encoder (QP 28, CAVLC I-frames) ---
  const _CT_LEN = [[1,0,0,0,6,2,0,0,8,6,3,0,9,8,7,5,10,9,8,6,11,10,9,7,13,11,10,8,13,13,11,9,13,13,13,10,14,14,13,11,14,14,14,13,15,15,14,14,15,15,15,14,16,15,15,15,16,16,16,15,16,16,16,16,16,16,16,16],[2,0,0,0,6,2,0,0,6,5,3,0,7,6,6,4,8,6,6,4,8,7,7,5,9,8,8,6,11,9,9,6,11,11,11,7,12,11,11,9,12,12,12,11,12,12,12,11,13,13,13,12,13,13,13,13,13,14,13,13,14,14,14,13,14,14,14,14],[4,0,0,0,6,4,0,0,6,5,4,0,6,5,5,4,7,5,5,4,7,5,5,4,7,6,6,4,7,6,6,4,8,7,7,5,8,8,7,6,9,8,8,7,9,9,8,8,9,9,9,8,10,9,9,9,10,10,10,10,10,10,10,10,10,10,10,10],[6,0,0,0,6,6,0,0,6,6,6,0,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6]];
  const _CT_BITS = [[1,0,0,0,5,1,0,0,7,4,1,0,7,6,5,3,7,6,5,3,7,6,5,4,15,6,5,4,11,14,5,4,8,10,13,4,15,14,9,4,11,10,13,12,15,14,9,12,11,10,13,8,15,1,9,12,11,14,13,8,7,10,9,12,4,6,5,8],[3,0,0,0,11,2,0,0,7,7,3,0,7,10,9,5,7,6,5,4,4,6,5,6,7,6,5,8,15,6,5,4,11,14,13,4,15,10,9,4,11,14,13,12,8,10,9,8,15,14,13,12,11,10,9,12,7,11,6,8,9,8,10,1,7,6,5,4],[15,0,0,0,15,14,0,0,11,15,13,0,8,12,14,12,15,10,11,11,11,8,9,10,9,14,13,9,8,10,9,8,15,14,13,13,11,14,10,12,15,10,13,12,11,14,9,12,8,10,13,8,13,7,9,12,9,12,11,10,5,8,7,6,1,4,3,2],[3,0,0,0,0,1,0,0,4,5,6,0,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63]];
  const _CDC_LEN = [2,0,0,0,6,1,0,0,6,6,3,0,6,7,7,6,6,8,8,7], _CDC_BITS = [1,0,0,0,7,1,0,0,4,6,1,0,3,3,2,5,2,3,2,0];
  const _TZ_LEN = [[1,3,3,4,4,5,5,6,6,7,7,8,8,9,9,9],[3,3,3,3,3,4,4,4,4,5,5,6,6,6,6],[4,3,3,3,4,4,3,3,4,5,5,6,5,6],[5,3,4,4,3,3,3,4,3,4,5,5,5],[4,4,4,3,3,3,3,3,4,5,4,5],[6,5,3,3,3,3,3,3,4,3,6],[6,5,3,3,3,2,3,4,3,6],[6,4,5,3,2,2,3,3,6],[6,6,4,2,2,3,2,5],[5,5,3,2,2,2,4],[4,4,3,3,1,3],[4,4,2,1,3],[3,3,1,2],[2,2,1],[1,1]];
  const _TZ_BITS = [[1,3,2,3,2,3,2,3,2,3,2,3,2,3,2,1],[7,6,5,4,3,5,4,3,2,3,2,3,2,1,0],[5,7,6,5,4,3,4,3,2,3,2,1,1,0],[3,7,5,4,6,5,4,3,3,2,2,1,0],[5,4,3,7,6,5,4,3,2,1,1,0],[1,1,7,6,5,4,3,2,1,1,0],[1,1,5,4,3,3,2,1,1,0],[1,1,1,3,3,2,2,1,0],[1,0,1,3,2,1,1,1],[1,0,1,3,2,1,1],[0,1,1,2,1,3],[0,1,1,1,1],[0,1,1,1],[0,1,1],[0,1]];
  const _CTZ_LEN = [[1,2,3,3],[1,2,2,0],[1,1,0,0]], _CTZ_BITS = [[1,1,1,0],[1,1,0,0],[1,0,0,0]];
  const _RUN_LEN = [[1,1],[1,2,2],[2,2,2,2],[2,2,2,3,3],[2,2,3,3,3,3],[2,3,3,3,3,3,3],[3,3,3,3,3,3,3,4,5,6,7,8,9,10,11]];
  const _RUN_BITS = [[1,0],[1,1,0],[3,2,1,0],[3,2,1,1,0],[3,2,3,2,1,0],[3,0,1,3,2,5,4],[7,6,5,4,3,2,1,1,1,1,1,1,1,1,1]];

  function H264Mp4Writer(w, h, qpIn = 28) {
    w &= ~1; h &= ~1;
    const mbW = Math.ceil(w / 16), mbH = Math.ceil(h / 16), cw = mbW * 16, ch = mbH * 16, hw = cw >> 1, hh = ch >> 1;
    const QP = Math.max(14, Math.min(46, qpIn | 0));
    const QPC_TAB = [29,30,31,32,32,33,34,34,35,35,36,36,37,37,37,38,38,38,39,39,39,39];
    const QPC = QP < 30 ? QP : QPC_TAB[QP - 30];
    const MFt = [[13107,5243,8066],[11916,4660,7490],[10082,4194,6554],[9362,3647,5825],[8192,3355,5243],[7282,2893,4559]];
    const Vt = [[10,16,13],[11,18,14],[13,20,16],[14,23,18],[16,25,20],[18,29,23]];
    const ZZ = [0,1,4,8,5,2,3,6,9,12,13,10,7,11,14,15];
    const CLS = new Uint8Array(16);
    for (let p = 0; p < 16; p++) { const x = p & 3, y = p >> 2; CLS[p] = (x & 1) === 0 && (y & 1) === 0 ? 0 : (x & 1) === 1 && (y & 1) === 1 ? 1 : 2; }
    const LUMA_ORDER = [[0,0],[1,0],[0,1],[1,1],[2,0],[3,0],[2,1],[3,1],[0,2],[1,2],[0,3],[1,3],[2,2],[3,2],[2,3],[3,3]];
    const mkQ = (qp) => ({ qp, mf: MFt[qp % 6], v: Vt[qp % 6], sh: (qp / 6) | 0, qbits: 15 + ((qp / 6) | 0), f: ((1 << (15 + ((qp / 6) | 0))) / 3) | 0 });
    const QL = mkQ(QP), QC = mkQ(QPC);
    const samples = []; let total = 0;
    const Y = new Uint8Array(cw * ch), U = new Uint8Array(hw * hh), V = new Uint8Array(hw * hh);
    const rY = new Uint8Array(cw * ch), rU = new Uint8Array(hw * hh), rV = new Uint8Array(hw * hh);
    const gw = mbW * 4, cgw = mbW * 2, tcY = new Uint8Array(gw * mbH * 4), tcU = new Uint8Array(cgw * mbH * 2), tcV = new Uint8Array(cgw * mbH * 2);
    function BitW(cap) {
      let buf = new Uint8Array(cap), len = 0, acc = 0, n = 0;
      const need = (k) => { if (len + k > buf.length) { const nb = new Uint8Array(Math.max(buf.length * 2, len + k + 64)); nb.set(buf.subarray(0, len)); buf = nb; } };
      return {
        put(v, c) { if (c <= 0) return; need(4); acc = (acc << c) | (v & ((1 << c) - 1)); n += c; while (n >= 8) { n -= 8; buf[len++] = (acc >>> n) & 255; } acc &= (1 << n) - 1; },
        bit(b) { this.put(b & 1, 1); }, bits(v, c) { this.put(v, c); },
        ue(v) { v += 1; let l = 0; while ((v >>> (l + 1)) > 0) l++; if (l) this.put(0, l); this.put(v, l + 1); },
        se(v) { this.ue(v <= 0 ? -2 * v : 2 * v - 1); },
        trailing() { this.put(1, 1); if (n) this.put(0, 8 - n); },
        out() { return buf.subarray(0, len); },
      };
    }
    const escape = (rbsp) => { const out = new Uint8Array(rbsp.length + (rbsp.length >> 6) + 8); let o = 0, zeros = 0; for (let i = 0; i < rbsp.length; i++) { const b = rbsp[i]; if (zeros >= 2 && b <= 3) { out[o++] = 3; zeros = 0; } out[o++] = b; zeros = b === 0 ? zeros + 1 : 0; } return out.subarray(0, o); };
    const nal = (hdr, rbsp) => { const e = escape(rbsp), out = new Uint8Array(1 + e.length); out[0] = hdr; out.set(e, 1); return out; };
    const sps = (() => { const b = BitW(64); b.bits(66,8); b.bits(0xc0,8); b.bits(40,8); b.ue(0); b.ue(0); b.ue(2); b.ue(1); b.bit(0); b.ue(mbW-1); b.ue(mbH-1); b.bit(1); b.bit(1); const cr = (cw-w)>>1, cb = (ch-h)>>1; if (cr||cb){b.bit(1);b.ue(0);b.ue(cr);b.ue(0);b.ue(cb);}else b.bit(0); b.bit(0); b.trailing(); return nal(0x67, b.out()); })();
    const pps = (() => { const b = BitW(16); b.ue(0); b.ue(0); b.bit(0); b.bit(0); b.ue(0); b.ue(0); b.ue(0); b.bit(0); b.bits(0,2); b.se(0); b.se(0); b.se(0); b.bit(1); b.bit(0); b.bit(0); b.trailing(); return nal(0x68, b.out()); })();
    const T = new Int32Array(16), res = new Int32Array(16), Wc = new Int32Array(16), dq = new Int32Array(16), rec = new Int32Array(16), dcm = new Int32Array(16), dcz = new Int32Array(16), dcLev = new Int32Array(16), m = new Int32Array(16), f2 = new Int32Array(16);
    const acL = Array.from({ length: 16 }, () => new Int32Array(15));
    const acC = [[0,1,2,3].map(() => new Int32Array(15)), [0,1,2,3].map(() => new Int32Array(15))];
    const dcC = [new Int32Array(4), new Int32Array(4)];
    const fwd4 = (r, W) => {
      for (let i = 0; i < 4; i++) { const a=r[i*4],b=r[i*4+1],c=r[i*4+2],d=r[i*4+3],s0=a+d,s1=b+c,d0=a-d,d1=b-c; T[i*4]=s0+s1;T[i*4+1]=2*d0+d1;T[i*4+2]=s0-s1;T[i*4+3]=d0-2*d1; }
      for (let i = 0; i < 4; i++) { const a=T[i],b=T[4+i],c=T[8+i],d=T[12+i],s0=a+d,s1=b+c,d0=a-d,d1=b-c; W[i]=s0+s1;W[4+i]=2*d0+d1;W[8+i]=s0-s1;W[12+i]=d0-2*d1; }
    };
    const inv4 = (d, out) => {
      for (let i = 0; i < 4; i++) { const d0=d[i*4],d1=d[i*4+1],d2=d[i*4+2],d3=d[i*4+3],e0=d0+d2,e1=d0-d2,e2=(d1>>1)-d3,e3=d1+(d3>>1); T[i*4]=e0+e3;T[i*4+1]=e1+e2;T[i*4+2]=e1-e2;T[i*4+3]=e0-e3; }
      for (let i = 0; i < 4; i++) { const d0=T[i],d1=T[4+i],d2=T[8+i],d3=T[12+i],e0=d0+d2,e1=d0-d2,e2=(d1>>1)-d3,e3=d1+(d3>>1); out[i]=(e0+e3+32)>>6;out[4+i]=(e1+e2+32)>>6;out[8+i]=(e1-e2+32)>>6;out[12+i]=(e0-e3+32)>>6; }
    };
    const clip = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
    const quant = (absW, mf, f, qbits) => Math.min(2000, (absW * mf + f) >> qbits);
    const nCof = (tc, gw_, x, y) => (x > 0 && y > 0 ? (tc[y*gw_+x-1]+tc[(y-1)*gw_+x]+1)>>1 : x > 0 ? tc[y*gw_+x-1] : y > 0 ? tc[(y-1)*gw_+x] : 0);
    function writeBlock(b, coefs, nCoef, maxNum, nC) {
      let tot = 0, t1 = 0; const lv = [], pos = [];
      for (let i = nCoef - 1; i >= 0; i--) if (coefs[i] !== 0) { lv.push(coefs[i]); pos.push(i); tot++; }
      while (t1 < 3 && t1 < tot && (lv[t1] === 1 || lv[t1] === -1)) t1++;
      const idx = tot * 4 + t1;
      if (nC < 0) b.put(_CDC_BITS[idx], _CDC_LEN[idx]);
      else { const tb = nC < 2 ? 0 : nC < 4 ? 1 : nC < 8 ? 2 : 3; b.put(_CT_BITS[tb][idx], _CT_LEN[tb][idx]); }
      if (!tot) return 0;
      for (let i = 0; i < t1; i++) b.put(lv[i] < 0 ? 1 : 0, 1);
      let sl = tot > 10 && t1 < 3 ? 1 : 0;
      for (let i = t1; i < tot; i++) {
        const lvl = lv[i]; let code = lvl > 0 ? 2 * lvl - 2 : -2 * lvl - 1;
        if (i === t1 && t1 < 3) code -= 2;
        if (!sl) { if (code < 14) b.put(1, code + 1); else if (code < 30) { b.put(1, 15); b.put(code - 14, 4); } else { b.put(1, 16); b.put(code - 30, 12); } }
        else if (code < (15 << sl)) { b.put(1, (code >> sl) + 1); b.put(code & ((1 << sl) - 1), sl); }
        else { b.put(1, 16); b.put(code - (15 << sl), 12); }
        if (!sl) sl = 1;
        if ((lvl < 0 ? -lvl : lvl) > (3 << (sl - 1)) && sl < 6) sl++;
      }
      const tz = pos[0] + 1 - tot;
      if (tot < maxNum) (maxNum === 4 ? b.put(_CTZ_BITS[tot - 1][tz], _CTZ_LEN[tot - 1][tz]) : b.put(_TZ_BITS[tot - 1][tz], _TZ_LEN[tot - 1][tz]));
      let zl = tz;
      for (let i = 0; i < tot - 1 && zl > 0; i++) { const run = pos[i] - pos[i + 1] - 1, t = Math.min(zl, 7) - 1; b.put(_RUN_BITS[t][run], _RUN_LEN[t][run]); zl -= run; }
      return tot;
    }

    function addFrame(rgb, srcW, srcH, delayCs) {
      for (let y = 0; y < ch; y++) { const sy = Math.min(y, h - 1); for (let x = 0; x < cw; x++) { const o = (sy * srcW + Math.min(x, w - 1)) * 3, v = ((66*rgb[o]+129*rgb[o+1]+25*rgb[o+2]+128)>>8)+16; Y[y*cw+x] = v<1?1:v>235?235:v; } }
      for (let y = 0; y < hh; y++) { const sy = Math.min(y * 2, h - 2); for (let x = 0; x < hw; x++) { const sx = Math.min(x * 2, w - 2); let r=0,g=0,bl=0; for (let dy=0;dy<2;dy++) for (let dx=0;dx<2;dx++){const o=((sy+dy)*srcW+sx+dx)*3;r+=rgb[o];g+=rgb[o+1];bl+=rgb[o+2];} r>>=2;g>>=2;bl>>=2; const u=((-38*r-74*g+112*bl+128)>>8)+128, v=((112*r-94*g-18*bl+128)>>8)+128; U[y*hw+x]=u<1?1:u>240?240:u; V[y*hw+x]=v<1?1:v>240?240:v; } }
      const b = BitW(Math.max(4096, mbW * mbH * 64));
      b.ue(0); b.ue(7); b.ue(0); b.bits(0,4); b.ue(samples.length & 0xffff); b.bit(0); b.bit(0); b.se(QP - 26); b.ue(0); b.se(0); b.se(0);
      tcY.fill(0); tcU.fill(0); tcV.fill(0);
      for (let my = 0; my < mbH; my++) for (let mx = 0; mx < mbW; mx++) {
        const hasL = mx > 0, hasT = my > 0, x0 = mx * 16, y0 = my * 16;
        let pred = 128;
        if (hasL || hasT) { let s = 0, c = 0; if (hasT) { const o = (y0 - 1) * cw + x0; for (let i = 0; i < 16; i++) s += rY[o + i]; c += 16; } if (hasL) { for (let i = 0; i < 16; i++) s += rY[(y0 + i) * cw + x0 - 1]; c += 16; } pred = c === 32 ? (s + 16) >> 5 : (s + 8) >> 4; }
        let anyAC = false;
        for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
          for (let y = 0; y < 4; y++) { const o = (y0 + by * 4 + y) * cw + x0 + bx * 4; for (let x = 0; x < 4; x++) res[y * 4 + x] = Y[o + x] - pred; }
          fwd4(res, Wc); dcm[by * 4 + bx] = Wc[0]; const blk = acL[by * 4 + bx];
          for (let k = 1; k < 16; k++) { const p = ZZ[k], wv = Wc[p], z = quant(wv < 0 ? -wv : wv, QL.mf[CLS[p]], QL.f, QL.qbits); blk[k - 1] = wv < 0 ? -z : z; if (z) anyAC = true; }
        }
        for (let i = 0; i < 4; i++) { const a=dcm[i*4],bq=dcm[i*4+1],c=dcm[i*4+2],d=dcm[i*4+3]; T[i*4]=a+bq+c+d;T[i*4+1]=a+bq-c-d;T[i*4+2]=a-bq-c+d;T[i*4+3]=a-bq+c-d; }
        for (let i = 0; i < 4; i++) { const a=T[i],bq=T[4+i],c=T[8+i],d=T[12+i]; dcz[i]=a+bq+c+d;dcz[4+i]=a+bq-c-d;dcz[8+i]=a-bq-c+d;dcz[12+i]=a-bq+c-d; }
        for (let i = 0; i < 16; i++) { const v = dcz[i], z = Math.min(2000, ((v < 0 ? -v : v) * QL.mf[0] + 4 * QL.f) >> (QL.qbits + 2)); dcz[i] = v < 0 ? -z : z; }
        for (let k = 0; k < 16; k++) dcLev[k] = dcz[ZZ[k]];
        let cbpC = 0; const cPred = [new Int32Array(4), new Int32Array(4)];
        for (let p = 0; p < 2; p++) {
          const S = p === 0 ? U : V, R = p === 0 ? rU : rV, cx0 = mx * 8, cy0 = my * 8, sumT = [0, 0], sumL = [0, 0];
          if (hasT) for (let i = 0; i < 8; i++) sumT[i >> 2] += R[(cy0 - 1) * hw + cx0 + i];
          if (hasL) for (let i = 0; i < 8; i++) sumL[i >> 2] += R[(cy0 + i) * hw + cx0 - 1];
          const pc = cPred[p];
          pc[0] = hasT && hasL ? (sumT[0]+sumL[0]+4)>>3 : hasT ? (sumT[0]+2)>>2 : hasL ? (sumL[0]+2)>>2 : 128;
          pc[1] = hasT ? (sumT[1]+2)>>2 : hasL ? (sumL[0]+2)>>2 : 128;
          pc[2] = hasL ? (sumL[1]+2)>>2 : hasT ? (sumT[0]+2)>>2 : 128;
          pc[3] = hasT && hasL ? (sumT[1]+sumL[1]+4)>>3 : hasT ? (sumT[1]+2)>>2 : hasL ? (sumL[1]+2)>>2 : 128;
          const dcv = dcC[p];
          for (let bi = 0; bi < 4; bi++) {
            const bx = bi & 1, by = bi >> 1;
            for (let y = 0; y < 4; y++) { const o = (cy0 + by * 4 + y) * hw + cx0 + bx * 4; for (let x = 0; x < 4; x++) res[y * 4 + x] = S[o + x] - pc[bi]; }
            fwd4(res, Wc); dcv[bi] = Wc[0]; const blk = acC[p][bi];
            for (let k = 1; k < 16; k++) { const pp = ZZ[k], wv = Wc[pp], z = quant(wv < 0 ? -wv : wv, QC.mf[CLS[pp]], QC.f, QC.qbits); blk[k - 1] = wv < 0 ? -z : z; if (z) cbpC = 2; }
          }
          const d0=dcv[0],d1=dcv[1],d2=dcv[2],d3=dcv[3], cs=[d0+d1+d2+d3, d0-d1+d2-d3, d0+d1-d2-d3, d0-d1-d2+d3];
          for (let i = 0; i < 4; i++) { const v = cs[i], z = Math.min(2000, ((v < 0 ? -v : v) * QC.mf[0] + 2 * QC.f) >> (QC.qbits + 1)); dcv[i] = v < 0 ? -z : z; if (z && cbpC < 1) cbpC = 1; }
        }
        b.ue(1 + 2 + 4 * cbpC + (anyAC ? 12 : 0)); b.ue(0); b.se(0);
        writeBlock(b, dcLev, 16, 16, nCof(tcY, gw, mx * 4, my * 4));
        if (anyAC) for (let bi = 0; bi < 16; bi++) { const gx = mx*4+LUMA_ORDER[bi][0], gy = my*4+LUMA_ORDER[bi][1]; tcY[gy*gw+gx] = writeBlock(b, acL[LUMA_ORDER[bi][1]*4+LUMA_ORDER[bi][0]], 15, 15, nCof(tcY, gw, gx, gy)); }
        if (cbpC > 0) { writeBlock(b, dcC[0], 4, 4, -1); writeBlock(b, dcC[1], 4, 4, -1); }
        if (cbpC === 2) for (let p = 0; p < 2; p++) { const tc = p === 0 ? tcU : tcV; for (let bi = 0; bi < 4; bi++) { const gx = mx*2+(bi&1), gy = my*2+(bi>>1); tc[gy*cgw+gx] = writeBlock(b, acC[p][bi], 15, 15, nCof(tc, cgw, gx, gy)); } }
        for (let k = 0; k < 16; k++) m[ZZ[k]] = dcLev[k];
        for (let i = 0; i < 4; i++) { const a=m[i*4],bq=m[i*4+1],c=m[i*4+2],d=m[i*4+3]; T[i*4]=a+bq+c+d;T[i*4+1]=a+bq-c-d;T[i*4+2]=a-bq-c+d;T[i*4+3]=a-bq+c-d; }
        for (let i = 0; i < 4; i++) { const a=T[i],bq=T[4+i],c=T[8+i],d=T[12+i]; f2[i]=a+bq+c+d;f2[4+i]=a+bq-c-d;f2[8+i]=a-bq-c+d;f2[12+i]=a-bq+c-d; }
        for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
          dq.fill(0); dq[0] = (f2[by * 4 + bx] * QL.v[0]) << (QL.sh - 2);
          if (anyAC) { const blk = acL[by * 4 + bx]; for (let k = 1; k < 16; k++) { const p = ZZ[k]; dq[p] = (blk[k - 1] * QL.v[CLS[p]]) << QL.sh; } }
          inv4(dq, rec);
          for (let y = 0; y < 4; y++) { const o = (y0 + by * 4 + y) * cw + x0 + bx * 4; for (let x = 0; x < 4; x++) rY[o + x] = clip(pred + rec[y * 4 + x]); }
        }
        for (let p = 0; p < 2; p++) {
          const R = p === 0 ? rU : rV, cx0 = mx * 8, cy0 = my * 8, l = dcC[p], fs = [l[0]+l[1]+l[2]+l[3], l[0]-l[1]+l[2]-l[3], l[0]+l[1]-l[2]-l[3], l[0]-l[1]-l[2]+l[3]];
          for (let bi = 0; bi < 4; bi++) {
            const bx = bi & 1, by = bi >> 1; dq.fill(0); dq[0] = cbpC > 0 ? ((fs[bi] * QC.v[0]) << QC.sh) >> 1 : 0;
            if (cbpC === 2) { const blk = acC[p][bi]; for (let k = 1; k < 16; k++) { const pp = ZZ[k]; dq[pp] = (blk[k - 1] * QC.v[CLS[pp]]) << QC.sh; } }
            inv4(dq, rec); const pc = cPred[p][bi];
            for (let y = 0; y < 4; y++) { const o = (cy0 + by * 4 + y) * hw + cx0 + bx * 4; for (let x = 0; x < 4; x++) R[o + x] = clip(pc + rec[y * 4 + x]); }
          }
        }
      }
      b.trailing();
      const n = nal(0x65, b.out()), smp = new Uint8Array(4 + n.length);
      wr32(smp, 0, n.length); smp.set(n, 4);
      samples.push({ data: smp, dur: Math.max(1, delayCs | 0) });
      total += smp.length;
      return total;
    }

    function finish() {
      const u32 = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
      const u16 = (v) => new Uint8Array([(v >>> 8) & 255, v & 255]);
      const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let q = 0; for (const x of p) { o.set(x, q); q += x.length; } return o; };
      const full = (type, ver, parts) => makeBox(type, [u32(ver), ...parts]);
      const TS = 100, dur = samples.reduce((n, s) => n + s.dur, 0);
      const ftyp = makeBox("ftyp", [ascii("isom"), u32(512), ascii("isom"), ascii("iso2"), ascii("avc1"), ascii("mp41")]);
      const mdatHead = cat(u32(8 + total), ascii("mdat"));
      const matrix = cat(u32(0x10000),u32(0),u32(0),u32(0),u32(0x10000),u32(0),u32(0),u32(0),u32(0x40000000));
      const avcC = makeBox("avcC", [new Uint8Array([1,sps[1],sps[2],sps[3],0xff,0xe1]),u16(sps.length),sps,new Uint8Array([1]),u16(pps.length),pps]);
      const avc1 = makeBox("avc1", [new Uint8Array(6),u16(1),new Uint8Array(16),u16(w),u16(h),u32(0x480000),u32(0x480000),u32(0),u16(1),new Uint8Array(32),u16(0x18),u16(0xffff),avcC]);
      const runs = []; for (const s of samples) { const l = runs[runs.length-1]; if (l && l[1]===s.dur) l[0]++; else runs.push([1,s.dur]); }
      const stts = full("stts",0,[u32(runs.length),...runs.map((r)=>cat(u32(r[0]),u32(r[1])))]);
      const stsc = full("stsc",0,[u32(1),u32(1),u32(samples.length),u32(1)]);
      const stsz = full("stsz",0,[u32(0),u32(samples.length),...samples.map((s)=>u32(s.data.length))]);
      const stco = full("stco",0,[u32(1),u32(ftyp.length+8)]);
      const minf = makeBox("minf",[full("vmhd",1,[new Uint8Array(8)]),makeBox("dinf",[full("dref",0,[u32(1),full("url ",1,[])])]),makeBox("stbl",[full("stsd",0,[u32(1),avc1]),stts,stsc,stsz,stco])]);
      const mdia = makeBox("mdia",[full("mdhd",0,[u32(0),u32(0),u32(TS),u32(dur),u16(0x55c4),u16(0)]),full("hdlr",0,[u32(0),ascii("vide"),new Uint8Array(12),new Uint8Array([86,105,100,101,111,0])]),minf]);
      const trak = makeBox("trak",[full("tkhd",3,[u32(0),u32(0),u32(1),u32(0),u32(dur),new Uint8Array(8),u16(0),u16(0),u16(0),u16(0),matrix,u32(w<<16),u32(h<<16)]),mdia]);
      const moov = makeBox("moov",[full("mvhd",0,[u32(0),u32(0),u32(TS),u32(dur),u32(0x10000),u16(0x100),new Uint8Array(10),matrix,new Uint8Array(24),u32(2)]),trak]);
      const out = new Uint8Array(ftyp.length+mdatHead.length+total+moov.length);
      let p = 0; out.set(ftyp,p);p+=ftyp.length; out.set(mdatHead,p);p+=mdatHead.length;
      for (const s of samples) { out.set(s.data,p);p+=s.data.length; } out.set(moov,p);
      return out;
    }
    return { addFrame, finish, get count() { return samples.length; } };
  }

  async function ugoiraZipToMp4(zipBytes, ugoiraMeta, maxMp4Bytes, job, onProgress) {
    if (!zipBytes || !ugoiraMeta?.frames?.length) return null;
    if (ugoiraMeta.mimeType && !/jpeg|jpg/i.test(ugoiraMeta.mimeType)) return null;
    const fileMap = await parseZipStoreMap(zipBytes);
    if (!fileMap) return null;
    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    try {
      let rgbBuf = null;
      const first = ugoiraMeta.frames[0] && fileMap.get(ugoiraMeta.frames[0].file);
      if (!first) return null;
      const f0 = decodeJpegHalf(first.data, rgbBuf);
      const W = f0.w & ~1, H = f0.h & ~1;
      if (W < 16 || H < 16) return null;
      const picked = sampleUgoiraFrames(ugoiraMeta.frames, 45);
      for (const pf of picked) { if (!fileMap.get(pf.file)) return null; }
      const wr = H264Mp4Writer(W, H, 28);
      for (let i = 0; i < picked.length; i++) {
        job?.check();
        const frame = decodeJpegHalf(fileMap.get(picked[i].file).data, rgbBuf);
        if (frame.w !== f0.w || frame.h !== f0.h) return null;
        rgbBuf = frame.rgb;
        wr.addFrame(frame.rgb, frame.w, frame.h, picked[i].delayCs);
        if (wr.finish().length > maxMp4Bytes) return null;
        if (onProgress) onProgress(Math.min(99, Math.floor(((i + 1) * 100) / picked.length)));
        await yieldUi();
      }
      const out = wr.finish();
      return out.length <= maxMp4Bytes ? out : null;
    } catch (e) {
      if (e?.message === CANCELLED || job?.cancelled) throw e;
      return null;
    }
  }

  async function resolvePixiv(videoUrl, maxBytes, errorsLog, job) {
    const m = videoUrl.match(PIXIV_REGEX);
    if (!m) return null;
    const illustId = m[1] || m[2];
    const headers = {
      Referer: PIXIV_REFERER,
      Accept: "application/json",
      "User-Agent": PIXIV_UA,
    };

    let pageList = [];
    let ugoira = null;

    // 1) Primary endpoint: /touch/ajax/illust/details (works on SFW, R-18, multi-pages & Ugoira)
    setProgress("Pixiv (info)...");
    const touchRes = await pixivXhrGet(`https://www.pixiv.net/touch/ajax/illust/details?illust_id=${illustId}`, {
      headers,
      timeoutMs: 8000,
      job,
    });
    job?.check();

    if (touchRes.ok && touchRes.text) {
      try {
        const touchJson = JSON.parse(touchRes.text);
        const d = touchJson && !touchJson.error ? touchJson.body?.illust_details : null;
        if (d) {
          const type = Number(d.type ?? 0);
          if (Array.isArray(d.manga_a) && d.manga_a.length > 0) {
            const sorted = [...d.manga_a].sort((a, b) => Number(a?.page ?? 0) - Number(b?.page ?? 0));
            pageList = sorted
              .map((p) => ({
                orig: !isPixivPlaceholder(p?.url_big) ? p.url_big : null,
                reg: !isPixivPlaceholder(p?.url) ? p.url : null,
              }))
              .filter((p) => p.orig || p.reg);
          } else {
            const orig = !isPixivPlaceholder(d.url_big) ? d.url_big : null;
            const reg = !isPixivPlaceholder(d.url) ? d.url : null;
            if (orig || reg) pageList = [{ orig, reg }];
          }

          const um = d.ugoira_meta;
          if (type === 2 && um?.src && !isPixivPlaceholder(um.src) && Array.isArray(um.frames) && um.frames.length > 0) {
            ugoira = { src: um.src, mimeType: um.mime_type || "image/jpeg", frames: um.frames };
          }
        }
      } catch (e) {
        errorsLog?.push(`Pixiv touch parse: ${e?.message || String(e)}`);
      }
    } else {
      errorsLog?.push(`Pixiv touch: ${touchRes.error || `HTTP ${touchRes.status}`}`);
    }

    // 2) Fallback: /ajax/illust/:id (SFW only) if /touch returned nothing
    if (!pageList.length && !ugoira) {
      const metaRes = await pixivXhrGet(`https://www.pixiv.net/ajax/illust/${illustId}`, {
        headers,
        timeoutMs: 8000,
        job,
      });
      job?.check();
      if (metaRes.ok && metaRes.text) {
        try {
          const metaJson = JSON.parse(metaRes.text);
          const body = metaJson && !metaJson.error ? metaJson.body : null;
          if (body) {
            const orig = !isPixivPlaceholder(body.urls?.original) ? body.urls.original : null;
            const reg = !isPixivPlaceholder(body.urls?.regular) ? body.urls.regular : null;
            if (orig || reg) pageList = [{ orig, reg }];
          }
        } catch (_) {}
      }
    }

    // 3) Ugoira -> GIF89a / MP4 (fallback to cover image if ZIP/decode fails)
    if (ugoira) {
      const baseName = `pixiv_${illustId}`;
      const wantVideo = enabledPlatforms.pixivUgoiraVideo === true;
      const origUrl = String(ugoira.src).replace(/_ugoira\d+x\d+\.zip/i, "_ugoira1920x1080.zip");
      const hasOrig = origUrl !== ugoira.src;

      // Telecharge le zip `src` puis encode : un seul format (celui des reglages), l'autre en secours.
      const buildUgoira = async (src, jb) => {
        setProgress(t.downloading(0));
        const zipDl = await downloadPixivBytes(
          src, baseName, 25 * MB, jb, (pct) => setProgress(t.downloading(pct)), PIXIV_UA, true
        );
        jb?.check();
        if (!zipDl?.ok || !zipDl.bytes) {
          errorsLog?.push(`Pixiv ugoira zip: ${zipDl?.tooLarge ? "too large" : zipDl?.error || "unavailable"}`);
          return null;
        }
        for (const kind of wantVideo ? ["mp4", "gif"] : ["gif", "mp4"]) {
          jb?.check();
          const name = kind === "mp4" ? "MP4" : "GIF";
          setProgress(`${name} 0%`);
          const onPct = (pct) => setProgress(`${name} ${pct}%`);
          const bytes = kind === "mp4"
            ? await ugoiraZipToMp4(zipDl.bytes, ugoira, Math.min(maxBytes, 9 * MB), jb, onPct)
            : await ugoiraZipToGif(zipDl.bytes, ugoira, Math.min(maxBytes, 8 * MB), jb, onPct);
          jb?.check();
          if (bytes && bytes.length && bytes.length <= maxBytes) {
            const ext = kind === "mp4" ? "mp4" : "gif";
            return {
              pixivUpload: true,
              readyFiles: [{ ok: true, bytes, size: bytes.length, mimeType: kind === "mp4" ? "video/mp4" : "image/gif", filename: `${baseName}.${ext}` }],
              maxBytes,
            };
          }
          errorsLog?.push(`Pixiv ${name}: too large or failed`);
        }
        return null;
      };

      // Ask for quality : on demande D'ABORD, puis on telecharge/encode uniquement le choix.
      if (askQualityOn() && hasOrig) {
        const lazyOf = (src) => ({
          pixivUpload: true,
          maxBytes,
          lazy: async (jb) => {
            let m = await buildUgoira(src, jb);
            if (!m && src !== ugoira.src) m = await buildUgoira(ugoira.src, jb); // original indisponible -> 600 px
            return m;
          },
        });
        return makeTooLargeWithOptions(
          "Original",
          0,
          [
            { label: "Original (HD)", media: lazyOf(origUrl) },
            { label: "600px", media: lazyOf(ugoira.src) },
          ],
          true
        );
      }

      const built = await buildUgoira(ugoira.src, job);
      if (built) return built;
    }

    // 4) Single static image
    if (pageList.length === 1) {
      const p = pageList[0];
      const baseName = `pixiv_${illustId}`;
      // Ask for quality : on ne mesure que les tailles (requete Range 2 octets), on demande, puis on telecharge le choix.
      if (askQualityOn() && p.orig && p.reg) {
        const origProbe = await probePixivSize(p.orig, "Original", baseName, job);
        const regProbe = await probePixivSize(p.reg, "1200px", baseName, job);
        job?.check();
        const fits = (pr) => pr && (!pr.sizeBytes || pr.sizeBytes <= maxBytes);
        if (origProbe && regProbe) {
          const opts = [];
          if (fits(origProbe)) {
            opts.push({
              label: origProbe.sizeBytes ? `Original (~${formatMB(origProbe.sizeBytes)})` : "Original",
              media: { pixivUpload: true, maxBytes, pages: [{ orig: p.orig, reg: null, baseName }] },
            });
          }
          if (fits(regProbe) && !(origProbe.sizeBytes && origProbe.sizeBytes === regProbe.sizeBytes)) {
            opts.push({
              label: regProbe.sizeBytes ? `1200px (~${formatMB(regProbe.sizeBytes)})` : "1200px",
              media: { pixivUpload: true, maxBytes, pages: [{ orig: null, reg: p.reg, baseName }] },
            });
          }
          if (opts.length > 1) return makeTooLargeWithOptions("Original", origProbe.sizeBytes || 0, opts, true);
          if (opts.length === 1) return opts[0].media;
          // rien ne rentre : on retombe sur le flux normal ci-dessous (message "trop gros")
        }
      }
      if (p.orig) {
        setProgress(t.downloading(0));
        const origDl = await downloadPixivBytes(p.orig, baseName, maxBytes, job, (pct) => setProgress(t.downloading(pct)));
        job?.check();
        if (origDl.ok) {
          return { pixivUpload: true, readyFiles: [origDl], maxBytes };
        }
        if (origDl.tooLarge) {
          if (p.reg) {
            const regProbe = await probePixivSize(p.reg, "1200px", baseName, job);
            job?.check();
            if (regProbe && (!regProbe.sizeBytes || regProbe.sizeBytes <= maxBytes)) {
              return makeTooLargeWithOptions(
                "Original",
                origDl.sizeBytes,
                [{
                  label: regProbe.sizeBytes ? `1200px (~${formatMB(regProbe.sizeBytes)})` : "1200px",
                  media: { pixivUpload: true, maxBytes, pages: [{ orig: null, reg: p.reg, baseName }] },
                }]
              );
            }
          }
          errorsLog?.push("Pixiv: media exceeds size limit");
          return null;
        }
      }
      if (p.reg) {
        setProgress(t.downloading(0));
        const regDl = await downloadPixivBytes(p.reg, baseName, maxBytes, job, (pct) => setProgress(t.downloading(pct)));
        job?.check();
        if (regDl.ok) {
          return { pixivUpload: true, readyFiles: [regDl], maxBytes };
        }
        if (regDl.tooLarge) {
          errorsLog?.push("Pixiv: media exceeds size limit");
          return null;
        }
        errorsLog?.push(`Pixiv: ${regDl.error || "mirror unavailable"}`);
        return null;
      }
      errorsLog?.push("Pixiv: mirror unavailable");
      return null;
    }

    // 5) Multi-page manga/illustration
    if (pageList.length > 1) {
      const limited = pageList.slice(0, MAX_FILES).map((p, i) => ({
        orig: p.orig,
        reg: p.reg,
        baseName: `pixiv_${illustId}_${i + 1}`,
      }));
      return {
        pixivUpload: true,
        pages: limited,
        maxBytes,
        truncated: pageList.length > MAX_FILES,
      };
    }

    errorsLog?.push("Pixiv: no media found");
    return null;
  }

  async function uploadPixivToDiscord(channelId, info, extraText, TokenStore, labelMB, replyPayload, job) {
    const token = TokenStore?.getToken?.();
    if (!token) throw new Error("Missing Discord auth token");
    const authHeaders = { Authorization: token, "Content-Type": "application/json" };

    // Choix de qualite fait avant : le telechargement / encodage se fait maintenant, uniquement pour ce choix.
    if (typeof info.lazy === "function") {
      const built = await info.lazy(job);
      job.check();
      if (!built) throw new Error("Pixiv: could not build the selected quality");
      info = built;
    }

    let files = Array.isArray(info.readyFiles) ? info.readyFiles.slice() : [];
    let skipped = Number(info.skipped || 0);
    const truncated = Boolean(info.truncated);

    if (!files.length && Array.isArray(info.pages) && info.pages.length > 0) {
      const pages = info.pages;
      const ua = info.ua || PIXIV_UA;
      for (let i = 0; i < pages.length; i++) {
        job.check();
        const p = pages[i];
        const prefix = pages.length > 1 ? `(${i + 1}/${pages.length}) ` : "";
        const progressCb = (pct) => setProgress(pages.length > 1 ? `${prefix}${t.downloading(pct)}` : t.downloading(pct));
        setProgress(pages.length > 1 ? `${prefix}${t.downloading(0)}` : t.downloading(0));

        let dl = null;
        if (p.orig) {
          dl = await downloadPixivBytes(p.orig, p.baseName, info.maxBytes, job, progressCb, ua);
          job.check();
        }
        if ((!dl || !dl.ok) && p.reg) {
          dl = await downloadPixivBytes(p.reg, p.baseName, info.maxBytes, job, progressCb, ua);
          job.check();
        }
        if (dl?.ok) {
          files.push(dl);
        } else if (dl?.tooLarge) {
          skipped++;
        }
      }
    }

    if (!files.length) {
      if (skipped) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
      throw new Error("Pixiv: mirror unavailable");
    }

    setProgress(t.preparingUpload());
    const attRes = await xhrRequest(
      "POST",
      `https://discord.com/api/v9/channels/${channelId}/attachments`,
      {
        headers: authHeaders,
        body: JSON.stringify({
          files: files.map((f, i) => ({ filename: f.filename, file_size: f.size, id: String(i) })),
        }),
      },
      job
    );
    if (attRes.status === 413) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
    if (attRes.status !== 200) {
      throw new Error(`Attachments HTTP ${attRes.status}: ${String(attRes.responseText || "").slice(0, 160)}`);
    }
    const attachments = JSON.parse(attRes.responseText).attachments;
    if (!Array.isArray(attachments) || attachments.length !== files.length) {
      throw new Error("Attachments response mismatch");
    }

    const totalAll = Math.max(1, files.reduce((s, f) => s + f.size, 0));
    let doneBefore = 0;
    let maxSent = 0;
    let lastUi = 0;
    const reportUp = (uploadedBytes) => {
      const clamped = Math.min(totalAll, Math.max(0, uploadedBytes));
      if (clamped > maxSent) maxSent = clamped;
      const now = Date.now();
      if (now - lastUi >= 120 || maxSent >= totalAll) {
        lastUi = now;
        setProgress(t.uploading(Math.min(100, Math.floor((maxSent * 100) / totalAll))));
      }
    };

    const uploadedMeta = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const att = attachments[i];
      const total = f.size;
      let sent = 0;
      while (sent < total) {
        job.check();
        const end = Math.min(total, sent + CHUNK);
        const part = sent === 0 && end === total ? f.bytes : f.bytes.slice(sent, end);
        const last = end - 1;
        const isFinal = end === total;

        const x = await retryAsync(
          () =>
            new Promise((resolve, reject) => {
              job.check();
              const xhr = new XMLHttpRequest();
              job.xhrs.add(xhr);
              xhr.onloadend = () => job.xhrs.delete(xhr);
              xhr.onabort = () => reject(new Error(CANCELLED));
              xhr.open("PUT", att.upload_url);
              xhr.timeout = 45000;
              xhr.setRequestHeader("Content-Type", f.mimeType || "application/octet-stream");
              xhr.setRequestHeader("Content-Range", `bytes ${sent}-${last}/${total}`);
              if (xhr.upload) {
                xhr.upload.onprogress = (e) => {
                  if (e && e.lengthComputable) reportUp(doneBefore + sent + e.loaded);
                };
              }
              xhr.onload = () => {
                if (xhr.status >= 500) reject(new Error(`Upload HTTP ${xhr.status}`));
                else resolve(xhr);
              };
              xhr.onerror = () => reject(new Error("Network error"));
              xhr.ontimeout = () => reject(new Error("Upload timed out"));
              xhr.send(part);
            }),
          job
        );

        if (isFinal ? (x.status !== 200 && x.status !== 201) : x.status !== 308) {
          if (x.status === 413) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
          throw new Error(`Upload HTTP ${x.status}: ${String(x.responseText || "").slice(0, 160)}`);
        }
        sent = end;
        reportUp(doneBefore + sent);
      }
      doneBefore += total;
      f.bytes = null;
      uploadedMeta.push({ id: String(i), filename: f.filename, uploaded_filename: att.upload_filename });
    }

    const msgRes = await xhrRequest(
      "POST",
      `https://discord.com/api/v9/channels/${channelId}/messages`,
      {
        headers: authHeaders,
        body: JSON.stringify({
          content: extraText || "",
          attachments: uploadedMeta,
          ...(replyPayload || {}),
        }),
      },
      job
    );
    if (msgRes.status !== 200 && msgRes.status !== 201) {
      throw new Error(`Message HTTP ${msgRes.status}: ${String(msgRes.responseText || "").slice(0, 160)}`);
    }
    return { skipped, truncated };
  }


  async function resolveBestMedia(videoUrl, profile, errorsLog, job) {
    if (YOUTUBE_REGEX.test(videoUrl)) {
      return await resolveYouTube(videoUrl, profile.maxBytes, errorsLog);
    }

    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl, profile.maxBytes, errorsLog);
      if (tt) return tt;
      errorsLog?.push("TikTok: no playable media under size limit");
      return null;
    }

    if (INSTAGRAM_REGEX.test(videoUrl)) {
      return await resolveInstagram(videoUrl, profile.maxBytes, errorsLog);
    }

    if (TWITTER_REGEX.test(videoUrl)) {
      return await resolveTwitter(videoUrl, profile.maxBytes, errorsLog);
    }

    if (REDDIT_REGEX.test(videoUrl)) {
      return await resolveReddit(videoUrl, profile.maxBytes, errorsLog);
    }

    if (PIXIV_REGEX.test(videoUrl)) {
      return await resolvePixiv(videoUrl, profile.maxBytes, errorsLog, job);
    }

    errorsLog?.push(`Unsupported URL: ${videoUrl}`);
    return null;
  }

  // ===================== CHUNKED STREAMING UPLOAD (YOUTUBE) =====================
  async function streamYouTubeToDiscord(channelId, info, extraText, TokenStore, labelMB, replyPayload, job) {
    const token = TokenStore?.getToken?.();
    if (!token) throw new Error("Missing Discord auth token");
    const authHeaders = { Authorization: token, "Content-Type": "application/json" };

    setProgress(t.readingIndex());
    const [vHeadBytes, aHeadBytes] = await Promise.all([
      fetchRange(info.video.url, 0, info.video.indexEnd, info.ua, job),
      fetchRange(info.audio.url, 0, info.audio.indexEnd, info.ua, job),
    ]);
    job.check();

    const v = readStreamHead(vHeadBytes);
    const a = readStreamHead(aHeadBytes);
    const audioId = a.trackId === v.trackId ? v.trackId + 1 : a.trackId;
    wr32(a.b, tkhdIdOffset(a.b, a.trak), audioId);
    wr32(a.b, a.trex.start + a.trex.hdr + 4, audioId);

    const mvhd = v.b.slice(v.mvhd.start, v.mvhd.end);
    wr32(mvhd, v.mvhd.hdr + (mvhd[v.mvhd.hdr] === 1 ? 108 : 96), Math.max(v.trackId, audioId) + 1);

    const cut = (s, box) => s.b.subarray(box.start, box.end);
    const ftyp = makeBox("ftyp", [ascii("isom"), u32(512), ascii("isomiso5iso6avc1mp41")]);
    const moov = makeBox("moov", [
      mvhd,
      cut(v, v.trak),
      cut(a, a.trak),
      makeBox("mvex", [cut(v, v.trex), cut(a, a.trex)]),
    ]);

    const list = [
      ...v.segs.map((s) => ({ ...s, url: info.video.url, id: 0 })),
      ...a.segs.map((s) => ({ ...s, url: info.audio.url, id: audioId })),
    ].sort((x, y) => x.time - y.time || y.id - x.id);

    const total = ftyp.length + moov.length + list.reduce((n, s) => n + s.size, 0);
    if (total > info.maxBytes) {
      throw new Error(`File > ${labelMB} limit (HTTP 413)`);
    }

    // 1. Request Discord's resumable upload URL
    setProgress(t.preparingUpload());
    const attRes = await xhrRequest(
      "POST",
      `https://discord.com/api/v9/channels/${channelId}/attachments`,
      {
        headers: authHeaders,
        body: JSON.stringify({ files: [{ filename: info.filename, file_size: total, id: "0" }] }),
      },
      job
    );
    if (attRes.status === 413) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
    if (attRes.status !== 200) {
      throw new Error(`Attachments HTTP ${attRes.status}: ${String(attRes.responseText || "").slice(0, 160)}`);
    }
    const att = JSON.parse(attRes.responseText).attachments[0];

    // 2. Prefetch segments ahead (AHEAD) and upload in 8 MB chunks (Content-Range)
    // Split progress in two halves: first half = Downloading 0->100%, second half = Uploading 0->100%
    const totalBlocks = Math.max(1, Math.ceil(total / CHUNK));
    const dlBlocks = totalBlocks >= 2 ? Math.floor(totalBlocks / 2) : 0;
    const splitBytes = dlBlocks > 0 ? dlBlocks * CHUNK : Math.floor(total / 2);

    let fill = 0;
    let sent = 0;
    let built = 0;
    let lastUiUpdate = 0;
    let maxUploaded = 0; // prevents progress from going backwards

    const updateBlockProgress = (inFlightBytes = 0) => {
      const clampedInFlight = Math.max(0, Math.min(fill, Number(inFlightBytes) || 0));
      const candidate = Math.min(total, sent + clampedInFlight);
      if (candidate > maxUploaded) maxUploaded = candidate;

      const now = Date.now();
      if (now - lastUiUpdate < 120 && maxUploaded < total) return;
      lastUiUpdate = now;

      if (maxUploaded < splitBytes) {
        const dlPct = Math.min(99, Math.floor((maxUploaded * 100) / Math.max(1, splitBytes)));
        setProgress(t.downloading(dlPct));
      } else {
        const upSpan = Math.max(1, total - splitBytes);
        const upPct = Math.min(100, Math.floor(((maxUploaded - splitBytes) * 100) / upSpan));
        setProgress(t.uploading(upPct));
      }
    };


    const buf = new Uint8Array(CHUNK);

    const flush = async () => {
      const part = buf.slice(0, fill);
      const last = sent + fill - 1;
      const final = last === total - 1;
      const x = await retryAsync(async () => {
        return await new Promise((resolve, reject) => {
          job?.check();
          const xhr = new XMLHttpRequest();
          job?.xhrs.add(xhr);
          xhr.onloadend = () => job?.xhrs.delete(xhr);
          xhr.onabort = () => reject(new Error(CANCELLED));
          xhr.open("PUT", att.upload_url);
          xhr.setRequestHeader("Content-Type", "video/mp4");
          xhr.setRequestHeader("Content-Range", `bytes ${sent}-${last}/${total}`);
          if (xhr.upload) {
            xhr.upload.onprogress = (e) => {
              if (e && e.lengthComputable) {
                updateBlockProgress(e.loaded);
              }
            };
          }
          xhr.onload = () => {
            if (xhr.status >= 500) reject(new Error(`Upload HTTP ${xhr.status}`));
            else resolve(xhr);
          };
          xhr.onerror = () => reject(new Error("Network error"));
          xhr.ontimeout = () => reject(new Error("Request timed out"));
          xhr.send(part);
        });
      }, job);

      if (final ? x.status !== 200 && x.status !== 201 : x.status !== 308) {
        if (x.status === 413) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
        throw new Error(`Block upload HTTP ${x.status}: ${String(x.responseText || "").slice(0, 160)}`);
      }
      const got = x.getResponseHeader("Range");
      if (!final && got && Number(got.split("-")[1]) !== last) {
        throw new Error(`Incomplete block range (${got})`);
      }

      sent += fill;
      fill = 0;
      updateBlockProgress(0);
    };

    const push = async (data) => {
      let o = 0;
      while (o < data.length) {
        const n = Math.min(CHUNK - fill, data.length - o);
        buf.set(data.subarray(o, o + n), fill);
        fill += n;
        o += n;
        if (fill === CHUNK || sent + fill === total) {
          await flush();
        }
      }
      built += data.length;
    };

    updateBlockProgress(0);
    await push(ftyp);
    await push(moov);

    const queue = [];
    let next = 0;
    for (const s of list) {
      job.check();
      while (next < list.length && queue.length < AHEAD) {
        const n = list[next++];
        const p = fetchRange(n.url, n.offset, n.offset + n.size - 1, info.ua, job);
        p.catch(() => {});
        queue.push(p);
      }
      const seg = await queue.shift();
      patchSegment(seg, s.id, built - s.offset);
      await push(seg);
    }



    if (sent !== total) {
      throw new Error(`Incomplete upload (${sent}/${total})`);
    }

    // 3. Post the final message with the uploaded attachment
    const msgRes = await xhrRequest(
      "POST",
      `https://discord.com/api/v9/channels/${channelId}/messages`,
      {
        headers: authHeaders,
        body: JSON.stringify({
          content: extraText || "",
          attachments: [{ id: "0", filename: info.filename, uploaded_filename: att.upload_filename }],
          ...(replyPayload || {}),
        }),
      },
      job
    );
    if (msgRes.status !== 200 && msgRes.status !== 201) {
      throw new Error(`Message HTTP ${msgRes.status}: ${String(msgRes.responseText || "").slice(0, 160)}`);
    }
  }

  function buildReplyPayload(channelId, message, extraArgs) {
    const out = {};
    try {
      const sources = [...(extraArgs || []), message].filter((o) => o && typeof o === "object");
      for (const o of sources) {
        const ref = o.messageReference || o.message_reference;
        if (ref && typeof ref === "object" && !out.message_reference) {
          const mid = ref.message_id ?? ref.messageId;
          if (mid) {
            const ref2 = {
              message_id: String(mid),
              channel_id: String(ref.channel_id ?? ref.channelId ?? channelId),
              fail_if_not_exists: false,
            };
            const gid = ref.guild_id ?? ref.guildId;
            if (gid) ref2.guild_id = String(gid);
            out.message_reference = ref2;
          }
        }
        const am = o.allowedMentions || o.allowed_mentions;
        if (am && typeof am === "object" && !out.allowed_mentions) {
          const am2 = {};
          if (Array.isArray(am.parse)) am2.parse = am.parse;
          if (Array.isArray(am.users)) am2.users = am.users;
          if (Array.isArray(am.roles)) am2.roles = am.roles;
          const ru = am.replied_user ?? am.repliedUser;
          if (typeof ru === "boolean") am2.replied_user = ru;
          if (Object.keys(am2).length) out.allowed_mentions = am2;
        }
      }
    } catch (_) {}
    return out;
  }

  function uploadToDiscord(channelId, files, extraText, TokenStore, labelMB, replyPayload, job) {
    return new Promise((resolve, reject) => {
      const token = TokenStore?.getToken?.();
      if (!token) {
        reject(new Error("Missing Discord auth token"));
        return;
      }

      if (job.cancelled) {
        reject(new Error(CANCELLED));
        return;
      }

      const form = new FormData();
      files.forEach((f, i) => {
        form.append(`files[${i}]`, {
          uri: f.streamUrl,
          type: f.mimeType || "video/mp4",
          name: f.filename,
        });
      });

      const payload = {
        content: extraText || "",
        attachments: files.map((f, i) => ({ id: String(i), filename: f.filename })),
        ...(replyPayload || {}),
      };
      form.append("payload_json", JSON.stringify(payload));

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `https://discord.com/api/v9/channels/${channelId}/messages`);
      xhr.setRequestHeader("Authorization", token);
      job.xhrs.add(xhr);
      xhr.onloadend = () => job.xhrs.delete(xhr);
      xhr.onabort = () => reject(new Error(CANCELLED));

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else if (xhr.status === 413) {
          reject(new Error(`File > ${labelMB} limit (HTTP 413)`));
        } else {
          const snippet = typeof xhr.responseText === "string" ? xhr.responseText.slice(0, 120) : "";
          reject(new Error(`HTTP ${xhr.status}${snippet ? `: ${snippet}` : ""}`));
        }
      };

      try {
        if (xhr.upload) {
          xhr.upload.onprogress = (e) => {
            if (e && e.lengthComputable && e.total > 0) {
              setProgress(t.uploading(Math.min(100, Math.floor((e.loaded * 100) / e.total))));
            }
          };
        }
      } catch (_) {}
      setProgress(t.uploadingDots());

      xhr.timeout = 45000;
      xhr.onerror = () => reject(new Error("Network error during upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out"));
      xhr.send(form);
    });
  }

  function VideoShrinkSettings(props) {
    const api = props?.api;
    const React = valenced.react.React;
    const RN = valenced.react.ReactNative;
    const { ScrollView, View, Text, Switch, StyleSheet } = RN;
    const Design = valenced.discord?.design?.Design || {};
    const TableRowGroup = Design.TableRowGroup;
    const TableSwitchRow = Design.TableSwitchRow;

    const store = api?.jsonStorage || pluginJsonStorage;
    store?.use?.();
    const [, rerender] = React.useReducer((x) => x + 1, 0);

    React.useEffect(() => {
      settingsSubs.add(rerender);
      return () => {
        settingsSubs.delete(rerender);
      };
    }, []);

    const platforms = normalizePlatforms(store?.cache ?? enabledPlatforms);

    const askLabel = "Ask for quality";
    const askDesc = "Before each upload, choose between all the qualities that fit your limit.";
    const videoLabel = "Pixiv animations as video";
    const videoDesc = "Send Pixiv ugoira as an MP4 instead of a GIF. Falls back to GIF if the video would be too big.";
    const updatePlatform = (platformId, val) => {
      const next = normalizePlatforms({ ...platforms, [platformId]: Boolean(val) });
      enabledPlatforms = next;
      try {
        store?.set?.(next);
      } catch (_) {}
      notifySettings();
    };

    const styles = React.useMemo(
      () =>
        StyleSheet.create({
          container: { flex: 1 },
          content: { padding: 16 },
          note: { color: "#B5BAC1", fontSize: 13, marginBottom: 12 },
          groupTitle: {
            color: "#B5BAC1",
            fontSize: 12,
            fontWeight: "700",
            textTransform: "uppercase",
            marginBottom: 8,
          },
          card: {
            backgroundColor: "#2B2D31",
            borderRadius: 12,
            overflow: "hidden",
          },
          row: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(255,255,255,0.06)",
          },
          rowLast: { borderBottomWidth: 0 },
          rowText: { flex: 1, paddingRight: 12 },
          label: { color: "#F2F3F5", fontSize: 15, fontWeight: "600" },
          desc: { color: "#B5BAC1", fontSize: 12, marginTop: 2 },
        }),
      [StyleSheet]
    );

    const noteEl = Design.Text
      ? jsx(Design.Text, {
          variant: "text-sm/normal",
          color: "text-muted",
          style: { marginBottom: 12 },
          children: t.settingsNote(),
        })
      : jsx(Text, { style: styles.note, children: t.settingsNote() });

    if (TableRowGroup && TableSwitchRow) {
      return jsxs(ScrollView, {
        style: styles.container,
        contentContainerStyle: styles.content,
        children: [
          noteEl,
          jsx(TableRowGroup, {
            title: t.settingsTitle(),
            children: PLATFORMS.flatMap((p) => {
              const row = jsx(
                TableSwitchRow,
                {
                  label: p.label,
                  subLabel: p.desc,
                  value: platforms[p.id] !== false,
                  onValueChange: (val) => updatePlatform(p.id, val),
                },
                p.id
              );
              if (p.id !== "pixiv" || platforms.pixiv === false) return [row];
              return [
                row,
                jsx(
                  TableSwitchRow,
                  {
                    label: "\u21B3 " + videoLabel,
                    subLabel: videoDesc,
                    value: platforms.pixivUgoiraVideo === true,
                    onValueChange: (val) => updatePlatform("pixivUgoiraVideo", val),
                  },
                  "pixivUgoiraVideo"
                ),
              ];
            }),
          }),
          jsx(TableRowGroup, {
            title: t.qualityTitle(),
            children: jsx(TableSwitchRow, {
              label: askLabel,
              subLabel: askDesc,
              value: platforms.askQuality === true,
              onValueChange: (val) => updatePlatform("askQuality", val),
            }),
          }),
        ],
      });
    }

    return jsxs(ScrollView, {
      style: styles.container,
      contentContainerStyle: styles.content,
      children: [
        noteEl,
        jsx(Text, { style: styles.groupTitle, children: t.settingsTitle() }),
        jsx(View, {
          style: styles.card,
          children: PLATFORMS.flatMap((p, idx) => {
            const showSub = p.id === "pixiv" && platforms.pixiv !== false;
            const isLast = idx === PLATFORMS.length - 1;
            const main = jsxs(
              View,
              {
                style: isLast && !showSub ? [styles.row, styles.rowLast] : styles.row,
                children: [
                  jsxs(View, {
                    style: styles.rowText,
                    children: [
                      jsx(Text, { style: styles.label, children: p.label }),
                      jsx(Text, { style: styles.desc, children: p.desc }),
                    ],
                  }),
                  jsx(Switch, {
                    value: platforms[p.id] !== false,
                    onValueChange: (val) => updatePlatform(p.id, val),
                    trackColor: { false: "#4E5058", true: "#5865F2" },
                    thumbColor: "#FFFFFF",
                  }),
                ],
              },
              p.id
            );
            if (!showSub) return [main];
            const sub = jsxs(
              View,
              {
                style: [styles.row, isLast ? styles.rowLast : null, { paddingLeft: 30 }],
                children: [
                  jsxs(View, {
                    style: styles.rowText,
                    children: [
                      jsx(Text, { style: styles.label, children: "\u21B3 " + videoLabel }),
                      jsx(Text, { style: styles.desc, children: videoDesc }),
                    ],
                  }),
                  jsx(Switch, {
                    value: platforms.pixivUgoiraVideo === true,
                    onValueChange: (val) => updatePlatform("pixivUgoiraVideo", val),
                    trackColor: { false: "#4E5058", true: "#5865F2" },
                    thumbColor: "#FFFFFF",
                  }),
                ],
              },
              "pixivUgoiraVideo"
            );
            return [main, sub];
          }),
        }),
        jsx(Text, { style: [styles.groupTitle, { marginTop: 20 }], children: t.qualityTitle() }),
        jsx(View, {
          style: styles.card,
          children: jsxs(View, {
            style: [styles.row, styles.rowLast],
            children: [
              jsxs(View, {
                style: styles.rowText,
                children: [
                  jsx(Text, { style: styles.label, children: askLabel }),
                  jsx(Text, { style: styles.desc, children: askDesc }),
                ],
              }),
              jsx(Switch, {
                value: platforms.askQuality === true,
                onValueChange: (val) => updatePlatform("askQuality", val),
                trackColor: { false: "#4E5058", true: "#5865F2" },
                thumbColor: "#FFFFFF",
              }),
            ],
          }),
        }),
      ],
    });
  }

  exports.default = plugin({
    jsonStorage: { load: true, default: DEFAULT_PLATFORMS },
    SettingsComponent: VideoShrinkSettings,
    start({ cleanup, plugin: self, jsonStorage }) {
      pluginJsonStorage = jsonStorage || null;
      const apply = () => {
        if (jsonStorage) {
          enabledPlatforms = normalizePlatforms(jsonStorage.cache);
        }
        notifySettings();
      };
      apply();
      if (jsonStorage) {
        if (typeof jsonStorage.subscribe === "function") {
          cleanup(jsonStorage.subscribe(apply));
        }
        if (typeof jsonStorage.get === "function") {
          try {
            const p = jsonStorage.get();
            if (p && typeof p.then === "function") p.then(apply).catch(() => {});
          } catch (_) {}
        }
        cleanup(() => {
          if (pluginJsonStorage === jsonStorage) pluginJsonStorage = null;
        });
      }      if (self.startedLate) self.requireReload(); // restart needed when enabled
      cleanup(() => { try { self.requireReload(); } catch (e) {} }); // restart needed when disabled
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { View, Text, Pressable, Animated, Easing, StyleSheet, NativeModules } = RN;
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;
      const Design = valenced.discord.design.Design;

      let TokenStore = null;
      let UserStore = null;
      let MessageActions = null;
      let origSendMessage = null;
      const clipCandidates = [];

      function registerClip(mod) {
        if (mod && !clipCandidates.includes(mod)) {
          clipCandidates.push(mod);
        }
      }

      registerClip(RN?.Clipboard);
      registerClip(NativeModules?.Clipboard);
      registerClip(NativeModules?.RNCClipboard);
      registerClip(NativeModules?.RNClipboard);

      const unsubToken = finders.getModules(
        finders.filters.withProps("getToken", "setToken"),
        (m) => (TokenStore = m)
      );
      cleanup(unsubToken);

      const unsubUser = finders.getModules(
        finders.filters.withProps("getUser", "getCurrentUser"),
        (m) => (UserStore = m)
      );
      cleanup(unsubUser);

      const unsubClip1 = finders.getModules(
        finders.filters.withProps("setString"),
        registerClip
      );
      cleanup(unsubClip1);

      const unsubClip2 = finders.getModules(
        finders.filters.withProps("setClipboard"),
        registerClip
      );
      cleanup(unsubClip2);

      async function copyToClipboard(text) {
        const str = String(text || "");
        if (!str) return false;

        for (const mod of clipCandidates) {
          for (const fnName of ["setString", "setClipboard", "copy", "writeText"]) {
            try {
              if (typeof mod?.[fnName] === "function") {
                const ret = mod[fnName](str);
                if (ret && typeof ret.then === "function") await ret;
                return true;
              }
            } catch (_) {}
          }
        }

        try {
          if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(str);
            return true;
          }
        } catch (_) {}

        return false;
      }

      const styles = StyleSheet.create({
        row: {
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 2,
        },
        spinner: {
          width: 14,
          height: 14,
          borderRadius: 999,
          borderWidth: 2,
          borderColor: "rgba(255, 255, 255, 0.25)",
          borderTopColor: "#5865F2",
        },
        label: {
          color: "#F2F3F5",
          fontSize: 13,
          fontWeight: "600",
          marginLeft: 8,
        },
        cancel: {
          color: "#FA777C",
          fontSize: 13,
          fontWeight: "700",
          marginLeft: 12,
        },
      });

      function SendingBadge({ job }) {
        const spin = React.useRef(new Animated.Value(0)).current;
        const [label, setLabel] = React.useState(progressText);

        React.useEffect(() => {
          progressSubs.add(setLabel);
          setLabel(progressText);
          return () => {
            progressSubs.delete(setLabel);
          };
        }, []);

        React.useEffect(() => {
          const anim = Animated.loop(
            Animated.timing(spin, {
              toValue: 1,
              duration: 750,
              easing: Easing.linear,
              useNativeDriver: true,
            })
          );
          anim.start();
          return () => anim.stop();
        }, [spin]);

        const rotate = spin.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", "360deg"],
        });

        return jsxs(View, {
          style: styles.row,
          children: [
            jsx(Animated.View, {
              style: [styles.spinner, { transform: [{ rotate }] }],
            }),
            jsx(Text, {
              style: styles.label,
              children: label,
            }),
            jsx(Pressable, {
              // onPressIn : annule des le toucher, avant que le geste ne puisse "traverser" le toast
              onPressIn: () => job.cancel(),
              onPress: () => job.cancel(),
              hitSlop: { top: 14, bottom: 14, left: 14, right: 14 },
              pointerEvents: "auto",
              onStartShouldSetResponder: () => true,
              style: { paddingHorizontal: 6, paddingVertical: 4, marginLeft: 6 },
              children: jsx(Text, { style: styles.cancel, children: t.cancel() }),
            }),
          ],
        });
      }

      // --- Annuler dans le toast : le calque qui contient les toasts est en pointerEvents "none",
      // donc le toucher traversait vers l'ecran derriere. On le passe en "box-none" : le calque reste
      // transparent aux touches, mais le toast (ses enfants) les recoit.
      {
        const compName = (x) => x && (x.displayName || x.name || x.type?.displayName || x.type?.name || x.render?.displayName || x.render?.name);
        const isToastLayer = (props) => {
          if (!props || props.pointerEvents !== "none") return false;
          if (!("accessibilityElementsHidden" in props) || !("importantForAccessibility" in props)) return false;
          let st = null;
          try { st = StyleSheet.flatten(props.style); } catch (_) {}
          return Boolean(st) && st.position === "absolute" && st.left === 0 && st.right === 0 && st.top === 0 && st.bottom === 0 &&
            st.paddingHorizontal === 8 && typeof st.paddingTop === "number";
        };
        const hookToastLayer = (args, orig) => {
          try {
            if (compName(args[0]) === "View" && isToastLayer(args[1])) {
              args = [args[0], { ...args[1], pointerEvents: "box-none" }, args[2]];
            }
          } catch (_) {}
          return Reflect.apply(orig, jsxRuntime, args);
        };
        try {
          cleanup(patcher.instead(jsxRuntime, "jsx", hookToastLayer));
          cleanup(patcher.instead(jsxRuntime, "jsxs", hookToastLayer));
        } catch (_) {}
      }

      const ToastActionCreators = valenced.discord?.actions?.ToastActionCreators;
      const icon = valenced.utils?.discord?.lookupGeneratedIconComponent?.("DownloadIcon");

      function showSendingToast(job) {
        try {
          ToastActionCreators?.open?.("video-shrink-sending", {
            text: jsx(SendingBadge, { job }),
            variant: "default",
            duration: 120000,
          });
        } catch (_) {}
      }

      function hideSendingToast() {
        try {
          ToastActionCreators?.close?.();
        } catch (_) {}
      }

      function showDoneToast(text, variant = "success") {
        try {
          ToastActionCreators?.open?.("video-shrink-done", {
            text,
            icon,
            variant,
            duration: 2000,
          });
        } catch (_) {}
      }

      async function sendNormally(channelId, originalMessage, extraArgs = []) {
        try {
          if (origSendMessage) {
            await Reflect.apply(origSendMessage, MessageActions, [channelId, originalMessage, ...extraArgs]);
            return true;
          }
          if (MessageActions?.sendMessage) {
            await MessageActions.sendMessage(
              channelId,
              { ...originalMessage, __videoShrinkBypass: true },
              ...extraArgs
            );
            return true;
          }
        } catch (err) {
          const copied = await copyToClipboard(`[Video Shrink] send link failed: ${err?.message || String(err)}`);
          showDoneToast(copied ? t.sendFailedCopied() : t.sendFailed(), "critical");
          return false;
        }
        return false;
      }

      async function sendResolvedMedia(channelId, mediaOrList, remainingText, originalMessage, extraArgs, profile, job) {
        const replyPayload = buildReplyPayload(channelId, originalMessage, extraArgs);
        if (mediaOrList?.youtubeStream) {
          await streamYouTubeToDiscord(
            channelId,
            mediaOrList,
            remainingText || "",
            TokenStore,
            profile.labelMB,
            replyPayload,
            job
          );
          return {};
        }

        if (mediaOrList?.pixivUpload) {
          return await uploadPixivToDiscord(
            channelId,
            mediaOrList,
            remainingText || "",
            TokenStore,
            profile.labelMB,
            replyPayload,
            job
          );
        }

        const files = Array.isArray(mediaOrList) ? mediaOrList : [mediaOrList];
        await uploadToDiscord(
          channelId,
          files,
          remainingText || "",
          TokenStore,
          profile.labelMB,
          replyPayload,
          job
        );
        return { skipped: mediaOrList?.skipped, truncated: mediaOrList?.truncated };
      }

      async function processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs = [], preselectedMedia = null) {
        const jobKey = `${channelId}:${videoUrl}`;
        if (activeJobs.has(jobKey)) return;
        const job = createJob();
        activeJobs.set(jobKey, job);

        const profile = getUploadProfile(UserStore, channelId);
        const errorsLog = [];
        setProgress(t.preparing());
        showSendingToast(job);

        try {
          let result = preselectedMedia;
          if (!result) {
            result = await Promise.race([resolveBestMedia(videoUrl, profile, errorsLog, job), job.whenCancelled]);
          }
          job.check();

          if (!result) {
            if (errorsLog.some((e) => /size limit/i.test(e))) {
              hideSendingToast();
              promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, null);
              return;
            }
            const detail = errorsLog.length
              ? errorsLog.join(" | ")
              : `No media found for ${videoUrl}`;
            const copied = await copyToClipboard(`[Video Shrink] ${detail}`);
            hideSendingToast();
            if (originalMessage) {
              sendNormally(channelId, originalMessage, extraArgs);
            }
            showDoneToast(copied ? t.sentLinkCopied() : t.sentLink(), "default");
            return;
          }

          // Too large at max quality, but lower qualities fit within the limit
          if (result.tooLarge) {
            hideSendingToast();
            promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, result);
            return;
          }

          const notesInfo = await sendResolvedMedia(
            channelId,
            result,
            remainingText,
            originalMessage,
            extraArgs,
            profile,
            job
          );

          hideSendingToast();
          const notes = [];
          if (notesInfo.skipped) notes.push(t.tooLarge(notesInfo.skipped));
          if (notesInfo.truncated) notes.push(t.firstOnly(MAX_FILES));
          showDoneToast(notes.length ? t.sentWithNotes(notes.join(", ")) : t.sent(), "success");
        } catch (err) {
          const msg = err?.message || String(err);
          if (job.cancelled) {
            hideSendingToast();
            showDoneToast(t.cancelled(), "default");
            return;
          }
          if (/HTTP 413/i.test(msg)) {
            hideSendingToast();
            promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, null);
            return;
          }
          const extra = errorsLog.length ? ` (${errorsLog.join(" | ")})` : "";
          const copied = await copyToClipboard(`[Video Shrink] ${msg}${extra}`);
          hideSendingToast();
          if (originalMessage) {
            sendNormally(channelId, originalMessage, extraArgs);
          }
          showDoneToast(copied ? t.sentLinkCopied() : t.sentLink(), "critical");
          self.reportError?.(err);
        } finally {
          activeJobs.delete(jobKey);
        }
      }

      function promptRunning(channelId, originalMessage, job, extraArgs) {
        const { AlertModal, AlertActionButton, Text: DText } = Design;
        const actions = valenced.discord?.actions?.AlertActionCreators;
        const key = "video-shrink-running";
        if (!AlertModal || !AlertActionButton || !actions?.openAlert) {
          sendNormally(channelId, originalMessage, extraArgs);
          return;
        }
        const button = (text, variant, run) =>
          jsx(
            AlertActionButton,
            {
              text,
              variant,
              onPress: () => {
                try {
                  (actions.dismissAlert || actions.closeAlert)?.call(actions, key);
                } catch (_) {}
                run?.();
              },
            },
            text
          );
        actions.openAlert(
          key,
          jsx(AlertModal, {
            title: t.runningTitle(),
            extraContent: jsx(DText, {
              variant: "text-sm/normal",
              children: t.runningBody(),
            }),
            actions: jsx(Fragment, {
              children: [
                button(t.cancelUpload(), "primary", () => job.cancel()),
                button(t.sendLink(), "secondary", () => sendNormally(channelId, originalMessage, extraArgs)),
                button(t.keepUploading(), "secondary"),
              ],
            }),
          })
        );
      }

      function promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, qualityInfo) {
        const AlertModal = Design.AlertModal;
        const AlertActionButton = Design.AlertActionButton;
        const DText = Design.Text;
        const AlertActionCreators = valenced.discord?.actions?.AlertActionCreators;
        const closeTooLarge = () => {
          try {
            const fn = AlertActionCreators?.dismissAlert || AlertActionCreators?.closeAlert;
            fn?.call(AlertActionCreators, "video-shrink-toolarge");
          } catch (_) {}
        };

        const alternatives = Array.isArray(qualityInfo?.alternatives) ? qualityInfo.alternatives : [];

        if (!AlertModal || !AlertActionButton || !AlertActionCreators?.openAlert) {
          if (alternatives.length > 0) {
            processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, alternatives[0].media);
          } else {
            sendNormally(channelId, originalMessage, extraArgs);
            showDoneToast(t.tooLargeSentLink(), "default");
          }
          return;
        }

        const sizeNote =
          qualityInfo?.bestLabel && qualityInfo?.bestSizeBytes
            ? ` (${qualityInfo.bestLabel}: ~${formatMB(qualityInfo.bestSizeBytes)})`
            : "";

        const choosing = Boolean(qualityInfo?.choose) && alternatives.length > 0;
        const description =
          choosing
            ? t.chooseQualityBody(profile.labelMB, profile.tierName)
            : alternatives.length > 0
            ? t.bestTooLargeBody(sizeNote, profile.labelMB, profile.tierName)
            : t.mediaTooLargeBody(sizeNote, profile.labelMB, profile.tierName);

        const actionButtons = [
          ...alternatives.map((alt, idx) =>
            jsx(
              AlertActionButton,
              {
                text: t.uploadAlt(alt.label),
                variant: idx === 0 ? "primary" : "secondary",
                onPress: () => {
                  closeTooLarge();
                  processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, alt.media);
                },
              },
              `too-large-alt-${idx}`
            )
          ),
          jsx(
            AlertActionButton,
            {
              text: t.sendLink(),
              variant: alternatives.length > 0 ? "secondary" : "primary",
              onPress: () => {
                closeTooLarge();
                sendNormally(channelId, originalMessage, extraArgs);
              },
            },
            "too-large-send-link"
          ),
          jsx(
            AlertActionButton,
            {
              text: t.cancel(),
              variant: "secondary",
              onPress: closeTooLarge,
            },
            "too-large-cancel"
          ),
        ];

        AlertActionCreators.openAlert(
          "video-shrink-toolarge",
          jsx(AlertModal, {
            title: choosing ? t.chooseQualityTitle() : alternatives.length > 0 ? t.bestTooLargeTitle() : t.mediaTooLargeTitle(),
            extraContent: jsx(DText, {
              variant: "text-sm/normal",
              children: description,
            }),
            actions: jsx(Fragment, {
              children: actionButtons,
            }),
          })
        );
      }

      function promptUploadChoice(channelId, originalMessage, videoUrl, remainingText, extraArgs = []) {
        const AlertModal = Design.AlertModal;
        const AlertActionButton = Design.AlertActionButton;
        const Text = Design.Text;
        const AlertActionCreators = valenced.discord?.actions?.AlertActionCreators;
        const closePrompt = () => {
          try {
            const fn = AlertActionCreators?.dismissAlert || AlertActionCreators?.closeAlert;
            fn?.call(AlertActionCreators, "video-shrink-prompt");
          } catch (_) {}
        };

        if (!AlertModal || !AlertActionButton || !AlertActionCreators?.openAlert) {
          processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs);
          return;
        }

        AlertActionCreators.openAlert(
          "video-shrink-prompt",
          jsx(AlertModal, {
            title: t.detectTitle(),
            extraContent: jsx(Text, {
              variant: "text-sm/normal",
              children: t.detectBody(),
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: t.uploadMedia(),
                    variant: "primary",
                    onPress: () => {
                      closePrompt();
                      processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs);
                    },
                  },
                  "upload-video"
                ),
                jsx(
                  AlertActionButton,
                  {
                    text: t.sendLinkNormally(),
                    variant: "secondary",
                    onPress: () => {
                      closePrompt();
                      sendNormally(channelId, originalMessage, extraArgs);
                    },
                  },
                  "send-normal"
                ),
              ],
            }),
          })
        );
      }

      cleanup(() => {
        for (const job of activeJobs.values()) job.cancel();
      });

      const unsubMessages = finders.getModules(
        finders.filters.withProps("sendMessage", "editMessage"),
        (mod) => {
          MessageActions = mod;
          const unpatch = patcher.instead(mod, "sendMessage", function (args, orig) {
            origSendMessage = orig;
            const channelId = args && args[0];
            const message = args && args[1];
            const content = message?.content;

            if (typeof content === "string" && !message?.__videoShrinkBypass) {
              const videoUrl = findEnabledVideoUrl(content);
              if (videoUrl) {
                const remainingText = content.replace(videoUrl, "").trim();
                const running = activeJobs.get(`${channelId}:${videoUrl}`);
                if (running) promptRunning(channelId, message, running, args.slice(2));
                else promptUploadChoice(channelId, message, videoUrl, remainingText, args.slice(2));
                return Promise.resolve();
              }
            }

            return Reflect.apply(orig, this, args);
          });
          cleanup(unpatch);
        }
      );
      cleanup(unsubMessages);
    },
  });

  return exports;
})({}, valenced.react.ReactJSXRuntime);