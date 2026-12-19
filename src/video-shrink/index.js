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
      preparing: "Préparation...", readingIndex: "Lecture de l'index...", preparingUpload: "Préparation de l'envoi...",
      downloading: (p) => `Téléchargement ${p}%`, uploading: (p) => `Envoi ${p}%`, uploadingDots: "Envoi...",
      cancel: "Annuler", cancelled: "Annulé", sent: "Envoyé", sentWithNotes: (n) => `Envoyé (${n})`,
      sentLink: "Lien envoyé", sentLinkCopied: "Lien envoyé (erreur copiée)",
      sendFailed: "Échec de l'envoi", sendFailedCopied: "Échec de l'envoi (erreur copiée)",
      tooLarge: (n) => `${n} trop lourd(s)`, firstOnly: (n) => `${n} premiers seulement`,
      tooLargeSentLink: "Trop lourd - lien envoyé",
      runningTitle: "Envoi déjà en cours", runningBody: "Ce lien est déjà en cours d'envoi dans ce salon.",
      cancelUpload: "Annuler l'envoi", sendLink: "Envoyer le lien", keepUploading: "Continuer",
      chooseQualityTitle: "Choisir la qualité", chooseQualityBody: (l, tier) => `Choisissez une qualité qui tient dans votre limite (${l}, ${tier}) :`,
      bestTooLargeTitle: "Meilleure qualité trop lourde", mediaTooLargeTitle: "Média trop lourd",
      bestTooLargeBody: (s, l, tier) => `La meilleure qualité${s} dépasse votre limite d'envoi (${l}, ${tier}). Choisissez une qualité inférieure ou envoyez le lien :`,
      mediaTooLargeBody: (s, l, tier) => `Ce média${s} dépasse votre limite d'envoi (${l}, ${tier}) et ne peut pas être envoyé en fichier. Envoyer le lien ?`,
      uploadAlt: (lbl) => `Envoyer ${lbl}`,
      detectTitle: "Lien média détecté", detectBody: "Envoyer cette vidéo/photo directement en fichier, ou envoyer le lien normalement ?",
      uploadMedia: "Envoyer le média", sendLinkNormally: "Envoyer le lien",
      settingsTitle: "Plateformes prises en charge", qualityTitle: "Qualit\u00e9 d'envoi", settingsNote: "D\u00e9sactive une plateforme pour envoyer ses liens normalement sans afficher le popup.",
    },
    es: {
      preparing: "Preparando...", readingIndex: "Leyendo índice...", preparingUpload: "Preparando subida...",
      downloading: (p) => `Descargando ${p}%`, uploading: (p) => `Subiendo ${p}%`, uploadingDots: "Subiendo...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Enlace enviado", sentLinkCopied: "Enlace enviado (error copiado)",
      sendFailed: "Error al enviar", sendFailedCopied: "Error al enviar (error copiado)",
      tooLarge: (n) => `${n} demasiado grande(s)`, firstOnly: (n) => `solo los primeros ${n}`,
      tooLargeSentLink: "Demasiado grande - enlace enviado",
      runningTitle: "Ya se está subiendo", runningBody: "Este enlace todavía se está subiendo en este canal.",
      cancelUpload: "Cancelar subida", sendLink: "Enviar enlace", keepUploading: "Seguir subiendo",
      bestTooLargeTitle: "La mejor calidad pesa demasiado", mediaTooLargeTitle: "Archivo demasiado grande",
      bestTooLargeBody: (s, l, tier) => `La mejor calidad${s} supera tu límite (${l}, ${tier}). Elige una calidad inferior o envía el enlace:`,
      mediaTooLargeBody: (s, l, tier) => `Este archivo${s} supera tu límite (${l}, ${tier}). ¿Enviar el enlace?`,
      uploadAlt: (lbl) => `Subir ${lbl}`,
      detectTitle: "Enlace multimedia detectado", detectBody: "¿Subir este video/foto directamente como archivo o enviar el enlace?",
      uploadMedia: "Subir archivo", sendLinkNormally: "Enviar enlace",
    },
    de: {
      preparing: "Vorbereitung...", readingIndex: "Index wird gelesen...", preparingUpload: "Upload wird vorbereitet...",
      downloading: (p) => `Herunterladen ${p}%`, uploading: (p) => `Hochladen ${p}%`, uploadingDots: "Hochladen...",
      cancel: "Abbrechen", cancelled: "Abgebrochen", sent: "Gesendet", sentWithNotes: (n) => `Gesendet (${n})`,
      sentLink: "Link gesendet", sentLinkCopied: "Link gesendet (Fehler kopiert)",
      sendFailed: "Senden fehlgeschlagen", sendFailedCopied: "Senden fehlgeschlagen (Fehler kopiert)",
      tooLarge: (n) => `${n} zu groß`, firstOnly: (n) => `nur die ersten ${n}`,
      tooLargeSentLink: "Zu groß - Link gesendet",
      runningTitle: "Upload läuft bereits", runningBody: "Dieser Link wird in diesem Kanal bereits hochgeladen.",
      cancelUpload: "Upload abbrechen", sendLink: "Link senden", keepUploading: "Weiter hochladen",
      bestTooLargeTitle: "Beste Qualität zu groß", mediaTooLargeTitle: "Datei zu groß",
      bestTooLargeBody: (s, l, tier) => `Beste Qualität${s} überschreitet dein Limit (${l}, ${tier}). Wähle eine niedrigere Qualität oder sende den Link:`,
      mediaTooLargeBody: (s, l, tier) => `Diese Datei${s} ist größer als dein Limit (${l}, ${tier}). Link stattdessen senden?`,
      uploadAlt: (lbl) => `${lbl} hochladen`,
      detectTitle: "Medienlink erkannt", detectBody: "Dieses Video/Foto direkt als Datei hochladen oder den Link normal senden?",
      uploadMedia: "Datei hochladen", sendLinkNormally: "Link normal senden",
    },
    pt: {
      preparing: "Preparando...", readingIndex: "Lendo índice...", preparingUpload: "Preparando envio...",
      downloading: (p) => `Baixando ${p}%`, uploading: (p) => `Enviando ${p}%`, uploadingDots: "Enviando...",
      cancel: "Cancelar", cancelled: "Cancelado", sent: "Enviado", sentWithNotes: (n) => `Enviado (${n})`,
      sentLink: "Link enviado", sentLinkCopied: "Link enviado (erro copiado)",
      sendFailed: "Falha ao enviar", sendFailedCopied: "Falha ao enviar (erro copiado)",
      tooLarge: (n) => `${n} muito grande(s)`, firstOnly: (n) => `apenas os ${n} primeiros`,
      tooLargeSentLink: "Muito grande - link enviado",
      runningTitle: "Já está enviando", runningBody: "Este link ainda está sendo enviado neste canal.",
      cancelUpload: "Cancelar envio", sendLink: "Enviar link", keepUploading: "Continuar enviando",
      bestTooLargeTitle: "Melhor qualidade muito grande", mediaTooLargeTitle: "Mídia muito grande",
      bestTooLargeBody: (s, l, tier) => `A melhor qualidade${s} excede seu limite (${l}, ${tier}). Escolha uma qualidade menor ou envie o link:`,
      mediaTooLargeBody: (s, l, tier) => `Esta mídia${s} é maior que seu limite (${l}, ${tier}). Enviar o link?`,
      uploadAlt: (lbl) => `Enviar ${lbl}`,
      detectTitle: "Link de mídia detectado", detectBody: "Enviar este vídeo/foto diretamente como arquivo ou enviar o link normalmente?",
      uploadMedia: "Enviar mídia", sendLinkNormally: "Enviar link",
    },
    it: {
      preparing: "Preparazione...", readingIndex: "Lettura indice...", preparingUpload: "Preparazione caricamento...",
      downloading: (p) => `Download ${p}%`, uploading: (p) => `Caricamento ${p}%`, uploadingDots: "Caricamento...",
      cancel: "Annulla", cancelled: "Annullato", sent: "Inviato", sentWithNotes: (n) => `Inviato (${n})`,
      sentLink: "Link inviato", sentLinkCopied: "Link inviato (errore copiato)",
      sendFailed: "Invio fallito", sendFailedCopied: "Invio fallito (errore copiato)",
      tooLarge: (n) => `${n} troppo grande/i`, firstOnly: (n) => `solo i primi ${n}`,
      tooLargeSentLink: "Troppo grande - link inviato",
      runningTitle: "Caricamento già in corso", runningBody: "Questo link è già in fase di caricamento in questo canale.",
      cancelUpload: "Annulla caricamento", sendLink: "Invia link", keepUploading: "Continua",
      bestTooLargeTitle: "Qualità migliore troppo grande", mediaTooLargeTitle: "File troppo grande",
      bestTooLargeBody: (s, l, tier) => `La qualità migliore${s} supera il limite (${l}, ${tier}). Scegli una qualità inferiore o invia il link:`,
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
      runningTitle: "Al bezig met uploaden", runningBody: "Deze link wordt nog geüpload in dit kanaal.",
      cancelUpload: "Upload annuleren", sendLink: "Link verzenden", keepUploading: "Doorgaan",
      bestTooLargeTitle: "Beste kwaliteit te groot", mediaTooLargeTitle: "Media te groot",
      bestTooLargeBody: (s, l, tier) => `Beste kwaliteit${s} overschrijdt je limiet (${l}, ${tier}). Kies een lagere kwaliteit of stuur de link:`,
      mediaTooLargeBody: (s, l, tier) => `Dit bestand${s} is groter dan je limiet (${l}, ${tier}). Toch de link sturen?`,
      uploadAlt: (lbl) => `Upload ${lbl}`,
      detectTitle: "Medialink gedetecteerd", detectBody: "Deze video/foto direct als bestand uploaden of de link normaal verzenden?",
      uploadMedia: "Media uploaden", sendLinkNormally: "Link verzenden",
    },
    ru: {
      preparing: "Подготовка...", readingIndex: "Чтение индекса...", preparingUpload: "Подготовка загрузки...",
      downloading: (p) => `Скачивание ${p}%`, uploading: (p) => `Загрузка ${p}%`, uploadingDots: "Загрузка...",
      cancel: "Отмена", cancelled: "Отменено", sent: "Отправлено", sentWithNotes: (n) => `Отправлено (${n})`,
      sentLink: "Ссылка отправлена", sentLinkCopied: "Ссылка отправлена (ошибка скопирована)",
      sendFailed: "Ошибка отправки", sendFailedCopied: "Ошибка отправки (ошибка скопирована)",
      tooLarge: (n) => `${n} слишком большой`, firstOnly: (n) => `только первые ${n}`,
      tooLargeSentLink: "Слишком большой - отправлена ссылка",
      runningTitle: "Уже загружается", runningBody: "Эта ссылка уже загружается в этом канале.",
      cancelUpload: "Отменить загрузку", sendLink: "Отправить ссылку", keepUploading: "Продолжить",
      bestTooLargeTitle: "Лучшее качество слишком велико", mediaTooLargeTitle: "Файл слишком большой",
      bestTooLargeBody: (s, l, tier) => `Лучшее качество${s} превышает лимит (${l}, ${tier}). Выберите качество ниже или отправьте ссылку:`,
      mediaTooLargeBody: (s, l, tier) => `Этот файл${s} больше лимита (${l}, ${tier}). Отправить ссылку?`,
      uploadAlt: (lbl) => `Загрузить ${lbl}`,
      detectTitle: "Обнаружена медиа-ссылка", detectBody: "Загрузить видео/фото файлом или отправить обычную ссылку?",
      uploadMedia: "Загрузить", sendLinkNormally: "Отправить ссылку",
    },
    pl: {
      preparing: "Przygotowywanie...", readingIndex: "Odczytywanie indeksu...", preparingUpload: "Przygotowywanie wysyłania...",
      downloading: (p) => `Pobieranie ${p}%`, uploading: (p) => `Wysyłanie ${p}%`, uploadingDots: "Wysyłanie...",
      cancel: "Anuluj", cancelled: "Anulowano", sent: "Wysłano", sentWithNotes: (n) => `Wysłano (${n})`,
      sentLink: "Wysłano link", sentLinkCopied: "Wysłano link (błąd skopiowany)",
      sendFailed: "Błąd wysyłania", sendFailedCopied: "Błąd wysyłania (błąd skopiowany)",
      tooLarge: (n) => `${n} za duży`, firstOnly: (n) => `tylko pierwsze ${n}`,
      tooLargeSentLink: "Za duży - wysłano link",
      runningTitle: "Już trwa wysyłanie", runningBody: "Ten link jest nadal wysyłany na tym kanale.",
      cancelUpload: "Anuluj wysyłanie", sendLink: "Wyślij link", keepUploading: "Kontynuuj",
      bestTooLargeTitle: "Najlepsza jakość jest za duża", mediaTooLargeTitle: "Plik za duży",
      bestTooLargeBody: (s, l, tier) => `Najlepsza jakość${s} przekracza limit (${l}, ${tier}). Wybierz niższą jakość lub wyślij link:`,
      mediaTooLargeBody: (s, l, tier) => `Ten plik${s} przekracza limit (${l}, ${tier}). Wysłać link?`,
      uploadAlt: (lbl) => `Wyślij ${lbl}`,
      detectTitle: "Wykryto link do mediów", detectBody: "Wysłać to wideo/zdjęcie jako plik czy wysłać sam link?",
      uploadMedia: "Wyślij plik", sendLinkNormally: "Wyślij link",
    },
    tr: {
      preparing: "Hazırlanıyor...", readingIndex: "Dizin okunuyor...", preparingUpload: "Yükleme hazırlanıyor...",
      downloading: (p) => `İndiriliyor ${p}%`, uploading: (p) => `Yükleniyor ${p}%`, uploadingDots: "Yükleniyor...",
      cancel: "İptal", cancelled: "İptal edildi", sent: "Gönderildi", sentWithNotes: (n) => `Gönderildi (${n})`,
      sentLink: "Bağlantı gönderildi", sentLinkCopied: "Bağlantı gönderildi (hata kopyalandı)",
      sendFailed: "Gönderilemedi", sendFailedCopied: "Gönderilemedi (hata kopyalandı)",
      tooLarge: (n) => `${n} çok büyük`, firstOnly: (n) => `yalnızca ilk ${n}`,
      tooLargeSentLink: "Çok büyük - bağlantı gönderildi",
      runningTitle: "Zaten yükleniyor", runningBody: "Bu bağlantı bu kanalda zaten yükleniyor.",
      cancelUpload: "Yüklemeyi iptal et", sendLink: "Bağlantıyı gönder", keepUploading: "Devam et",
      bestTooLargeTitle: "En iyi kalite çok büyük", mediaTooLargeTitle: "Medya çok büyük",
      bestTooLargeBody: (s, l, tier) => `En iyi kalite${s} yükleme limitinizi (${l}, ${tier}) aşıyor. Daha düşük kalite seçin veya bağlantıyı gönderin:`,
      mediaTooLargeBody: (s, l, tier) => `Bu dosya${s} yükleme limitinizden (${l}, ${tier}) büyük. Bağlantıyı gönder?`,
      uploadAlt: (lbl) => `${lbl} yükle`,
      detectTitle: "Medya bağlantısı algılandı", detectBody: "Bu video/fotoğrafı dosya olarak mı yoksa normal bağlantı olarak mı göndermek istersiniz?",
      uploadMedia: "Medya yükle", sendLinkNormally: "Bağlantıyı gönder",
    },
    ja: {
      preparing: "準備中...", readingIndex: "インデックス読み込み中...", preparingUpload: "アップロード準備中...",
      downloading: (p) => `ダウンロード中 ${p}%`, uploading: (p) => `アップロード中 ${p}%`, uploadingDots: "アップロード中...",
      cancel: "キャンセル", cancelled: "キャンセル済み", sent: "送信完了", sentWithNotes: (n) => `送信完了 (${n})`,
      sentLink: "リンクを送信", sentLinkCopied: "リンクを送信 (エラーをコピー)",
      sendFailed: "送信失敗", sendFailedCopied: "送信失敗 (エラーをコピー)",
      tooLarge: (n) => `${n}件サイズ超過`, firstOnly: (n) => `最初の${n}件のみ`,
      tooLargeSentLink: "サイズ超過 - リンクを送信",
      runningTitle: "アップロード中", runningBody: "このリンクはすでにこのチャンネルでアップロード中です。",
      cancelUpload: "アップロード中止", sendLink: "リンクを送信", keepUploading: "続行",
      bestTooLargeTitle: "最高画質はサイズ超過", mediaTooLargeTitle: "サイズ超過",
      bestTooLargeBody: (s, l, tier) => `最高画質${s}は上限(${l}, ${tier})を超えています。低画質を選ぶかリンクを送信してください:`,
      mediaTooLargeBody: (s, l, tier) => `このメディア${s}は上限(${l}, ${tier})を超えています。リンクを送信しますか？`,
      uploadAlt: (lbl) => `${lbl}をアップロード`,
      detectTitle: "メディアリンクを検出", detectBody: "この動画/画像を直接ファイルとしてアップロードしますか？",
      uploadMedia: "ファイル送信", sendLinkNormally: "リンク送信",
    },
    ko: {
      preparing: "준비 중...", readingIndex: "인덱스 읽는 중...", preparingUpload: "업로드 준비 중...",
      downloading: (p) => `다운로드 ${p}%`, uploading: (p) => `업로드 ${p}%`, uploadingDots: "업로드 중...",
      cancel: "취소", cancelled: "취소됨", sent: "전송됨", sentWithNotes: (n) => `전송됨 (${n})`,
      sentLink: "링크 전송됨", sentLinkCopied: "링크 전송됨 (오류 복사됨)",
      sendFailed: "전송 실패", sendFailedCopied: "전송 실패 (오류 복사됨)",
      tooLarge: (n) => `${n}개 용량 초과`, firstOnly: (n) => `처음 ${n}개만`,
      tooLargeSentLink: "용량 초과 - 링크 전송됨",
      runningTitle: "이미 업로드 중", runningBody: "이 링크는 이미 이 채널에서 업로드 중입니다.",
      cancelUpload: "업로드 취소", sendLink: "링크 전송", keepUploading: "계속 업로드",
      bestTooLargeTitle: "최고 화질 용량 초과", mediaTooLargeTitle: "파일 용량 초과",
      bestTooLargeBody: (s, l, tier) => `최고 화질${s}이(가) 제한(${l}, ${tier})을 초과합니다. 낮은 화질을 선택하거나 링크를 보내세요:`,
      mediaTooLargeBody: (s, l, tier) => `이 파일${s}이(가) 제한(${l}, ${tier})보다 큽니다. 링크를 보낼까요?`,
      uploadAlt: (lbl) => `${lbl} 업로드`,
      detectTitle: "미디어 링크 감지됨", detectBody: "이 동영상/사진을 파일로 직접 업로드할까요?",
      uploadMedia: "파일 업로드", sendLinkNormally: "링크 전송",
    },
    zh: {
      preparing: "准备中...", readingIndex: "读取索引中...", preparingUpload: "准备上传...",
      downloading: (p) => `下载中 ${p}%`, uploading: (p) => `上传中 ${p}%`, uploadingDots: "上传中...",
      cancel: "取消", cancelled: "已取消", sent: "已发送", sentWithNotes: (n) => `已发送 (${n})`,
      sentLink: "已发送链接", sentLinkCopied: "已发送链接（已复制错误）",
      sendFailed: "发送失败", sendFailedCopied: "发送失败（已复制错误）",
      tooLarge: (n) => `${n}个过大`, firstOnly: (n) => `仅前${n}个`,
      tooLargeSentLink: "文件过大 - 已发送链接",
      runningTitle: "正在上传中", runningBody: "此链接正在此频道中上传。",
      cancelUpload: "取消上传", sendLink: "发送链接", keepUploading: "继续上传",
      bestTooLargeTitle: "最高画质过大", mediaTooLargeTitle: "文件过大",
      bestTooLargeBody: (s, l, tier) => `最高画质${s}超过上传限制（${l}，${tier}）。请选择较低画质或发送链接：`,
      mediaTooLargeBody: (s, l, tier) => `此文件${s}超过上传限制（${l}，${tier}），是否改发链接？`,
      uploadAlt: (lbl) => `上传 ${lbl}`,
      detectTitle: "检测到媒体链接", detectBody: "将此视频/图片直接作为文件上传，还是按普通链接发送？",
      uploadMedia: "上传文件", sendLinkNormally: "发送链接",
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

  // --- Ugoira ZIP (STORE) -> GIF89a (300x300, pure JS) ---
  const _u16le = (b, o) => b[o] | (b[o + 1] << 8);
  const _u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  function parseZipStoreMap(buf) {
    let eocd = -1;
    const minOff = Math.max(0, buf.length - 65558);
    for (let i = buf.length - 22; i >= minOff; i--) {
      if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) return null;
    const count = _u16le(buf, eocd + 10);
    let p = _u32le(buf, eocd + 16);
    const map = new Map();
    for (let i = 0; i < count; i++) {
      if (p + 46 > buf.length || _u32le(buf, p) !== 0x02014b50) return null;
      const method = _u16le(buf, p + 10);
      const compSize = _u32le(buf, p + 20);
      const fnLen = _u16le(buf, p + 28);
      const exLen = _u16le(buf, p + 30);
      const cmLen = _u16le(buf, p + 32);
      const lhOff = _u32le(buf, p + 42);
      if (p + 46 + fnLen > buf.length || lhOff + 30 > buf.length) return null;
      let name = "";
      for (let j = 0; j < fnLen; j++) name += String.fromCharCode(buf[p + 46 + j]);
      const dataStart = lhOff + 30 + _u16le(buf, lhOff + 26) + _u16le(buf, lhOff + 28);
      if (dataStart + compSize > buf.length) return null;
      map.set(name, { method, data: buf.subarray(dataStart, dataStart + compSize) });
      p += 46 + fnLen + exLen + cmLen;
    }
    return map;
  }

  const _ZZ = [
     0,  1,  8, 16,  9,  2,  3, 10,
    17, 24, 32, 25, 18, 11,  4,  5,
    12, 19, 26, 33, 40, 48, 41, 34,
    27, 20, 13,  6,  7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36,
    29, 22, 15, 23, 30, 37, 44, 51,
    58, 59, 52, 45, 38, 31, 39, 46,
    53, 60, 61, 54, 47, 55, 62, 63,
  ];
  const _ZZ_KEEP = new Uint8Array(64);
  for (let k = 0; k < 64; k++) {
    const r = _ZZ[k] >> 3, c = _ZZ[k] & 7;
    _ZZ_KEEP[k] = r < 4 && c < 4 ? (r << 2) | c : 255;
  }
  const _K0 = 0.3535533905932738, _K1 = 0.4619397662556434, _K2 = 0.3535533905932738, _K3 = 0.1913417161825449;
  const _idctTmp = new Float32Array(16), _idctBlk = new Float32Array(16);

  function idct4x4(inp, out, bw, baseOff) {
    for (let r = 0; r < 4; r++) {
      const i = r << 2;
      const x0 = inp[i], x1 = inp[i + 1], x2 = inp[i + 2], x3 = inp[i + 3];
      const e0 = _K0 * x0 + _K2 * x2, e1 = _K0 * x0 - _K2 * x2;
      const o0 = _K1 * x1 + _K3 * x3, o1 = _K3 * x1 - _K1 * x3;
      _idctTmp[i] = e0 + o0; _idctTmp[i + 1] = e1 + o1; _idctTmp[i + 2] = e1 - o1; _idctTmp[i + 3] = e0 - o0;
    }
    for (let c = 0; c < 4; c++) {
      const x0 = _idctTmp[c], x1 = _idctTmp[c + 4], x2 = _idctTmp[c + 8], x3 = _idctTmp[c + 12];
      const e0 = _K0 * x0 + _K2 * x2, e1 = _K0 * x0 - _K2 * x2;
      const o0 = _K1 * x1 + _K3 * x3, o1 = _K3 * x1 - _K1 * x3;
      out[baseOff + c] = e0 + o0;
      out[baseOff + bw + c] = e1 + o1;
      out[baseOff + bw * 2 + c] = e1 - o1;
      out[baseOff + bw * 3 + c] = e0 - o0;
    }
  }

  function buildHuff(counts, syms) {
    const minCode = new Int32Array(17), maxCode = new Int32Array(17), valPtr = new Int32Array(17);
    const lut = new Int16Array(256);
    lut.fill(-1);
    let code = 0, ptr = 0;
    for (let len = 1; len <= 16; len++) {
      const c = counts[len - 1];
      if (!c) {
        maxCode[len] = -1;
      } else {
        valPtr[len] = ptr; minCode[len] = code; maxCode[len] = code + c - 1;
        if (len <= 8) {
          const shift = 8 - len, span = 1 << shift;
          for (let i = 0; i < c; i++) {
            const entry = (len << 8) | syms[ptr + i];
            const base = (code + i) << shift;
            for (let j = 0; j < span; j++) lut[base + j] = entry;
          }
        }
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
      const segLen = (data[p] << 8) | data[p + 1];
      const segEnd = p + segLen;
      p += 2;
      if (marker === 0xdb) {
        while (p < segEnd) {
          const info = data[p++], pq = info >> 4, tq = info & 15;
          const qt = new Int32Array(64);
          for (let i = 0; i < 64; i++) { qt[i] = pq ? (data[p] << 8) | data[p + 1] : data[p]; p += pq ? 2 : 1; }
          qts[tq] = qt;
        }
      } else if (marker === 0xc4) {
        while (p < segEnd) {
          const info = data[p++], tc = info >> 4, th = info & 15;
          const counts = new Uint8Array(16);
          let total = 0;
          for (let i = 0; i < 16; i++) { counts[i] = data[p++]; total += counts[i]; }
          const syms = data.subarray(p, p + total);
          p += total;
          if (tc === 0) huffDC[th] = buildHuff(counts, syms);
          else huffAC[th] = buildHuff(counts, syms);
        }
      } else if (marker === 0xc0) {
        sof = marker; p++;
        h = (data[p] << 8) | data[p + 1];
        w = (data[p + 2] << 8) | data[p + 3];
        const nf = data[p + 4]; p += 5;
        comps = []; maxH = 1; maxV = 1;
        for (let i = 0; i < nf; i++) {
          const id = data[p++], hv = data[p++], tq = data[p++];
          const ch = hv >> 4, cv = hv & 15;
          if (ch > maxH) maxH = ch;
          if (cv > maxV) maxV = cv;
          comps.push({ id, h: ch, v: cv, tq, dcId: 0, acId: 0, pred: 0, bw: ch * 4, buf: new Float32Array(ch * cv * 16) });
        }
      } else if (marker === 0xc2) {
        throw new Error("Progressive JPEG (SOF2) unsupported");
      } else if (marker === 0xdd) {
        dri = (data[p] << 8) | data[p + 1];
      } else if (marker === 0xda) {
        const ns = data[p++]; scanComps = [];
        for (let i = 0; i < ns; i++) {
          const id = data[p++], tbl = data[p++];
          const c = comps.find((x) => x.id === id);
          if (!c) throw new Error("Unknown component id");
          c.dcId = tbl >> 4; c.acId = tbl & 15;
          scanComps.push(c);
        }
        p = segEnd; break;
      }
      p = segEnd;
    }
    if (!sof || !w || !h) throw new Error("Invalid JPEG");

    const outW = (w + 1) >> 1, outH = (h + 1) >> 1;
    const needBytes = outW * outH * 3;
    const rgb = reusedRgb && reusedRgb.length === needBytes ? reusedRgb : new Uint8Array(needBytes);
    const mcuOutW = maxH * 4, mcuOutH = maxV * 4;
    const mcusX = Math.ceil(w / (maxH * 8)), mcusY = Math.ceil(h / (maxV * 8));
    const c0 = comps[0], c1 = comps[1], c2 = comps[2];
    const is444 = !!(c1 && c2 && c0.h === 1 && c0.v === 1 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1);
    const is420 = !!(c1 && c2 && c0.h === 2 && c0.v === 2 && c1.h === 1 && c1.v === 1 && c2.h === 1 && c2.v === 1);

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
        bitBuf = (bitBuf << 8) | b;
        bitCnt += 8;
      }
    };
    const decodeH = (t) => {
      if (bitCnt < 8) fillBits();
      if (bitCnt >= 8) {
        const entry = t.lut[(bitBuf >>> (bitCnt - 8)) & 0xff];
        if (entry >= 0) { bitCnt -= entry >>> 8; return entry & 0xff; }
      }
      let code = 0;
      const mc = t.maxCode;
      for (let len = 1; len <= 16; len++) {
        if (bitCnt === 0) fillBits();
        if (bitCnt === 0) return 0;
        code = (code << 1) | ((bitBuf >>> --bitCnt) & 1);
        if (mc[len] >= 0 && code <= mc[len]) return t.syms[t.valPtr[len] + (code - t.minCode[len])];
      }
      throw new Error("Bad Huffman code");
    };
    const recv = (n) => {
      if (!n) return 0;
      if (bitCnt < n) fillBits();
      if (bitCnt < n) return 0;
      bitCnt -= n;
      const v = (bitBuf >>> bitCnt) & ((1 << n) - 1);
      return v < (1 << (n - 1)) ? v - ((1 << n) - 1) : v;
    };

    let mcuIdx = 0;
    for (let my = 0; my < mcusY; my++) {
      for (let mx = 0; mx < mcusX; mx++) {
        if (dri > 0 && mcuIdx > 0 && mcuIdx % dri === 0) {
          bitBuf = 0; bitCnt = 0; markerHit = false;
          while (p + 1 < dataLen && !(data[p] === 0xff && data[p + 1] >= 0xd0 && data[p + 1] <= 0xd7)) p++;
          if (p + 1 < dataLen) p += 2;
          for (let i = 0; i < scanComps.length; i++) scanComps[i].pred = 0;
        }
        mcuIdx++;
        for (let ci = 0; ci < scanComps.length; ci++) {
          const c = scanComps[ci], qt = qts[c.tq], dcT = huffDC[c.dcId], acT = huffAC[c.acId], bw = c.bw;
          for (let by = 0; by < c.v; by++) {
            for (let bx = 0; bx < c.h; bx++) {
              _idctBlk.fill(0);
              const s = decodeH(dcT);
              c.pred += recv(s);
              const dcVal = c.pred * qt[0];
              _idctBlk[0] = dcVal;
              let hasAc = false;
              for (let k = 1; k < 64;) {
                const rs = decodeH(acT);
                const run = rs >> 4, sz = rs & 15;
                if (sz === 0) { if (run === 15) { k += 16; continue; } break; }
                k += run;
                if (k >= 64) break;
                const val = recv(sz);
                const dst = _ZZ_KEEP[k];
                if (dst !== 255) { _idctBlk[dst] = val * qt[k]; hasAc = true; }
                k++;
              }
              const baseOff = (by << 2) * bw + (bx << 2);
              if (!hasAc) {
                const dc = dcVal * 0.125, buf = c.buf;
                for (let ry = 0; ry < 4; ry++) {
                  const o = baseOff + ry * bw;
                  buf[o] = dc; buf[o + 1] = dc; buf[o + 2] = dc; buf[o + 3] = dc;
                }
              } else {
                idct4x4(_idctBlk, c.buf, bw, baseOff);
              }
            }
          }
        }
        const ox0 = mx * mcuOutW, oy0 = my * mcuOutH;
        const maxLy = Math.min(mcuOutH, outH - oy0), maxLx = Math.min(mcuOutW, outW - ox0);
        const yBuf = c0.buf, cbBuf = c1?.buf, crBuf = c2?.buf;
        for (let ly = 0; ly < maxLy; ly++) {
          let rowOff = ((oy0 + ly) * outW + ox0) * 3;
          if (is444) {
            const yRow = ly << 2;
            for (let lx = 0; lx < maxLx; lx++) {
              const idx = yRow + lx;
              const y = yBuf[idx] + 128, cb = cbBuf[idx], cr = crBuf[idx];
              const r = (y + 1.402 * cr) | 0;
              const g = (y - 0.344136 * cb - 0.714136 * cr) | 0;
              const b = (y + 1.772 * cb) | 0;
              rgb[rowOff++] = r < 0 ? 0 : r > 255 ? 255 : r;
              rgb[rowOff++] = g < 0 ? 0 : g > 255 ? 255 : g;
              rgb[rowOff++] = b < 0 ? 0 : b > 255 ? 255 : b;
            }
          } else if (is420) {
            const yRow = ly * c0.bw, cRow = (ly >> 1) << 2;
            for (let lx = 0; lx < maxLx; lx++) {
              const y = yBuf[yRow + lx] + 128;
              const idx = cRow + (lx >> 1);
              const cb = cbBuf[idx], cr = crBuf[idx];
              const r = (y + 1.402 * cr) | 0;
              const g = (y - 0.344136 * cb - 0.714136 * cr) | 0;
              const b = (y + 1.772 * cb) | 0;
              rgb[rowOff++] = r < 0 ? 0 : r > 255 ? 255 : r;
              rgb[rowOff++] = g < 0 ? 0 : g > 255 ? 255 : g;
              rgb[rowOff++] = b < 0 ? 0 : b > 255 ? 255 : b;
            }
          } else if (comps.length === 1) {
            const yRow = ly * c0.bw;
            for (let lx = 0; lx < maxLx; lx++) {
              const v = (yBuf[yRow + lx] + 128) | 0;
              const c = v < 0 ? 0 : v > 255 ? 255 : v;
              rgb[rowOff++] = c; rgb[rowOff++] = c; rgb[rowOff++] = c;
            }
          } else {
            for (let lx = 0; lx < maxLx; lx++) {
              const y = yBuf[(((ly * c0.v) / maxV) | 0) * c0.bw + (((lx * c0.h) / maxH) | 0)] + 128;
              const cb = cbBuf[(((ly * c1.v) / maxV) | 0) * c1.bw + (((lx * c1.h) / maxH) | 0)];
              const cr = crBuf[(((ly * c2.v) / maxV) | 0) * c2.bw + (((lx * c2.h) / maxH) | 0)];
              const r = (y + 1.402 * cr) | 0;
              const g = (y - 0.344136 * cb - 0.714136 * cr) | 0;
              const b = (y + 1.772 * cb) | 0;
              rgb[rowOff++] = r < 0 ? 0 : r > 255 ? 255 : r;
              rgb[rowOff++] = g < 0 ? 0 : g > 255 ? 255 : g;
              rgb[rowOff++] = b < 0 ? 0 : b > 255 ? 255 : b;
            }
          }
        }
      }
    }
    return { w: outW, h: outH, rgb };
  }

  function buildGifPalette(samples) {
    const info = (arr) => {
      let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
      for (let i = 0; i < arr.length; i++) {
        const px = arr[i], r = (px >> 16) & 255, g = (px >> 8) & 255, b = px & 255;
        if (r < r0) r0 = r; if (r > r1) r1 = r;
        if (g < g0) g0 = g; if (g > g1) g1 = g;
        if (b < b0) b0 = b; if (b > b1) b1 = b;
      }
      const dr = r1 - r0, dg = g1 - g0, db = b1 - b0;
      return { arr, range: Math.max(dr, dg, db), ch: dr >= dg && dr >= db ? 16 : dg >= db ? 8 : 0 };
    };
    const boxes = [info(samples)];
    while (boxes.length < 256) {
      let best = -1, bestRange = 0;
      for (let i = 0; i < boxes.length; i++) {
        if (boxes[i].arr.length > 1 && boxes[i].range > bestRange) { bestRange = boxes[i].range; best = i; }
      }
      if (best < 0) break;
      const box = boxes[best], ch = box.ch;
      box.arr.sort((a, b) => ((a >> ch) & 255) - ((b >> ch) & 255));
      const mid = box.arr.length >> 1;
      boxes.splice(best, 1, info(box.arr.slice(0, mid)), info(box.arr.slice(mid)));
    }
    const pal = new Uint8Array(256 * 3);
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i].arr;
      let sr = 0, sg = 0, sb = 0;
      for (let j = 0; j < a.length; j++) { sr += (a[j] >> 16) & 255; sg += (a[j] >> 8) & 255; sb += a[j] & 255; }
      const n = a.length || 1;
      pal[i * 3] = (sr / n) | 0; pal[i * 3 + 1] = (sg / n) | 0; pal[i * 3 + 2] = (sb / n) | 0;
    }
    const count = boxes.length, lut = new Int16Array(32768);
    lut.fill(-1);
    return {
      pal,
      mapRgb(r, g, b) {
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        let idx = lut[key];
        if (idx >= 0) return idx;
        let bestD = 1e9, bestI = 0;
        for (let i = 0; i < count; i++) {
          const dr = r - pal[i * 3], dg = g - pal[i * 3 + 1], db = b - pal[i * 3 + 2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestD) { bestD = d; bestI = i; }
        }
        lut[key] = bestI;
        return bestI;
      },
    };
  }

  class GifWriter {
    constructor(cap = 524288) { this.b = new Uint8Array(cap); this.len = 0; }
    ensure(n) {
      if (this.len + n <= this.b.length) return;
      let nc = this.b.length;
      while (nc < this.len + n) nc *= 2;
      const nb = new Uint8Array(nc);
      nb.set(this.b.subarray(0, this.len));
      this.b = nb;
    }
    byte(v) { this.ensure(1); this.b[this.len++] = v; }
    u16(v) { this.ensure(2); this.b[this.len++] = v & 255; this.b[this.len++] = (v >>> 8) & 255; }
    bytes(arr, n = arr.length) { this.ensure(n); this.b.set(n === arr.length ? arr : arr.subarray(0, n), this.len); this.len += n; }
    ascii(s) { this.ensure(s.length); for (let i = 0; i < s.length; i++) this.b[this.len++] = s.charCodeAt(i); }
    finish() { return this.b.subarray(0, this.len); }
  }

  const _htKey = new Int32Array(16384), _htVal = new Int16Array(16384), _lzwSub = new Uint8Array(255);
  function writeGifLzw(bw, indices) {
    bw.byte(8);
    let codeSize = 9, nextCode = 258, acc = 0, accBits = 0, subLen = 0;
    const emit = (code, bits) => {
      acc |= code << accBits; accBits += bits;
      while (accBits >= 8) {
        _lzwSub[subLen++] = acc & 255;
        if (subLen === 255) { bw.byte(255); bw.bytes(_lzwSub, 255); subLen = 0; }
        acc >>>= 8; accBits -= 8;
      }
    };
    _htKey.fill(-1);
    emit(256, codeSize);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], key = (prefix << 8) | k;
      let slot = ((prefix << 5) ^ k) & 16383, found = false;
      while (_htKey[slot] !== -1) {
        if (_htKey[slot] === key) { prefix = _htVal[slot]; found = true; break; }
        slot = (slot + 1) & 16383;
      }
      if (found) continue;
      emit(prefix, codeSize);
      if (nextCode < 4096) {
        _htKey[slot] = key; _htVal[slot] = nextCode;
        if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
        nextCode++;
      } else {
        emit(256, codeSize); _htKey.fill(-1); nextCode = 258; codeSize = 9;
      }
      prefix = k;
    }
    emit(prefix, codeSize); emit(257, codeSize);
    if (accBits > 0) _lzwSub[subLen++] = acc & 255;
    if (subLen > 0) { bw.byte(subLen); bw.bytes(_lzwSub, subLen); }
    bw.byte(0);
  }

  function sampleUgoiraFrames(frames, maxFrames) {
    const n = frames.length;
    if (n <= maxFrames) {
      return frames.map((f) => ({
        file: f.file,
        delayCs: Math.max(2, Math.round(Math.max(10, Number(f?.delay) || 30) / 10)),
      }));
    }
    const out = [], step = n / maxFrames;
    for (let k = 0; k < maxFrames; k++) {
      const start = Math.floor(k * step), end = Math.min(n, Math.floor((k + 1) * step));
      if (start >= end) continue;
      let sum = 0;
      for (let i = start; i < end; i++) sum += Math.max(10, Number(frames[i]?.delay) || 30);
      out.push({ file: frames[start].file, delayCs: Math.max(2, Math.round(sum / 10)) });
    }
    return out;
  }

  async function ugoiraZipToGif(zipBytes, ugoiraMeta, maxGifBytes, job, onProgress) {
    if (!zipBytes || !ugoiraMeta?.frames?.length) return null;
    if (ugoiraMeta.mimeType && !/jpeg|jpg/i.test(ugoiraMeta.mimeType)) return null;
    const fileMap = parseZipStoreMap(zipBytes);
    if (!fileMap) return null;

    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    const maxFrames = 45;
    for (let attempt = 0; attempt < 2; attempt++) {
      job?.check();
      const target = attempt === 0 ? maxFrames : Math.max(12, Math.floor(maxFrames / 2));
      const picked = sampleUgoiraFrames(ugoiraMeta.frames, target);
      for (const pf of picked) {
        const entry = fileMap.get(pf.file);
        if (!entry || entry.method !== 0) return null;
      }

      let w = 0, h = 0, rgbBuf = null;
      const samples = [];
      try {
        const sampleCount = Math.min(5, picked.length);
        for (let s = 0; s < sampleCount; s++) {
          job?.check();
          const idx = sampleCount === 1 ? 0 : Math.floor((s * (picked.length - 1)) / (sampleCount - 1));
          const frame = decodeJpegHalf(fileMap.get(picked[idx].file).data, rgbBuf);
          if (!w) { w = frame.w; h = frame.h; rgbBuf = frame.rgb; }
          else if (frame.w !== w || frame.h !== h) return null;
          const step = Math.max(1, Math.floor((w * h) / 900));
          for (let i = 0; i < w * h; i += step) {
            const o = i * 3;
            samples.push((rgbBuf[o] << 16) | (rgbBuf[o + 1] << 8) | rgbBuf[o + 2]);
          }
          await yieldUi();
        }
      } catch (_) {
        return null;
      }

      const { pal, mapRgb } = buildGifPalette(samples);
      const idxBuf = new Uint8Array(w * h);
      const bw = new GifWriter(512 * 1024);
      bw.ascii("GIF89a");
      bw.u16(w); bw.u16(h);
      bw.byte(0xf7); bw.byte(0); bw.byte(0);
      bw.bytes(pal, 768);
      bw.bytes([0x21, 0xff, 0x0b]); bw.ascii("NETSCAPE2.0"); bw.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);

      let tooLarge = false;
      try {
        for (let i = 0; i < picked.length; i++) {
          job?.check();
          const frame = decodeJpegHalf(fileMap.get(picked[i].file).data, rgbBuf);
          if (frame.w !== w || frame.h !== h) return null;
          for (let p = 0, o = 0; p < idxBuf.length; p++, o += 3) {
            idxBuf[p] = mapRgb(rgbBuf[o], rgbBuf[o + 1], rgbBuf[o + 2]);
          }
          const d = picked[i].delayCs;
          bw.bytes([0x21, 0xf9, 0x04, 0x04, d & 255, (d >>> 8) & 255, 0x00, 0x00]);
          bw.byte(0x2c); bw.u16(0); bw.u16(0); bw.u16(w); bw.u16(h); bw.byte(0);
          writeGifLzw(bw, idxBuf);
          if (bw.len > maxGifBytes) { tooLarge = true; break; }
          if ((i + 1) % 3 === 0) {
            if (onProgress) onProgress(Math.min(99, Math.floor(((i + 1) * 100) / picked.length)));
            await yieldUi();
          }
        }
      } catch (e) {
        if (e?.message === CANCELLED || job?.cancelled) throw e;
        return null;
      }

      if (tooLarge && attempt === 0) continue;
      if (tooLarge) return null;
      bw.byte(0x3b);
      return bw.finish();
    }
    return null;
  }

  // ---- Ugoira -> MP4 (H.264 Baseline, lossless I_PCM macroblocks; no encoder needed) ----
  function PcmMp4Writer(w, h) {
    w &= ~1; h &= ~1;
    const mbW = Math.ceil(w / 16), mbH = Math.ceil(h / 16);
    const cw = mbW * 16, ch = mbH * 16;
    const frameBytes = mbW * mbH * 386 + 64;
    const samples = [];
    let total = 0;
    const Y = new Uint8Array(cw * ch), U = new Uint8Array((cw >> 1) * (ch >> 1)), V = new Uint8Array((cw >> 1) * (ch >> 1));

    function BitW(cap) {
      let buf = new Uint8Array(cap), len = 0, cur = 0, n = 0;
      const grow = () => { const nb = new Uint8Array(buf.length * 2); nb.set(buf); buf = nb; };
      return {
        bit(b) { cur = (cur << 1) | (b & 1); if (++n === 8) { if (len >= buf.length) grow(); buf[len++] = cur; cur = 0; n = 0; } },
        bits(v, c) { for (let i = c - 1; i >= 0; i--) this.bit((v >>> i) & 1); },
        ue(v) { v += 1; let l = 0; while ((v >>> (l + 1)) > 0) l++; this.bits(0, l); this.bits(v, l + 1); },
        se(v) { this.ue(v <= 0 ? -2 * v : 2 * v - 1); },
        align() { while (n !== 0) this.bit(0); },
        isAligned() { return n === 0; },
        raw(src, from, to) { if (len + (to - from) > buf.length) { const nb = new Uint8Array(Math.max(buf.length * 2, len + (to - from) + 16)); nb.set(buf.subarray(0, len)); buf = nb; } buf.set(src.subarray(from, to), len); len += to - from; },
        trailing() { this.bit(1); this.align(); },
        out() { return buf.subarray(0, len); },
      };
    }
    function escape(rbsp) {
      const out = new Uint8Array(rbsp.length + (rbsp.length >> 6) + 8);
      let o = 0, zeros = 0;
      for (let i = 0; i < rbsp.length; i++) {
        const b = rbsp[i];
        if (zeros >= 2 && b <= 3) { out[o++] = 3; zeros = 0; }
        out[o++] = b;
        zeros = b === 0 ? zeros + 1 : 0;
      }
      return out.subarray(0, o);
    }
    function nal(hdr, rbsp) {
      const e = escape(rbsp);
      const out = new Uint8Array(1 + e.length);
      out[0] = hdr; out.set(e, 1);
      return out;
    }

    const sps = (() => {
      const b = BitW(64);
      b.bits(66, 8); b.bits(0xc0, 8); b.bits(40, 8);
      b.ue(0); b.ue(0); b.ue(2); b.ue(1); b.bit(0);
      b.ue(mbW - 1); b.ue(mbH - 1); b.bit(1); b.bit(1);
      const cropR = (cw - w) >> 1, cropB = (ch - h) >> 1;
      if (cropR || cropB) { b.bit(1); b.ue(0); b.ue(cropR); b.ue(0); b.ue(cropB); } else b.bit(0);
      b.bit(0);
      b.trailing();
      return nal(0x67, b.out());
    })();
    const pps = (() => {
      const b = BitW(16);
      b.ue(0); b.ue(0); b.bit(0); b.bit(0); b.ue(0); b.ue(0); b.ue(0); b.bit(0); b.bits(0, 2);
      b.se(0); b.se(0); b.se(0); b.bit(1); b.bit(0); b.bit(0);
      b.trailing();
      return nal(0x68, b.out());
    })();

    function addFrame(rgb, srcW, srcH, delayCs) {
      // RGB -> padded planar YUV 4:2:0 (BT.601 limited range)
      for (let y = 0; y < ch; y++) {
        const sy = Math.min(y, h - 1);
        for (let x = 0; x < cw; x++) {
          const o = (sy * srcW + Math.min(x, w - 1)) * 3;
          const v = ((66 * rgb[o] + 129 * rgb[o + 1] + 25 * rgb[o + 2] + 128) >> 8) + 16;
          Y[y * cw + x] = v < 1 ? 1 : v > 235 ? 235 : v;
        }
      }
      const hw = cw >> 1;
      for (let y = 0; y < ch >> 1; y++) {
        const sy = Math.min(y * 2, h - 2);
        for (let x = 0; x < hw; x++) {
          const sx = Math.min(x * 2, w - 2);
          let r = 0, g = 0, bl = 0;
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const o = ((sy + dy) * srcW + sx + dx) * 3;
            r += rgb[o]; g += rgb[o + 1]; bl += rgb[o + 2];
          }
          r >>= 2; g >>= 2; bl >>= 2;
          const u = ((-38 * r - 74 * g + 112 * bl + 128) >> 8) + 128;
          const v = ((112 * r - 94 * g - 18 * bl + 128) >> 8) + 128;
          U[y * hw + x] = u < 1 ? 1 : u > 240 ? 240 : u;
          V[y * hw + x] = v < 1 ? 1 : v > 240 ? 240 : v;
        }
      }
      const b = BitW(frameBytes);
      b.ue(0); b.ue(7); b.ue(0); b.bits(0, 4); b.ue(samples.length & 0xffff);
      b.bit(0); b.bit(0);          // dec_ref_pic_marking (IDR)
      b.se(0);                     // slice_qp_delta
      b.ue(1);                     // deblocking disabled
      const mb = new Uint8Array(384);
      for (let my = 0; my < mbH; my++) {
        for (let mx = 0; mx < mbW; mx++) {
          b.ue(25); b.align();
          let k = 0;
          for (let y = 0; y < 16; y++) { const o = (my * 16 + y) * cw + mx * 16; for (let x = 0; x < 16; x++) mb[k++] = Y[o + x]; }
          for (let y = 0; y < 8; y++) { const o = (my * 8 + y) * hw + mx * 8; for (let x = 0; x < 8; x++) mb[k++] = U[o + x]; }
          for (let y = 0; y < 8; y++) { const o = (my * 8 + y) * hw + mx * 8; for (let x = 0; x < 8; x++) mb[k++] = V[o + x]; }
          b.raw(mb, 0, 384);
        }
      }
      b.trailing();
      const n = nal(0x65, b.out());
      const smp = new Uint8Array(4 + n.length);
      smp[0] = n.length >>> 24; smp[1] = (n.length >>> 16) & 255; smp[2] = (n.length >>> 8) & 255; smp[3] = n.length & 255;
      smp.set(n, 4);
      samples.push({ data: smp, dur: Math.max(1, delayCs | 0) });
      total += smp.length;
      return total;
    }

    function finish() {
      const u32 = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
      const u16 = (v) => new Uint8Array([(v >>> 8) & 255, v & 255]);
      const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let q = 0; for (const x of p) { o.set(x, q); q += x.length; } return o; };
      const full = (type, ver, parts) => makeBox(type, [u32(ver), ...parts]);
      const TS = 100;
      const dur = samples.reduce((n, s) => n + s.dur, 0);
      const ftyp = makeBox("ftyp", [ascii("isom"), u32(512), ascii("isom"), ascii("iso2"), ascii("avc1"), ascii("mp41")]);
      const mdatSize = 8 + total;
      const mdatHead = cat(u32(mdatSize), ascii("mdat"));
      const matrix = cat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));
      const avcC = makeBox("avcC", [new Uint8Array([1, sps[1], sps[2], sps[3], 0xff, 0xe1]), u16(sps.length), sps, new Uint8Array([1]), u16(pps.length), pps]);
      const avc1 = makeBox("avc1", [new Uint8Array(6), u16(1), new Uint8Array(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), new Uint8Array(32), u16(0x18), u16(0xffff), avcC]);
      const stsd = full("stsd", 0, [u32(1), avc1]);
      // stts: run-length of durations
      const runs = [];
      for (const s of samples) { const l = runs[runs.length - 1]; if (l && l[1] === s.dur) l[0]++; else runs.push([1, s.dur]); }
      const stts = full("stts", 0, [u32(runs.length), ...runs.map((r) => cat(u32(r[0]), u32(r[1])))]);
      const stsc = full("stsc", 0, [u32(1), u32(1), u32(samples.length), u32(1)]);
      const stsz = full("stsz", 0, [u32(0), u32(samples.length), ...samples.map((s) => u32(s.data.length))]);
      const build = (chunkOff) => {
        const stco = full("stco", 0, [u32(1), u32(chunkOff)]);
        const stbl = makeBox("stbl", [stsd, stts, stsc, stsz, stco]);
        const minf = makeBox("minf", [full("vmhd", 1, [new Uint8Array(8)]), makeBox("dinf", [full("dref", 0, [u32(1), full("url ", 1, [])])]), stbl]);
        const mdia = makeBox("mdia", [
          full("mdhd", 0, [u32(0), u32(0), u32(TS), u32(dur), u16(0x55c4), u16(0)]),
          full("hdlr", 0, [u32(0), ascii("vide"), new Uint8Array(12), new Uint8Array([86, 105, 100, 101, 111, 0])]),
          minf]);
        const trak = makeBox("trak", [
          full("tkhd", 3, [u32(0), u32(0), u32(1), u32(0), u32(dur), new Uint8Array(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(w << 16), u32(h << 16)]),
          mdia]);
        const mvhd = full("mvhd", 0, [u32(0), u32(0), u32(TS), u32(dur), u32(0x10000), u16(0x100), new Uint8Array(10), matrix, new Uint8Array(24), u32(2)]);
        return makeBox("moov", [mvhd, trak]);
      };
      const off = ftyp.length + 8;
      const moov = build(off);
      const out = new Uint8Array(ftyp.length + mdatHead.length + total + moov.length);
      let p = 0;
      out.set(ftyp, p); p += ftyp.length;
      out.set(mdatHead, p); p += mdatHead.length;
      for (const s of samples) { out.set(s.data, p); p += s.data.length; }
      out.set(moov, p);
      return out;
    }
    return { addFrame, finish, frameSize: () => mbW * mbH * 390, get count() { return samples.length; } };
  }

  async function ugoiraZipToMp4(zipBytes, ugoiraMeta, maxMp4Bytes, job, onProgress) {
    if (!zipBytes || !ugoiraMeta?.frames?.length) return null;
    if (ugoiraMeta.mimeType && !/jpeg|jpg/i.test(ugoiraMeta.mimeType)) return null;
    const fileMap = parseZipStoreMap(zipBytes);
    if (!fileMap) return null;
    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    try {
      let rgbBuf = null;
      const first = ugoiraMeta.frames[0] && fileMap.get(ugoiraMeta.frames[0].file);
      if (!first || first.method !== 0) return null;
      const f0 = decodeJpegHalf(first.data, rgbBuf);
      const W = f0.w & ~1, H = f0.h & ~1;
      if (W < 16 || H < 16) return null;
      const per = Math.ceil(W / 16) * Math.ceil(H / 16) * 390 + 64;
      const budget = Math.floor(maxMp4Bytes * 0.92) - 4096;
      const target = Math.min(60, Math.floor(budget / per));
      if (target < 8) return null; // too big for lossless frames, caller falls back to GIF
      const picked = sampleUgoiraFrames(ugoiraMeta.frames, target);
      for (const pf of picked) {
        const entry = fileMap.get(pf.file);
        if (!entry || entry.method !== 0) return null;
      }
      const wr = PcmMp4Writer(W, H);
      for (let i = 0; i < picked.length; i++) {
        job?.check();
        const frame = decodeJpegHalf(fileMap.get(picked[i].file).data, rgbBuf);
        if (frame.w !== f0.w || frame.h !== f0.h) return null;
        rgbBuf = frame.rgb;
        wr.addFrame(frame.rgb, frame.w, frame.h, picked[i].delayCs);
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