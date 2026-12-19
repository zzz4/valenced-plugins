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
  const PIXIV_MIRRORS = ["i.pximg.net", "i.pixiv.re", "i.pixiv.cat", "i.pixiv.nl"];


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
    const job = { cancelled: false, done: false, startedAt: Date.now(), xhrs: new Set() };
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
      spoiler: "Spoiler",

    },
    fr: {
      preparing: "Pr\u00e9paration...", readingIndex: "Lecture de l'index...", preparingUpload: "Pr\u00e9paration de l'envoi...",
      downloading: (p) => `T\u00e9l\u00e9chargement ${p}%`, uploading: (p) => `Envoi ${p}%`, uploadingDots: "Envoi...",
      cancel: "Annuler", cancelled: "Annul\u00e9", sent: "Envoy\u00e9", sentWithNotes: (n) => `Envoy\u00e9 (${n})`,
      sentLink: "Lien envoy\u00e9", sentLinkCopied: "Lien envoy\u00e9 (erreur copi\u00e9e)",
      sendFailed: "\u00c9chec de l'envoi", sendFailedCopied: "\u00c9chec de l'envoi (erreur copi\u00e9e)",
      tooLarge: (n) => `${n} trop lourd(s)`, firstOnly: (n) => `${n} premiers seulement`,
      tooLargeSentLink: "Trop lourd - lien envoy\u00e9",
      runningTitle: "Envoi d\u00e9j\u00e0 en cours", runningBody: "Ce lien est d\u00e9j\u00e0 en cours d'envoi dans ce salon.",
      cancelUpload: "Annuler l'envoi", sendLink: "Envoyer le lien", keepUploading: "Continuer",
      chooseQualityTitle: "Choisir la qualit\u00e9", chooseQualityBody: (l, tier) => `Choisissez une qualit\u00e9 qui tient dans votre limite (${l}, ${tier}) :`,
      bestTooLargeTitle: "Meilleure qualit\u00e9 trop lourde", mediaTooLargeTitle: "M\u00e9dia trop lourd",
      bestTooLargeBody: (s, l, tier) => `La meilleure qualit\u00e9${s} d\u00e9passe votre limite d'envoi (${l}, ${tier}). Choisissez une qualit\u00e9 inf\u00e9rieure ou envoyez le lien :`,
      mediaTooLargeBody: (s, l, tier) => `Ce m\u00e9dia${s} d\u00e9passe votre limite d'envoi (${l}, ${tier}) et ne peut pas \u00eatre envoy\u00e9 en fichier. Envoyer le lien ?`,
      uploadAlt: (lbl) => `Envoyer ${lbl}`,
      detectTitle: "Lien m\u00e9dia d\u00e9tect\u00e9", detectBody: "Envoyer cette vid\u00e9o/photo directement en fichier, ou envoyer le lien normalement ?",
      uploadMedia: "Envoyer le m\u00e9dia", sendLinkNormally: "Envoyer le lien",
      settingsTitle: "Plateformes prises en charge", qualityTitle: "Qualit\u00e9 d'envoi", settingsNote: "D\u00e9sactive une plateforme pour envoyer ses liens normalement sans afficher le popup.",
      spoiler: "Spoiler",

    },
    es: {
      preparing: "Preparando...", readingIndex: "Leyendo \u00edndice...", preparingUpload: "Preparando subida...",
      downloading: (p) => `Descargando ${p}%`, uploading: (p) => `Subiendo ${p}%`, uploadingDots: "Subiendo...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Enlace enviado", sentLinkCopied: "Enlace enviado (error copiado)",
      sendFailed: "Error al enviar", sendFailedCopied: "Error al enviar (error copiado)",
      tooLarge: (n) => `${n} demasiado grande(s)`, firstOnly: (n) => `solo los primeros ${n}`,
      tooLargeSentLink: "Demasiado grande - enlace enviado",
      runningTitle: "Ya se est\u00e1 subiendo", runningBody: "Este enlace todav\u00eda se est\u00e1 subiendo en este canal.",
      cancelUpload: "Cancelar subida", sendLink: "Enviar enlace", keepUploading: "Seguir subiendo",
      bestTooLargeTitle: "La mejor calidad pesa demasiado", mediaTooLargeTitle: "Archivo demasiado grande",
      bestTooLargeBody: (s, l, tier) => `La mejor calidad${s} supera tu l\u00edmite (${l}, ${tier}). Elige una calidad inferior o env\u00eda el enlace:`,
      mediaTooLargeBody: (s, l, tier) => `Este archivo${s} supera tu l\u00edmite (${l}, ${tier}). \u00bfEnviar el enlace?`,
      uploadAlt: (lbl) => `Subir ${lbl}`,
      detectTitle: "Enlace multimedia detectado", detectBody: "\u00bfSubir este video/foto directamente como archivo o enviar el enlace?",
      uploadMedia: "Subir archivo", sendLinkNormally: "Enviar enlace",
    },
    de: {
      preparing: "Vorbereitung...", readingIndex: "Index wird gelesen...", preparingUpload: "Upload wird vorbereitet...",
      downloading: (p) => `Herunterladen ${p}%`, uploading: (p) => `Hochladen ${p}%`, uploadingDots: "Hochladen...",
      cancel: "Abbrechen", cancelled: "Abgebrochen", sent: "Gesendet", sentWithNotes: (n) => `Gesendet (${n})`,
      sentLink: "Link gesendet", sentLinkCopied: "Link gesendet (Fehler kopiert)",
      sendFailed: "Senden fehlgeschlagen", sendFailedCopied: "Senden fehlgeschlagen (Fehler kopiert)",
      tooLarge: (n) => `${n} zu gro\u00df`, firstOnly: (n) => `nur die ersten ${n}`,
      tooLargeSentLink: "Zu gro\u00df - Link gesendet",
      runningTitle: "Upload l\u00e4uft bereits", runningBody: "Dieser Link wird in diesem Kanal bereits hochgeladen.",
      cancelUpload: "Upload abbrechen", sendLink: "Link senden", keepUploading: "Weiter hochladen",
      bestTooLargeTitle: "Beste Qualit\u00e4t zu gro\u00df", mediaTooLargeTitle: "Datei zu gro\u00df",
      bestTooLargeBody: (s, l, tier) => `Beste Qualit\u00e4t${s} \u00fcberschreitet dein Limit (${l}, ${tier}). W\u00e4hle eine niedrigere Qualit\u00e4t oder sende den Link:`,
      mediaTooLargeBody: (s, l, tier) => `Diese Datei${s} ist gr\u00f6\u00dfer als dein Limit (${l}, ${tier}). Link stattdessen senden?`,
      uploadAlt: (lbl) => `${lbl} hochladen`,
      detectTitle: "Medienlink erkannt", detectBody: "Dieses Video/Foto direkt als Datei hochladen oder den Link normal senden?",
      uploadMedia: "Datei hochladen", sendLinkNormally: "Link normal senden",
    },
    pt: {
      preparing: "Preparando...", readingIndex: "Lendo \u00edndice...", preparingUpload: "Preparando envio...",
      downloading: (p) => `Baixando ${p}%`, uploading: (p) => `Enviando ${p}%`, uploadingDots: "Enviando...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Link enviado", sentLinkCopied: "Link enviado (erro copiado)",
      sendFailed: "Falha ao enviar", sendFailedCopied: "Falha ao enviar (erro copiado)",
      tooLarge: (n) => `${n} muito grande(s)`, firstOnly: (n) => `apenas os ${n} primeiros`,
      tooLargeSentLink: "Muito grande - link enviado",
      runningTitle: "J\u00e1 est\u00e1 enviando", runningBody: "Este link ainda est\u00e1 sendo enviado neste canal.",
      cancelUpload: "Cancelar envio", sendLink: "Enviar link", keepUploading: "Continuar enviando",
      bestTooLargeTitle: "Melhor qualidade muito grande", mediaTooLargeTitle: "M\u00eddia muito grande",
      bestTooLargeBody: (s, l, tier) => `A melhor qualidade${s} excede seu limite (${l}, ${tier}). Escolha uma qualidade menor ou envie o link:`,
      mediaTooLargeBody: (s, l, tier) => `Esta m\u00eddia${s} \u00e9 maior que seu limite (${l}, ${tier}). Enviar o link?`,
      uploadAlt: (lbl) => `Enviar ${lbl}`,
      detectTitle: "Link de m\u00eddia detectado", detectBody: "Enviar este v\u00eddeo/foto diretamente como arquivo ou enviar o link normalmente?",
      uploadMedia: "Enviar m\u00eddia", sendLinkNormally: "Enviar link",
    },
    it: {
      preparing: "Preparazione...", readingIndex: "Lettura indice...", preparingUpload: "Preparazione caricamento...",
      downloading: (p) => `Download ${p}%`, uploading: (p) => `Caricamento ${p}%`, uploadingDots: "Caricamento...",
      cancel: "Annulla", cancelled: "Annullato", sent: "Inviato", sentWithNotes: (n) => `Inviato (${n})`,
      sentLink: "Link inviato", sentLinkCopied: "Link inviato (errore copiato)",
      sendFailed: "Invio fallito", sendFailedCopied: "Invio fallito (errore copiato)",
      tooLarge: (n) => `${n} troppo grande/i`, firstOnly: (n) => `solo i primi ${n}`,
      tooLargeSentLink: "Troppo grande - link inviato",
      runningTitle: "Caricamento gi\u00e0 in corso", runningBody: "Questo link \u00e8 gi\u00e0 in fase di caricamento in questo canale.",
      cancelUpload: "Annulla caricamento", sendLink: "Invia link", keepUploading: "Continua",
      bestTooLargeTitle: "Qualit\u00e0 migliore troppo grande", mediaTooLargeTitle: "File troppo grande",
      bestTooLargeBody: (s, l, tier) => `La qualit\u00e0 migliore${s} supera il limite (${l}, ${tier}). Scegli una qualit\u00e0 inferiore o invia il link:`,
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
      runningTitle: "Al bezig met uploaden", runningBody: "Deze link wordt nog ge\u00fcpload in dit kanaal.",
      cancelUpload: "Upload annuleren", sendLink: "Link verzenden", keepUploading: "Doorgaan",
      bestTooLargeTitle: "Beste kwaliteit te groot", mediaTooLargeTitle: "Media te groot",
      bestTooLargeBody: (s, l, tier) => `Beste kwaliteit${s} overschrijdt je limiet (${l}, ${tier}). Kies een lagere kwaliteit of stuur de link:`,
      mediaTooLargeBody: (s, l, tier) => `Dit bestand${s} is groter dan je limiet (${l}, ${tier}). Toch de link sturen?`,
      uploadAlt: (lbl) => `Upload ${lbl}`,
      detectTitle: "Medialink gedetecteerd", detectBody: "Deze video/foto direct als bestand uploaden of de link normaal verzenden?",
      uploadMedia: "Media uploaden", sendLinkNormally: "Link verzenden",
    },
    pl: {
      preparing: "Przygotowywanie...", readingIndex: "Odczytywanie indeksu...", preparingUpload: "Przygotowywanie wysy\u0142ania...",
      downloading: (p) => `Pobieranie ${p}%`, uploading: (p) => `Wysy\u0142anie ${p}%`, uploadingDots: "Wysy\u0142anie...",
      cancel: "Anuluj", cancelled: "Anulowano", sent: "Wys\u0142ano", sentWithNotes: (n) => `Wys\u0142ano (${n})`,
      sentLink: "Wys\u0142ano link", sentLinkCopied: "Wys\u0142ano link (b\u0142\u0105d skopiowany)",
      sendFailed: "B\u0142\u0105d wysy\u0142ania", sendFailedCopied: "B\u0142\u0105d wysy\u0142ania (b\u0142\u0105d skopiowany)",
      tooLarge: (n) => `${n} za du\u017cy`, firstOnly: (n) => `tylko pierwsze ${n}`,
      tooLargeSentLink: "Za du\u017cy - wys\u0142ano link",
      runningTitle: "Ju\u017c trwa wysy\u0142anie", runningBody: "Ten link jest nadal wysy\u0142any na tym kanale.",
      cancelUpload: "Anuluj wysy\u0142anie", sendLink: "Wy\u015blij link", keepUploading: "Kontynuuj",
      bestTooLargeTitle: "Najlepsza jako\u015b\u0107 jest za du\u017ca", mediaTooLargeTitle: "Plik za du\u017cy",
      bestTooLargeBody: (s, l, tier) => `Najlepsza jako\u015b\u0107${s} przekracza limit (${l}, ${tier}). Wybierz ni\u017csz\u0105 jako\u015b\u0107 lub wy\u015blij link:`,
      mediaTooLargeBody: (s, l, tier) => `Ten plik${s} przekracza limit (${l}, ${tier}). Wys\u0142a\u0107 link?`,
      uploadAlt: (lbl) => `Wy\u015blij ${lbl}`,
      detectTitle: "Wykryto link do medi\u00f3w", detectBody: "Wys\u0142a\u0107 to wideo/zdj\u0119cie jako plik czy wys\u0142a\u0107 sam link?",
      uploadMedia: "Wy\u015blij plik", sendLinkNormally: "Wy\u015blij link",
    },
    tr: {
      preparing: "Haz\u0131rlan\u0131yor...", readingIndex: "Dizin okunuyor...", preparingUpload: "Y\u00fckleme haz\u0131rlan\u0131yor...",
      downloading: (p) => `\u0130ndiriliyor ${p}%`, uploading: (p) => `Y\u00fckleniyor ${p}%`, uploadingDots: "Y\u00fckleniyor...",
      cancel: "\u0130ptal", cancelled: "\u0130ptal edildi", sent: "G\u00f6nderildi", sentWithNotes: (n) => `G\u00f6nderildi (${n})`,
      sentLink: "Ba\u011flant\u0131 g\u00f6nderildi", sentLinkCopied: "Ba\u011flant\u0131 g\u00f6nderildi (hata kopyaland\u0131)",
      sendFailed: "G\u00f6nderilemedi", sendFailedCopied: "G\u00f6nderilemedi (hata kopyaland\u0131)",
      tooLarge: (n) => `${n} \u00e7ok b\u00fcy\u00fck`, firstOnly: (n) => `yaln\u0131zca ilk ${n}`,
      tooLargeSentLink: "\u00c7ok b\u00fcy\u00fck - ba\u011flant\u0131 g\u00f6nderildi",
      runningTitle: "Zaten y\u00fckleniyor", runningBody: "Bu ba\u011flant\u0131 bu kanalda zaten y\u00fckleniyor.",
      cancelUpload: "Y\u00fcklemeyi iptal et", sendLink: "Ba\u011flant\u0131y\u0131 g\u00f6nder", keepUploading: "Devam et",
      bestTooLargeTitle: "En iyi kalite \u00e7ok b\u00fcy\u00fck", mediaTooLargeTitle: "Medya \u00e7ok b\u00fcy\u00fck",
      bestTooLargeBody: (s, l, tier) => `En iyi kalite${s} y\u00fckleme limitinizi (${l}, ${tier}) a\u015f\u0131yor. Daha d\u00fc\u015f\u00fck kalite se\u00e7in veya ba\u011flant\u0131y\u0131 g\u00f6nderin:`,
      mediaTooLargeBody: (s, l, tier) => `Bu dosya${s} y\u00fckleme limitinizden (${l}, ${tier}) b\u00fcy\u00fck. Ba\u011flant\u0131y\u0131 g\u00f6nder?`,
      uploadAlt: (lbl) => `${lbl} y\u00fckle`,
      detectTitle: "Medya ba\u011flant\u0131s\u0131 alg\u0131land\u0131", detectBody: "Bu video/foto\u011fraf\u0131 dosya olarak m\u0131 yoksa normal ba\u011flant\u0131 olarak m\u0131 g\u00f6ndermek istersiniz?",
      uploadMedia: "Medya y\u00fckle", sendLinkNormally: "Ba\u011flant\u0131y\u0131 g\u00f6nder",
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
    spoiler: () => getDict().spoiler || I18N.en.spoiler,
  };
  function withSpoilerPrefix(filename, spoiler) {
    if (!spoiler || !filename) return filename;
    return String(filename).startsWith("SPOILER_") ? filename : `SPOILER_${filename}`;
  }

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

  async function probeStreamSize(streamUrl, qualityLabel, baseName, isImageHint) { if (isImageHint === undefined) isImageHint = false;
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

  async function checkMediaStream(streamUrl, qualityLabel, baseName, maxBytes, isImageHint) { if (isImageHint === undefined) isImageHint = false;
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
  let lastPixivMirror = "";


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
    const order = lastPixivMirror && PIXIV_MIRRORS.includes(lastPixivMirror)
      ? [lastPixivMirror, ...PIXIV_MIRRORS.filter((h) => h !== lastPixivMirror)]
      : PIXIV_MIRRORS;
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

  const _safeJson = (v) => {
    if (typeof v === "object" && v !== null) return v;
    try { return JSON.parse(String(v || "")); } catch (_) { return null; }
  };

  function getRestApi() {
    const isRest = (o) =>
      o &&
      typeof o.post === "function" &&
      typeof o.get === "function" &&
      (typeof o.put === "function" ||
        typeof o.patch === "function" ||
        typeof o.del === "function" ||
        typeof o.getAPIBaseURL === "function");
    const check = (m) => {
      if (isRest(m)) return m;
      if (isRest(m?.default)) return m.default;
      if (isRest(m?.HTTPUtils)) return m.HTTPUtils;
      if (isRest(m?.HTTP)) return m.HTTP;
      if (isRest(m?.RestAPI)) return m.RestAPI;
      return null;
    };
    for (const root of [valenced.discord?.modules, valenced.discord?.utils, valenced.discord?.common]) {
      if (!root || typeof root !== "object") continue;
      for (const k of Object.keys(root)) {
        try {
          const hit = check(root[k]);
          if (hit) return hit;
        } catch (_) {}
      }
    }
    const finders = valenced.modules?.finders;
    if (finders) {
      for (const props of [
        ["getAPIBaseURL", "post"],
        ["get", "post", "put", "patch", "del"],
        ["HTTPUtils"],
        ["RestAPI"],
      ]) {
        try {
          const hit = check(finders.byProps?.(...props));
          if (hit) return hit;
          const many = finders.findByPropsAll?.(...props);
          if (Array.isArray(many)) {
            for (const m of many) {
              const h2 = check(m);
              if (h2) return h2;
            }
          }
        } catch (_) {}
      }
    }
    return null;
  }

  async function discordJsonPost(path, body, TokenStore, job) {
    const token = TokenStore?.getToken?.();
    if (token) {
      const x = await xhrRequest(
        "POST",
        `https://discord.com/api/v9${path}`,
        {
          headers: { Authorization: token, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        job
      );
      if (x.status !== 401) {
        return { status: x.status, data: _safeJson(x.responseText), raw: String(x.responseText || "") };
      }
      const restFallback = getRestApi();
      if (!restFallback) {
        return { status: x.status, data: _safeJson(x.responseText), raw: String(x.responseText || "") };
      }
    }
    const rest = getRestApi();
    if (!rest) throw new Error("Missing Discord auth token");
    job?.check();
    try {
      const r = await rest.post({ url: path, body });
      const data = typeof r?.body === "object" && r.body !== null ? r.body : _safeJson(r?.body ?? r?.text);
      const raw = String(r?.text || (r?.body ? JSON.stringify(r.body) : ""));
      return { status: Number(r?.status ?? (r?.ok ? 200 : 500)), data, raw };
    } catch (e) {
      const data = typeof e?.body === "object" && e.body !== null ? e.body : _safeJson(e?.body ?? e?.text);
      const raw = String(e?.text || (e?.body ? JSON.stringify(e.body) : "") || e?.message || "");
      return { status: Number(e?.status ?? e?.body?.status ?? 500), data, raw };
    }
  }

  const PX_DL_CONN = 8;
  const PX_DL_PROBE = 1 * MB;
  const PX_DL_SEG_MIN = 1 * MB;
  const PX_DL_SEG_MAX = 4 * MB;
  const PX_DL_STAGGER = 1200;
  const PX_DL_IDLE = 12000;

  const _pxLimiter = (n) => {
    let active = 0;
    const q = [];
    const pump = () => {
      while (active < n && q.length) {
        const item = q.shift();
        active++;
        let p;
        try { p = Promise.resolve(item.fn()); } catch (e) { p = Promise.reject(e); }
        p.then(
          (v) => { active--; item.res(v); pump(); },
          (e) => { active--; item.rej(e); pump(); }
        );
      }
    };
    return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); pump(); });
  };
  const pxSlot = _pxLimiter(PX_DL_CONN);

  const pxCheckCt = (ct, expectZip) =>
    expectZip ? (!ct.includes("zip") && !ct.includes("octet-stream")) : !ct.startsWith("image/");

  const pxHeaders = (cand, ua) => {
    const h = { "User-Agent": ua || PIXIV_UA };
    if (cand.referer) h.Referer = PIXIV_REFERER;
    return h;
  };

  function pxGetBin(url, opts, job) {
    const headers = opts?.headers || {};
    const idle = opts?.idle || PX_DL_IDLE;
    const onHead = opts?.onHead;
    if (job?.cancelled) {
      return { promise: Promise.resolve({ aborted: true }), abort: () => {} };
    }
    const x = new XMLHttpRequest();
    job?.xhrs?.add(x);
    let done = false, tid = 0, headed = false, resolveP;
    const promise = new Promise((resolve) => { resolveP = resolve; });
    const end = (v) => {
      if (done) return;
      done = true;
      clearTimeout(tid);
      job?.xhrs?.delete(x);
      resolveP(v);
    };
    const arm = () => {
      clearTimeout(tid);
      tid = setTimeout(() => { try { x.abort(); } catch (_) {} end({ error: "Timeout" }); }, idle);
    };
    const abort = () => { try { x.abort(); } catch (_) {} end({ aborted: true }); };
    x.open("GET", url);
    x.responseType = "arraybuffer";
    for (const k of Object.keys(headers)) { try { x.setRequestHeader(k, headers[k]); } catch (_) {} }
    x.onreadystatechange = () => {
      if (done) return;
      arm();
      if (x.readyState >= 2 && x.status > 0 && !headed) {
        headed = true;
        let keep = true;
        try { keep = onHead ? onHead(x) !== false : true; } catch (_) {}
        if (!keep) abort();
      }
    };
    x.onprogress = () => { if (!done) arm(); };
    x.onload = () => end({ x });
    x.onerror = () => end({ error: "Network error" });
    x.ontimeout = () => end({ error: "Timeout" });
    x.onabort = () => end({ aborted: true });
    arm();
    try { x.send(null); } catch (e) { end({ error: (e && e.message) || "send failed" }); }
    return { promise, abort };
  }

  function pxStartProbe(cand, limit, expectZip, ua, job) {
    const info = { total: 0, ranged: false, ct: "", big: false, bad: "" };
    const hdrs = pxHeaders(cand, ua);
    hdrs.Range = `bytes=0-${PX_DL_PROBE - 1}`;
    const h = pxGetBin(cand.url, {
      headers: hdrs,
      onHead: (x) => {
        info.ct = String(x.getResponseHeader("Content-Type") || "").toLowerCase();
        if (x.status === 206) {
          const m = /\/(\d+)\s*$/.exec(String(x.getResponseHeader("Content-Range") || ""));
          info.total = m ? Number(m[1]) : 0;
          info.ranged = true;
        } else {
          info.total = Number(x.getResponseHeader("Content-Length")) || 0;
        }
        if (x.status < 200 || x.status >= 300) { info.bad = `HTTP ${x.status}`; return false; }
        if (pxCheckCt(info.ct, expectZip)) { info.bad = `Type ${info.ct || "unknown"}`; return false; }
        if (info.total > limit) { info.big = true; return false; }
        return true;
      },
    }, job);
    const promise = h.promise.then((r) => {
      if (info.big) return { tooLarge: true, size: info.total, sizeBytes: info.total };
      if (info.bad) return { ok: false, error: info.bad };
      if (r.error) return { ok: false, error: r.error };
      if (r.aborted) return { ok: false, error: "Aborted", aborted: true };
      const x = r.x;
      if (x.status < 200 || x.status >= 300) return { ok: false, error: `HTTP ${x.status}` };
      const first = new Uint8Array(x.response || 0);
      if (!first.length) return { ok: false, error: "Empty" };
      return { ok: true, c: cand, info, first, finalUrl: x.responseURL || cand.url };
    });
    return { promise, abort: h.abort };
  }

  function pxRaceProbes(cands, limit, expectZip, ua, job) {
    return new Promise((resolve) => {
      const hs = [], timers = [];
      let finished = false, failures = 0, lastErr = "Mirror unavailable";
      const stopAll = (keepIdx) => {
        timers.forEach(clearTimeout);
        hs.forEach((o, j) => { if (o && j !== keepIdx) o.abort(); });
      };
      const launch = (i) => {
        if (finished || i >= cands.length || hs[i]) return;
        if (job?.cancelled) {
          finished = true;
          stopAll(-1);
          resolve({ aborted: true });
          return;
        }
        const h = pxStartProbe(cands[i], limit, expectZip, ua, job);
        hs[i] = h;
        h.promise.then((r) => {
          if (finished) return;
          if (job?.cancelled) {
            finished = true;
            stopAll(-1);
            resolve({ aborted: true });
            return;
          }
          if (r.ok || r.tooLarge) {
            finished = true;
            stopAll(i);
            resolve(r);
            return;
          }
          lastErr = r.error || lastErr;
          failures++;
          if (failures >= cands.length) {
            finished = true;
            stopAll(-1);
            resolve({ ok: false, error: lastErr });
            return;
          }
          launch(i + 1);
        });
      };
      launch(0);
      for (let i = 1; i < cands.length; i++) timers.push(setTimeout(() => launch(i), i * PX_DL_STAGGER));
    });
  }

  async function pxFetchRange(cand, a, b, ua, state, job) {
    for (let t = 0; t < 3 && !state.dead && !job?.cancelled; t++) {
      const hdrs = pxHeaders(cand, ua);
      hdrs.Range = `bytes=${a}-${b}`;
      const r = await pxSlot(() => (state.dead || job?.cancelled ? Promise.resolve({}) : pxGetBin(cand.url, { headers: hdrs }, job).promise));
      const x = r.x;
      if (x && x.status === 206 && x.response && x.response.byteLength === b - a + 1) {
        return new Uint8Array(x.response);
      }
    }
    return null;
  }

  async function pxFetchWhole(cand, limit, ua, job) {
    let big = 0;
    const r = await pxSlot(() => pxGetBin(cand.url, {
      headers: pxHeaders(cand, ua),
      onHead: (x) => {
        const len = Number(x.getResponseHeader("Content-Length")) || 0;
        if (len > limit) { big = len; return false; }
        return true;
      },
    }, job).promise);
    if (big) return { tooLarge: true, size: big, sizeBytes: big };
    if (!r.x || r.x.status < 200 || r.x.status >= 300) return null;
    return { bytes: new Uint8Array(r.x.response || 0), finalUrl: r.x.responseURL || cand.url };
  }

  async function pxFetchBody(won, limit, ua, onProgress, job) {
    const c = won.c, info = won.info, first = won.first;
    if (!info.ranged || (info.total && first.length >= info.total)) {
      if (onProgress) onProgress(100);
      return { bytes: first, finalUrl: won.finalUrl };
    }
    if (!info.total) {
      const w = await pxFetchWhole(c, limit, ua, job);
      if (!w) return { fail: "Download failed" };
      if (w.tooLarge) return { tooLarge: true, size: w.size, sizeBytes: w.size };
      if (onProgress) onProgress(100);
      return { bytes: w.bytes, finalUrl: w.finalUrl };
    }
    const total = info.total;
    const out = new Uint8Array(total);
    out.set(first, 0);
    const state = { dead: false };
    let got = first.length;
    if (onProgress) onProgress(Math.min(100, Math.floor((got * 100) / total)));
    const jobs = [];
    const seg = Math.max(PX_DL_SEG_MIN, Math.min(PX_DL_SEG_MAX, Math.ceil((total - first.length) / PX_DL_CONN / 65536) * 65536));
    const addJob = (a, b) => {
      jobs.push(pxFetchRange(c, a, b, ua, state, job).then((u8) => {
        if (!u8) { state.dead = true; return false; }
        out.set(u8, a);
        got += u8.length;
        if (onProgress) onProgress(Math.min(100, Math.floor((got * 100) / total)));
        return true;
      }));
    };
    for (let a = first.length; a < total; a += seg) addJob(a, Math.min(a + seg, total) - 1);
    const oks = await Promise.all(jobs);
    for (let i = 0; i < oks.length; i++) if (!oks[i]) { state.dead = true; return { fail: "Segment failed" }; }
    return { bytes: out, finalUrl: won.finalUrl };
  }

  async function pxTryDownload(pxUrl, baseName, limit, job, onProgress, ua, expectZip, skipHost) {
    const all = pixivMirrorUrls(pxUrl);
    const cands = skipHost ? all.filter((c) => c.host !== skipHost) : all;
    if (!cands.length) return { ok: false, error: "Mirror unavailable" };
    let won = await pxRaceProbes(cands, limit, expectZip, ua, job);
    if (won?.aborted) return won;
    if (!won) {
      for (let i = 0; i < cands.length && !(won && (won.ok || won.tooLarge)); i++) {
        job?.check();
        won = await pxStartProbe(cands[i], limit, expectZip, ua, job).promise;
      }
    }
    if (!won) return { ok: false, error: "No response" };
    if (won.tooLarge) return { tooLarge: true, size: won.size, sizeBytes: won.size };
    if (!won.ok) return { ok: false, error: won.error || "Mirror unavailable" };
    let body = null, err = "";
    try { body = await pxFetchBody(won, limit, ua, onProgress, job); } catch (e) { err = (e && e.message) || String(e); }
    job?.check();
    if (!body || body.fail) {
      return { ok: false, error: err || (body && body.fail) || "Download failed", retryHost: won.c.host };
    }
    if (body.tooLarge) return { tooLarge: true, size: body.size, sizeBytes: body.size };
    const bytes = body.bytes;
    if (bytes.length > limit) return { tooLarge: true, size: bytes.length, sizeBytes: bytes.length };
    if (won.c.host) lastPixivMirror = won.c.host;
    if (expectZip) return { ok: true, bytes, size: bytes.length, mimeType: "application/zip", filename: `${baseName}.zip` };
    const inf = inferMimeAndExt(body.finalUrl, won.info.ct, true);
    return { ok: true, bytes, size: bytes.length, mimeType: inf.mimeType, filename: `${baseName}.${inf.ext}` };
  }

  async function pxDownloadLegacy(pxUrl, baseName, limit, job, onProgress, ua, expectZip) {
    let lastErr = "Mirror unavailable";
    for (const c of pixivMirrorUrls(pxUrl)) {
      job?.check();
      const res = await new Promise((resolve) => {
        if (job?.cancelled) return resolve({ aborted: true });
        const x = new XMLHttpRequest();
        job?.xhrs?.add(x);
        const finish = (v) => { job?.xhrs?.delete(x); resolve(v); };
        x.open("GET", c.url);
        x.responseType = "arraybuffer";
        x.timeout = expectZip ? 20000 : 10000;
        const hdrs = pxHeaders(c, ua);
        for (const k of Object.keys(hdrs)) { try { x.setRequestHeader(k, hdrs[k]); } catch (_) {} }
        if (onProgress) {
          x.onprogress = (e) => {
            if (e && e.lengthComputable && e.total > 0) {
              onProgress(Math.min(100, Math.floor((e.loaded * 100) / e.total)));
            }
          };
        }
        x.onload = () => finish({ x });
        x.onerror = () => finish({ error: "Network error" });
        x.ontimeout = () => finish({ error: "Timeout" });
        x.onabort = () => finish({ aborted: true });
        try { x.send(null); } catch (e) { finish({ error: (e && e.message) || "send failed" }); }
      });
      if (res.aborted) { job?.check(); continue; }
      if (res.error) { lastErr = res.error; continue; }
      const x = res.x;
      if (x.status < 200 || x.status >= 300) { lastErr = `HTTP ${x.status}`; continue; }
      const ct = String(x.getResponseHeader("Content-Type") || "").toLowerCase();
      if (pxCheckCt(ct, expectZip)) { lastErr = `Type ${ct || "unknown"}`; continue; }
      const bytes = new Uint8Array(x.response || 0);
      if (!bytes.length) { lastErr = "Empty"; continue; }
      if (bytes.length > limit) return { tooLarge: true, size: bytes.length, sizeBytes: bytes.length };
      if (c.host) lastPixivMirror = c.host;
      if (onProgress) onProgress(100);
      if (expectZip) return { ok: true, bytes, size: bytes.length, mimeType: "application/zip", filename: `${baseName}.zip` };
      const inf = inferMimeAndExt(x.responseURL || c.url, ct, true);
      return { ok: true, bytes, size: bytes.length, mimeType: inf.mimeType, filename: `${baseName}.${inf.ext}` };
    }
    return { ok: false, error: lastErr };
  }

  async function pxDownload(pxUrl, baseName, maxBytes, job, onProgress, ua = PIXIV_UA, expectZip = false) {
    let r = null;
    try {
      r = await pxTryDownload(pxUrl, baseName, maxBytes, job, onProgress, ua, expectZip, null);
      job?.check();
      if (r && r.retryHost) {
        r = await pxTryDownload(pxUrl, baseName, maxBytes, job, onProgress, ua, expectZip, r.retryHost);
        job?.check();
      }
    } catch (e) {
      if (e?.message === CANCELLED || job?.cancelled) throw e;
      r = { ok: false, error: "exception: " + ((e && e.message) || String(e)) };
    }
    if (r && (r.ok || r.tooLarge)) return r;
    return await pxDownloadLegacy(pxUrl, baseName, maxBytes, job, onProgress, ua, expectZip);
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

  // --- JPEG -> YUV420 direct (IDCT 8x8 déroulée) ---
  const _ZZ8 = new Uint8Array(_ZZ);
  const _ID0 = 0.5 / Math.SQRT2;
  const _IC2 = 0.5 * Math.cos(Math.PI / 8);
  const _IC6 = 0.5 * Math.cos((3 * Math.PI) / 8);
  const _ID1 = 0.5 * Math.cos(Math.PI / 16);
  const _ID3 = 0.5 * Math.cos((3 * Math.PI) / 16);
  const _ID5 = 0.5 * Math.cos((5 * Math.PI) / 16);
  const _ID7 = 0.5 * Math.cos((7 * Math.PI) / 16);
  const _idctTmp8 = new Float32Array(64), _idctBlk8 = new Float32Array(64);

  const idct8x8 = (inp, out, bw, baseOff) => {
    const t = _idctTmp8;
    for (let r = 0; r < 8; r++) {
      const ro = r << 3;
      const x0 = inp[ro], x1 = inp[ro + 1], x2 = inp[ro + 2], x3 = inp[ro + 3];
      const x4 = inp[ro + 4], x5 = inp[ro + 5], x6 = inp[ro + 6], x7 = inp[ro + 7];
      if (x1 === 0 && x2 === 0 && x3 === 0 && x4 === 0 && x5 === 0 && x6 === 0 && x7 === 0) {
        const dc = x0 * _ID0;
        t[ro] = dc; t[ro + 1] = dc; t[ro + 2] = dc; t[ro + 3] = dc;
        t[ro + 4] = dc; t[ro + 5] = dc; t[ro + 6] = dc; t[ro + 7] = dc;
        continue;
      }
      const s0 = (x0 + x4) * _ID0, s1 = (x0 - x4) * _ID0;
      const s2 = x2 * _IC2 + x6 * _IC6, s3 = x2 * _IC6 - x6 * _IC2;
      const e0 = s0 + s2, e1 = s1 + s3, e2 = s1 - s3, e3 = s0 - s2;
      if (x1 === 0 && x3 === 0 && x5 === 0 && x7 === 0) {
        t[ro] = e0; t[ro + 1] = e1; t[ro + 2] = e2; t[ro + 3] = e3;
        t[ro + 4] = e3; t[ro + 5] = e2; t[ro + 6] = e1; t[ro + 7] = e0;
      } else {
        const o0 = x1 * _ID1 + x3 * _ID3 + x5 * _ID5 + x7 * _ID7;
        const o1 = x1 * _ID3 - x3 * _ID7 - x5 * _ID1 - x7 * _ID5;
        const o2 = x1 * _ID5 - x3 * _ID1 + x5 * _ID7 + x7 * _ID3;
        const o3 = x1 * _ID7 - x3 * _ID5 + x5 * _ID3 - x7 * _ID1;
        t[ro] = e0 + o0; t[ro + 7] = e0 - o0;
        t[ro + 1] = e1 + o1; t[ro + 6] = e1 - o1;
        t[ro + 2] = e2 + o2; t[ro + 5] = e2 - o2;
        t[ro + 3] = e3 + o3; t[ro + 4] = e3 - o3;
      }
    }
    const bw2 = bw << 1, bw3 = bw2 + bw, bw4 = bw << 2, bw5 = bw4 + bw, bw6 = bw4 + bw2, bw7 = bw4 + bw3;
    for (let c = 0; c < 8; c++) {
      const x0 = t[c], x1 = t[c + 8], x2 = t[c + 16], x3 = t[c + 24];
      const x4 = t[c + 32], x5 = t[c + 40], x6 = t[c + 48], x7 = t[c + 56];
      const oo = baseOff + c;
      if (x1 === 0 && x2 === 0 && x3 === 0 && x4 === 0 && x5 === 0 && x6 === 0 && x7 === 0) {
        const dc = x0 * _ID0;
        out[oo] = dc; out[oo + bw] = dc; out[oo + bw2] = dc; out[oo + bw3] = dc;
        out[oo + bw4] = dc; out[oo + bw5] = dc; out[oo + bw6] = dc; out[oo + bw7] = dc;
        continue;
      }
      const s0 = (x0 + x4) * _ID0, s1 = (x0 - x4) * _ID0;
      const s2 = x2 * _IC2 + x6 * _IC6, s3 = x2 * _IC6 - x6 * _IC2;
      const e0 = s0 + s2, e1 = s1 + s3, e2 = s1 - s3, e3 = s0 - s2;
      if (x1 === 0 && x3 === 0 && x5 === 0 && x7 === 0) {
        out[oo] = e0; out[oo + bw] = e1; out[oo + bw2] = e2; out[oo + bw3] = e3;
        out[oo + bw4] = e3; out[oo + bw5] = e2; out[oo + bw6] = e1; out[oo + bw7] = e0;
      } else {
        const o0 = x1 * _ID1 + x3 * _ID3 + x5 * _ID5 + x7 * _ID7;
        const o1 = x1 * _ID3 - x3 * _ID7 - x5 * _ID1 - x7 * _ID5;
        const o2 = x1 * _ID5 - x3 * _ID1 + x5 * _ID7 + x7 * _ID3;
        const o3 = x1 * _ID7 - x3 * _ID5 + x5 * _ID3 - x7 * _ID1;
        out[oo] = e0 + o0; out[oo + bw7] = e0 - o0;
        out[oo + bw] = e1 + o1; out[oo + bw6] = e1 - o1;
        out[oo + bw2] = e2 + o2; out[oo + bw5] = e2 - o2;
        out[oo + bw3] = e3 + o3; out[oo + bw4] = e3 - o3;
      }
    }
  };

  const probeJpegSize = (data) => {
    const n = data.length;
    if (n < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw new Error("Not JPEG");
    let p = 2;
    while (p < n) {
      if (data[p] !== 0xff) { p++; continue; }
      while (p < n && data[p] === 0xff) p++;
      if (p >= n) break;
      const m = data[p++];
      if (m === 0xd8 || m === 0xd9 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue;
      if (p + 2 > n) break;
      const segLen = (data[p] << 8) | data[p + 1];
      if (m === 0xc0) return { h: (data[p + 3] << 8) | data[p + 4], w: (data[p + 5] << 8) | data[p + 6] };
      if (m === 0xc2) throw new Error("Progressive JPEG unsupported");
      p += segLen;
    }
    throw new Error("Unsupported JPEG");
  };

  const decodeJpegToYuv420 = (data, Y, U, V, targetW, targetH, cw, ch, hw, hh) => {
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
        while (p < segEnd) {
          const info = data[p++], pq = info >> 4, tq = info & 15, qt = new Int32Array(64);
          for (let i = 0; i < 64 && p < segEnd; i++) { qt[i] = pq && p + 1 < segEnd ? (data[p] << 8) | data[p + 1] : data[p]; p += pq ? 2 : 1; }
          qts[tq] = qt;
        }
      } else if (marker === 0xc4) {
        while (p < segEnd) {
          const info = data[p++], tc = info >> 4, th = info & 15, counts = new Uint8Array(16);
          let tot = 0;
          for (let i = 0; i < 16 && p < segEnd; i++) { counts[i] = data[p++]; tot += counts[i]; }
          const syms = data.subarray(p, Math.min(segEnd, p + tot));
          p = Math.min(segEnd, p + tot);
          (tc === 0 ? huffDC : huffAC)[th] = buildHuff(counts, syms);
        }
      } else if (marker === 0xc0) {
        sof = marker; p++; h = (data[p] << 8) | data[p + 1]; w = (data[p + 2] << 8) | data[p + 3];
        const nf = data[p + 4]; p += 5; comps = []; maxH = 1; maxV = 1;
        for (let i = 0; i < nf && p + 2 < segEnd; i++) {
          const id = data[p++], hv = data[p++], tq = data[p++], chC = Math.max(1, hv >> 4), cvC = Math.max(1, hv & 15);
          if (chC > maxH) maxH = chC;
          if (cvC > maxV) maxV = cvC;
          comps.push({ id, h: chC, v: cvC, tq, dcId: 0, acId: 0, pred: 0, bw: chC * 8, buf: new Float32Array(chC * cvC * 64) });
        }
      } else if (marker === 0xdd) dri = (data[p] << 8) | data[p + 1];
      else if (marker === 0xda) {
        const ns = data[p++]; scanComps = [];
        for (let i = 0; i < ns && p + 1 < segEnd; i++) {
          const id = data[p++], tbl = data[p++], c = comps.find((x) => x.id === id) || comps[i];
          if (!c) continue;
          c.dcId = tbl >> 4; c.acId = tbl & 15; scanComps.push(c);
        }
        p = segEnd; break;
      }
      p = segEnd;
    }
    if (!sof || !w || !h || !comps.length || !scanComps.length) throw new Error("Unsupported JPEG");
    const mcuOutW = maxH * 8, mcuOutH = maxV * 8, mcusX = Math.ceil(w / mcuOutW), mcusY = Math.ceil(h / mcuOutH);
    const c0 = comps[0], c1 = comps[1], c2 = comps[2];
    const hasChroma = !!(c1 && c2);
    const is444 = hasChroma && c0.h === 1 && c0.v === 1 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1;
    const is420 = hasChroma && c0.h === 2 && c0.v === 2 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1;
    if (!hasChroma) { U.fill(128); V.fill(128); }

    let bitBuf = 0, bitCnt = 0, markerHit = false;
    const fillBits = () => {
      while (bitCnt <= 24 && !markerHit) {
        if (p >= dataLen) { markerHit = true; break; }
        const b = data[p++];
        if (b === 0xff) {
          while (p < dataLen && data[p] === 0xff) p++;
          if (p >= dataLen) { markerHit = true; break; }
          const nb = data[p++];
          if (nb !== 0) { p -= 2; markerHit = true; break; }
        }
        bitBuf = (bitBuf << 8) | b; bitCnt += 8;
      }
    };
    const decodeH = (t) => {
      if (!t) return 0;
      if (bitCnt < 8) fillBits();
      if (bitCnt >= 8) { const e = t.lut[(bitBuf >>> (bitCnt - 8)) & 0xff]; if (e >= 0) { bitCnt -= e >>> 8; return e & 255; } }
      let code = 0;
      for (let len = 1; len <= 16; len++) {
        if (!bitCnt) fillBits();
        if (!bitCnt) return 0;
        code = (code << 1) | ((bitBuf >>> --bitCnt) & 1);
        if (t.maxCode[len] >= 0 && code <= t.maxCode[len]) return t.syms[t.valPtr[len] + (code - t.minCode[len])];
      }
      return 0;
    };
    const recv = (n) => {
      if (!n) return 0;
      if (bitCnt < n) fillBits();
      if (bitCnt < n) return 0;
      bitCnt -= n;
      const v = (bitBuf >>> bitCnt) & ((1 << n) - 1);
      return v < (1 << (n - 1)) ? v - ((1 << n) - 1) : v;
    };
    const fallbackQt = new Int32Array(64).fill(1);
    const nSc = scanComps.length;
    let mcuIdx = 0;
    for (let my = 0; my < mcusY; my++) {
      const oy0 = my * mcuOutH;
      const maxLy = oy0 < targetH ? Math.min(mcuOutH, targetH - oy0) : 0;
      for (let mx = 0; mx < mcusX; mx++) {
        if (dri > 0 && mcuIdx > 0 && mcuIdx % dri === 0) {
          bitBuf = 0; bitCnt = 0; markerHit = false;
          while (p + 1 < dataLen && !(data[p] === 0xff && data[p + 1] >= 0xd0 && data[p + 1] <= 0xd7)) p++;
          if (p + 1 < dataLen) p += 2;
          for (let ci = 0; ci < nSc; ci++) scanComps[ci].pred = 0;
        }
        mcuIdx++;
        for (let ci = 0; ci < nSc; ci++) {
          const c = scanComps[ci], qt = qts[c.tq] || fallbackQt, dcT = huffDC[c.dcId], acT = huffAC[c.acId], bw = c.bw, cb = c.buf;
          for (let by = 0; by < c.v; by++) for (let bx = 0; bx < c.h; bx++) {
            _idctBlk8.fill(0);
            c.pred += recv(decodeH(dcT));
            const dcVal = c.pred * qt[0];
            _idctBlk8[0] = dcVal;
            let hasAc = false;
            for (let k = 1; k < 64;) {
              const rs = decodeH(acT), run = rs >> 4, sz = rs & 15;
              if (!sz) { if (run === 15) { k += 16; continue; } break; }
              k += run; if (k >= 64) break;
              _idctBlk8[_ZZ8[k]] = recv(sz) * qt[k]; hasAc = true; k++;
            }
            const baseOff = (by << 3) * bw + (bx << 3);
            if (!hasAc) {
              const dc = dcVal * 0.125;
              for (let ry = 0; ry < 8; ry++) {
                const oo = baseOff + ry * bw;
                cb[oo] = dc; cb[oo + 1] = dc; cb[oo + 2] = dc; cb[oo + 3] = dc;
                cb[oo + 4] = dc; cb[oo + 5] = dc; cb[oo + 6] = dc; cb[oo + 7] = dc;
              }
            } else idct8x8(_idctBlk8, cb, bw, baseOff);
          }
        }
        const ox0 = mx * mcuOutW;
        const maxLx = ox0 < targetW ? Math.min(mcuOutW, targetW - ox0) : 0;
        if (!maxLy || !maxLx) continue;

        if (is420) {
          const b0 = c0.buf, b1 = c1.buf, b2 = c2.buf;
          for (let ly = 0; ly < maxLy; ly++) {
            const dst = (oy0 + ly) * cw + ox0, src = ly << 4;
            for (let lx = 0; lx < maxLx; lx++) {
              const yv = (b0[src + lx] * 0.859375 + 126.5) | 0;
              Y[dst + lx] = yv < 16 ? 16 : yv > 235 ? 235 : yv;
            }
          }
          const cOy = oy0 >> 1, cOx = ox0 >> 1, maxCy = maxLy >> 1, maxCx = maxLx >> 1;
          for (let cy = 0; cy < maxCy; cy++) {
            const dst = (cOy + cy) * hw + cOx, src = cy << 3;
            for (let cx = 0; cx < maxCx; cx++) {
              const uv = (b1[src + cx] * 0.875 + 128.5) | 0;
              const vv = (b2[src + cx] * 0.875 + 128.5) | 0;
              U[dst + cx] = uv < 16 ? 16 : uv > 240 ? 240 : uv;
              V[dst + cx] = vv < 16 ? 16 : vv > 240 ? 240 : vv;
            }
          }
        } else if (is444) {
          const b0 = c0.buf, b1 = c1.buf, b2 = c2.buf;
          for (let ly = 0; ly < maxLy; ly++) {
            const dst = (oy0 + ly) * cw + ox0, src = ly << 3;
            for (let lx = 0; lx < maxLx; lx++) {
              const yv = (b0[src + lx] * 0.859375 + 126.5) | 0;
              Y[dst + lx] = yv < 16 ? 16 : yv > 235 ? 235 : yv;
            }
          }
          const cOy = oy0 >> 1, cOx = ox0 >> 1, maxCy = maxLy >> 1, maxCx = maxLx >> 1;
          for (let cy = 0; cy < maxCy; cy++) {
            const dst = (cOy + cy) * hw + cOx, s0 = (cy << 1) << 3, s1 = s0 + 8;
            for (let cx = 0; cx < maxCx; cx++) {
              const sx = cx << 1;
              const uv = ((b1[s0 + sx] + b1[s0 + sx + 1] + b1[s1 + sx] + b1[s1 + sx + 1]) * 0.21875 + 128.5) | 0;
              const vv = ((b2[s0 + sx] + b2[s0 + sx + 1] + b2[s1 + sx] + b2[s1 + sx + 1]) * 0.21875 + 128.5) | 0;
              U[dst + cx] = uv < 16 ? 16 : uv > 240 ? 240 : uv;
              V[dst + cx] = vv < 16 ? 16 : vv > 240 ? 240 : vv;
            }
          }
        } else {
          for (let ly = 0; ly < maxLy; ly++) {
            const dst = (oy0 + ly) * cw + ox0, r0 = (((ly * c0.v) / maxV) | 0) * c0.bw;
            for (let lx = 0; lx < maxLx; lx++) {
              const yv = (c0.buf[r0 + (((lx * c0.h) / maxH) | 0)] * 0.859375 + 126.5) | 0;
              Y[dst + lx] = yv < 16 ? 16 : yv > 235 ? 235 : yv;
            }
          }
          if (hasChroma) {
            const cOy = oy0 >> 1, cOx = ox0 >> 1, maxCy = maxLy >> 1, maxCx = maxLx >> 1;
            for (let cy = 0; cy < maxCy; cy++) {
              const ly = cy << 1, dst = (cOy + cy) * hw + cOx;
              const r1 = (((ly * c1.v) / maxV) | 0) * c1.bw, r2 = (((ly * c2.v) / maxV) | 0) * c2.bw;
              for (let cx = 0; cx < maxCx; cx++) {
                const lx = cx << 1;
                const uv = (c1.buf[r1 + (((lx * c1.h) / maxH) | 0)] * 0.875 + 128.5) | 0;
                const vv = (c2.buf[r2 + (((lx * c2.h) / maxH) | 0)] * 0.875 + 128.5) | 0;
                U[dst + cx] = uv < 16 ? 16 : uv > 240 ? 240 : uv;
                V[dst + cx] = vv < 16 ? 16 : vv > 240 ? 240 : vv;
              }
            }
          }
        }
      }
    }
    if (cw > targetW) {
      for (let y = 0; y < targetH; y++) { const row = y * cw; Y.fill(Y[row + targetW - 1], row + targetW, row + cw); }
    }
    if (ch > targetH) {
      const lastY = Y.subarray((targetH - 1) * cw, targetH * cw);
      for (let y = targetH; y < ch; y++) Y.set(lastY, y * cw);
    }
    const tw2 = targetW >> 1, th2 = targetH >> 1;
    if (hw > tw2) {
      for (let y = 0; y < th2; y++) {
        const row = y * hw;
        U.fill(U[row + tw2 - 1], row + tw2, row + hw);
        V.fill(V[row + tw2 - 1], row + tw2, row + hw);
      }
    }
    if (hh > th2) {
      const lastU = U.subarray((th2 - 1) * hw, th2 * hw), lastV = V.subarray((th2 - 1) * hw, th2 * hw);
      for (let y = th2; y < hh; y++) { U.set(lastU, y * hw); V.set(lastV, y * hw); }
    }
    return { w, h };
  };

  // --- H.264 encoder (QP 28, CAVLC I-frames) ---
  const _CT_LEN = [[1,0,0,0,6,2,0,0,8,6,3,0,9,8,7,5,10,9,8,6,11,10,9,7,13,11,10,8,13,13,11,9,13,13,13,10,14,14,13,11,14,14,14,13,15,15,14,14,15,15,15,14,16,15,15,15,16,16,16,15,16,16,16,16,16,16,16,16],[2,0,0,0,6,2,0,0,6,5,3,0,7,6,6,4,8,6,6,4,8,7,7,5,9,8,8,6,11,9,9,6,11,11,11,7,12,11,11,9,12,12,12,11,12,12,12,11,13,13,13,12,13,13,13,13,13,14,13,13,14,14,14,13,14,14,14,14],[4,0,0,0,6,4,0,0,6,5,4,0,6,5,5,4,7,5,5,4,7,5,5,4,7,6,6,4,7,6,6,4,8,7,7,5,8,8,7,6,9,8,8,7,9,9,8,8,9,9,9,8,10,9,9,9,10,10,10,10,10,10,10,10,10,10,10,10],[6,0,0,0,6,6,0,0,6,6,6,0,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6]];
  const _CT_BITS = [[1,0,0,0,5,1,0,0,7,4,1,0,7,6,5,3,7,6,5,3,7,6,5,4,15,6,5,4,11,14,5,4,8,10,13,4,15,14,9,4,11,10,13,12,15,14,9,12,11,10,13,8,15,1,9,12,11,14,13,8,7,10,9,12,4,6,5,8],[3,0,0,0,11,2,0,0,7,7,3,0,7,10,9,5,7,6,5,4,4,6,5,6,7,6,5,8,15,6,5,4,11,14,13,4,15,10,9,4,11,14,13,12,8,10,9,8,15,14,13,12,11,10,9,12,7,11,6,8,9,8,10,1,7,6,5,4],[15,0,0,0,15,14,0,0,11,15,13,0,8,12,14,12,15,10,11,11,11,8,9,10,9,14,13,9,8,10,9,8,15,14,13,13,11,14,10,12,15,10,13,12,11,14,9,12,8,10,13,8,13,7,9,12,9,12,11,10,5,8,7,6,1,4,3,2],[3,0,0,0,0,1,0,0,4,5,6,0,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63]];
  const _CDC_LEN = [2,0,0,0,6,1,0,0,6,6,3,0,6,7,7,6,6,8,8,7], _CDC_BITS = [1,0,0,0,7,1,0,0,4,6,1,0,3,3,2,5,2,3,2,0];
  const _TZ_LEN = [[1,3,3,4,4,5,5,6,6,7,7,8,8,9,9,9],[3,3,3,3,3,4,4,4,4,5,5,6,6,6,6],[4,3,3,3,4,4,3,3,4,5,5,6,5,6],[5,3,4,4,3,3,3,4,3,4,5,5,5],[4,4,4,3,3,3,3,3,4,5,4,5],[6,5,3,3,3,3,3,3,4,3,6],[6,5,3,3,3,2,3,4,3,6],[6,4,5,3,2,2,3,3,6],[6,6,4,2,2,3,2,5],[5,5,3,2,2,2,4],[4,4,3,3,1,3],[4,4,2,1,3],[3,3,1,2],[2,2,1],[1,1]];
  const _TZ_BITS = [[1,3,2,3,2,3,2,3,2,3,2,3,2,3,2,1],[7,6,5,4,3,5,4,3,2,3,2,3,2,1,0],[5,7,6,5,4,3,4,3,2,3,2,1,1,0],[3,7,5,4,6,5,4,3,3,2,2,1,0],[5,4,3,7,6,5,4,3,2,1,1,0],[1,1,7,6,5,4,3,2,1,1,0],[1,1,5,4,3,3,2,1,1,0],[1,1,1,3,3,2,2,1,0],[1,0,1,3,2,1,1,1],[1,0,1,3,2,1,1],[0,1,1,2,1,3],[0,1,1,1,1],[0,1,1,1],[0,1,1],[0,1]];
  const _CTZ_LEN = [[1,2,3,3],[1,2,2,0],[1,1,0,0]], _CTZ_BITS = [[1,1,1,0],[1,1,0,0],[1,0,0,0]];
  const _RUN_LEN = [[1,1],[1,2,2],[2,2,2,2],[2,2,2,3,3],[2,2,3,3,3,3],[2,3,3,3,3,3,3],[3,3,3,3,3,3,3,4,5,6,7,8,9,10,11]];
  const _RUN_BITS = [[1,0],[1,1,0],[3,2,1,0],[3,2,1,1,0],[3,2,3,2,1,0],[3,0,1,3,2,5,4],[7,6,5,4,3,2,1,1,1,1,1,1,1,1,1]];

  const _H264_ZZ = new Uint8Array([0,1,4,8,5,2,3,6,9,12,13,10,7,11,14,15]);
  const _CLS = new Uint8Array(16);
  for (let i = 0; i < 16; i++) { const x = i & 3, y = i >> 2; _CLS[i] = (x & 1) === 0 && (y & 1) === 0 ? 0 : (x & 1) === 1 && (y & 1) === 1 ? 1 : 2; }
  const _LOX = new Uint8Array([0,1,0,1,2,3,2,3,0,1,0,1,2,3,2,3]);
  const _LOY = new Uint8Array([0,0,1,1,0,0,1,1,2,2,3,3,2,2,3,3]);
  const _MFt = [[13107,5243,8066],[11916,4660,7490],[10082,4194,6554],[9362,3647,5825],[8192,3355,5243],[7282,2893,4559]];
  const _Vt = [[10,16,13],[11,18,14],[13,20,16],[14,23,18],[16,25,20],[18,29,23]];
  const _QPC_TAB = [29,30,31,32,32,33,34,34,35,35,36,36,37,37,37,38,38,38,39,39,39,39];

  const _INTER_CBP = [0,16,1,2,4,8,32,3,5,10,12,15,47,7,11,13,14,6,9,31,35,37,42,44,33,34,36,40,39,43,45,46,17,18,20,24,19,21,26,28,23,27,29,30,22,25,38,41];
  const _INTER_CBP_CODE = new Uint8Array(48);
  for (let i = 0; i < 48; i++) _INTER_CBP_CODE[_INTER_CBP[i]] = i;

  // H.264 Constrained Baseline (CAVLC): IDR + P frames (zero-MV, P_Skip), no deblocking.
  const H264Mp4Writer = (w, h, qpIn = 20) => {
    w &= ~1; h &= ~1;
    const mbW = Math.ceil(w / 16), mbH = Math.ceil(h / 16), cw = mbW * 16, ch = mbH * 16, hw = cw >> 1, hh = ch >> 1;
    const mkQ = (qp) => {
      const mft = _MFt[qp % 6], vt = _Vt[qp % 6], sh = (qp / 6) | 0, qbits = 15 + sh;
      const mfMap = new Int32Array(16), vMap = new Int32Array(16);
      for (let i = 0; i < 16; i++) { mfMap[i] = mft[_CLS[i]]; vMap[i] = vt[_CLS[i]]; }
      return { qp, mft, mf0: mft[0], v0: vt[0], mfMap, vMap, sh, qbits, f: ((1 << qbits) / 3) | 0, fi: ((1 << qbits) / 6) | 0 };
    };
    const zthr = (Q, mf) => (((1 << Q.qbits) - Q.fi - 1) / mf);
    const qCache = new Map();
    const tabFor = (qpRaw) => {
      const qp = Math.max(14, Math.min(46, qpRaw | 0));
      let t = qCache.get(qp);
      if (t) return t;
      const qpc = qp < 30 ? qp : _QPC_TAB[qp - 30];
      const QL = mkQ(qp), QC = mkQ(qpc);
      const lumaD = Math.min(zthr(QL, QL.mft[0]) / 16, zthr(QL, QL.mft[2]) / 24, zthr(QL, QL.mft[1]) / 36);
      const chromaD = Math.min(zthr(QC, QC.mft[0]) / 16, zthr(QC, QC.mft[2]) / 24, zthr(QC, QC.mft[1]) / 36);
      const dcD = ((2 * ((1 << QC.qbits) - QC.fi) - 1) / QC.mf0) / 64;
      t = {
        qp,
        qLmf: QL.mfMap, qLv: QL.vMap, qLmf0: QL.mf0, qLv0: QL.v0, qLf: QL.f, qLfi: QL.fi, qLqb: QL.qbits, qLsh: QL.sh, qLshDC: QL.sh - 2,
        qCmf: QC.mfMap, qCv: QC.vMap, qCmf0: QC.mf0, qCv0: QC.v0, qCf: QC.f, qCfi: QC.fi, qCqb: QC.qbits, qCsh: QC.sh,
        safeD: Math.max(0, Math.floor(Math.min(lumaD, chromaD, dcD))),
        safeDL: Math.max(0, Math.floor(lumaD)),
        safeDC: Math.max(0, Math.floor(chromaD)),
      };
      qCache.set(qp, t);
      return t;
    };
    let cur = tabFor(qpIn), lastIntra = false;


    const samples = []; let total = 0;
    const Y = new Uint8Array(cw * ch), U = new Uint8Array(hw * hh), V = new Uint8Array(hw * hh);
    const RY = new Uint8Array(cw * ch), RU = new Uint8Array(hw * hh), RV = new Uint8Array(hw * hh);
    let hasRef = false, fnum = 0;
    const gw = mbW * 4, cgw = mbW * 2, tcY = new Uint8Array(gw * mbH * 4), tcU = new Uint8Array(cgw * mbH * 2), tcV = new Uint8Array(cgw * mbH * 2);

    const escape = (rbsp) => {
      const out = new Uint8Array(rbsp.length + (rbsp.length >> 1) + 4);
      let o = 0, zeros = 0;
      for (let i = 0; i < rbsp.length; i++) {
        const b = rbsp[i];
        if (zeros >= 2 && b <= 3) { out[o++] = 3; zeros = 0; }
        out[o++] = b;
        zeros = b === 0 ? zeros + 1 : 0;
      }
      return out.subarray(0, o);
    };
    const mkHdrBitW = (cap) => {
      let buf = new Uint8Array(cap), len = 0, acc = 0, n = 0;
      return {
        put(v, c) { acc = (acc << c) | (v & ((1 << c) - 1)); n += c; while (n >= 8) { n -= 8; buf[len++] = (acc >>> n) & 255; } acc &= (1 << n) - 1; },
        bit(b) { this.put(b & 1, 1); }, bits(v, c) { this.put(v, c); },
        ue(v) { v += 1; let l = 0; while ((v >>> (l + 1)) > 0) l++; if (l) this.put(0, l); this.put(v, l + 1); },
        se(v) { this.ue(v <= 0 ? -2 * v : 2 * v - 1); },
        trailing() { this.put(1, 1); if (n) this.put(0, 8 - n); },
        out() { return buf.subarray(0, len); },
      };
    };
    const sps = (() => {
      const b = mkHdrBitW(64);
      b.bits(66, 8); b.bits(0xc0, 8); b.bits(40, 8);
      b.ue(0); b.ue(0); b.ue(2); b.ue(1); b.bit(0);
      b.ue(mbW - 1); b.ue(mbH - 1); b.bit(1); b.bit(1);
      const cr = (cw - w) >> 1, cb = (ch - h) >> 1;
      if (cr || cb) { b.bit(1); b.ue(0); b.ue(cr); b.ue(0); b.ue(cb); } else b.bit(0);
      b.bit(1); b.bit(0); b.bit(0); b.bit(1); b.bits(5, 3); b.bit(0);
      b.bit(1); b.bits(6, 8); b.bits(6, 8); b.bits(6, 8);
      b.bit(0); b.bit(0); b.bit(0); b.bit(0); b.bit(0); b.bit(0);
      b.trailing();
      const e = escape(b.out()), out = new Uint8Array(1 + e.length); out[0] = 0x67; out.set(e, 1); return out;
    })();
    const pps = (() => {
      const b = mkHdrBitW(16);
      b.ue(0); b.ue(0); b.bit(0); b.bit(0); b.ue(0); b.ue(0); b.ue(0); b.bit(0);
      b.bits(0, 2); b.se(0); b.se(0); b.se(0); b.bit(1); b.bit(0); b.bit(0); b.trailing();
      const e = escape(b.out()), out = new Uint8Array(1 + e.length); out[0] = 0x68; out.set(e, 1); return out;
    })();

    const T = new Int32Array(16), res = new Int32Array(16), Wc = new Int32Array(16), dq = new Int32Array(16), rec = new Int32Array(16);
    const dcm = new Int32Array(16), dcz = new Int32Array(16), dcLev = new Int32Array(16), m = new Int32Array(16), f2 = new Int32Array(16);
    const acL = Array.from({ length: 16 }, () => new Int32Array(15));
    const lvL = Array.from({ length: 16 }, () => new Int32Array(16));
    const nzL = new Uint8Array(16);
    const acC = [[0,1,2,3].map(() => new Int32Array(15)), [0,1,2,3].map(() => new Int32Array(15))];
    const dcC = [new Int32Array(4), new Int32Array(4)];
    const cPred = [new Int32Array(4), new Int32Array(4)];
    const _lv = new Int32Array(16), _pos = new Int32Array(16);
    let rbspBuf = new Uint8Array(Math.max(8192, mbW * mbH * 48)), nalBuf = new Uint8Array(rbspBuf.length + 16);
    let rbspLen = 0, bAcc = 0, bN = 0;

    const bPut = (v, c) => {
      if (c <= 0) return;
      if (rbspLen + 4 > rbspBuf.length) {
        const nb = new Uint8Array(rbspBuf.length << 1);
        nb.set(rbspBuf.subarray(0, rbspLen));
        rbspBuf = nb;
      }
      bAcc = (bAcc << c) | (v & ((1 << c) - 1));
      bN += c;
      while (bN >= 8) { bN -= 8; rbspBuf[rbspLen++] = (bAcc >>> bN) & 255; }
      bAcc &= (1 << bN) - 1;
    };
    const bUe = (v) => {
      v += 1;
      let l = 0;
      while ((v >>> (l + 1)) > 0) l++;
      if (l) bPut(0, l);
      bPut(v, l + 1);
    };
    const bSe = (v) => bUe(v <= 0 ? -2 * v : 2 * v - 1);

    const fwd4 = (r, W) => {
      for (let i = 0; i < 4; i++) {
        const j = i << 2, a = r[j], b = r[j + 1], c = r[j + 2], d = r[j + 3];
        const s0 = a + d, s1 = b + c, d0 = a - d, d1 = b - c;
        T[j] = s0 + s1; T[j + 1] = 2 * d0 + d1; T[j + 2] = s0 - s1; T[j + 3] = d0 - 2 * d1;
      }
      for (let i = 0; i < 4; i++) {
        const a = T[i], b = T[4 + i], c = T[8 + i], d = T[12 + i];
        const s0 = a + d, s1 = b + c, d0 = a - d, d1 = b - c;
        W[i] = s0 + s1; W[4 + i] = 2 * d0 + d1; W[8 + i] = s0 - s1; W[12 + i] = d0 - 2 * d1;
      }
    };
    const inv4 = (d, out) => {
      for (let i = 0; i < 4; i++) {
        const j = i << 2, d0 = d[j], d1 = d[j + 1], d2 = d[j + 2], d3 = d[j + 3];
        const e0 = d0 + d2, e1 = d0 - d2, e2 = (d1 >> 1) - d3, e3 = d1 + (d3 >> 1);
        T[j] = e0 + e3; T[j + 1] = e1 + e2; T[j + 2] = e1 - e2; T[j + 3] = e0 - e3;
      }
      for (let i = 0; i < 4; i++) {
        const d0 = T[i], d1 = T[4 + i], d2 = T[8 + i], d3 = T[12 + i];
        const e0 = d0 + d2, e1 = d0 - d2, e2 = (d1 >> 1) - d3, e3 = d1 + (d3 >> 1);
        out[i] = (e0 + e3 + 32) >> 6; out[4 + i] = (e1 + e2 + 32) >> 6;
        out[8 + i] = (e1 - e2 + 32) >> 6; out[12 + i] = (e0 - e3 + 32) >> 6;
      }
    };
    const nCof = (tc, gw_, x, y) => (x > 0 && y > 0 ? (tc[y * gw_ + x - 1] + tc[(y - 1) * gw_ + x] + 1) >> 1 : x > 0 ? tc[y * gw_ + x - 1] : y > 0 ? tc[(y - 1) * gw_ + x] : 0);
    const clip = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

    const writeBlock = (coefs, nCoef, maxNum, nC) => {
      let tot = 0, t1 = 0;
      for (let i = nCoef - 1; i >= 0; i--) {
        const cv = coefs[i];
        if (cv !== 0) { _lv[tot] = cv; _pos[tot] = i; tot++; }
      }
      while (t1 < 3 && t1 < tot && (_lv[t1] === 1 || _lv[t1] === -1)) t1++;
      const idx = (tot << 2) + t1;
      if (nC < 0) bPut(_CDC_BITS[idx], _CDC_LEN[idx]);
      else { const tb = nC < 2 ? 0 : nC < 4 ? 1 : nC < 8 ? 2 : 3; bPut(_CT_BITS[tb][idx], _CT_LEN[tb][idx]); }
      if (!tot) return 0;
      for (let i = 0; i < t1; i++) bPut(_lv[i] < 0 ? 1 : 0, 1);
      let sl = tot > 10 && t1 < 3 ? 1 : 0;
      for (let i = t1; i < tot; i++) {
        const lvl = _lv[i];
        let code = lvl > 0 ? (lvl << 1) - 2 : (-lvl << 1) - 1;
        if (i === t1 && t1 < 3) code -= 2;
        if (!sl) {
          if (code < 14) bPut(1, code + 1);
          else if (code < 30) { bPut(1, 15); bPut(code - 14, 4); }
          else { bPut(1, 16); bPut(code - 30, 12); }
        } else if (code < (15 << sl)) {
          bPut(1, (code >> sl) + 1); bPut(code & ((1 << sl) - 1), sl);
        } else {
          bPut(1, 16); bPut(code - (15 << sl), 12);
        }
        if (!sl) sl = 1;
        if ((lvl < 0 ? -lvl : lvl) > (3 << (sl - 1)) && sl < 6) sl++;
      }
      const tz = _pos[0] + 1 - tot;
      if (tot < maxNum) (maxNum === 4 ? bPut(_CTZ_BITS[tot - 1][tz], _CTZ_LEN[tot - 1][tz]) : bPut(_TZ_BITS[tot - 1][tz], _TZ_LEN[tot - 1][tz]));
      let zl = tz;
      for (let i = 0; i < tot - 1 && zl > 0; i++) {
        const run = _pos[i] - _pos[i + 1] - 1, t = (zl < 7 ? zl : 7) - 1;
        bPut(_RUN_BITS[t][run], _RUN_LEN[t][run]);
        zl -= run;
      }
      return tot;
    };

    const encodeIntra = () => {
      const { qLmf, qLv, qLmf0, qLv0, qLf, qLqb, qLsh, qLshDC, qCmf, qCv, qCmf0, qCv0, qCf, qCqb, qCsh } = cur;
      tcY.fill(0); tcU.fill(0); tcV.fill(0);

      for (let my = 0; my < mbH; my++) {
        const hasT = my > 0, y0 = my << 4, cy0 = my << 3;
        for (let mx = 0; mx < mbW; mx++) {
          const hasL = mx > 0, x0 = mx << 4, cx0 = mx << 3;
          let pred = 128;
          if (hasL || hasT) {
            let s = 0, c = 0;
            if (hasT) { const o = (y0 - 1) * cw + x0; for (let i = 0; i < 16; i++) s += RY[o + i]; c += 16; }
            if (hasL) { for (let i = 0; i < 16; i++) s += RY[(y0 + i) * cw + x0 - 1]; c += 16; }
            pred = c === 32 ? (s + 16) >> 5 : (s + 8) >> 4;
          }
          let anyAC = false;
          for (let by = 0; by < 4; by++) {
            const by4 = by << 2;
            for (let bx = 0; bx < 4; bx++) {
              const bx4 = bx << 2;
              for (let y = 0; y < 4; y++) {
                const o = (y0 + by4 + y) * cw + x0 + bx4, ro = y << 2;
                res[ro] = Y[o] - pred; res[ro + 1] = Y[o + 1] - pred;
                res[ro + 2] = Y[o + 2] - pred; res[ro + 3] = Y[o + 3] - pred;
              }
              fwd4(res, Wc);
              dcm[by4 + bx] = Wc[0];
              const blk = acL[by4 + bx];
              for (let k = 1; k < 16; k++) {
                const pz = _H264_ZZ[k], wv = Wc[pz];
                let z = ((wv < 0 ? -wv : wv) * qLmf[pz] + qLf) >> qLqb;
                if (z > 2000) z = 2000;
                blk[k - 1] = wv < 0 ? -z : z;
                if (z) anyAC = true;
              }
            }
          }
          for (let i = 0; i < 4; i++) {
            const j = i << 2, a = dcm[j], bq = dcm[j + 1], c = dcm[j + 2], d = dcm[j + 3];
            T[j] = a + bq + c + d; T[j + 1] = a + bq - c - d; T[j + 2] = a - bq - c + d; T[j + 3] = a - bq + c - d;
          }
          for (let i = 0; i < 4; i++) {
            const a = T[i], bq = T[4 + i], c = T[8 + i], d = T[12 + i];
            dcz[i] = a + bq + c + d; dcz[4 + i] = a + bq - c - d; dcz[8 + i] = a - bq - c + d; dcz[12 + i] = a - bq + c - d;
          }
          for (let i = 0; i < 16; i++) {
            const v = dcz[i];
            let z = ((v < 0 ? -v : v) * qLmf0 + (qLf << 2)) >> (qLqb + 2);
            if (z > 2000) z = 2000;
            dcz[i] = v < 0 ? -z : z;
          }
          for (let k = 0; k < 16; k++) dcLev[k] = dcz[_H264_ZZ[k]];

          let cbpC = 0;
          for (let pp = 0; pp < 2; pp++) {
            const S = pp === 0 ? U : V, R = pp === 0 ? RU : RV;
            let sT0 = 0, sT1 = 0, sL0 = 0, sL1 = 0;
            if (hasT) {
              const o = (cy0 - 1) * hw + cx0;
              sT0 = R[o] + R[o + 1] + R[o + 2] + R[o + 3];
              sT1 = R[o + 4] + R[o + 5] + R[o + 6] + R[o + 7];
            }
            if (hasL) {
              const o = cy0 * hw + cx0 - 1;
              sL0 = R[o] + R[o + hw] + R[o + 2 * hw] + R[o + 3 * hw];
              sL1 = R[o + 4 * hw] + R[o + 5 * hw] + R[o + 6 * hw] + R[o + 7 * hw];
            }
            const pc = cPred[pp];
            pc[0] = hasT && hasL ? (sT0 + sL0 + 4) >> 3 : hasT ? (sT0 + 2) >> 2 : hasL ? (sL0 + 2) >> 2 : 128;
            pc[1] = hasT ? (sT1 + 2) >> 2 : hasL ? (sL0 + 2) >> 2 : 128;
            pc[2] = hasL ? (sL1 + 2) >> 2 : hasT ? (sT0 + 2) >> 2 : 128;
            pc[3] = hasT && hasL ? (sT1 + sL1 + 4) >> 3 : hasT ? (sT1 + 2) >> 2 : hasL ? (sL1 + 2) >> 2 : 128;
            const dcv = dcC[pp];
            for (let bi = 0; bi < 4; bi++) {
              const bx4 = (bi & 1) << 2, by4 = (bi >> 1) << 2, p0 = pc[bi];
              for (let y = 0; y < 4; y++) {
                const o = (cy0 + by4 + y) * hw + cx0 + bx4, ro = y << 2;
                res[ro] = S[o] - p0; res[ro + 1] = S[o + 1] - p0;
                res[ro + 2] = S[o + 2] - p0; res[ro + 3] = S[o + 3] - p0;
              }
              fwd4(res, Wc);
              dcv[bi] = Wc[0];
              const blk = acC[pp][bi];
              for (let k = 1; k < 16; k++) {
                const pz = _H264_ZZ[k], wv = Wc[pz];
                let z = ((wv < 0 ? -wv : wv) * qCmf[pz] + qCf) >> qCqb;
                if (z > 2000) z = 2000;
                blk[k - 1] = wv < 0 ? -z : z;
                if (z) cbpC = 2;
              }
            }
            const d0 = dcv[0], d1 = dcv[1], d2 = dcv[2], d3 = dcv[3];
            for (let i = 0; i < 4; i++) {
              const cv = i === 0 ? d0 + d1 + d2 + d3 : i === 1 ? d0 - d1 + d2 - d3 : i === 2 ? d0 + d1 - d2 - d3 : d0 - d1 - d2 + d3;
              let z = ((cv < 0 ? -cv : cv) * qCmf0 + (qCf << 1)) >> (qCqb + 1);
              if (z > 2000) z = 2000;
              dcv[i] = cv < 0 ? -z : z;
              if (z && cbpC < 1) cbpC = 1;
            }
          }

          bUe(1 + 2 + (cbpC << 2) + (anyAC ? 12 : 0)); bUe(0); bSe(0);
          writeBlock(dcLev, 16, 16, nCof(tcY, gw, mx << 2, my << 2));
          if (anyAC) {
            for (let bi = 0; bi < 16; bi++) {
              const lx = _LOX[bi], ly = _LOY[bi], gx = (mx << 2) + lx, gy = (my << 2) + ly;
              tcY[gy * gw + gx] = writeBlock(acL[(ly << 2) + lx], 15, 15, nCof(tcY, gw, gx, gy));
            }
          }
          if (cbpC > 0) { writeBlock(dcC[0], 4, 4, -1); writeBlock(dcC[1], 4, 4, -1); }
          if (cbpC === 2) {
            for (let pp = 0; pp < 2; pp++) {
              const tc = pp === 0 ? tcU : tcV;
              for (let bi = 0; bi < 4; bi++) {
                const gx = (mx << 1) + (bi & 1), gy = (my << 1) + (bi >> 1);
                tc[gy * cgw + gx] = writeBlock(acC[pp][bi], 15, 15, nCof(tc, cgw, gx, gy));
              }
            }
          }

          for (let k = 0; k < 16; k++) m[_H264_ZZ[k]] = dcLev[k];
          for (let i = 0; i < 4; i++) {
            const j = i << 2, a = m[j], bq = m[j + 1], c = m[j + 2], d = m[j + 3];
            T[j] = a + bq + c + d; T[j + 1] = a + bq - c - d; T[j + 2] = a - bq - c + d; T[j + 3] = a - bq + c - d;
          }
          for (let i = 0; i < 4; i++) {
            const a = T[i], bq = T[4 + i], c = T[8 + i], d = T[12 + i];
            f2[i] = a + bq + c + d; f2[4 + i] = a + bq - c - d; f2[8 + i] = a - bq - c + d; f2[12 + i] = a - bq + c - d;
          }
          for (let bi = 0; bi < 16; bi++) {
            const ox = x0 + ((bi & 3) << 2), oy = y0 + ((bi >> 2) << 2);
            const dc = ((f2[bi] * qLv0) << qLshDC);
            if (!anyAC) {
              const v = clip(pred + ((dc + 32) >> 6));
              for (let y = 0; y < 4; y++) { const o = (oy + y) * cw + ox; RY[o] = v; RY[o + 1] = v; RY[o + 2] = v; RY[o + 3] = v; }
            } else {
              dq.fill(0); dq[0] = dc;
              const blk = acL[bi];
              for (let k = 1; k < 16; k++) { const cv = blk[k - 1]; if (cv) { const pz = _H264_ZZ[k]; dq[pz] = (cv * qLv[pz]) << qLsh; } }
              inv4(dq, rec);
              for (let y = 0; y < 4; y++) {
                const o = (oy + y) * cw + ox, ro = y << 2;
                RY[o] = clip(pred + rec[ro]); RY[o + 1] = clip(pred + rec[ro + 1]);
                RY[o + 2] = clip(pred + rec[ro + 2]); RY[o + 3] = clip(pred + rec[ro + 3]);
              }
            }
          }
          for (let pp = 0; pp < 2; pp++) {
            const R = pp === 0 ? RU : RV, pc = cPred[pp], l = dcC[pp];
            const l0 = l[0], l1 = l[1], l2 = l[2], l3 = l[3];
            for (let bi = 0; bi < 4; bi++) {
              const fv = bi === 0 ? l0 + l1 + l2 + l3 : bi === 1 ? l0 - l1 + l2 - l3 : bi === 2 ? l0 + l1 - l2 - l3 : l0 - l1 - l2 + l3;
              const dc = cbpC > 0 ? (((fv * qCv0) << qCsh) >> 1) : 0;
              const ox = cx0 + ((bi & 1) << 2), oy = cy0 + ((bi >> 1) << 2), p0 = pc[bi];
              if (cbpC !== 2) {
                const v = clip(p0 + ((dc + 32) >> 6));
                for (let y = 0; y < 4; y++) { const o = (oy + y) * hw + ox; R[o] = v; R[o + 1] = v; R[o + 2] = v; R[o + 3] = v; }
              } else {
                dq.fill(0); dq[0] = dc;
                const blk = acC[pp][bi];
                for (let k = 1; k < 16; k++) { const cv = blk[k - 1]; if (cv) { const pz = _H264_ZZ[k]; dq[pz] = (cv * qCv[pz]) << qCsh; } }
                inv4(dq, rec);
                for (let y = 0; y < 4; y++) {
                  const o = (oy + y) * hw + ox, ro = y << 2;
                  R[o] = clip(p0 + rec[ro]); R[o + 1] = clip(p0 + rec[ro + 1]);
                  R[o + 2] = clip(p0 + rec[ro + 2]); R[o + 3] = clip(p0 + rec[ro + 3]);
                }
              }
            }
          }
        }
      }
    };

    const encodeP = () => {
      const { qLmf, qLv, qLfi, qLqb, qLsh, qCmf, qCv, qCmf0, qCv0, qCfi, qCqb, qCsh, safeD, safeDL, safeDC } = cur;
      tcY.fill(0); tcU.fill(0); tcV.fill(0);
      let skipRun = 0;

      for (let my = 0; my < mbH; my++) {
        const y0 = my << 4, cy0 = my << 3;
        for (let mx = 0; mx < mbW; mx++) {
          const x0 = mx << 4, cx0 = mx << 3;
          let mxd = 0;
          for (let y = 0; y < 16 && mxd <= safeD; y++) {
            const o = (y0 + y) * cw + x0;
            for (let x = 0; x < 16; x++) { let d = Y[o + x] - RY[o + x]; if (d < 0) d = -d; if (d > mxd) mxd = d; }
          }
          for (let y = 0; y < 8 && mxd <= safeD; y++) {
            const o = (cy0 + y) * hw + cx0;
            for (let x = 0; x < 8; x++) {
              let d = U[o + x] - RU[o + x]; if (d < 0) d = -d; if (d > mxd) mxd = d;
              d = V[o + x] - RV[o + x]; if (d < 0) d = -d; if (d > mxd) mxd = d;
            }
          }
          if (mxd <= safeD) { skipRun++; continue; }

          let cbpL = 0;
          for (let bi = 0; bi < 16; bi++) {
            const ox = x0 + ((bi & 3) << 2), oy = y0 + ((bi >> 2) << 2);
            let mb = 0;
            for (let y = 0; y < 4; y++) {
              const o = (oy + y) * cw + ox, ro = y << 2;
              const e0 = Y[o] - RY[o], e1 = Y[o + 1] - RY[o + 1], e2 = Y[o + 2] - RY[o + 2], e3 = Y[o + 3] - RY[o + 3];
              res[ro] = e0; res[ro + 1] = e1; res[ro + 2] = e2; res[ro + 3] = e3;
              const m0 = e0 < 0 ? -e0 : e0, m1 = e1 < 0 ? -e1 : e1, m2 = e2 < 0 ? -e2 : e2, m3 = e3 < 0 ? -e3 : e3;
              if (m0 > mb) mb = m0; if (m1 > mb) mb = m1; if (m2 > mb) mb = m2; if (m3 > mb) mb = m3;
            }
            if (mb <= safeDL) { nzL[bi] = 0; lvL[bi].fill(0); continue; }
            fwd4(res, Wc);
            const lv = lvL[bi];
            let nz = 0;
            for (let k = 0; k < 16; k++) {
              const pz = _H264_ZZ[k], wv = Wc[pz];
              let z = ((wv < 0 ? -wv : wv) * qLmf[pz] + qLfi) >> qLqb;
              if (z > 2000) z = 2000;
              lv[k] = wv < 0 ? -z : z;
              nz |= z;
            }
            nzL[bi] = nz ? 1 : 0;
            if (nz) cbpL |= 1 << (((bi >> 3) << 1) + ((bi & 3) >> 1));
          }
          let cbpC = 0;
          for (let pp = 0; pp < 2; pp++) {
            const S = pp === 0 ? U : V, R = pp === 0 ? RU : RV, dcv = dcC[pp];
            for (let bi = 0; bi < 4; bi++) {
              const ox = cx0 + ((bi & 1) << 2), oy = cy0 + ((bi >> 1) << 2);
              let mb = 0, sm = 0;
              for (let y = 0; y < 4; y++) {
                const o = (oy + y) * hw + ox, ro = y << 2;
                const e0 = S[o] - R[o], e1 = S[o + 1] - R[o + 1], e2 = S[o + 2] - R[o + 2], e3 = S[o + 3] - R[o + 3];
                res[ro] = e0; res[ro + 1] = e1; res[ro + 2] = e2; res[ro + 3] = e3;
                sm += e0 + e1 + e2 + e3;
                const m0 = e0 < 0 ? -e0 : e0, m1 = e1 < 0 ? -e1 : e1, m2 = e2 < 0 ? -e2 : e2, m3 = e3 < 0 ? -e3 : e3;
                if (m0 > mb) mb = m0; if (m1 > mb) mb = m1; if (m2 > mb) mb = m2; if (m3 > mb) mb = m3;
              }
              const blk = acC[pp][bi];
              if (mb <= safeDC) { dcv[bi] = sm; blk.fill(0); continue; }
              fwd4(res, Wc);
              dcv[bi] = Wc[0];
              for (let k = 1; k < 16; k++) {
                const pz = _H264_ZZ[k], wv = Wc[pz];
                let z = ((wv < 0 ? -wv : wv) * qCmf[pz] + qCfi) >> qCqb;
                if (z > 2000) z = 2000;
                blk[k - 1] = wv < 0 ? -z : z;
                if (z) cbpC = 2;
              }
            }
            const d0 = dcv[0], d1 = dcv[1], d2 = dcv[2], d3 = dcv[3];
            for (let i = 0; i < 4; i++) {
              const cv = i === 0 ? d0 + d1 + d2 + d3 : i === 1 ? d0 - d1 + d2 - d3 : i === 2 ? d0 + d1 - d2 - d3 : d0 - d1 - d2 + d3;
              let z = ((cv < 0 ? -cv : cv) * qCmf0 + (qCfi << 1)) >> (qCqb + 1);
              if (z > 2000) z = 2000;
              dcv[i] = cv < 0 ? -z : z;
              if (z && cbpC < 1) cbpC = 1;
            }
          }
          if (!cbpL && !cbpC) { skipRun++; continue; }

          bUe(skipRun); skipRun = 0;
          bUe(0); bSe(0); bSe(0);
          bUe(_INTER_CBP_CODE[cbpL | (cbpC << 4)]);
          bSe(0);
          for (let i8 = 0; i8 < 4; i8++) {
            if (!((cbpL >> i8) & 1)) continue;
            for (let j = 0; j < 4; j++) {
              const blk = (i8 << 2) + j, lx = _LOX[blk], ly = _LOY[blk], gx = (mx << 2) + lx, gy = (my << 2) + ly;
              tcY[gy * gw + gx] = writeBlock(lvL[(ly << 2) + lx], 16, 16, nCof(tcY, gw, gx, gy));
            }
          }
          if (cbpC > 0) { writeBlock(dcC[0], 4, 4, -1); writeBlock(dcC[1], 4, 4, -1); }
          if (cbpC === 2) {
            for (let pp = 0; pp < 2; pp++) {
              const tc = pp === 0 ? tcU : tcV;
              for (let bi = 0; bi < 4; bi++) {
                const gx = (mx << 1) + (bi & 1), gy = (my << 1) + (bi >> 1);
                tc[gy * cgw + gx] = writeBlock(acC[pp][bi], 15, 15, nCof(tc, cgw, gx, gy));
              }
            }
          }

          for (let bi = 0; bi < 16; bi++) {
            if (!nzL[bi]) continue;
            const lv = lvL[bi];
            for (let k = 0; k < 16; k++) { const pz = _H264_ZZ[k]; dq[pz] = (lv[k] * qLv[pz]) << qLsh; }
            inv4(dq, rec);
            const ox = x0 + ((bi & 3) << 2), oy = y0 + ((bi >> 2) << 2);
            for (let y = 0; y < 4; y++) {
              const o = (oy + y) * cw + ox, ro = y << 2;
              RY[o] = clip(RY[o] + rec[ro]); RY[o + 1] = clip(RY[o + 1] + rec[ro + 1]);
              RY[o + 2] = clip(RY[o + 2] + rec[ro + 2]); RY[o + 3] = clip(RY[o + 3] + rec[ro + 3]);
            }
          }
          if (cbpC > 0) {
            for (let pp = 0; pp < 2; pp++) {
              const R = pp === 0 ? RU : RV, l = dcC[pp];
              const l0 = l[0], l1 = l[1], l2 = l[2], l3 = l[3];
              for (let bi = 0; bi < 4; bi++) {
                const fv = bi === 0 ? l0 + l1 + l2 + l3 : bi === 1 ? l0 - l1 + l2 - l3 : bi === 2 ? l0 + l1 - l2 - l3 : l0 - l1 - l2 + l3;
                const dc = ((fv * qCv0) << qCsh) >> 1;
                dq.fill(0); dq[0] = dc;
                let any = dc !== 0;
                if (cbpC === 2) {
                  const blk = acC[pp][bi];
                  for (let k = 1; k < 16; k++) { const cv = blk[k - 1]; if (cv) { const pz = _H264_ZZ[k]; dq[pz] = (cv * qCv[pz]) << qCsh; any = true; } }
                }
                if (!any) continue;
                inv4(dq, rec);
                const ox = cx0 + ((bi & 1) << 2), oy = cy0 + ((bi >> 1) << 2);
                for (let y = 0; y < 4; y++) {
                  const o = (oy + y) * hw + ox, ro = y << 2;
                  R[o] = clip(R[o] + rec[ro]); R[o + 1] = clip(R[o + 1] + rec[ro + 1]);
                  R[o + 2] = clip(R[o + 2] + rec[ro + 2]); R[o + 3] = clip(R[o + 3] + rec[ro + 3]);
                }
              }
            }
          }
        }
      }
      if (skipRun > 0) bUe(skipRun);
    };

    const sceneCut = () => {
      let sum = 0, cnt = 0;
      for (let y = 0; y < ch; y += 4) {
        const o = y * cw;
        for (let x = 0; x < cw; x += 4) { const d = Y[o + x] - RY[o + x]; sum += d < 0 ? -d : d; cnt++; }
      }
      return sum / cnt > 24;
    };

    const extendLast = (delayCs) => {
      if (!samples.length) return false;
      samples[samples.length - 1].dur += Math.max(1, delayCs | 0);
      return true;
    };

    const addFrame = (delayCs, forceIntra = false, qp = -1) => {
      if (qp >= 0) cur = tabFor(qp);
      const intra = forceIntra || !hasRef || sceneCut();
      lastIntra = intra;
      rbspLen = 0; bAcc = 0; bN = 0;
      if (intra) {
        bUe(0); bUe(7); bUe(0); bPut(0, 4); bUe(samples.length & 0xffff);
        bPut(0, 1); bPut(0, 1); bSe(cur.qp - 26); bUe(1);
        encodeIntra();
        fnum = 1;
      } else {
        bUe(0); bUe(5); bUe(0); bPut(fnum, 4);
        bPut(0, 1); bPut(0, 1); bPut(0, 1); bSe(cur.qp - 26); bUe(1);
        encodeP();
        fnum = (fnum + 1) & 15;
      }

      hasRef = true;
      bPut(1, 1);
      if (bN) bPut(0, 8 - bN);
      const needNal = 5 + rbspLen + (rbspLen >> 1) + 4;
      if (nalBuf.length < needNal) nalBuf = new Uint8Array(needNal);
      nalBuf[4] = intra ? 0x65 : 0x41;
      let o = 5, zeros = 0;
      for (let i = 0; i < rbspLen; i++) {
        const by = rbspBuf[i];
        if (zeros >= 2 && by <= 3) { nalBuf[o++] = 3; zeros = 0; }
        nalBuf[o++] = by;
        zeros = by === 0 ? zeros + 1 : 0;
      }
      wr32(nalBuf, 0, o - 4);
      const smp = nalBuf.slice(0, o);
      samples.push({ data: smp, dur: Math.max(1, delayCs | 0), sync: intra });
      total += smp.length;
      return total;
    };

    const finish = () => {
      const u32 = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
      const u16 = (v) => new Uint8Array([(v >>> 8) & 255, v & 255]);
      const cat = (...arr) => { const o = new Uint8Array(arr.reduce((n, x) => n + x.length, 0)); let q = 0; for (const x of arr) { o.set(x, q); q += x.length; } return o; };
      const full = (type, ver, parts) => makeBox(type, [u32(ver), ...parts]);
      const TS = 100, dur = samples.reduce((n, s) => n + s.dur, 0);
      const ftyp = makeBox("ftyp", [ascii("isom"), u32(512), ascii("isom"), ascii("iso2"), ascii("avc1"), ascii("mp41")]);
      const mdatHead = cat(u32(8 + total), ascii("mdat"));
      const matrix = cat(u32(0x10000),u32(0),u32(0),u32(0),u32(0x10000),u32(0),u32(0),u32(0),u32(0x40000000));
      const avcC = makeBox("avcC", [new Uint8Array([1,sps[1],sps[2],sps[3],0xff,0xe1]),u16(sps.length),sps,new Uint8Array([1]),u16(pps.length),pps]);
      const avc1 = makeBox("avc1", [new Uint8Array(6),u16(1),new Uint8Array(16),u16(w),u16(h),u32(0x480000),u32(0x480000),u32(0),u16(1),new Uint8Array(32),u16(0x18),u16(0xffff),avcC]);
      const runs = []; for (const s of samples) { const l = runs[runs.length - 1]; if (l && l[1] === s.dur) l[0]++; else runs.push([1, s.dur]); }
      const stts = full("stts",0,[u32(runs.length),...runs.map((r)=>cat(u32(r[0]),u32(r[1])))]);
      const syncIdx = []; samples.forEach((s, i) => { if (s.sync) syncIdx.push(i + 1); });
      const stss = full("stss",0,[u32(syncIdx.length),...syncIdx.map((i)=>u32(i))]);
      const stsc = full("stsc",0,[u32(1),u32(1),u32(samples.length),u32(1)]);
      const stsz = full("stsz",0,[u32(0),u32(samples.length),...samples.map((s)=>u32(s.data.length))]);
      const stco = full("stco",0,[u32(1),u32(ftyp.length+8)]);
      const minf = makeBox("minf",[full("vmhd",1,[new Uint8Array(8)]),makeBox("dinf",[full("dref",0,[u32(1),full("url ",1,[])])]),makeBox("stbl",[full("stsd",0,[u32(1),avc1]),stts,stss,stsc,stsz,stco])]);
      const mdia = makeBox("mdia",[full("mdhd",0,[u32(0),u32(0),u32(TS),u32(dur),u16(0x55c4),u16(0)]),full("hdlr",0,[u32(0),ascii("vide"),new Uint8Array(12),new Uint8Array([86,105,100,101,111,0])]),minf]);
      const trak = makeBox("trak",[full("tkhd",3,[u32(0),u32(0),u32(1),u32(0),u32(dur),new Uint8Array(8),u16(0),u16(0),u16(0),u16(0),matrix,u32(w<<16),u32(h<<16)]),mdia]);
      const moov = makeBox("moov",[full("mvhd",0,[u32(0),u32(0),u32(TS),u32(dur),u32(0x10000),u16(0x100),new Uint8Array(10),matrix,new Uint8Array(24),u32(2)]),trak]);
      const out = new Uint8Array(ftyp.length + mdatHead.length + total + moov.length);
      let pp = 0; out.set(ftyp, pp); pp += ftyp.length; out.set(mdatHead, pp); pp += mdatHead.length;
      for (const s of samples) { out.set(s.data, pp); pp += s.data.length; } out.set(moov, pp);
      return out;
    };
    return { Y, U, V, RY, RU, RV, cw, ch, hw, hh, addFrame, extendLast, finish, get count() { return samples.length; }, get bytes() { return total; }, get lastIntra() { return lastIntra; } };

  };

  function sampleUgoiraFrames(frames, maxFrames = 45) {
    const list = Array.isArray(frames) ? frames : [];
    if (!list.length) return [];
    const step = Math.max(1, Math.ceil(list.length / maxFrames));
    const picked = [];
    for (let i = 0; i < list.length && picked.length < maxFrames; i += step) {
      const f = list[i];
      const delayMs = Number(f?.delay ?? 40);
      const delayCs = Math.max(2, Math.round(delayMs / 10) * (step > 1 ? step : 1));
      picked.push({ file: f.file, delayCs });
    }
    return picked;
  }

  function encodeGif89a(w, h, frames) {
    const out = [];
    const push = (...bytes) => out.push(...bytes);
    const pushStr = (s) => {
      for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 255);
    };
    const pushU16 = (v) => out.push(v & 255, (v >>> 8) & 255);

    pushStr("GIF89a");
    pushU16(w);
    pushU16(h);
    push(0x70, 0x00, 0x00); // global color table flag off, aspect 0
    push(0x21, 0xff, 0x0b);
    pushStr("NETSCAPE2.0");
    push(0x03, 0x01, 0x00, 0x00, 0x00); // infinite loop

    // Palette 3-3-2 RGB (256 couleurs) sur la demi-résolution pour rester léger
    const palette = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const r = (i >>> 5) & 7;
      const g = (i >>> 2) & 7;
      const b = i & 3;
      palette[i * 3] = Math.round((r * 255) / 7);
      palette[i * 3 + 1] = Math.round((g * 255) / 7);
      palette[i * 3 + 2] = Math.round((b * 255) / 3);
    }

    const lzwEncode = (minCodeSize, indices) => {
      const clearCode = 1 << minCodeSize;
      const eoiCode = clearCode + 1;
      let codeSize = minCodeSize + 1;
      let nextCode = eoiCode + 1;
      let dict = new Map();

      const resetDict = () => {
        dict = new Map();
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      };

      const bytes = [];
      let acc = 0;
      let bits = 0;
      const writeCode = (code) => {
        acc |= code << bits;
        bits += codeSize;
        while (bits >= 8) {
          bytes.push(acc & 255);
          acc >>>= 8;
          bits -= 8;
        }
      };

      resetDict();
      writeCode(clearCode);

      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 12) | k;
        const hit = dict.get(key);
        if (hit !== undefined) {
          prefix = hit;
        } else {
          writeCode(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
          } else {
            writeCode(clearCode);
            resetDict();
          }
          prefix = k;
        }
      }
      writeCode(prefix);
      writeCode(eoiCode);
      if (bits > 0) bytes.push(acc & 255);

      const blocks = [];
      for (let p = 0; p < bytes.length; p += 255) {
        const chunk = bytes.slice(p, Math.min(bytes.length, p + 255));
        blocks.push(chunk.length, ...chunk);
      }
      blocks.push(0x00);
      return blocks;
    };

    for (const fr of frames) {
      // Graphic Control Extension (dispose = 2, delayCs)
      push(0x21, 0xf9, 0x04, 0x08);
      pushU16(fr.delayCs);
      push(0x00, 0x00);

      // Image Descriptor + Local Color Table (256 entries)
      push(0x2c, 0x00, 0x00, 0x00, 0x00);
      pushU16(fr.w);
      pushU16(fr.h);
      push(0x87); // LCT flag + size 256
      for (let i = 0; i < palette.length; i++) out.push(palette[i]);

      const pxCount = fr.w * fr.h;
      const idx = new Uint8Array(pxCount);
      const rgb = fr.rgb;
      for (let i = 0, p = 0; i < pxCount; i++, p += 3) {
        const r = (rgb[p] * 7 + 127) >> 8;
        const g = (rgb[p + 1] * 7 + 127) >> 8;
        const b = (rgb[p + 2] * 3 + 127) >> 8;
        idx[i] = (r << 5) | (g << 2) | b;
      }

      push(0x08);
      const lzw = lzwEncode(8, idx);
      for (let i = 0; i < lzw.length; i++) out.push(lzw[i]);
    }

    push(0x3b);
    return new Uint8Array(out);
  }

  async function ugoiraZipToGif(zipBytes, ugoiraMeta, maxGifBytes, job, onProgress) {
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
      if (f0.w < 16 || f0.h < 16) return null;
      const picked = sampleUgoiraFrames(ugoiraMeta.frames, 36);
      const frames = [];
      for (let i = 0; i < picked.length; i++) {
        job?.check();
        const entry = fileMap.get(picked[i].file);
        if (!entry) return null;
        const decoded = decodeJpegHalf(entry.data, null);
        if (decoded.w !== f0.w || decoded.h !== f0.h) return null;
        frames.push({ w: decoded.w, h: decoded.h, rgb: decoded.rgb, delayCs: picked[i].delayCs });
        if (onProgress) onProgress(Math.min(90, Math.floor(((i + 1) * 90) / picked.length)));
        await yieldUi();
      }
      const gif = encodeGif89a(f0.w, f0.h, frames);
      if (onProgress) onProgress(99);
      return gif.length <= maxGifBytes ? gif : null;
    } catch (e) {
      if (e?.message === CANCELLED || job?.cancelled) throw e;
      throw new Error(`GIF encode failed: ${e?.message || String(e)}`);
    }

  }


  const MAX_UGOIRA_FRAMES = Infinity;

  async function ugoiraZipToMp4(zipBytes, ugoiraMeta, maxMp4Bytes, job, onProgress, isHd) { if (isHd === undefined) isHd = false;
    if (!zipBytes || !ugoiraMeta?.frames?.length) return null;
    if (ugoiraMeta.mimeType && !/jpeg|jpg/i.test(ugoiraMeta.mimeType)) return null;
    const fileMap = await parseZipStoreMap(zipBytes);
    if (!fileMap) return null;
    const list = ugoiraMeta.frames.filter((f) => fileMap.has(f.file));
    if (!list.length) return null;
    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    const log2 = Math.log2 || ((v) => Math.log(v) / Math.LN2);
    const sameBytes = (a, b) => {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    };
    const dataOf = (file) => fileMap.get(file).data;
    const qpMin = isHd ? 20 : 18, qpMax = isHd ? 44 : 42;

    const encodeAbr = async (picked, same, W, H, budget, startQp) => {
      const n = picked.length;
      const remUniq = new Int32Array(n + 1);
      for (let i = n - 1; i >= 0; i--) remUniq[i] = remUniq[i + 1] + (same[i] ? 0 : 1);
      const wr = H264Mp4Writer(W, H, startQp);
      let qp = startQp, avg = 0, nP = 0, prev = 0, coded = 0, lastYield = Date.now(), lastToast = 0;
      for (let i = 0; i < n; i++) {
        job?.check();
        if (same[i] && wr.extendLast(picked[i].delayCs)) continue;
        decodeJpegToYuv420(dataOf(picked[i].file), wr.Y, wr.U, wr.V, W, H, wr.cw, wr.ch, wr.hw, wr.hh);
        const total = wr.addFrame(picked[i].delayCs, false, coded === 0 ? Math.max(qpMin, qp - 4) : qp);
        const fsz = total - prev;
        prev = total;
        coded++;
        if (total + 4096 > maxMp4Bytes) return { over: true };
        if (coded > 1 && !wr.lastIntra) {
          const norm = fsz * Math.pow(2, (qp - 26) / 6);
          const w = Math.max(0.15, 1 / (nP + 1));
          avg = nP ? avg * (1 - w) + norm * w : norm;
          nP++;
        }
        const rem = remUniq[i + 1];
        if (rem > 0 && nP >= 2) {
          const avail = budget - total;
          const want = avail > 0 ? 26 - 6 * log2(avail / (rem * Math.max(avg, 1))) : 99;
          if (coded >= 6 && want > qpMax + 4) return { hopeless: true };
          const target = Math.max(qpMin, Math.min(qpMax, Math.round(want)));
          qp += Math.max(-2, Math.min(2, target - qp));
        }
        const now = Date.now();
        if (i === n - 1 || now - lastYield >= 120) {
          lastYield = now;
          if (onProgress && (now - lastToast >= 500 || i === n - 1)) {
            lastToast = now;
            const pct = Math.floor(((i + 1) * 100) / n);
            onProgress(pct, `MP4 ${pct}%`);
          }
          await yieldUi();
        }
      }
      if (onProgress) onProgress(100, `MP4 100%`);
      return { out: wr.finish() };
    };

    try {
      const baseCap = Math.min(list.length, MAX_UGOIRA_FRAMES);
      const capList = [...new Set([
        baseCap,
        Math.max(1, Math.floor(baseCap * 0.75)),
        Math.max(1, Math.floor(baseCap * 0.5)),
      ])];

      for (const maxFrames of capList) {
        const picked = [];
        for (let k = 0; k < maxFrames; k++) {
          const s = Math.floor((k * list.length) / maxFrames);
          const e = Math.floor(((k + 1) * list.length) / maxFrames);
          let delayMs = 0;
          for (let j = s; j < e; j++) delayMs += Number(list[j].delay ?? 40);
          picked.push({ file: list[s].file, delayCs: Math.max(1, Math.round(delayMs / 10)) });
        }

        let s0, sLast;
        try {
          s0 = probeJpegSize(dataOf(picked[0].file));
          sLast = probeJpegSize(dataOf(picked[picked.length - 1].file));
        } catch (_) { break; }
        const W = s0.w & ~1, H = s0.h & ~1;
        if (W < 16 || H < 16 || s0.w !== sLast.w || s0.h !== sLast.h) break;

        const same = picked.map((p, i) => i > 0 && sameBytes(dataOf(p.file), dataOf(picked[i - 1].file)));
        let budget = maxMp4Bytes * 0.93 - 8192;
        const startQp = Math.max(qpMin, Math.min(30, Math.round(qpMin + 6 * log2(Math.max(1, zipBytes.length / Math.max(budget, 1))))));
        for (let attempt = 0; attempt < 3; attempt++) {
          const r = await encodeAbr(picked, same, W, H, budget, startQp);
          if (r.hopeless) break;
          if (r.out && r.out.length <= maxMp4Bytes) return r.out;
          budget *= r.out ? Math.min(0.97, (maxMp4Bytes * 0.95) / r.out.length) : 0.82;
        }
      }
      return null;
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
      const buildUgoira = async (src, jb, cachedZip, limitOverride) => { if (cachedZip === undefined) cachedZip = null; if (limitOverride === undefined) limitOverride = maxBytes;
        const isHd = src !== ugoira.src;
        const maxZip = Math.min(Math.max(limitOverride * 2, 25 * MB), 60 * MB);
        let zipBytes = cachedZip;
        if (!zipBytes) {
          setProgress(t.downloading(0));
          let zipDl = null;
          let zipErr = "";
          try {
            zipDl = await pxDownload(
              src, baseName, maxZip, jb, (pct) => setProgress(t.downloading(pct)), PIXIV_UA, true
            );
          } catch (e) {
            if (e?.message === CANCELLED || jb?.cancelled) throw e;
            zipErr = `exception ${e?.message || String(e)}`;
          }
          jb?.check();
          if (!zipDl?.ok || !zipDl.bytes) {
            const tail = String(src).split("/").slice(-1)[0];
            const why = zipDl?.tooLarge
              ? `ZIP > ${(maxZip / MB).toFixed(0)} MB`
              : (zipErr || zipDl?.error || `result ${String(zipDl)}`);
            errorsLog?.push(`Pixiv ugoira zip (${tail}): ${why}`);
            return null;
          }
          zipBytes = zipDl.bytes;
        }

        for (const kind of wantVideo ? ["mp4", "gif"] : ["gif"]) {
          jb?.check();
          const name = kind === "mp4" ? "MP4" : "GIF";
          setProgress(`${name} 0%`);
          const onPct = (pct, lbl) => setProgress(lbl || `${name} ${pct}%`);
          const bytes = kind === "mp4"
            ? await ugoiraZipToMp4(zipBytes, ugoira, limitOverride, jb, onPct, isHd)
            : await ugoiraZipToGif(zipBytes, ugoira, Math.min(limitOverride, 8 * MB), jb, onPct);
          jb?.check();
          if (bytes && bytes.length && bytes.length <= limitOverride) {
            const ext = kind === "mp4" ? "mp4" : "gif";
            return {
              pixivUpload: true,
              readyFiles: [{ ok: true, bytes, size: bytes.length, mimeType: kind === "mp4" ? "video/mp4" : "image/gif", filename: `${baseName}.${ext}` }],
              maxBytes: limitOverride,
              rebuildAtLimit: (newLimit, retryJob) => buildUgoira(src, retryJob, zipBytes, newLimit),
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
      return null;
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
        const origDl = await pxDownload(p.orig, baseName, maxBytes, job, (pct) => setProgress(t.downloading(pct)));
        job?.check();
        if (origDl.ok) {
          return {
            pixivUpload: true,
            readyFiles: [origDl],
            maxBytes,
            rebuildAtLimit: (newLimit) => ({ pixivUpload: true, pages: [{ orig: p.orig, reg: p.reg, baseName }], maxBytes: newLimit }),
          };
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
        const regDl = await pxDownload(p.reg, baseName, maxBytes, job, (pct) => setProgress(t.downloading(pct)));
        job?.check();
        if (regDl.ok) {
          return {
            pixivUpload: true,
            readyFiles: [regDl],
            maxBytes,
            rebuildAtLimit: (newLimit) => ({ pixivUpload: true, pages: [{ orig: null, reg: p.reg, baseName }], maxBytes: newLimit }),
          };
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

  async function uploadPixivToDiscord(channelId, info, extraText, TokenStore, labelMB, replyPayload, job, spoiler = false) {
    if (!TokenStore?.getToken?.() && !getRestApi()) {
      throw new Error("Missing Discord auth token");
    }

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
      const pagePct = new Array(pages.length).fill(0);
      let lastDlUi = 0;
      const reportDl = (i, pct) => {
        pagePct[i] = Math.max(pagePct[i], pct);
        const avg = Math.floor(pagePct.reduce((s, v) => s + v, 0) / pages.length);
        const now = Date.now();
        if (now - lastDlUi >= 120 || avg >= 100) {
          lastDlUi = now;
          setProgress(t.downloading(avg));
        }
      };
      setProgress(t.downloading(0));
      const dlResults = await Promise.all(
        pages.map(async (p, i) => {
          job.check();
          const cb = (pct) => reportDl(i, pct);
          let dl = null;
          if (p.orig) {
            dl = await pxDownload(p.orig, p.baseName, info.maxBytes, job, cb, ua);
            job.check();
          }
          if ((!dl || !dl.ok) && p.reg) {
            dl = await pxDownload(p.reg, p.baseName, info.maxBytes, job, cb, ua);
            job.check();
          }
          reportDl(i, 100);
          return dl;
        })
      );
      for (const dl of dlResults) {
        if (dl?.ok) files.push(dl);
        else if (dl?.tooLarge) skipped++;
      }
    }

    if (!files.length) {
      if (skipped) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
      throw new Error("Pixiv: mirror unavailable");
    }

    const uploadFilesList = files.map((f) => ({
      ...f,
      filename: withSpoilerPrefix(f.filename, spoiler),
    }));

    setProgress(t.preparingUpload());
    const attRes = await discordJsonPost(
      `/channels/${channelId}/attachments`,
      {
        files: uploadFilesList.map((f, i) => ({ filename: f.filename, file_size: f.size, id: String(i) })),
      },
      TokenStore,
      job
    );
    if (attRes.status === 413) throw new Error(`File > ${labelMB} limit (HTTP 413)`);
    if (attRes.status !== 200 || !Array.isArray(attRes.data?.attachments)) {
      throw new Error(`Attachments HTTP ${attRes.status}: ${attRes.raw.slice(0, 160)}`);
    }
    const attachments = attRes.data.attachments;
    if (attachments.length !== uploadFilesList.length) {
      throw new Error("Attachments response mismatch");
    }

    const totalAll = Math.max(1, uploadFilesList.reduce((s, f) => s + f.size, 0));
    const sentByFile = new Array(uploadFilesList.length).fill(0);
    let maxSent = 0;
    let lastUi = 0;
    const reportUp = () => {
      const sum = sentByFile.reduce((s, v) => s + v, 0);
      const clamped = Math.min(totalAll, Math.max(0, sum));
      if (clamped > maxSent) maxSent = clamped;
      const now = Date.now();
      if (now - lastUi >= 120 || maxSent >= totalAll) {
        lastUi = now;
        setProgress(t.uploading(Math.min(100, Math.floor((maxSent * 100) / totalAll))));
      }
    };

    const uploadedMeta = await Promise.all(
      uploadFilesList.map(async (f, i) => {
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
                    if (e && e.lengthComputable) {
                      sentByFile[i] = sent + e.loaded;
                      reportUp();
                    }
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
          sentByFile[i] = sent;
          reportUp();
        }
        f.bytes = null;
        return { id: String(i), filename: f.filename, uploaded_filename: att.upload_filename };
      })
    );

    const msgRes = await discordJsonPost(
      `/channels/${channelId}/messages`,
      {
        content: extraText || "",
        attachments: uploadedMeta,
        ...(replyPayload || {}),
      },
      TokenStore,
      job
    );
    if (msgRes.status !== 200 && msgRes.status !== 201) {
      throw new Error(`Message HTTP ${msgRes.status}: ${msgRes.raw.slice(0, 160)}`);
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
  async function streamYouTubeToDiscord(channelId, info, extraText, TokenStore, labelMB, replyPayload, job, spoiler = false) {
    const token = TokenStore?.getToken?.();
    if (!token) throw new Error("Missing Discord auth token");
    const authHeaders = { Authorization: token, "Content-Type": "application/json" };
    const finalFilename = withSpoilerPrefix(info.filename, spoiler);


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
        body: JSON.stringify({ files: [{ filename: finalFilename, file_size: total, id: "0" }] }),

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
          attachments: [{ id: "0", filename: finalFilename, uploaded_filename: att.upload_filename }],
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

  function uploadToDiscord(channelId, files, extraText, TokenStore, labelMB, replyPayload, job, spoiler = false) {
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

      const names = files.map((f) => withSpoilerPrefix(f.filename, spoiler));
      const form = new FormData();
      files.forEach((f, i) => {
        form.append(`files[${i}]`, {
          uri: f.streamUrl,
          type: f.mimeType || "video/mp4",
          name: names[i],
        });
      });

      const payload = {
        content: extraText || "",
        attachments: files.map((f, i) => ({ id: String(i), filename: names[i] })),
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

      function formatElapsed(ms) {
        const s = Math.max(0, ms) / 1000;
        if (s < 60) return `${s.toFixed(1)}s`;
        const m = Math.floor(s / 60);
        const rem = (s % 60).toFixed(0).padStart(2, "0");
        return `${m}m${rem}s`;
      }

      function SendingBadge({ job }) {
        const spin = React.useRef(new Animated.Value(0)).current;
        const startedAt = React.useRef(job?.startedAt || Date.now()).current;
        const [label, setLabel] = React.useState(progressText);
        const [elapsed, setElapsed] = React.useState(() => formatElapsed(Date.now() - startedAt));

        React.useEffect(() => {
          progressSubs.add(setLabel);
          setLabel(progressText);
          return () => {
            progressSubs.delete(setLabel);
            scheduleToastReopen(job);
          };
        }, [job]);

        React.useEffect(() => {
          const tick = () => {
            if (job?.cancelled || job?.done) return;
            setElapsed(formatElapsed(Date.now() - startedAt));
          };
          tick();
          const id = setInterval(tick, 100);
          return () => clearInterval(id);
        }, [job, startedAt]);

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
              children: elapsed ? `${label} · ${elapsed}` : label,
            }),
            jsx(Pressable, {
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
      const TOAST_MAX_DURATION = 24 * 60 * 60 * 1000;
      let activeToastJob = null;
      let toastReopenTimer = null;
      let lastToastOpenAt = 0;
      let fastReopens = 0;

      function clearToastReopen() {
        if (toastReopenTimer) {
          clearTimeout(toastReopenTimer);
          toastReopenTimer = null;
        }
      }

      function openSendingToast(job) {
        if (!job || job.cancelled || job.done || activeToastJob !== job) return;
        lastToastOpenAt = Date.now();
        try {
          ToastActionCreators?.open?.("video-shrink-sending", {
            text: jsx(SendingBadge, { job }),
            variant: "default",
            duration: TOAST_MAX_DURATION,
          });
        } catch (_) {}
      }

      function showSendingToast(job) {
        clearToastReopen();
        activeToastJob = job;
        fastReopens = 0;
        openSendingToast(job);
      }

      function scheduleToastReopen(job) {
        if (!job || job.cancelled || job.done || activeToastJob !== job) return;
        if (Date.now() - lastToastOpenAt < 1000) {
          if (++fastReopens > 3) return;
        } else {
          fastReopens = 0;
        }
        clearToastReopen();
        toastReopenTimer = setTimeout(() => {
          toastReopenTimer = null;
          openSendingToast(job);
        }, 150);
      }

      function hideSendingToast(job) {
        if (job && activeToastJob && activeToastJob !== job) return;
        activeToastJob = null;
        clearToastReopen();
        try {
          ToastActionCreators?.close?.();
        } catch (_) {}
      }

      function showDoneToast(text, variant = "success", job = null) {
        activeToastJob = null;
        clearToastReopen();
        let finalText = text;
        if (variant === "success" && job?.startedAt) {
          finalText = `${text} · ${formatElapsed(Date.now() - job.startedAt)}`;
        }
        try {
          ToastActionCreators?.open?.("video-shrink-done", {
            text: finalText,
            icon,
            variant,
            duration: 2000,
          });
        } catch (_) {}
      }


      async function sendNormally(channelId, originalMessage, extraArgs) { if (extraArgs === undefined) extraArgs = [];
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

      async function sendResolvedMedia(channelId, mediaOrList, remainingText, originalMessage, extraArgs, profile, job, spoiler = false) {
        const replyPayload = buildReplyPayload(channelId, originalMessage, extraArgs);
        if (mediaOrList?.youtubeStream) {
          await streamYouTubeToDiscord(
            channelId,
            mediaOrList,
            remainingText || "",
            TokenStore,
            profile.labelMB,
            replyPayload,
            job,
            spoiler
          );
          return {};
        }

        if (mediaOrList?.pixivUpload) {
          if (typeof mediaOrList.lazy === "function") {
            const built = await mediaOrList.lazy(job);
            job.check();
            if (!built) throw new Error("Pixiv: could not build the selected quality");
            mediaOrList = built;
          }
          try {
            return await uploadPixivToDiscord(
              channelId,
              mediaOrList,
              remainingText || "",
              TokenStore,
              profile.labelMB,
              replyPayload,
              job,
              spoiler
            );
          } catch (e) {
            if (/HTTP 413/i.test(e?.message || "") && typeof mediaOrList.rebuildAtLimit === "function" && mediaOrList.maxBytes > 9.8 * MB) {
              const smaller = await mediaOrList.rebuildAtLimit(9.8 * MB, job);
              job.check();
              if (smaller) {
                return await uploadPixivToDiscord(
                  channelId,
                  smaller,
                  remainingText || "",
                  TokenStore,
                  profile.labelMB,
                  replyPayload,
                  job,
                  spoiler
                );
              }
            }
            throw e;
          }
        }

        const files = Array.isArray(mediaOrList) ? mediaOrList : [mediaOrList];
        await uploadToDiscord(
          channelId,
          files,
          remainingText || "",
          TokenStore,
          profile.labelMB,
          replyPayload,
          job,
          spoiler
        );
        return { skipped: mediaOrList?.skipped, truncated: mediaOrList?.truncated };
      }


      async function processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, preselectedMedia, spoiler) { if (extraArgs === undefined) extraArgs = []; if (preselectedMedia === undefined) preselectedMedia = null; if (spoiler === undefined) spoiler = false;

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
              promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, null, spoiler);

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
            promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, result, spoiler);
            return;
          }

          const notesInfo = await sendResolvedMedia(
            channelId,
            result,
            remainingText,
            originalMessage,
            extraArgs,
            profile,
            job,
            spoiler
          );


          hideSendingToast();
          const notes = [];
          if (notesInfo.skipped) notes.push(t.tooLarge(notesInfo.skipped));
          if (notesInfo.truncated) notes.push(t.firstOnly(MAX_FILES));
          showDoneToast(
            notes.length ? t.sentWithNotes(notes.join(", ")) : t.sent(),
            "success",
            job
          );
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
          job.done = true;
          if (activeToastJob === job) hideSendingToast(job);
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

      function promptTooLarge(channelId, videoUrl, remainingText, originalMessage, extraArgs, profile, qualityInfo, spoiler = false) {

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
            processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, alternatives[0].media, spoiler);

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
                  processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, alt.media, spoiler);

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
        const DText = Design.Text;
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

        function SpoilerPromptModal() {
          const [spoiler, setSpoiler] = React.useState(false);
          return jsx(AlertModal, {
            title: t.detectTitle(),
            extraContent: jsxs(View, {
              style: { gap: 12 },
              children: [
                jsx(DText, {
                  variant: "text-sm/normal",
                  children: t.detectBody(),
                }),
                jsxs(Pressable, {
                  onPress: () => setSpoiler((v) => !v),
                  style: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, paddingVertical: 2 },
                  children: [
                    jsx(View, {
                      style: {
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        borderWidth: 1.5,
                        borderColor: spoiler ? "#5865F2" : "#80848E",
                        backgroundColor: spoiler ? "#5865F2" : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      children: spoiler
                        ? jsx(Text, { style: { color: "#FFFFFF", fontSize: 12, fontWeight: "700", lineHeight: 14 }, children: "\u2713" })
                        : null,
                    }),
                    jsx(DText, {
                      variant: "text-sm/medium",
                      children: t.spoiler(),
                    }),
                  ],
                }),
              ],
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
                      processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs, null, spoiler);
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
          });
        }

        AlertActionCreators.openAlert("video-shrink-prompt", jsx(SpoilerPromptModal, {}));
      }


      cleanup(() => {
        activeToastJob = null;
        clearToastReopen();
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