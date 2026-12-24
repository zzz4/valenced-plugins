(function (exports) {
const MIN_SPACING = 0;
const MAX_SPACING = 24;
const NATIVE_GAP = 10;
const BTN_SIZE = 32;
const HOLD_MS = 180;
const QM_ICON = "\u2726";
const MAX_STICKERS_PER_MSG = 3;
const MULTI_PART_DELAY_MS = 350;
const BOT_COMMAND_DELAY_MS = 1000; // between two bot commands in a row

const DEFAULT_CFG = {
  anchor: "__start__",
  side: "before",
  index: 0,
  spacing: NATIVE_GAP,
  autoSend: true,
  confirmAutoSend: true,
  sendStickers: true,
  splitParts: true,
};

const DEFAULT_STORAGE = Object.assign({}, DEFAULT_CFG, { shortcuts: [] });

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
    botPick: "Bot commands",
    botRecord: "Or run it manually to record it",
    botNone: "No command found",
    botRequired: "Fill in the required options",
    botAdd: "Add command",
    botOptional: "optional",
    addBot: "+ Bot command",
    botRecording: "Run the bot command now (2 min). It will be saved to this shortcut.",
    botAdded: "Command added. Reopen ✦ to save.",
    botLabel: "BOT COMMAND",
    botSkipped: "Bot command not run: enable Send immediately or use the / command",
    commandLabel: "Slash command",
    commandPlaceholder: "e.g. gm",
    commandHint: "Optional. Type /name in any chat to send right away, without confirmation.",
    commandUsed: "This command is already used by another shortcut.",
    search: "Search",
    deleteShortcut: "Delete shortcut",
    deleteConfirm: "Tap again to delete",
    pluginTitle: "Quick Messages",
    settingsPositionTitle: "Chat input bar position",
    settingsSpacingTitle: "Spacing",
    settingsSendingTitle: "Sending",
    autoSendLabel: "Send immediately",
    autoSendDesc: "Send shortcuts right away instead of inserting them into the input bar.",
    confirmAutoSendLabel: "Confirm before sending",
    confirmAutoSendDesc: "Ask for confirmation before auto-sending a shortcut to prevent accidental sends.",
    confirmAutoSendNeedAuto: "Enable Send immediately to use send confirmation.",
    confirmSendTitle: "Confirm Send",
    confirmSendDesc: (n) => (n > 1 ? `Send these ${n} messages now?` : "Send this message now?"),
    confirmToChannel: (ch) => `To ${ch}`,
    confirmMsgCount: (n) => `${n} message${n > 1 ? "s" : ""}`,
    confirmSendBtn: "Send",
    confirmPartLabel: (i, total) => `MESSAGE ${i}/${total}`,
    confirmStickerLabel: (name) => `Sticker: ${name}`,
    sendStickersLabel: "Attach stickers",
    sendStickersDesc: "Include saved stickers (up to 3 per message).",
    sendStickersNeedAuto: "Enable Send immediately to attach stickers.",
    splitPartsLabel: "Send parts separately",
    splitPartsDesc: "Send each part as its own message in order. Turn off to combine text and stickers.",
    badgeAutoSend: "Auto-send",
    addPart: "+ Add part",
    addFromLink: "+ Import link",
    toastSending: "Sending\u2026",
    toastSent: "Shortcut sent",
    toastSendFailed: (msg) => (msg ? `Send failed: ${msg}` : "Send failed"),
    toastStickersSkipped: "Failed to attach stickers",
    toastStickersLimit: "Only the first 3 stickers were attached",
    toastStickerOnlyNeedAuto: "Enable Send immediately to send sticker-only shortcuts",
    toastNoChannel: "Could not detect active channel",
    toastCopied: "Copied to clipboard",
    toastEmpty: "Shortcut has nothing to send",
    openChannelTitle: "Open a channel and come back.",
    openChannelBody: "Open any channel once so QuickMessages can detect your exact input bar buttons.",
    previewPlaceholder: "Message #general",
    holdDragHint: "Hold & drag the icon to reorder",
    a11yReorder: "Hold and drag to reorder Quick Messages button",
    slotLeftmost: "Leftmost",
    slotBefore: (name) => `Before ${name}`,
    slotAfter: (name) => `After ${name}`,
    slotBetween: (a, b) => `Between ${a} and ${b}`,
    detectedCount: (n, labels) => `${n} button${n > 1 ? "s" : ""} detected: ${labels}`,
    reset: "Reset",
    spacing: "Spacing",
    pxNative: (v) => `${v} px (native)`,
    pxNativeTick: (v) => `${v} px \u00B7 native`,
    btnGift: "Gift",
    btnThread: "Thread",
    btnEmoji: "Emoji",
    btnVoice: "Voice",
    btnSend: "Send",
    btnFallback: (i) => `Button ${i}`,
    editShortcut: "Edit Shortcut",
    importFromLink: "Import from link",
    addManually: "Add manually",
    back: "Back",
    noShortcutsTitle: "No shortcuts yet",
    noShortcutsBody: "Tap Add manually to create one, or Import from link to import a Discord message.",
    charsCount: (n) => `${n} char${n === 1 ? "" : "s"}`,
    stickersCount: (n) => `${n} sticker${n > 1 ? "s" : ""}`,
    pasteLinkHint: "Paste a Discord message link (https://discord.com/channels/...)",
    fetching: "Fetching\u2026",
    shortcutNameLabel: "Shortcut name",
    shortcutNamePlaceholder: "e.g. gn, gm, greet",
    partLabel: (i) => `Part ${i}`,
    remove: "Remove",
    partPlaceholder: "Text, emojis, GIF URL\u2026",
    stickerChip: (name) => `Sticker: ${name} \u2715`,
    cancel: "Cancel",
    save: "Save",
    errInvalidLink: "Invalid Discord message link",
    errNoRestApi: "Message not cached and REST API unavailable",
    errEmptyMsg: "Message is empty or inaccessible",
    errFetchFailed: "Failed to fetch message",
  },
  fr: {
    botPick: "Commandes de bot",
    botRecord: "Ou la lancer à la main pour l’enregistrer",
    botNone: "Aucune commande trouvée",
    botRequired: "Remplissez les options obligatoires",
    botAdd: "Ajouter la commande",
    botOptional: "facultatif",
    addBot: "+ Commande de bot",
    botRecording: "Lancez la commande du bot maintenant (2 min). Elle sera ajoutée au raccourci.",
    botAdded: "Commande ajoutée. Rouvrez ✦ pour enregistrer.",
    botLabel: "Commande de bot",
    botSkipped: "Commande de bot non lancée : activez l’envoi immédiat ou utilisez la commande /",
    commandLabel: "Commande /",
    commandPlaceholder: "ex. bjr",
    commandHint: "Facultatif. Tapez /nom dans un salon ou un MP pour envoyer directement, sans confirmation.",
    commandUsed: "Cette commande est déjà utilisée par un autre raccourci.",
    search: "Rechercher",
    deleteShortcut: "Supprimer le raccourci",
    deleteConfirm: "Appuyez encore pour supprimer",
    pluginTitle: "Messages rapides",
    settingsPositionTitle: "Position dans la barre de saisie",
    settingsSpacingTitle: "Espacement",
    settingsSendingTitle: "Envoi",
    autoSendLabel: "Envoyer immédiatement",
    autoSendDesc: "Envoie les raccourcis directement au lieu de remplir le champ.",
    sendStickersLabel: "Joindre les autocollants",
    sendStickersDesc: "Inclut les autocollants enregistrés (3 max par message).",
    sendStickersNeedAuto: "Activez « Envoyer immédiatement » pour joindre les autocollants.",
    splitPartsLabel: "Envoyer les parties séparément",
    splitPartsDesc: "Envoie chaque partie dans l'ordre en messages distincts. Désactivez pour tout regrouper.",
    badgeAutoSend: "Envoi auto",
    confirmAutoSendLabel: "Confirmer avant l'envoi",
    confirmAutoSendDesc: "Demande une confirmation avant d'envoyer un raccourci pour \u00e9viter les envois accidentels.",
    confirmAutoSendNeedAuto: "Activez \u00ab Envoyer imm\u00e9diatement \u00bb pour utiliser la confirmation d'envoi.",
    confirmSendTitle: "Confirmer l'envoi",
    confirmSendDesc: (n) => (n > 1 ? `Envoyer ces ${n} messages maintenant ?` : "Envoyer ce message maintenant ?"),
    confirmToChannel: (ch) => `Dans ${ch}`,
    confirmMsgCount: (n) => `${n} message${n > 1 ? "s" : ""}`,
    confirmSendBtn: "Envoyer",
    confirmPartLabel: (i, total) => `MESSAGE ${i}/${total}`,
    confirmStickerLabel: (name) => `Autocollant : ${name}`,
    addPart: "+ Partie",
    addFromLink: "+ Lien",
    toastSending: "Envoi\u2026",
    toastSent: "Raccourci envoyé",
    toastSendFailed: (msg) => (msg ? `Échec de l'envoi : ${msg}` : "Échec de l'envoi"),
    toastStickersSkipped: "Impossible de joindre les autocollants",
    toastStickersLimit: "Seuls les 3 premiers autocollants ont été joints",
    toastStickerOnlyNeedAuto: "Activez l'envoi immédiat pour envoyer un autocollant seul",
    toastNoChannel: "Salon actif introuvable",
    toastCopied: "Copié dans le presse-papiers",
    toastEmpty: "Ce raccourci est vide",
    openChannelTitle: "Ouvrez un salon et revenez.",
    openChannelBody: "Ouvrez n'importe quel salon une fois pour que QuickMessages détecte les boutons exacts de votre barre.",
    previewPlaceholder: "Envoyer un message...",
    holdDragHint: "Maintenez et glissez l'icône pour réorganiser",
    a11yReorder: "Maintenez et glissez pour réorganiser le bouton Messages rapides",
    slotLeftmost: "Tout à gauche",
    slotBefore: (name) => `Avant ${name}`,
    slotAfter: (name) => `Après ${name}`,
    slotBetween: (a, b) => `Entre ${a} et ${b}`,
    detectedCount: (n, labels) => `${n} bouton${n > 1 ? "s" : ""} détecté${n > 1 ? "s" : ""} : ${labels}`,
    reset: "Réinitialiser",
    spacing: "Espacement",
    pxNative: (v) => `${v} px (natif)`,
    pxNativeTick: (v) => `${v} px \u00B7 natif`,
    btnGift: "Cadeau",
    btnThread: "Fil",
    btnEmoji: "Émoji",
    btnVoice: "Vocal",
    btnSend: "Envoyer",
    btnFallback: (i) => `Bouton ${i}`,
    editShortcut: "Modifier le raccourci",
    importFromLink: "Importer un lien",
    addManually: "Ajouter",
    back: "Retour",
    noShortcutsTitle: "Aucun raccourci",
    noShortcutsBody: "Appuyez sur Ajouter pour en créer un, ou sur Importer un lien pour importer un message Discord.",
    charsCount: (n) => `${n} car.`,
    stickersCount: (n) => `${n} autocollant${n > 1 ? "s" : ""}`,
    pasteLinkHint: "Collez un lien de message Discord (https://discord.com/channels/...)",
    fetching: "Chargement\u2026",
    shortcutNameLabel: "Nom du raccourci",
    shortcutNamePlaceholder: "ex. bn, bjr, salut",
    partLabel: (i) => `Partie ${i}`,
    remove: "Retirer",
    partPlaceholder: "Texte, émojis, lien GIF\u2026",
    stickerChip: (name) => `Autocollant : ${name} \u2715`,
    cancel: "Annuler",
    save: "Enregistrer",
    errInvalidLink: "Lien de message Discord invalide",
    errNoRestApi: "Message non mis en cache et API REST indisponible",
    errEmptyMsg: "Message vide ou inaccessible",
    errFetchFailed: "Impossible de récupérer le message",
  },
  es: {
    botPick: "Comandos de bot",
    botRecord: "O ejecútalo a mano para grabarlo",
    botNone: "No se encontró ningún comando",
    botRequired: "Rellena las opciones obligatorias",
    botAdd: "Añadir comando",
    botOptional: "opcional",
    addBot: "+ Comando de bot",
    botRecording: "Ejecuta ahora el comando del bot (2 min). Se guardará en el atajo.",
    botAdded: "Comando añadido. Vuelve a abrir ✦ para guardar.",
    botLabel: "Comando de bot",
    botSkipped: "Comando de bot no ejecutado: activa el envío inmediato o usa el comando /",
    commandLabel: "Comando /",
    commandPlaceholder: "ej. hola",
    commandHint: "Opcional. Escribe /nombre en cualquier chat para enviar sin confirmación.",
    commandUsed: "Otro atajo ya usa este comando.",
    search: "Buscar",
    deleteShortcut: "Eliminar atajo",
    deleteConfirm: "Toca otra vez para eliminar",
    pluginTitle: "Mensajes rápidos",
    settingsPositionTitle: "Posición en la barra de texto",
    settingsSpacingTitle: "Espaciado",
    settingsSendingTitle: "Envío",
    autoSendLabel: "Enviar al instante",
    autoSendDesc: "Envía los atajos directamente en lugar de escribirlos.",
    sendStickersLabel: "Adjuntar stickers",
    sendStickersDesc: "Incluye los stickers guardados (máx. 3 por mensaje).",
    sendStickersNeedAuto: "Activa Enviar al instante para adjuntar stickers.",
    splitPartsLabel: "Enviar partes por separado",
    splitPartsDesc: "Envía cada parte en orden como mensaje distinto. Desactiva para combinar texto y stickers.",
    badgeAutoSend: "Autoenvío",
    addPart: "+ Parte",
    addFromLink: "+ Enlace",
    toastSending: "Enviando\u2026",
    toastSent: "Atajo enviado",
    toastSendFailed: (msg) => (msg ? `Error al enviar: ${msg}` : "Error al enviar"),
    toastStickersSkipped: "No se pudieron adjuntar los stickers",
    toastStickersLimit: "Solo se adjuntaron los 3 primeros stickers",
    toastStickerOnlyNeedAuto: "Activa el envío instantáneo para enviar solo stickers",
    toastNoChannel: "No se detectó el canal activo",
    toastCopied: "Copiado al portapapeles",
    toastEmpty: "El atajo no tiene contenido",
    openChannelTitle: "Abre un canal y vuelve.",
    openChannelBody: "Abre cualquier canal una vez para que QuickMessages detecte los botones exactos de tu barra.",
    previewPlaceholder: "Mensaje #general",
    holdDragHint: "Mantén y arrastra el icono para reordenar",
    a11yReorder: "Mantén y arrastra para reordenar el botón Mensajes rápidos",
    slotLeftmost: "Más a la izquierda",
    slotBefore: (name) => `Antes de ${name}`,
    slotAfter: (name) => `Después de ${name}`,
    slotBetween: (a, b) => `Entre ${a} y ${b}`,
    detectedCount: (n, labels) => `${n} botón${n > 1 ? "es" : ""} detectado${n > 1 ? "s" : ""}: ${labels}`,
    reset: "Restablecer",
    spacing: "Espaciado",
    pxNative: (v) => `${v} px (nativo)`,
    pxNativeTick: (v) => `${v} px \u00B7 nativo`,
    btnGift: "Regalo",
    btnThread: "Hilo",
    btnEmoji: "Emoji",
    btnVoice: "Voz",
    btnSend: "Enviar",
    btnFallback: (i) => `Botón ${i}`,
    editShortcut: "Editar atajo",
    importFromLink: "Importar enlace",
    addManually: "Añadir",
    back: "Atrás",
    noShortcutsTitle: "Sin atajos aún",
    noShortcutsBody: "Pulsa Añadir para crear uno o Importar enlace para importar un mensaje de Discord.",
    charsCount: (n) => `${n} car.`,
    stickersCount: (n) => `${n} sticker${n > 1 ? "s" : ""}`,
    pasteLinkHint: "Pega un enlace de mensaje de Discord (https://discord.com/channels/...)",
    fetching: "Cargando\u2026",
    shortcutNameLabel: "Nombre del atajo",
    shortcutNamePlaceholder: "ej. hola, bn, gm",
    partLabel: (i) => `Parte ${i}`,
    remove: "Quitar",
    partPlaceholder: "Texto, emojis, URL de GIF\u2026",
    stickerChip: (name) => `Sticker: ${name} \u2715`,
    cancel: "Cancelar",
    save: "Guardar",
    errInvalidLink: "Enlace de mensaje de Discord inválido",
    errNoRestApi: "Mensaje no almacenado en caché y API REST no disponible",
    errEmptyMsg: "El mensaje está vacío o inaccesible",
    errFetchFailed: "No se pudo obtener el mensaje",
  },
  de: {
    botPick: "Bot-Befehle",
    botRecord: "Oder manuell ausführen und aufzeichnen",
    botNone: "Kein Befehl gefunden",
    botRequired: "Pflichtoptionen ausfüllen",
    botAdd: "Befehl hinzufügen",
    botOptional: "optional",
    addBot: "+ Bot-Befehl",
    botRecording: "Führe jetzt den Bot-Befehl aus (2 Min.). Er wird zum Kürzel hinzugefügt.",
    botAdded: "Befehl hinzugefügt. ✦ erneut öffnen und speichern.",
    botLabel: "Bot-Befehl",
    botSkipped: "Bot-Befehl nicht ausgeführt: Sofort senden aktivieren oder /-Befehl nutzen",
    commandLabel: "Slash-Befehl",
    commandPlaceholder: "z. B. hallo",
    commandHint: "Optional. /Name in einem Chat sendet sofort ohne Bestätigung.",
    commandUsed: "Dieser Befehl wird schon verwendet.",
    search: "Suchen",
    deleteShortcut: "Kürzel löschen",
    deleteConfirm: "Zum Löschen erneut tippen",
    pluginTitle: "Schnellnachrichten",
    settingsPositionTitle: "Position in der eingabeleiste",
    settingsSpacingTitle: "Abstand",
    settingsSendingTitle: "Senden",
    autoSendLabel: "Sofort senden",
    autoSendDesc: "Sendet Kürzel direkt statt sie nur einzufügen.",
    sendStickersLabel: "Sticker anhängen",
    sendStickersDesc: "Fügt gespeicherte Sticker hinzu (bis zu 3 pro Nachricht).",
    sendStickersNeedAuto: "Aktiviere „Sofort senden“, um Sticker anzuhängen.",
    splitPartsLabel: "Teile getrennt senden",
    splitPartsDesc: "Sendet jeden Teil nacheinander als eigene Nachricht. Deaktivieren zum Zusammenführen.",
    badgeAutoSend: "Sofort",
    addPart: "+ Teil",
    addFromLink: "+ Link",
    toastSending: "Wird gesendet\u2026",
    toastSent: "Kürzel gesendet",
    toastSendFailed: (msg) => (msg ? `Senden fehlgeschlagen: ${msg}` : "Senden fehlgeschlagen"),
    toastStickersSkipped: "Sticker konnten nicht angehängt werden",
    toastStickersLimit: "Nur die ersten 3 Sticker wurden angehängt",
    toastStickerOnlyNeedAuto: "Für reine Sticker-Kürzel „Sofort senden“ aktivieren",
    toastNoChannel: "Aktiver Kanal nicht erkannt",
    toastCopied: "In Zwischenablage kopiert",
    toastEmpty: "Kürzel ist leer",
    openChannelTitle: "Öffne einen Kanal und komm zurück.",
    openChannelBody: "Öffne einmal einen Kanal, damit QuickMessages die genauen Buttons deiner Eingabeleiste erkennt.",
    previewPlaceholder: "Nachricht an #allgemein",
    holdDragHint: "Symbol halten & ziehen zum Umsortieren",
    a11yReorder: "Halten und ziehen, um den Schnellnachrichten-Button zu verschieben",
    slotLeftmost: "Ganz links",
    slotBefore: (name) => `Vor ${name}`,
    slotAfter: (name) => `Nach ${name}`,
    slotBetween: (a, b) => `Zwischen ${a} und ${b}`,
    detectedCount: (n, labels) => `${n} Button${n > 1 ? "s" : ""} erkannt: ${labels}`,
    reset: "Zurücksetzen",
    spacing: "Abstand",
    pxNative: (v) => `${v} px (nativ)`,
    pxNativeTick: (v) => `${v} px \u00B7 nativ`,
    btnGift: "Geschenk",
    btnThread: "Thread",
    btnEmoji: "Emoji",
    btnVoice: "Sprache",
    btnSend: "Senden",
    btnFallback: (i) => `Button ${i}`,
    editShortcut: "Kürzel bearbeiten",
    importFromLink: "Per Link importieren",
    addManually: "Manuell hinzufügen",
    back: "Zurück",
    noShortcutsTitle: "Noch keine Kürzel",
    noShortcutsBody: "Tippe auf Manuell hinzufügen oder Per Link importieren, um eine Discord-Nachricht zu übernehmen.",
    charsCount: (n) => `${n} Zeichen`,
    stickersCount: (n) => `${n} Sticker`,
    pasteLinkHint: "Discord-Nachrichtenlink einfügen (https://discord.com/channels/...)",
    fetching: "Wird geladen\u2026",
    shortcutNameLabel: "Kürzelname",
    shortcutNamePlaceholder: "z. B. gn, gm, hallo",
    partLabel: (i) => `Teil ${i}`,
    remove: "Entfernen",
    partPlaceholder: "Text, Emojis, GIF-URL\u2026",
    stickerChip: (name) => `Sticker: ${name} \u2715`,
    cancel: "Abbrechen",
    save: "Speichern",
    errInvalidLink: "Ungültiger Discord-Nachrichtenlink",
    errNoRestApi: "Nachricht nicht im Cache und REST-API nicht verfügbar",
    errEmptyMsg: "Nachricht ist leer oder nicht erreichbar",
    errFetchFailed: "Nachricht konnte nicht abgerufen werden",
  },
  pt: {
    pluginTitle: "Mensagens rápidas",
    settingsPositionTitle: "Posição na barra de mensagem",
    settingsSpacingTitle: "Espaçamento",
    settingsSendingTitle: "Envio",
    autoSendLabel: "Enviar imediatamente",
    autoSendDesc: "Envia os atalhos na hora em vez de preencher a caixa.",
    sendStickersLabel: "Anexar figurinhas",
    sendStickersDesc: "Inclui figurinhas salvas (até 3 por mensagem).",
    sendStickersNeedAuto: "Ative Enviar imediatamente para anexar figurinhas.",
    splitPartsLabel: "Enviar partes separadas",
    splitPartsDesc: "Envia cada parte em ordem como uma mensagem separada. Desative para juntar tudo.",
    badgeAutoSend: "Envio auto",
    addPart: "+ Parte",
    addFromLink: "+ Link",
    toastSending: "Enviando\u2026",
    toastSent: "Atalho enviado",
    toastSendFailed: (msg) => (msg ? `Falha ao enviar: ${msg}` : "Falha ao enviar"),
    toastStickersSkipped: "Não foi possível anexar as figurinhas",
    toastStickersLimit: "Só as 3 primeiras figurinhas foram anexadas",
    toastStickerOnlyNeedAuto: "Ative o envio imediato para enviar só figurinhas",
    toastNoChannel: "Canal ativo não detectado",
    toastCopied: "Copiado para a área de transferência",
    toastEmpty: "O atalho está vazio",
    openChannelTitle: "Abra um canal e volte.",
    openChannelBody: "Abra qualquer canal uma vez para que o QuickMessages detecte os botões exatos da sua barra.",
    previewPlaceholder: "Mensagem #geral",
    holdDragHint: "Segure e arraste o ícone para reordenar",
    a11yReorder: "Segure e arraste para reordenar o botão Mensagens rápidas",
    slotLeftmost: "Mais à esquerda",
    slotBefore: (name) => `Antes de ${name}`,
    slotAfter: (name) => `Depois de ${name}`,
    slotBetween: (a, b) => `Entre ${a} e ${b}`,
    detectedCount: (n, labels) => `${n} botão${n > 1 ? "ões" : ""} detectado${n > 1 ? "s" : ""}: ${labels}`,
    reset: "Redefinir",
    spacing: "Espaçamento",
    pxNative: (v) => `${v} px (nativo)`,
    pxNativeTick: (v) => `${v} px \u00B7 nativo`,
    btnGift: "Presente",
    btnThread: "Tópico",
    btnEmoji: "Emoji",
    btnVoice: "Voz",
    btnSend: "Enviar",
    btnFallback: (i) => `Botão ${i}`,
    editShortcut: "Editar atalho",
    importFromLink: "Importar link",
    addManually: "Adicionar",
    back: "Voltar",
    noShortcutsTitle: "Nenhum atalho ainda",
    noShortcutsBody: "Toque em Adicionar para criar um ou Importar link para importar uma mensagem do Discord.",
    charsCount: (n) => `${n} car.`,
    stickersCount: (n) => `${n} figurinha${n > 1 ? "s" : ""}`,
    pasteLinkHint: "Cole um link de mensagem do Discord (https://discord.com/channels/...)",
    fetching: "Buscando\u2026",
    shortcutNameLabel: "Nome do atalho",
    shortcutNamePlaceholder: "ex. boa, oi, gm",
    partLabel: (i) => `Parte ${i}`,
    remove: "Remover",
    partPlaceholder: "Texto, emojis, URL de GIF\u2026",
    stickerChip: (name) => `Figurinha: ${name} \u2715`,
    cancel: "Cancelar",
    save: "Salvar",
    errInvalidLink: "Link de mensagem do Discord inválido",
    errNoRestApi: "Mensagem fora do cache e API REST indisponível",
    errEmptyMsg: "A mensagem está vazia ou inacessível",
    errFetchFailed: "Falha ao buscar a mensagem",
  },
  it: {
    pluginTitle: "Messaggi rapidi",
    settingsPositionTitle: "Posizione nella barra di testo",
    settingsSpacingTitle: "Spaziatura",
    settingsSendingTitle: "Invio",
    autoSendLabel: "Invia subito",
    autoSendDesc: "Invia subito le scorciatoie invece di inserirle.",
    sendStickersLabel: "Allega sticker",
    sendStickersDesc: "Include gli sticker salvati (fino a 3 per messaggio).",
    sendStickersNeedAuto: "Attiva Invia subito per allegare gli sticker.",
    splitPartsLabel: "Invia parti separatamente",
    splitPartsDesc: "Invia ogni parte in ordine come messaggio separato. Disattiva per unire testo e sticker.",
    badgeAutoSend: "Invio auto",
    addPart: "+ Parte",
    addFromLink: "+ Link",
    toastSending: "Invio\u2026",
    toastSent: "Scorciatoia inviata",
    toastSendFailed: (msg) => (msg ? `Invio fallito: ${msg}` : "Invio fallito"),
    toastStickersSkipped: "Impossibile allegare gli sticker",
    toastStickersLimit: "Allegati solo i primi 3 sticker",
    toastStickerOnlyNeedAuto: "Attiva Invia subito per inviare solo sticker",
    toastNoChannel: "Canale attivo non trovato",
    toastCopied: "Copiato negli appunti",
    toastEmpty: "La scorciatoia è vuota",
    openChannelTitle: "Apri un canale e torna qui.",
    openChannelBody: "Apri un canale una volta affinché QuickMessages rilevi i pulsanti esatti della barra.",
    previewPlaceholder: "Messaggio #generale",
    holdDragHint: "Tieni premuto e trascina per riordinare",
    a11yReorder: "Tieni premuto e trascina per riordinare il pulsante Messaggi rapidi",
    slotLeftmost: "Più a sinistra",
    slotBefore: (name) => `Prima di ${name}`,
    slotAfter: (name) => `Dopo ${name}`,
    slotBetween: (a, b) => `Tra ${a} e ${b}`,
    detectedCount: (n, labels) => `${n} pulsant${n > 1 ? "i rilevati" : "e rilevato"}: ${labels}`,
    reset: "Ripristina",
    spacing: "Spaziatura",
    pxNative: (v) => `${v} px (nativo)`,
    pxNativeTick: (v) => `${v} px \u00B7 nativo`,
    btnGift: "Regalo",
    btnThread: "Thread",
    btnEmoji: "Emoji",
    btnVoice: "Vocale",
    btnSend: "Invia",
    btnFallback: (i) => `Pulsante ${i}`,
    editShortcut: "Modifica scorciatoia",
    importFromLink: "Importa link",
    addManually: "Aggiungi",
    back: "Indietro",
    noShortcutsTitle: "Nessuna scorciatoia",
    noShortcutsBody: "Tocca Aggiungi per crearne una o Importa link per importare un messaggio Discord.",
    charsCount: (n) => `${n} car.`,
    stickersCount: (n) => `${n} sticker`,
    pasteLinkHint: "Incolla un link di messaggio Discord (https://discord.com/channels/...)",
    fetching: "Caricamento\u2026",
    shortcutNameLabel: "Nome scorciatoia",
    shortcutNamePlaceholder: "es. ciao, bn, gm",
    partLabel: (i) => `Parte ${i}`,
    remove: "Rimuovi",
    partPlaceholder: "Testo, emoji, URL GIF\u2026",
    stickerChip: (name) => `Sticker: ${name} \u2715`,
    cancel: "Annulla",
    save: "Salva",
    errInvalidLink: "Link del messaggio Discord non valido",
    errNoRestApi: "Messaggio non in cache e API REST non disponibile",
    errEmptyMsg: "Messaggio vuoto o inaccessibile",
    errFetchFailed: "Impossibile recuperare il messaggio",
  },
  nl: {
    pluginTitle: "Snelle berichten",
    settingsPositionTitle: "Positie in invoerbalk",
    settingsSpacingTitle: "Afstand",
    settingsSendingTitle: "Verzenden",
    autoSendLabel: "Direct verzenden",
    autoSendDesc: "Verstuurt snelkoppelingen meteen in plaats van ze in te voegen.",
    sendStickersLabel: "Stickers bijvoegen",
    sendStickersDesc: "Voegt opgeslagen stickers toe (max. 3 per bericht).",
    sendStickersNeedAuto: "Schakel Direct verzenden in om stickers bij te voegen.",
    splitPartsLabel: "Delen apart verzenden",
    splitPartsDesc: "Verstuurt elk deel op volgorde als apart bericht. Zet uit om alles te combineren.",
    badgeAutoSend: "Direct",
    addPart: "+ Deel",
    addFromLink: "+ Link",
    toastSending: "Verzenden\u2026",
    toastSent: "Snelkoppeling verzonden",
    toastSendFailed: (msg) => (msg ? `Verzenden mislukt: ${msg}` : "Verzenden mislukt"),
    toastStickersSkipped: "Stickers bijvoegen mislukt",
    toastStickersLimit: "Alleen de eerste 3 stickers zijn bijgevoegd",
    toastStickerOnlyNeedAuto: "Zet Direct verzenden aan om alleen stickers te sturen",
    toastNoChannel: "Actief kanaal niet gevonden",
    toastCopied: "Gekopieerd naar klembord",
    toastEmpty: "Snelkoppeling is leeg",
    openChannelTitle: "Open een kanaal en kom terug.",
    openChannelBody: "Open eenmaal een kanaal zodat QuickMessages de exacte knoppen in je invoerbalk kan detecteren.",
    previewPlaceholder: "Bericht #algemeen",
    holdDragHint: "Houd vast en sleep om te verplaatsen",
    a11yReorder: "Houd vast en sleep om de knop Snelle berichten te verplaatsen",
    slotLeftmost: "Meest links",
    slotBefore: (name) => `Voor ${name}`,
    slotAfter: (name) => `Na ${name}`,
    slotBetween: (a, b) => `Tussen ${a} en ${b}`,
    detectedCount: (n, labels) => `${n} knop${n > 1 ? "pen" : ""} gedetecteerd: ${labels}`,
    reset: "Herstellen",
    spacing: "Afstand",
    pxNative: (v) => `${v} px (standaard)`,
    pxNativeTick: (v) => `${v} px \u00B7 standaard`,
    btnGift: "Cadeau",
    btnThread: "Thread",
    btnEmoji: "Emoji",
    btnVoice: "Spraak",
    btnSend: "Verzenden",
    btnFallback: (i) => `Knop ${i}`,
    editShortcut: "Snelkoppeling bewerken",
    importFromLink: "Importeer link",
    addManually: "Toevoegen",
    back: "Terug",
    noShortcutsTitle: "Nog geen snelkoppelingen",
    noShortcutsBody: "Tik op Toevoegen om er een te maken of op Importeer link voor een Discord-bericht.",
    charsCount: (n) => `${n} tek.`,
    stickersCount: (n) => `${n} sticker${n > 1 ? "s" : ""}`,
    pasteLinkHint: "Plak een Discord-berichtlink (https://discord.com/channels/...)",
    fetching: "Ophalen\u2026",
    shortcutNameLabel: "Naam van snelkoppeling",
    shortcutNamePlaceholder: "bijv. gn, gm, hoi",
    partLabel: (i) => `DEEL ${i}`,
    remove: "Verwijderen",
    partPlaceholder: "Tekst, emoji's, GIF-URL\u2026",
    stickerChip: (name) => `Sticker: ${name} \u2715`,
    cancel: "Annuleren",
    save: "Opslaan",
    errInvalidLink: "Ongeldige Discord-berichtlink",
    errNoRestApi: "Bericht niet in cache en REST-API niet beschikbaar",
    errEmptyMsg: "Bericht is leeg of ontoegankelijk",
    errFetchFailed: "Bericht ophalen mislukt",
  },
  ru: {
    pluginTitle: "Быстрые сообщения",
    settingsPositionTitle: "Позиция в поле ввода",
    settingsSpacingTitle: "Отступ",
    settingsSendingTitle: "Отправка",
    autoSendLabel: "Отправлять сразу",
    autoSendDesc: "Отправляет шаблоны напрямую вместо вставки.",
    sendStickersLabel: "Прикреплять стикеры",
    sendStickersDesc: "Добавляет сохранённые стикеры (до 3 в сообщении).",
    sendStickersNeedAuto: "Включите «Отправлять сразу», чтобы прикреплять стикеры.",
    splitPartsLabel: "Отправлять части раздельно",
    splitPartsDesc: "Отправляет каждую часть по порядку отдельным сообщением.",
    badgeAutoSend: "Авто",
    addPart: "+ Часть",
    addFromLink: "+ Ссылка",
    toastSending: "Отправка\u2026",
    toastSent: "Шаблон отправлен",
    toastSendFailed: (msg) => (msg ? `Ошибка отправки: ${msg}` : "Ошибка отправки"),
    toastStickersSkipped: "Не удалось прикрепить стикеры",
    toastStickersLimit: "Прикреплены только первые 3 стикера",
    toastStickerOnlyNeedAuto: "Включите мгновенную отправку для отправки стикера",
    toastNoChannel: "Не удалось определить активный канал",
    toastCopied: "Скопировано в буфер обмена",
    toastEmpty: "Шаблон пуст",
    openChannelTitle: "Откройте канал и вернитесь.",
    openChannelBody: "Откройте любой канал один раз, чтобы QuickMessages определил точные кнопки вашей панели ввода.",
    previewPlaceholder: "Написать в #general",
    holdDragHint: "Удерживайте и перетащите иконку",
    a11yReorder: "Удерживайте и перетащите, чтобы переместить кнопку быстрых сообщений",
    slotLeftmost: "Самый левый",
    slotBefore: (name) => `Перед ${name}`,
    slotAfter: (name) => `После ${name}`,
    slotBetween: (a, b) => `Между ${a} и ${b}`,
    detectedCount: (n, labels) => `Найдено кнопок (${n}): ${labels}`,
    reset: "Сброс",
    spacing: "Отступ",
    pxNative: (v) => `${v} пкс (станд.)`,
    pxNativeTick: (v) => `${v} пкс \u00B7 станд.`,
    btnGift: "Подарок",
    btnThread: "Ветка",
    btnEmoji: "Эмодзи",
    btnVoice: "Голос",
    btnSend: "Отправить",
    btnFallback: (i) => `Кнопка ${i}`,
    editShortcut: "Изменить шаблон",
    importFromLink: "Импорт по ссылке",
    addManually: "Добавить",
    back: "Назад",
    noShortcutsTitle: "Шаблонов пока нет",
    noShortcutsBody: "Нажмите Добавить, чтобы создать шаблон, или Импорт по ссылке для сообщения Discord.",
    charsCount: (n) => `${n} симв.`,
    stickersCount: (n) => `${n} стик.`,
    pasteLinkHint: "Вставьте ссылку на сообщение Discord (https://discord.com/channels/...)",
    fetching: "Загрузка\u2026",
    shortcutNameLabel: "Название шаблона",
    shortcutNamePlaceholder: "напр. gn, gm, привет",
    partLabel: (i) => `ЧАСТЬ ${i}`,
    remove: "Удалить",
    partPlaceholder: "Текст, эмодзи, ссылка на GIF\u2026",
    stickerChip: (name) => `Стикер: ${name} \u2715`,
    cancel: "Отмена",
    save: "Сохранить",
    errInvalidLink: "Неверная ссылка на сообщение Discord",
    errNoRestApi: "Сообщение не в кэше, REST API недоступен",
    errEmptyMsg: "Сообщение пусто или недоступно",
    errFetchFailed: "Не удалось загрузить сообщение",
  },
  pl: {
    pluginTitle: "Szybkie wiadomości",
    settingsPositionTitle: "Pozycja na pasku wpisywania",
    settingsSpacingTitle: "Odstęp",
    settingsSendingTitle: "Wysyłanie",
    autoSendLabel: "Wysyłaj od razu",
    autoSendDesc: "Wysyła skróty od razu zamiast wstawiać je do pola.",
    sendStickersLabel: "Dołączaj naklejki",
    sendStickersDesc: "Dołącza zapisane naklejki (maks. 3 na wiadomość).",
    sendStickersNeedAuto: "Włącz Wysyłaj od razu, aby dołączać naklejki.",
    splitPartsLabel: "Wysyłaj części osobno",
    splitPartsDesc: "Wysyła każdą część po kolei jako osobną wiadomość. Wyłącz, aby połączyć.",
    badgeAutoSend: "Auto",
    addPart: "+ Część",
    addFromLink: "+ Link",
    toastSending: "Wysyłanie\u2026",
    toastSent: "Skrót wysłany",
    toastSendFailed: (msg) => (msg ? `Błąd wysyłania: ${msg}` : "Błąd wysyłania"),
    toastStickersSkipped: "Nie udało się dołączyć naklejek",
    toastStickersLimit: "Dołączono tylko 3 pierwsze naklejki",
    toastStickerOnlyNeedAuto: "Włącz natychmiastowe wysyłanie, aby wysłać naklejki",
    toastNoChannel: "Nie wykryto aktywnego kanału",
    toastCopied: "Skopiowano do schowka",
    toastEmpty: "Skrót jest pusty",
    openChannelTitle: "Otwórz kanał i wróć.",
    openChannelBody: "Otwórz dowolny kanał raz, aby QuickMessages wykrył dokładne przyciski na pasku wpisywania.",
    previewPlaceholder: "Wiadomość #ogólny",
    holdDragHint: "Przytrzymaj i przeciągnij ikonę",
    a11yReorder: "Przytrzymaj i przeciągnij, aby zmienić pozycję przycisku Szybkie wiadomości",
    slotLeftmost: "Najbardziej po lewej",
    slotBefore: (name) => `Przed ${name}`,
    slotAfter: (name) => `Po ${name}`,
    slotBetween: (a, b) => `Między ${a} a ${b}`,
    detectedCount: (n, labels) => `Wykryte przyciski (${n}): ${labels}`,
    reset: "Resetuj",
    spacing: "Odstęp",
    pxNative: (v) => `${v} px (natywne)`,
    pxNativeTick: (v) => `${v} px \u00B7 natywne`,
    btnGift: "Prezent",
    btnThread: "Wątek",
    btnEmoji: "Emoji",
    btnVoice: "Głos",
    btnSend: "Wyślij",
    btnFallback: (i) => `Przycisk ${i}`,
    editShortcut: "Edytuj skrót",
    importFromLink: "Importuj z linku",
    addManually: "Dodaj ręcznie",
    back: "Wstecz",
    noShortcutsTitle: "Brak skrótów",
    noShortcutsBody: "Kliknij Dodaj ręcznie lub Importuj z linku, aby dodać wiadomość Discord.",
    charsCount: (n) => `${n} zn.`,
    stickersCount: (n) => `${n} nakl.`,
    pasteLinkHint: "Wklej link do wiadomości Discord (https://discord.com/channels/...)",
    fetching: "Pobieranie\u2026",
    shortcutNameLabel: "Nazwa skrótu",
    shortcutNamePlaceholder: "np. gn, gm, hej",
    partLabel: (i) => `CZĘŚĆ ${i}`,
    remove: "Usuń",
    partPlaceholder: "Tekst, emoji, link GIF\u2026",
    stickerChip: (name) => `Naklejka: ${name} \u2715`,
    cancel: "Anuluj",
    save: "Zapisz",
    errInvalidLink: "Nieprawidłowy link do wiadomości Discord",
    errNoRestApi: "Wiadomość nie jest w pamięci podręcznej i REST API jest niedostępne",
    errEmptyMsg: "Wiadomość jest pusta lub niedostępna",
    errFetchFailed: "Nie udało się pobrać wiadomości",
  },
  tr: {
    pluginTitle: "Hızlı Mesajlar",
    settingsPositionTitle: "Mesaj çubuğu konumu",
    settingsSpacingTitle: "Aralik",
    settingsSendingTitle: "Gönderme",
    autoSendLabel: "Hemen gönder",
    autoSendDesc: "Kısayolları giriş alanına eklemek yerine hemen gönderir.",
    sendStickersLabel: "Çıkartma ekle",
    sendStickersDesc: "Kayıtlı çıkartmaları ekler (mesaj başına en fazla 3).",
    sendStickersNeedAuto: "Çıkartma eklemek için Hemen gönder'i açın.",
    splitPartsLabel: "Bölümleri ayrı gönder",
    splitPartsDesc: "Her bölümü sırayla ayrı mesaj olarak gönderir. Birleştirmek için kapatın.",
    badgeAutoSend: "Otomatik",
    addPart: "+ Bölüm",
    addFromLink: "+ Bağlantı",
    toastSending: "Gönderiliyor\u2026",
    toastSent: "Kısayol gönderildi",
    toastSendFailed: (msg) => (msg ? `Gönderilemedi: ${msg}` : "Gönderilemedi"),
    toastStickersSkipped: "Çıkartmalar eklenemedi",
    toastStickersLimit: "Yalnızca ilk 3 çıkartma eklendi",
    toastStickerOnlyNeedAuto: "Çıkartma göndermek için Hemen gönder'i açın",
    toastNoChannel: "Aktif kanal algılanamadı",
    toastCopied: "Panoya kopyalandı",
    toastEmpty: "Kısayol boş",
    openChannelTitle: "Bir kanal açıp geri dönün.",
    openChannelBody: "QuickMessages'ın mesaj çubuğunuzdaki butonları algılaması için herhangi bir kanalı bir kez açın.",
    previewPlaceholder: "#genel kanalına mesaj gönder",
    holdDragHint: "Sıralamak için simgeyi basılı tutup sürükleyin",
    a11yReorder: "Hızlı Mesajlar düğmesini taşımak için basılı tutup sürükleyin",
    slotLeftmost: "En sol",
    slotBefore: (name) => `${name} öncesinde`,
    slotAfter: (name) => `${name} sonrasında`,
    slotBetween: (a, b) => `${a} ile ${b} arasında`,
    detectedCount: (n, labels) => `${n} düğme algılandı: ${labels}`,
    reset: "Sıfırla",
    spacing: "Aralık",
    pxNative: (v) => `${v} px (varsayılan)`,
    pxNativeTick: (v) => `${v} px \u00B7 varsayılan`,
    btnGift: "Hediye",
    btnThread: "Alt Başlık",
    btnEmoji: "Emoji",
    btnVoice: "Ses",
    btnSend: "Gönder",
    btnFallback: (i) => `Düğme ${i}`,
    editShortcut: "Kısayolu Düzenle",
    importFromLink: "Bağlantıdan içe aktar",
    addManually: "Elle ekle",
    back: "Geri",
    noShortcutsTitle: "Henüz kısayol yok",
    noShortcutsBody: "Oluşturmak için Elle ekle veya bir Discord mesajı almak için Bağlantıdan içe aktar'a dokunun.",
    charsCount: (n) => `${n} krk.`,
    stickersCount: (n) => `${n} çıkartma`,
    pasteLinkHint: "Bir Discord mesaj bağlantısı yapıştırın (https://discord.com/channels/...)",
    fetching: "Alınıyor\u2026",
    shortcutNameLabel: "Kisayol adi",
    shortcutNamePlaceholder: "örn. gn, gm, selam",
    partLabel: (i) => `BÖLÜM ${i}`,
    remove: "Kaldır",
    partPlaceholder: "Metin, emoji, GIF URL\u2026",
    stickerChip: (name) => `Çıkartma: ${name} \u2715`,
    cancel: "İptal",
    save: "Kaydet",
    errInvalidLink: "Geçersiz Discord mesaj bağlantısı",
    errNoRestApi: "Mesaj önbellekte değil ve REST API kullanılamıyor",
    errEmptyMsg: "Mesaj boş veya erişilemiyor",
    errFetchFailed: "Mesaj alınamadı",
  },
  ja: {
    pluginTitle: "クイックメッセージ",
    settingsPositionTitle: "入力バーの位置",
    settingsSpacingTitle: "間隔",
    settingsSendingTitle: "送信",
    autoSendLabel: "すぐに送信",
    autoSendDesc: "入力欄に挿入せず、すぐに送信します。",
    sendStickersLabel: "スタンプを添付",
    sendStickersDesc: "保存したスタンプを添付します（1メッセージにつき最大3個）。",
    sendStickersNeedAuto: "スタンプを添付するには「すぐに送信」を有効にしてください。",
    splitPartsLabel: "パートを個別に送信",
    splitPartsDesc: "各パートを順番に別々のメッセージとして送信します。",
    badgeAutoSend: "即時",
    addPart: "+ パート",
    addFromLink: "+ リンク",
    toastSending: "送信中\u2026",
    toastSent: "ショートカットを送信しました",
    toastSendFailed: (msg) => (msg ? `送信失敗: ${msg}` : "送信失敗"),
    toastStickersSkipped: "スタンプを添付できませんでした",
    toastStickersLimit: "最初の3個のスタンプのみ添付しました",
    toastStickerOnlyNeedAuto: "スタンプのみの送信には「すぐに送信」を有効にしてください",
    toastNoChannel: "チャンネルを取得できませんでした",
    toastCopied: "クリップボードにコピーしました",
    toastEmpty: "ショートカットが空です",
    openChannelTitle: "チャンネルを開いてから戻ってください。",
    openChannelBody: "入力バーのボタンを正確に検出するため、一度任意のチャンネルを開いてください。",
    previewPlaceholder: "#一般 へメッセージ",
    holdDragHint: "アイコンを長押ししてドラッグで並べ替え",
    a11yReorder: "長押しとドラッグでクイックメッセージボタンを並べ替え",
    slotLeftmost: "一番左",
    slotBefore: (name) => `${name}の前`,
    slotAfter: (name) => `${name}の後`,
    slotBetween: (a, b) => `${a}と${b}の間`,
    detectedCount: (n, labels) => `${n}個のボタンを検出: ${labels}`,
    reset: "リセット",
    spacing: "間隔",
    pxNative: (v) => `${v} px（標準）`,
    pxNativeTick: (v) => `${v} px \u00B7 標準`,
    btnGift: "ギフト",
    btnThread: "スレッド",
    btnEmoji: "絵文字",
    btnVoice: "音声",
    btnSend: "送信",
    btnFallback: (i) => `ボタン ${i}`,
    editShortcut: "ショートカットを編集",
    importFromLink: "リンクから読み込む",
    addManually: "手動で追加",
    back: "戻る",
    noShortcutsTitle: "ショートカットがありません",
    noShortcutsBody: "「手動で追加」または「リンクから読み込む」で作成してください。",
    charsCount: (n) => `${n}文字`,
    stickersCount: (n) => `スタンプ ${n}`,
    pasteLinkHint: "Discordメッセージのリンクを貼り付け (https://discord.com/channels/...)",
    fetching: "取得中\u2026",
    shortcutNameLabel: "ショートカット名",
    shortcutNamePlaceholder: "例: おやすみ, おはよう",
    partLabel: (i) => `パート ${i}`,
    remove: "削除",
    partPlaceholder: "テキスト、絵文字、GIF URL\u2026",
    stickerChip: (name) => `スタンプ: ${name} \u2715`,
    cancel: "キャンセル",
    save: "保存",
    errInvalidLink: "無効なDiscordメッセージリンクです",
    errNoRestApi: "キャッシュに無くREST APIも利用できません",
    errEmptyMsg: "メッセージが空かアクセスできません",
    errFetchFailed: "メッセージの取得に失敗しました",
  },
  ko: {
    pluginTitle: "빠른 메시지",
    settingsPositionTitle: "입력창 버튼 위치",
    settingsSpacingTitle: "간격",
    settingsSendingTitle: "전송",
    autoSendLabel: "즉시 전송",
    autoSendDesc: "입력창에 넣지 않고 바로 전송합니다.",
    sendStickersLabel: "스티커 첨부",
    sendStickersDesc: "저장한 스티커를 첨부합니다 (메시지당 최대 3개).",
    sendStickersNeedAuto: "스티커를 첨부하려면 즉시 전송을 켜세요.",
    splitPartsLabel: "항목 따로 전송",
    splitPartsDesc: "각 항목을 순서대로 별도 메시지로 전송합니다.",
    badgeAutoSend: "즉시",
    addPart: "+ 항목",
    addFromLink: "+ 링크",
    toastSending: "전송 중\u2026",
    toastSent: "단축키 전송됨",
    toastSendFailed: (msg) => (msg ? `전송 실패: ${msg}` : "전송 실패"),
    toastStickersSkipped: "스티커를 첨부하지 못했습니다",
    toastStickersLimit: "처음 3개의 스티커만 첨부했습니다",
    toastStickerOnlyNeedAuto: "스티커만 보내려면 즉시 전송을 켜세요",
    toastNoChannel: "현재 채널을 찾을 수 없습니다",
    toastCopied: "클립보드에 복사됨",
    toastEmpty: "단축키가 비어 있습니다",
    openChannelTitle: "채널을 열었다가 다시 돌아와 주세요.",
    openChannelBody: "입력창의 정확한 버튼을 감지하려면 아무 채널이나 한 번 열어 주세요.",
    previewPlaceholder: "#일반에 메시지 보내기",
    holdDragHint: "아이콘을 길게 눌러 드래그해 순서 변경",
    a11yReorder: "길게 누르고 드래그하여 빠른 메시지 버튼 위치 변경",
    slotLeftmost: "맨 왼쪽",
    slotBefore: (name) => `${name} 앞`,
    slotAfter: (name) => `${name} 뒤`,
    slotBetween: (a, b) => `${a}와(과) ${b} 사이`,
    detectedCount: (n, labels) => `버튼 ${n}개 감지됨: ${labels}`,
    reset: "초기화",
    spacing: "간격",
    pxNative: (v) => `${v} px (기본)`,
    pxNativeTick: (v) => `${v} px \u00B7 기본`,
    btnGift: "선물",
    btnThread: "스레드",
    btnEmoji: "이모지",
    btnVoice: "음성",
    btnSend: "보내기",
    btnFallback: (i) => `버튼 ${i}`,
    editShortcut: "단축키 편집",
    importFromLink: "링크에서 가져오기",
    addManually: "직접 추가",
    back: "뒤로",
    noShortcutsTitle: "아직 단축키가 없습니다",
    noShortcutsBody: "직접 추가를 누르거나 링크에서 가져오기로 Discord 메시지를 불러오세요.",
    charsCount: (n) => `${n}자`,
    stickersCount: (n) => `스티커 ${n}`,
    pasteLinkHint: "Discord 메시지 링크를 붙여넣으세요 (https://discord.com/channels/...)",
    fetching: "불러오는 중\u2026",
    shortcutNameLabel: "단축키 이름",
    shortcutNamePlaceholder: "예: 잘자, 굿모닝",
    partLabel: (i) => `항목 ${i}`,
    remove: "삭제",
    partPlaceholder: "텍스트, 이모지, GIF URL\u2026",
    stickerChip: (name) => `스티커: ${name} \u2715`,
    cancel: "취소",
    save: "저장",
    errInvalidLink: "올바르지 않은 Discord 메시지 링크입니다",
    errNoRestApi: "메시지가 캐시되지 않았고 REST API를 사용할 수 없습니다",
    errEmptyMsg: "메시지가 비어 있거나 접근할 수 없습니다",
    errFetchFailed: "메시지를 가져오지 못했습니다",
  },
  zh: {
    pluginTitle: "快捷消息",
    settingsPositionTitle: "输入框位置",
    settingsSpacingTitle: "间距",
    settingsSendingTitle: "发送",
    autoSendLabel: "立即发送",
    autoSendDesc: "直接发送快捷消息，而不是插入输入框。",
    sendStickersLabel: "附加贴纸",
    sendStickersDesc: "附带已保存的贴纸（每条消息最多 3 个）。",
    sendStickersNeedAuto: "请先开启“立即发送”以附加贴纸。",
    splitPartsLabel: "分段发送",
    splitPartsDesc: "按顺序将每部分作为单独消息发送，关闭则尽量合并。",
    badgeAutoSend: "直发",
    addPart: "+ 添加部分",
    addFromLink: "+ 导入链接",
    toastSending: "发送中\u2026",
    toastSent: "已发送快捷消息",
    toastSendFailed: (msg) => (msg ? `发送失败：${msg}` : "发送失败"),
    toastStickersSkipped: "无法添加贴纸",
    toastStickersLimit: "仅添加了前 3 个贴纸",
    toastStickerOnlyNeedAuto: "请先开启“立即发送”以发送纯贴纸消息",
    toastNoChannel: "无法识别当前频道",
    toastCopied: "已复制到剪贴板",
    toastEmpty: "快捷消息为空",
    openChannelTitle: "请先打开一个频道再返回。",
    openChannelBody: "请先打开任意频道一次，以便 QuickMessages 准确检测输入框中的按钮。",
    previewPlaceholder: "发消息给 #常规",
    holdDragHint: "长按并拖动图标以调整顺序",
    a11yReorder: "长按并拖动以调整快捷消息按钮的位置",
    slotLeftmost: "最左侧",
    slotBefore: (name) => `在${name}之前`,
    slotAfter: (name) => `在${name}之后`,
    slotBetween: (a, b) => `在${a}和${b}之间`,
    detectedCount: (n, labels) => `已检测到 ${n} 个按钮：${labels}`,
    reset: "重置",
    spacing: "间距",
    pxNative: (v) => `${v} px（默认）`,
    pxNativeTick: (v) => `${v} px \u00B7 默认`,
    btnGift: "礼物",
    btnThread: "子区",
    btnEmoji: "表情",
    btnVoice: "语音",
    btnSend: "发送",
    btnFallback: (i) => `按钮 ${i}`,
    editShortcut: "编辑快捷消息",
    importFromLink: "从链接导入",
    addManually: "手动添加",
    back: "返回",
    noShortcutsTitle: "暂无快捷消息",
    noShortcutsBody: "点击手动添加来创建，或点击从链接导入以导入 Discord 消息。",
    charsCount: (n) => `${n} 字符`,
    stickersCount: (n) => `${n} 个贴纸`,
    pasteLinkHint: "粘贴 Discord 消息链接 (https://discord.com/channels/...)",
    fetching: "获取中\u2026",
    shortcutNameLabel: "快捷名称",
    shortcutNamePlaceholder: "例如 gn、gm、早安",
    partLabel: (i) => `第 ${i} 部分`,
    remove: "移除",
    partPlaceholder: "文字、表情、GIF 链接\u2026",
    stickerChip: (name) => `贴纸: ${name} \u2715`,
    cancel: "取消",
    save: "保存",
    errInvalidLink: "无效的 Discord 消息链接",
    errNoRestApi: "消息未缓存且 REST API 不可用",
    errEmptyMsg: "消息为空或无法访问",
    errFetchFailed: "获取消息失败",
  },
};

// Holds stickers in the input bar as attachments, and turns them back into stickers on send.
// File names start with "qm-" so GIF & Sticker Draft leaves them alone.
const StickerDraft = (() => {
const safe = (fn) => { try { return fn(); } catch { return null; } };
const flux = (name) => safe(() => valenced.discord.flux.Stores[name]);
const STICKER_FILE = /^qm-sticker-(\d+)\.(png|gif)$/;
const stickerFormat = (id) => safe(() => flux("StickersStore").getStickerById(id).format_type);
const lottieCache = new Map();

const ownValue = (o, key) => safe(() => Object.getOwnPropertyDescriptor(o, key)?.value);
const compName = (type) => {
  if (!type || typeof type === "string") return type || "";
  for (const target of [type, ownValue(type, "type"), ownValue(type, "render")]) {
    const name = target && (ownValue(target, "displayName") || ownValue(target, "name"));
    if (name) return name;
  }
  return "";
};

function moduleExports(id) {
  const metro = valenced.modules.metro;
  return safe(() => (metro.isModuleInitialized(id) ? metro.getInitializedModuleExports(id) : null));
}

// a native view can only be registered once, so reuse whatever already registered it
function lottieView() {
  const cached = globalThis.__lottieHostComp;
  if (cached) return cached;
  const comp = safe(() => valenced.react.ReactNative.requireNativeComponent("LottieAnimationView"));
  if (comp) return (globalThis.__lottieHostComp = comp);
  return moduleExports(8441)?.default || safe(() => globalThis.__r(8441).default);
}

function loadLottie(id, sticker) {
  if (!lottieCache.has(id)) {
    lottieCache.set(id, (async () => {
      const urls = [`https://discord.com/stickers/${id}.json`, `https://cdn.discordapp.com/stickers/${id}.json`];
      const own = safe(() => moduleExports(6503).getStickerAssetUrl(sticker));
      if (typeof own === "string" && own.includes(".json")) urls.unshift(own);
      for (const url of urls) {
        const res = await fetch(url).catch(() => null);
        const text = res?.ok ? await res.text() : "";
        if (!text.trim().startsWith("{")) continue;
        const meta = safe(() => JSON.parse(text)) || {};
        const fr = Number(meta.fr) || 60;
        const frames = (Number(meta.op) || 0) - (Number(meta.ip) || 0);
        return { text, fr, duration: frames > 0 ? (frames / fr) * 1000 : 2000 };
      }
      lottieCache.delete(id);
      return null;
    })());
  }
  return lottieCache.get(id);
}

// replaces the thumbnail of a held Lottie sticker with its animation
function createPreview(createElement) {
  const React = valenced.react.React;
  const { View } = valenced.react.ReactNative;
  const Lottie = lottieView();

  class Boundary extends React.Component {
    constructor(props) { super(props); this.state = { failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch() {}
    render() { return this.state.failed ? this.props.fallback : this.props.children; }
  }

  return function Preview({ stickerId, type, props }) {
    const [data, setData] = React.useState(null);
    const [progress, setProgress] = React.useState(0);

    React.useEffect(() => {
      let alive = true;
      setData(null);
      const sticker = safe(() => flux("StickersStore").getStickerById(stickerId));
      loadLottie(stickerId, sticker).then((loaded) => { if (alive) setData(loaded); }, () => lottieCache.delete(stickerId));
      return () => { alive = false; };
    }, [stickerId]);

    React.useEffect(() => {
      if (!data) return;
      const duration = Math.max(200, data.duration);
      const step = Math.max(16, Math.round(1000 / Math.min(60, Math.max(15, data.fr))));
      const start = Date.now();
      let last = 0;
      let frame = null;
      const tick = () => {
        const now = Date.now();
        if (now - last >= step) {
          last = now;
          setProgress(((now - start) % duration) / duration);
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }, [data]);

    const fallback = createElement(type, props);
    if (!Lottie || !data) return fallback;
    const width = props.width || 60;
    const height = props.height || 60;
    const box = { width, height, borderRadius: props.borderRadius ?? 12, overflow: "hidden", backgroundColor: "#2B2D31" };
    return createElement(Boundary, { key: stickerId, fallback },
      createElement(View, { style: [props.style, box] },
        createElement(Lottie, {
          style: { width, height },
          sourceJson: data.text,
          progress,
          autoPlay: false,
          loop: false,
          resizeMode: "contain",
          cacheComposition: true,
          enableSafeModeAndroid: true,
        })));
  };
}

function define(obj, key, value) {
  Object.defineProperty(obj, key, { configurable: true, writable: true, value });
}

// jsx, jsxs and createElement: swaps Lottie thumbnails
function patchRender() {
  const React = valenced.react.React;
  const createElement = React.createElement;
  let Preview = null;
  const undo = [];

  const hook = (obj, key) => {
    const orig = obj?.[key];
    if (typeof orig !== "function") return;
    const wrapped = function (...args) {
      try {
        const [type, props] = args;
        if (props && typeof props.fileName === "string") {
          const id = props.fileName.match(STICKER_FILE)?.[1];
          if (id && compName(type) === "ImageThumbnail" && stickerFormat(id) === 3) {
            Preview = Preview || createPreview(createElement);
            args[0] = Preview;
            args[1] = { stickerId: id, type, props };
          }
        }
      } catch {}
      return orig.apply(this, args);
    };
    safe(() => {
      define(obj, key, wrapped);
      undo.push(() => { if (obj[key] === wrapped) define(obj, key, orig); });
    });
  };

  for (const runtime of new Set([valenced.react.jsxRuntime, valenced.react.ReactJSXRuntime])) {
    hook(runtime, "jsx");
    hook(runtime, "jsxs");
  }
  hook(React, "createElement");
  return undo;
}

function addStickerAttachment(channelId, id) {
  const format = stickerFormat(id);
  const ext = format === 4 ? "gif" : "png";
  // Lottie has no image: this placeholder is replaced by the animation
  const uri = format === 3
    ? "https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.3/assets/72x72/1f3f7.png"
    : `https://cdn.discordapp.com/stickers/${id}.${ext}`;
  // the sticker picker saves the draft right after sending, so add the file afterwards
  setTimeout(() => safe(() => flux("UserStore")._dispatcher.dispatch({
    type: "UPLOAD_ATTACHMENT_ADD_FILES",
    channelId,
    draftType: 0,
    files: [{
      id: `qm-sticker-${id}-${Date.now()}`, origin: 0, platform: 0,
      uri, originalUri: uri, mimeType: `image/${ext}`, width: 160, height: 160,
      filename: `qm-sticker-${id}.${ext}`, playableDuration: 0, createdUsingInAppCamera: false,
    }],
  })), 300);
}

const patched = new Set();

// tells GIF & Sticker Draft not to intercept what we are sending
function pass(fn, self, args) {
  const before = globalThis.__zenoStickerPass;
  globalThis.__zenoStickerPass = true;
  try { return fn.apply(self, args); } finally { globalThis.__zenoStickerPass = before; }
}

function patchModule(actions, unpatch) {
  const sendMessageNow = actions.sendMessage;
  const sendMessage = (...args) => {
    const [channelId, message, wait, options] = args;
    const uploads = options?.attachmentsToUpload || [];
    const held = uploads.filter((u) => STICKER_FILE.test(u.filename));
    if (!held.length) return sendMessageNow.apply(actions, args);
    const stickerIds = [...(options.stickerIds || []), ...held.map((u) => u.filename.match(STICKER_FILE)[1])].slice(0, 3);
    const rest = uploads.filter((u) => !held.includes(u));
    if (rest.length) {
      return pass(sendMessageNow, actions, [channelId, message, wait, { ...options, stickerIds, attachmentsToUpload: rest }]);
    }
    const { attachmentsToUpload, onAttachmentUploadError, ...next } = options;
    return pass(actions.sendStickers, actions, [channelId, stickerIds, message, next]);
  };
  define(actions, "sendMessage", sendMessage);
  patched.add(actions);
  unpatch.push(() => { if (actions.sendMessage === sendMessage) define(actions, "sendMessage", sendMessageNow); });
}

function patchSends(unpatch) {
  safe(() => {
    const f = valenced.modules.finders;
    for (const pair of f.lookupModules(f.filters.withProps("sendStickers"))) {
      safe(() => {
        const mod = typeof pair[0]?.sendStickers === "function" ? pair[0] : pair[0]?.default;
        if (mod?.sendStickers && mod?.sendMessage && !patched.has(mod)) patchModule(mod, unpatch);
      });
    }
  });
}

function start() {
  const unpatch = [...patchRender()];
  patchSends(unpatch);
  let tries = 0;
  // the send module may not be loaded yet when Discord starts
  const retry = setInterval(() => {
    patchSends(unpatch);
    if (++tries >= 30) clearInterval(retry);
  }, 2000);
  return () => {
    clearInterval(retry);
    patched.clear();
    unpatch.forEach((fn) => safe(fn));
    lottieCache.clear();
  };
}

return { start, add: addStickerAttachment, ready: () => patched.size > 0, loadLottie, lottieView };
})();

const getDict = () => I18N[getLang()] || I18N.en;
const pick = (k) => (getDict()[k] !== undefined ? getDict()[k] : I18N.en[k]);

const t = {
  botPick: () => pick("botPick"),
  botRecord: () => pick("botRecord"),
  botNone: () => pick("botNone"),
  botRequired: () => pick("botRequired"),
  botAdd: () => pick("botAdd"),
  botOptional: () => pick("botOptional"),
  addBot: () => pick("addBot"),
  botRecording: () => pick("botRecording"),
  botAdded: () => pick("botAdded"),
  botLabel: () => pick("botLabel"),
  botSkipped: () => pick("botSkipped"),
  commandLabel: () => pick("commandLabel"),
  commandPlaceholder: () => pick("commandPlaceholder"),
  commandHint: () => pick("commandHint"),
  commandUsed: () => pick("commandUsed"),
  search: () => pick("search"),
  deleteShortcut: () => pick("deleteShortcut"),
  deleteConfirm: () => pick("deleteConfirm"),
  pluginTitle: () => pick("pluginTitle"),
  settingsPositionTitle: () => pick("settingsPositionTitle"),
  settingsSpacingTitle: () => pick("settingsSpacingTitle"),
  settingsSendingTitle: () => pick("settingsSendingTitle"),
  autoSendLabel: () => pick("autoSendLabel"),
  autoSendDesc: () => pick("autoSendDesc"),
  confirmAutoSendLabel: () => pick("confirmAutoSendLabel"),
  confirmAutoSendDesc: () => pick("confirmAutoSendDesc"),
  confirmAutoSendNeedAuto: () => pick("confirmAutoSendNeedAuto"),
  confirmSendTitle: () => pick("confirmSendTitle"),
  confirmSendDesc: (n) => pick("confirmSendDesc")(n),
  confirmToChannel: (ch) => pick("confirmToChannel")(ch),
  confirmMsgCount: (n) => pick("confirmMsgCount")(n),
  confirmSendBtn: () => pick("confirmSendBtn"),
  confirmPartLabel: (i, total) => pick("confirmPartLabel")(i, total),
  confirmStickerLabel: (name) => pick("confirmStickerLabel")(name),
  sendStickersLabel: () => pick("sendStickersLabel"),
  sendStickersDesc: () => pick("sendStickersDesc"),
  sendStickersNeedAuto: () => pick("sendStickersNeedAuto"),
  splitPartsLabel: () => pick("splitPartsLabel"),
  splitPartsDesc: () => pick("splitPartsDesc"),
  badgeAutoSend: () => pick("badgeAutoSend"),
  addPart: () => pick("addPart"),
  addFromLink: () => pick("addFromLink"),
  toastSending: () => pick("toastSending"),
  toastSent: () => pick("toastSent"),
  toastSendFailed: (msg) => pick("toastSendFailed")(msg),
  toastStickersSkipped: () => pick("toastStickersSkipped"),
  toastStickersLimit: () => pick("toastStickersLimit"),
  toastStickerOnlyNeedAuto: () => pick("toastStickerOnlyNeedAuto"),
  toastNoChannel: () => pick("toastNoChannel"),
  toastCopied: () => pick("toastCopied"),
  toastEmpty: () => pick("toastEmpty"),
  openChannelTitle: () => pick("openChannelTitle"),
  openChannelBody: () => pick("openChannelBody"),
  previewPlaceholder: () => pick("previewPlaceholder"),
  holdDragHint: () => pick("holdDragHint"),
  a11yReorder: () => pick("a11yReorder"),
  slotLeftmost: () => pick("slotLeftmost"),
  slotBefore: (name) => pick("slotBefore")(name),
  slotAfter: (name) => pick("slotAfter")(name),
  slotBetween: (a, b) => pick("slotBetween")(a, b),
  detectedCount: (n, labels) => pick("detectedCount")(n, labels),
  reset: () => pick("reset"),
  spacing: () => pick("spacing"),
  pxNative: (v) => pick("pxNative")(v),
  pxNativeTick: (v) => pick("pxNativeTick")(v),
  btnGift: () => pick("btnGift"),
  btnThread: () => pick("btnThread"),
  btnEmoji: () => pick("btnEmoji"),
  btnVoice: () => pick("btnVoice"),
  btnSend: () => pick("btnSend"),
  btnFallback: (i) => pick("btnFallback")(i),
  editShortcut: () => pick("editShortcut"),
  importFromLink: () => pick("importFromLink"),
  addManually: () => pick("addManually"),
  back: () => pick("back"),
  noShortcutsTitle: () => pick("noShortcutsTitle"),
  noShortcutsBody: () => pick("noShortcutsBody"),
  charsCount: (n) => pick("charsCount")(n),
  stickersCount: (n) => pick("stickersCount")(n),
  pasteLinkHint: () => pick("pasteLinkHint"),
  fetching: () => pick("fetching"),
  shortcutNameLabel: () => pick("shortcutNameLabel"),
  shortcutNamePlaceholder: () => pick("shortcutNamePlaceholder"),
  partLabel: (i) => pick("partLabel")(i),
  remove: () => pick("remove"),
  partPlaceholder: () => pick("partPlaceholder"),
  stickerChip: (name) => pick("stickerChip")(name),
  cancel: () => pick("cancel"),
  save: () => pick("save"),
  errInvalidLink: () => pick("errInvalidLink"),
  errNoRestApi: () => pick("errNoRestApi"),
  errEmptyMsg: () => pick("errEmptyMsg"),
  errFetchFailed: () => pick("errFetchFailed"),
};

let alive = false;
let un = [];
let storageApi = null;
let placeCfg = Object.assign({}, DEFAULT_CFG);
let shortcuts = [];

let rightBarMeta = [];
let hasSendSlot = false;
let sendSlotCanVoice = true;
let giftSlotKind = "gift";
let capturedIcons = { gift: null, voice: null, send: null, emoji: null };
let rebuildQueued = false;
let lastDetectedSig = "";
const uiListeners = new Set();

const chatInputRefs = new Set();
let lastSendBtnRef = null;
let lastCounterRef = null;
let lastChannelId = null;
let sendingNow = false;

const dbg = {
  inputHookHits: 0,
  sendHookHits: 0,
  mountCount: 0,
  pressCount: 0,
  openCount: 0,
  chatInputRefs: 0,
  lastFill: null,
  lastSend: null,
  lastError: null,
  lastInputTarget: null,
  detectedCount: 0,
};

const logs = [];
const log = (level, ...args) => {
  const line = `[${new Date().toISOString().slice(11, 23)}] [${level}] ${args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    .join(" ")}`;
  logs.push(line);
  if (logs.length > 500) logs.shift();
  console.log("[QM]", line);
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safe = (fn, d) => {
  try { return fn(); }
  catch (e) { dbg.lastError = String(e).slice(0, 160); return d; }
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const uid = () => "qm_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1e5).toString(36);
const emitUi = () => { uiListeners.forEach((fn) => safe(fn)); };

const chunkArr = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const uniqueStrings = (arr) => {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const s = String(arr[i] || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
};

const normalizeAnchor = (a) => {
  if (typeof a !== "string") return "__start__";
  if (a === "chat-transition") return "chat-gift";
  return a;
};

const normalizeCfg = (raw) => {
  const r = raw && typeof raw === "object" ? raw : {};
  let spacing = NATIVE_GAP;
  if (typeof r.spacing === "number" && Number.isFinite(r.spacing)) {
    spacing = clamp(Math.round(r.spacing), MIN_SPACING, MAX_SPACING);
  }
  return {
    anchor: normalizeAnchor(r.anchor),
    side: r.side === "after" ? "after" : "before",
    index: (typeof r.index === "number" && Number.isFinite(r.index)) ? Math.max(0, Math.round(r.index)) : 0,
    spacing,
    autoSend: r.autoSend !== false,
    confirmAutoSend: r.confirmAutoSend !== false,
    sendStickers: r.sendStickers !== false,
    splitParts: r.splitParts !== false,
  };
};

const persistShortcuts = (next) => {
  shortcuts = Array.isArray(next) ? next : [];
  const payload = Object.assign({}, placeCfg, { shortcuts });
  safe(() => storageApi?.set?.(payload));
  emitUi();
};

const nameOf = (t) => {
  if (!t) return null;
  if (typeof t === "string") return t;
  return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null;
};

const getColor = (names, fb) => safe(() => {
  const T = valenced.discord.common.tokens.Tokens.default;
  const th = valenced.discord.flux.Stores.ThemeStore.theme;
  for (let i = 0; i < names.length; i++) {
    if (T.colors[names[i]]) return T.internal.resolveSemanticColor(th, T.colors[names[i]]);
  }
  return fb;
}, fb);

let toastSeq = 0;
let lastToastKey = null;

const showToast = (text, variant = "default", duration = 2200, { replace = false } = {}) => {
  safe(() => {
    const ToastActionCreators = valenced.discord?.actions?.ToastActionCreators;
    if (!ToastActionCreators?.open) return;
    const icon = valenced.utils?.discord?.lookupGeneratedIconComponent?.("ChatIcon");
    if (replace && lastToastKey) {
      try { ToastActionCreators.close?.(lastToastKey); } catch (_) {}
    }
    const key = replace ? `quick-messages-toast-${++toastSeq}` : "quick-messages-toast";
    lastToastKey = key;
    ToastActionCreators.open(key, {
      text,
      icon,
      variant,
      duration,
    });
  });
};

const buildDetectedButtons = () => {
  const list = [];
  for (let i = 0; i < rightBarMeta.length; i++) {
    const m = rightBarMeta[i];
    if (m.kind === "transition") {
      list.push({
        id: m.id,
        label: giftSlotKind === "thread" ? "Thread" : "Gift",
        kind: giftSlotKind === "thread" ? "thread" : "gift",
        iconCap: giftSlotKind === "gift" ? capturedIcons.gift : null,
      });
    } else if (m.kind === "emoji") {
      list.push({
        id: m.id,
        label: "Emoji",
        kind: "emoji",
        exprComp: capturedIcons.emoji?.comp || m.exprComp || null,
      });
    } else {
      list.push({
        id: m.id,
        label: m.label,
        kind: m.kind || "other",
        iconCap: null,
      });
    }
  }
  if (hasSendSlot) {
    const useSend = !sendSlotCanVoice && !!capturedIcons.send;
    list.push({
      id: "chat-voice",
      label: useSend ? "Send" : "Voice",
      kind: useSend ? "send" : "voice",
      iconCap: useSend ? capturedIcons.send : capturedIcons.voice,
      isSendSlot: true,
    });
  }
  return list;
};

const getButtonLabel = (b, idx) => {
  if (b?.kind === "gift") return t.btnGift();
  if (b?.kind === "thread") return t.btnThread();
  if (b?.kind === "emoji") return t.btnEmoji();
  if (b?.kind === "voice") return t.btnVoice();
  if (b?.kind === "send") return t.btnSend();
  return b?.label || t.btnFallback(idx + 1);
};

const computeSig = (list) =>
  list
    .map((b) => `${b.id}:${b.label}:${b.kind}:${!!b.iconCap?.comp}:${!!b.exprComp}`)
    .join("|");

const scheduleDetectedRebuild = () => {
  if (rebuildQueued) return;
  rebuildQueued = true;
  setTimeout(() => {
    rebuildQueued = false;
    if (!alive) return;
    const list = buildDetectedButtons();
    dbg.detectedCount = list.length;
    const sig = computeSig(list);
    if (sig !== lastDetectedSig) {
      lastDetectedSig = sig;
      emitUi();
    }
  }, 0);
};

const getInsertIndex = (ids, cfg) => {
  const n = ids.length;
  if (n === 0) return 0;
  const anchor = normalizeAnchor(cfg?.anchor);
  const side = cfg?.side === "after" ? "after" : "before";
  if (anchor === "__start__") return 0;
  if (anchor === "__end__") return n;
  const idx = ids.indexOf(anchor);
  if (idx >= 0) return clamp(idx + (side === "after" ? 1 : 0), 0, n);
  if (typeof cfg?.index === "number" && Number.isFinite(cfg.index)) {
    return clamp(Math.round(cfg.index), 0, n);
  }
  return 0;
};

const shouldRenderAfterSend = () => {
  if (!hasSendSlot) return false;
  const ids = buildDetectedButtons().map((b) => b.id);
  if (!ids.length) return false;
  const pos = getInsertIndex(ids, placeCfg);
  return pos >= ids.length;
};

const slotToConfig = (ids, k) => {
  const n = ids.length;
  if (k <= 0) return { anchor: "__start__", side: "before", index: 0 };
  if (k >= n) return { anchor: "__end__", side: "after", index: n };
  return { anchor: ids[k - 1], side: "after", index: k };
};

const describeSlot = (list, k) => {
  if (!list.length) return t.slotLeftmost();
  if (k <= 0) return t.slotBefore(getButtonLabel(list[0], 0));
  if (k >= list.length) return t.slotAfter(getButtonLabel(list[list.length - 1], list.length - 1));
  return t.slotBetween(getButtonLabel(list[k - 1], k - 1), getButtonLabel(list[k], k));
};

const computeLayout = (n, k, spacing) => {
  const xs = new Array(n + 1);
  xs[n] = -BTN_SIZE;
  for (let i = n - 1; i >= 0; i--) {
    const g = (i === k || i + 1 === k) ? spacing : NATIVE_GAP;
    xs[i] = xs[i + 1] - g - BTN_SIZE;
  }
  return xs;
};

const arrIdx = (bi, k) => (bi < k ? bi : bi + 1);

const buildSendPayloads = (combo, cfg) => {
  const all = Array.isArray(combo?.parts) ? combo.parts : [];
  if (all.some((p) => p?.command)) {
    const out = [];
    let group = [];
    const flush = () => {
      if (group.length) out.push(...buildSendPayloads({ parts: group }, cfg));
      group = [];
    };
    for (const p of all) {
      if (p?.command) { flush(); out.push({ command: p.command, label: p.label }); }
      else group.push(p);
    }
    flush();
    return out;
  }
  const parts = all;
  const payloads = [];
  const includeStickers = cfg.sendStickers !== false;

  const pushSplitByStickers = (text, stickerIds) => {
    if (!text && !stickerIds.length) return;
    if (stickerIds.length <= MAX_STICKERS_PER_MSG) {
      payloads.push({ content: text, sticker_ids: stickerIds });
      return;
    }
    const chunks = chunkArr(stickerIds, MAX_STICKERS_PER_MSG);
    payloads.push({ content: text, sticker_ids: chunks[0] });
    for (let i = 1; i < chunks.length; i++) {
      payloads.push({ content: "", sticker_ids: chunks[i] });
    }
  };

  if (cfg.splitParts !== false) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const text = (p?.content || "").trim();
      const ids = includeStickers
        ? uniqueStrings((Array.isArray(p?.stickers) ? p.stickers : []).map((s) => s?.id))
        : [];
      pushSplitByStickers(text, ids);
    }
  } else {
    const textParts = [];
    const rawStickerIds = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const txt = (p?.content || "").trim();
      if (txt) textParts.push(txt);
      if (includeStickers && Array.isArray(p?.stickers)) {
        for (let j = 0; j < p.stickers.length; j++) {
          if (p.stickers[j]?.id != null) rawStickerIds.push(p.stickers[j].id);
        }
      }
    }
    pushSplitByStickers(textParts.join("\n"), uniqueStrings(rawStickerIds));
  }
  return payloads;
};

const getSafeComponent = () => {
  const React = valenced.react.React;
  class Safe extends React.Component {
    constructor(p) { super(p); this.state = { bad: false }; }
    static getDerivedStateFromError() { return { bad: true }; }
    render() { return this.state.bad ? (this.props.fallback ?? null) : this.props.children; }
  }
  return Safe;
};

let SharedSafe = null;
const SafeBox = (props) => {
  if (!SharedSafe) SharedSafe = getSafeComponent();
  return valenced.react.React.createElement(SharedSafe, props);
};

let SVG = null;
const resolveSvg = (m) => {
  if (SVG?.Svg) return;
  const cand = m?.Svg ? m : m?.default;
  if (cand?.Svg && cand?.Path) SVG = cand;
};
const getSvg = () => {
  if (SVG?.Svg) return SVG;
  safe(() => {
    const f = valenced.modules.finders;
    for (const pair of f.lookupModules(f.filters.withProps("Svg", "Path"))) {
      resolveSvg(pair[0]);
      if (SVG?.Svg) break;
    }
  });
  return SVG;
};

function EditIcon({ color }) {
  const h = valenced.react.React.createElement;
  const { View } = valenced.react.ReactNative;
  // l'icône crayon de Discord (le module Svg n'est pas toujours trouvé)
  const Pencil = safe(() => valenced.utils.discord.lookupGeneratedIconComponent("PencilIcon"), null);
  if (Pencil) return h(Pencil, { size: "sm", color });
  // secours : crayon dessiné avec des vues
  return h(View, { style: { width: 20, height: 20, alignItems: "center", justifyContent: "center", transform: [{ rotate: "45deg" }] } },
    h(View, { style: { width: 6, height: 3, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: color, marginBottom: 1 } }),
    h(View, { style: { width: 6, height: 10, backgroundColor: color } }),
    h(View, { style: { width: 0, height: 0, borderLeftWidth: 3, borderRightWidth: 3, borderTopWidth: 5, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: color } }));
}

function saveIconCap(slot, comp, props) {
  if (!comp || typeof comp === "string") return;
  const RN = valenced.react.ReactNative;
  const cleanProps = {};
  if (props && typeof props === "object") {
    for (const k of ["size", "color", "width", "height"]) {
      if (props[k] !== undefined) cleanProps[k] = props[k];
    }
    if (props.style != null) {
      const flat = safe(() => RN.StyleSheet?.flatten?.(props.style), null);
      if (flat && typeof flat === "object") {
        const st = {};
        for (const sk of ["width", "height", "tintColor", "opacity"]) {
          if (flat[sk] !== undefined) st[sk] = flat[sk];
        }
        if (Object.keys(st).length) cleanProps.style = st;
      }
    }
  }
  const prev = capturedIcons[slot];
  const changed =
    !prev ||
    prev.comp !== comp ||
    prev.props?.color !== cleanProps.color ||
    prev.props?.size !== cleanProps.size;
  capturedIcons[slot] = { comp, props: cleanProps };
  if (changed) scheduleDetectedRebuild();
}

// Aperçu fidèle du message : GIF, émojis et autocollants animés
const URL_RE = /(<?https?:\/\/[^\s<>]+>?)/g;
const MEDIA_RE = /\.(gif|png|jpe?g|webp)(\?[^\s]*)?$/i;
const GIF_PAGE_RE = /(tenor\.com\/view|giphy\.com\/gifs|klipy\.com\/gifs?)\//i;
const mediaCache = new Map();

const animatedUrl = (u) =>
  String(u || "").replace(/(media\d*\.tenor\.com\/[^/]+)AAAA[A-Za-z]\/([^/?]+)\.\w+/, "$1AAAAC/$2.gif");

const bestMedia = (list) => {
  const urls = list.filter(Boolean).map((u) => animatedUrl(String(u).replace(/&amp;/g, "&")));
  return urls.find((u) => /\.gif(\?|$)/i.test(u)) ||
    urls.find((u) => /\.webp(\?|$)/i.test(u)) ||
    urls.find((u) => MEDIA_RE.test(u)) || null;
};

const resolveMedia = (url, restApi) => {
  if (MEDIA_RE.test(url)) return Promise.resolve(url);
  if (mediaCache.has(url)) return mediaCache.get(url);
  const task = (async () => {
    const found = [];
    try {
      const res = await restApi?.post?.({ url: "/unfurler/embed-urls", body: { urls: [url] }, rejectWithError: true });
      for (const e of res?.body?.embeds || []) {
        for (const m of [e.video, e.image, e.thumbnail]) found.push(m?.url, m?.proxy_url || m?.proxyURL);
      }
    } catch (_) {}
    let media = bestMedia(found);
    if (!media || !/\.(gif|webp)(\?|$)/i.test(media)) {
      try {
        const html = await (await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" } })).text();
        const metas = (html.match(/<meta[^>]+>/gi) || [])
          .filter((m) => /(og:image|og:video|twitter:image)/i.test(m))
          .map((m) => /content=["']([^"']+)["']/i.exec(m)?.[1]);
        media = bestMedia(metas.concat(found)) || media;
      } catch (_) {}
    }
    if (!media) mediaCache.delete(url);
    return media;
  })();
  mediaCache.set(url, task);
  return task;
};

// images animées à la taille d'un embed Discord
function PreviewMedia({ url, restApi, onReady }) {
  const React = valenced.react.React;
  const { Image, View } = valenced.react.ReactNative;
  const h = React.createElement;
  const [src, setSrc] = React.useState(null);
  const [ratio, setRatio] = React.useState(1.4);

  React.useEffect(() => {
    let live = true;
    resolveMedia(url, restApi).then((m) => {
      if (!live || !m) return;
      setSrc(m);
      onReady?.(url);
      Image.getSize?.(m, (w, hh) => { if (live && w && hh) setRatio(w / hh); }, () => {});
    });
    return () => { live = false; };
  }, [url]);

  if (!src) return null;
  return h(View, { style: { width: "100%", maxWidth: 280, aspectRatio: Math.max(0.6, ratio), borderRadius: 12, overflow: "hidden" } },
    h(Image, { source: { uri: src }, resizeMode: "cover", style: { width: "100%", height: "100%" } }));
}

function PreviewMessage({ content, restApi, textStyle, linkColor }) {
  const React = valenced.react.React;
  const { Text, Image } = valenced.react.ReactNative;
  const h = React.createElement;
  const [ready, setReady] = React.useState({});
  const links = (content.match(URL_RE) || []).filter((u) => u[0] !== "<");
  const media = uniqueStrings(links.filter((u) => MEDIA_RE.test(u) || GIF_PAGE_RE.test(u))).slice(0, 5);
  // Discord masque le lien quand le message ne contient que le GIF
  const onlyMedia = media.length === 1 && content.trim() === media[0] && ready[media[0]];

  const nodes = content.split(/(<a?:\w+:\d+>|<?https?:\/\/[^\s<>]+>?)/g).filter(Boolean).map((chunk, i) => {
    const emoji = /^<(a?):\w+:(\d+)>$/.exec(chunk);
    if (emoji) {
      return h(Image, { key: i, source: { uri: `https://cdn.discordapp.com/emojis/${emoji[2]}.${emoji[1] ? "gif" : "png"}?size=48` }, style: { width: 20, height: 20 } });
    }
    if (/^<?https?:/.test(chunk)) return h(Text, { key: i, style: { color: linkColor } }, chunk.replace(/^<|>$/g, ""));
    return chunk;
  });

  return h(React.Fragment, null,
    content && !onlyMedia ? h(Text, { style: textStyle }, ...nodes) : null,
    media.map((u) => h(PreviewMedia, { key: u, url: u, restApi, onReady: (k) => setReady((r) => Object.assign({}, r, { [k]: true })) })));
}

function PreviewSticker({ id }) {
  const React = valenced.react.React;
  const { Image, View } = valenced.react.ReactNative;
  const h = React.createElement;
  const sticker = safe(() => valenced.discord.flux.Stores.StickersStore.getStickerById(id), null);
  const format = sticker?.format_type;
  const [lottie, setLottie] = React.useState(null);
  const size = { width: 120, height: 120 };

  // format inconnu (autocollant pas en cache) : on tente aussi le JSON Lottie
  React.useEffect(() => {
    let live = true;
    setLottie(null);
    if (format === 3 || format == null) {
      StickerDraft.loadLottie(id, sticker).then((d) => { if (live) setLottie(d); }).catch(() => {});
    }
    return () => { live = false; };
  }, [id, format]);

  // comme Draft GIF & Stickers : on avance progress image par image
  const [progress, setProgress] = React.useState(0);
  React.useEffect(() => {
    if (!lottie) return;
    const duration = Math.max(200, lottie.duration);
    const step = Math.max(16, Math.round(1000 / Math.min(60, Math.max(15, lottie.fr))));
    const start = Date.now();
    let last = 0;
    let frame = null;
    const tick = () => {
      const now = Date.now();
      if (now - last >= step) {
        last = now;
        setProgress(((now - start) % duration) / duration);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [lottie]);

  const Lottie = lottie ? StickerDraft.lottieView() : null;
  let visual;
  if (Lottie) {
    visual = h(Lottie, { style: size, sourceJson: lottie.text, progress, autoPlay: false, loop: false, resizeMode: "contain", cacheComposition: true, enableSafeModeAndroid: true });
  } else if (format === 3) {
    visual = h(View, { style: size });
  } else {
    const uri = format === 4
      ? `https://media.discordapp.net/stickers/${id}.gif`
      : `https://media.discordapp.net/stickers/${id}.png?passthrough=true`;
    visual = h(Image, { source: { uri }, resizeMode: "contain", style: size });
  }
  return h(View, { style: { alignSelf: "flex-start" } }, visual);
}

// nom de commande Discord : minuscules, sans espace ni « / », 32 caractères max
const cleanCommand = (v) => String(v || "").toLowerCase().replace(/^\/+/, "").replace(/\s+/g, "-").replace(/[\/<>@#:`*~|\\]/g, "").slice(0, 32);

function startPlugin() {
  const v = valenced, f = v.modules.finders, React = v.react.React, RN = v.react.ReactNative, R = v.react.ReactJSXRuntime;
  const Fragment = React.Fragment;
  const Stores = v.discord.flux.Stores, h = React.createElement;

  const CFG = { target: "ChatInputRightActions", sendTarget: "ChatInputSendButton", size: BTN_SIZE };
  SharedSafe = getSafeComponent();

  getSvg();
  const unSvg = safe(() => f.getModules(f.filters.withProps("Svg", "Path"), resolveSvg, { max: 1 }));
  if (typeof unSvg === "function") un.push(unSvg);

  const extractPart = (m) => {
    let content = typeof m?.content === "string" ? m.content : "";
    for (const e of Array.isArray(m?.embeds) ? m.embeds : []) {
      if (e?.type === "gifv" && e.url && !content.includes(e.url)) {
        content = content ? content + "\n" + e.url : e.url;
      }
    }
    const rawStickers = m?.stickerItems || m?.sticker_items || m?.stickers || [];
    const seen = new Set();
    const stickers = [];
    for (const st of rawStickers) {
      if (!st || st.id == null) continue;
      const id = String(st.id);
      if (seen.has(id)) continue;
      seen.add(id);
      stickers.push({ id, name: st.name || "Sticker" });
    }
    return { content: content.trim(), stickers };
  };

  const parseMessageLink = (raw) => {
    const s = String(raw || "").trim();
    const m = s.match(/(?:https?:\/\/)?(?:ptb\.|canary\.)?discord\.com\/channels\/(@me|\d+)\/(\d+)\/(\d+)/i);
    if (!m) return null;
    return { guildId: m[1], channelId: m[2], messageId: m[3] };
  };

  const restApiSafe = () => {
    let api = null;
    safe(() => {
      for (const pair of f.lookupModules(f.filters.withProps("get", "post", "put", "patch", "del"))) {
        const m = pair?.[0];
        if (m && typeof m.post === "function" && typeof m.get === "function" && typeof m.getAPIBaseURL === "function") {
          api = m;
          return;
        }
      }
    });
    return api;
  };

  const tokenStoreSafe = () => {
    let store = null;
    safe(() => {
      for (const pair of f.lookupModules(f.filters.withProps("getToken", "setToken"))) {
        const m = pair?.[0];
        if (m && typeof m.getToken === "function") {
          store = m;
          return;
        }
      }
    });
    return store;
  };

  const sendViaXhr = (channelId, body) =>
    new Promise((resolve, reject) => {
      const token = safe(() => tokenStoreSafe()?.getToken?.(), null);
      if (!token) return reject(new Error("Missing Discord auth token"));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `https://discord.com/api/v9/channels/${channelId}/messages`);
      xhr.setRequestHeader("Authorization", token);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ ok: true, method: "xhr" });
        } else {
          let msg = `HTTP ${xhr.status}`;
          safe(() => {
            const j = JSON.parse(xhr.responseText || "{}");
            if (j?.message) msg = j.message;
          });
          reject(new Error(msg));
        }
      };
      xhr.onerror = () => reject(new Error("Network error"));
      xhr.ontimeout = () => reject(new Error("Request timed out"));
      xhr.send(JSON.stringify(body));
    });

  // commandes de bot : on enregistre l'interaction envoyée par Discord, puis on la rejoue
  let recording = null;
  let resumeDraft = null;
  const xhrUrls = new WeakMap();

  const describeCommand = (data) => {
    const walk = (opts) => (opts || []).map((o) =>
      o.options ? [o.name, walk(o.options)].filter(Boolean).join(" ")
        : `${o.name}:${o.type === 6 ? "@" + (Stores.UserStore?.getUser?.(o.value)?.username || o.value) : o.value}`).join(" ");
    return `/${data.name} ${walk(data.options)}`.trim();
  };

  const captureInteraction = (body) => {
    if (!recording || Date.now() > recording.until) return;
    let raw = body;
    if (raw && typeof raw !== "string") {
      raw = raw._parts?.find((p) => p[0] === "payload_json")?.[1];
    }
    const json = safe(() => JSON.parse(raw), null);
    // type 2 = commande ; les pièces jointes ne peuvent pas être rejouées
    if (json?.type !== 2 || !json.data?.name || json.data.attachments?.length) return;
    const draft = recording.draft;
    recording = null;
    draft.parts = draft.parts.filter((p) => p.command || (p.content || "").trim() || p.stickers?.length);
    draft.parts.push({
      content: "",
      stickers: [],
      command: { application_id: json.application_id, session_id: json.session_id, data: json.data },
      label: safe(() => describeCommand(json.data), "/" + json.data.name),
    });
    resumeDraft = draft;
    showToast(t.botAdded(), "success", 4000);
  };

  safe(() => {
    const proto = XMLHttpRequest.prototype;
    un.push(
      v.patcher.instead(proto, "open", function (args, orig, self) {
        const xhr = self ?? this;
        safe(() => xhrUrls.set(xhr, String(args[1])));
        return Reflect.apply(orig, xhr, args);
      }),
      v.patcher.instead(proto, "send", function (args, orig, self) {
        const xhr = self ?? this;
        safe(() => { if (/\/interactions(\?|$)/.test(xhrUrls.get(xhr) || "")) captureInteraction(args[0]); });
        return Reflect.apply(orig, xhr, args);
      })
    );
  });

  // liste des commandes utilisables ici : salon ou serveur + applications installées sur le compte
  const loadBotCommands = async (channelId) => {
    const api = restApiSafe();
    if (!api?.get) throw new Error("REST API unavailable");
    const guildId = safe(() => Stores.ChannelStore.getChannel(channelId)?.guild_id, null);
    const urls = [
      guildId ? `/guilds/${guildId}/application-command-index` : `/channels/${channelId}/application-command-index`,
      "/users/@me/application-command-index",
    ];
    const found = new Map();
    let failure = null;
    for (const url of urls) {
      try {
        const body = (await api.get({ url, rejectWithError: true }))?.body || {};
        const apps = {};
        for (const a of body.applications || []) apps[a.id] = a.name;
        for (const cmd of body.application_commands || []) {
          if ((cmd.type || 1) !== 1) continue;
          const add = (path, options) => {
            // une option fichier obligatoire ne peut pas être enregistrée
            if (options.some((o) => o.type === 11 && o.required)) return;
            const name = [cmd.name, ...path.map((p) => p.name)].join(" ");
            found.set(cmd.id + name, { key: cmd.id + name, cmd, path, name, app: apps[cmd.application_id] || "", options: options.filter((o) => o.type !== 11) });
          };
          const walk = (opts, path) => {
            const subs = (opts || []).filter((o) => o.type === 1 || o.type === 2);
            if (subs.length) subs.forEach((o) => walk(o.options, path.concat(o)));
            else add(path, opts || []);
          };
          walk(cmd.options, []);
        }
      } catch (e) {
        failure = e?.body?.message || (e?.status ? `HTTP ${e.status}` : e?.message);
      }
    }
    if (!found.size && failure) throw new Error(failure);
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  };

  const buildBotPart = (entry, values) => {
    let options = [];
    for (const o of entry.options) {
      const raw = values[o.name];
      if (raw === undefined || raw === "") {
        if (o.required) return null;
        continue;
      }
      let value = raw;
      if (o.type === 4 || o.type === 10) {
        value = Number(String(raw).replace(",", "."));
        if (!Number.isFinite(value) || (o.type === 4 && !Number.isInteger(value))) return null;
      }
      options.push({ type: o.type, name: o.name, value });
    }
    for (let i = entry.path.length - 1; i >= 0; i--) {
      options = [{ type: entry.path[i].type, name: entry.path[i].name, options }];
    }
    const c = entry.cmd;
    const data = { version: c.version, id: c.id, name: c.name, type: 1, options, application_command: c, attachments: [] };
    if (c.guild_id) data.guild_id = c.guild_id;
    const shown = entry.options.filter((o) => values[o.name] !== undefined && values[o.name] !== "")
      .map((o) => `${o.name}:${o.type === 6 ? "@" + (Stores.UserStore?.getUser?.(values[o.name])?.username || values[o.name]) : values[o.name]}`);
    return { content: "", stickers: [], command: { application_id: c.application_id, data }, label: ["/" + entry.name, ...shown].join(" ") };
  };

  const userChoices = (channelId, query) => safe(() => {
    const ch = Stores.ChannelStore.getChannel(channelId);
    const ids = ch?.guild_id
      ? Stores.GuildMemberStore.getMemberIds(ch.guild_id)
      : [...(ch?.recipients || []), Stores.UserStore.getCurrentUser().id];
    const q = query.trim().toLowerCase();
    const out = [];
    for (const id of ids) {
      const u = Stores.UserStore.getUser(id);
      if (!u || (q && !`${u.username} ${u.globalName || ""}`.toLowerCase().includes(q))) continue;
      out.push({ id: u.id, name: u.globalName || u.username });
      if (out.length >= 12) break;
    }
    return out;
  }, []);

  const runBotCommand = async (channelId, command) => {
    const api = restApiSafe();
    if (!api?.post) throw new Error("REST API unavailable");
    const guildId = safe(() => Stores.ChannelStore.getChannel(channelId)?.guild_id, null);
    const body = {
      type: 2,
      application_id: command.application_id,
      channel_id: channelId,
      session_id: safe(() => Stores.AuthenticationStore.getSessionId(), null) || command.session_id,
      data: command.data,
      nonce: String((Date.now() - 1420070400000) * 4194304),
    };
    if (guildId) body.guild_id = guildId;
    try {
      await api.post({ url: "/interactions", body, rejectWithError: true });
    } catch (e) {
      throw new Error(e?.body?.message || (e?.status ? `HTTP ${e.status}` : e?.message) || "Request failed");
    }
    return { ok: true, method: "interaction" };
  };

  const postMessagePayload = async (channelId, payload) => {
    if (payload.command) return runBotCommand(channelId, payload.command);
    const body = {};
    if (payload.content) body.content = payload.content;
    if (Array.isArray(payload.sticker_ids) && payload.sticker_ids.length) {
      body.sticker_ids = payload.sticker_ids;
    }
    if (!body.content && !body.sticker_ids) return { ok: false, error: t.toastEmpty() };

    if (body.sticker_ids?.length) {
      const msgActions = safe(() => {
        for (const pair of f.lookupModules(f.filters.withProps("sendStickers", "receiveMessage")) || []) {
          if (pair?.[0] && typeof pair[0].sendStickers === "function") return pair[0];
        }
        return null;
      }, null);
      if (msgActions) {
        await msgActions.sendStickers(
          channelId,
          body.sticker_ids,
          { content: body.content || "", tts: false, invalidEmojis: [], validNonShortcutEmojis: [] },
          { location: "sticker_reply" }
        );
        return { ok: true, method: "msgActions.sendStickers" };
      }
    }

    const restApi = restApiSafe();
    if (restApi?.post) {
      try {
        await restApi.post({
          url: `/channels/${channelId}/messages`,
          body,
          rejectWithError: true,
        });
        return { ok: true, method: "restApi.post" };
      } catch (e) {
        const msg = e?.body?.message || (e?.status ? `HTTP ${e.status}` : null) || e?.message || "";
        throw new Error(msg || "Request failed");
      }
    }
    return await sendViaXhr(channelId, body);
  };

  const fetchMessageByLink = async (rawLink) => {
    const parsed = parseMessageLink(rawLink);
    if (!parsed) return { error: t.errInvalidLink() };
    const cached = safe(() => Stores.MessageStore.getMessage?.(parsed.channelId, parsed.messageId), null);
    if (cached) return { part: extractPart(cached) };
    const restApi = restApiSafe();
    if (!restApi?.get) return { error: t.errNoRestApi() };
    try {
      const res = await restApi.get({
        url: `/channels/${parsed.channelId}/messages/${parsed.messageId}`,
        rejectWithError: true,
      });
      const body = res?.body || res;
      if (!body || (!body.content && !body.sticker_items && !body.embeds?.length)) {
        return { error: t.errEmptyMsg() };
      }
      return { part: extractPart(body) };
    } catch (e) {
      const detail = e?.body?.message || e?.message;
      return { error: detail ? `${t.errFetchFailed()}: ${detail}` : t.errFetchFailed() };
    }
  };

  const attachRef = (ref, kind) => {
    const record = (inst) => {
      if (!inst) return;
      if (kind === "input" && typeof inst.setText === "function") {
        chatInputRefs.add(inst);
        dbg.chatInputRefs = chatInputRefs.size;
        globalThis.__zenoQM_chatInput = inst;
      } else if (kind === "send" && typeof inst.setHasText === "function") {
        lastSendBtnRef = inst;
      } else if (kind === "counter" && typeof inst.onMessageLengthChanged === "function") {
        lastCounterRef = inst;
      }
    };
    if (!ref) return (inst) => record(inst);
    if (typeof ref === "function") {
      return (inst) => { record(inst); return safe(() => ref(inst)); };
    }
    if (typeof ref === "object" && "current" in ref) record(ref.current);
    return ref;
  };

  const fillInput = (text, { append = false } = {}) => {
    const content = String(text || "");
    if (!content) return { ok: false, error: "Empty text" };

    const candidates = [
      globalThis.__zenoQM_chatInput,
      ...Array.from(chatInputRefs).reverse(),
    ].filter((inst) => inst && typeof inst.setText === "function");

    for (const inst of candidates) {
      try {
        if (append && typeof inst.insertText === "function") {
          inst.insertText(content);
          dbg.lastFill = "ChatInput.insertText";
        } else {
          inst.setText(content);
          dbg.lastFill = "ChatInput.setText";
        }
        safe(() => inst.flushPendingDraftSave?.());
        safe(() => lastSendBtnRef?.setHasText?.(true));
        safe(() => lastCounterRef?.onMessageLengthChanged?.(content.length));
        dbg.lastError = null;
        log("INFO", "Inserted into input (" + dbg.lastFill + ")");
        return { ok: true, method: dbg.lastFill };
      } catch (e) {
        dbg.lastError = String(e).slice(0, 140);
        log("ERR", "fillInput ref error: " + dbg.lastError);
      }
    }

    const clip =
      RN.Clipboard ||
      safe(() => f.lookupModules(f.filters.withProps("setString"))?.[0]?.[0], null);
    if (clip && typeof clip.setString === "function") {
      safe(() => clip.setString(content));
      dbg.lastFill = "clipboard";
      dbg.lastError = null;
      log("INFO", "Copied to clipboard (no ChatInput ref yet)");
      return { ok: true, method: "clipboard" };
    }

    return { ok: false, error: "ChatInput ref not mounted yet" };
  };

  const sendShortcut = async (combo, btnChannelId) => {
    if (sendingNow) return;
    const channelId =
      btnChannelId ||
      safe(() => Stores.SelectedChannelStore?.getChannelId?.(), null) ||
      lastChannelId;

    if (!channelId) {
      log("ERR", "No active channelId for auto-send");
      showToast(t.toastNoChannel(), "critical");
      return;
    }

    const payloads = buildSendPayloads(combo, placeCfg);
    if (!payloads.length) {
      showToast(t.toastEmpty(), "default");
      return;
    }

    sendingNow = true;
    showToast(t.toastSending(), "default", 60000, { replace: true });
    try {
      for (let i = 0; i < payloads.length; i++) {
        const res = await postMessagePayload(channelId, payloads[i]);
        dbg.lastSend = `${res.method} (${i + 1}/${payloads.length})`;
        if (i < payloads.length - 1) await sleep(payloads[i].command && payloads[i + 1].command ? BOT_COMMAND_DELAY_MS : MULTI_PART_DELAY_MS);
      }
      dbg.lastError = null;
      log("INFO", `Sent shortcut (${payloads.length} msg) to ${channelId}`);
      showToast(t.toastSent(), "success", 2400, { replace: true });
    } catch (e) {
      const msg = String(e?.message || e || "").slice(0, 120);
      dbg.lastError = msg;
      log("ERR", "sendShortcut failed: " + msg);
      showToast(t.toastSendFailed(msg), "critical", 3500, { replace: true });
    } finally {
      sendingNow = false;
    }
  };

  const triggerShortcut = async (combo, btnChannelId) => {
    if (placeCfg.autoSend) {
      await sendShortcut(combo, btnChannelId);
      return;
    }
    const parts = Array.isArray(combo?.parts) ? combo.parts : [];
    if (parts.some((p) => p.command)) {
      showToast(t.botSkipped(), "default", 4000);
      if (parts.every((p) => p.command)) return;
    }
    if (!parts.length) {
      showToast(t.toastEmpty(), "default");
      return;
    }
    const mergedText = parts.map((p) => (p?.content || "").trim()).filter(Boolean).join("\n");
    const stickerIds = placeCfg.sendStickers !== false
      ? uniqueStrings(parts.flatMap((p) => (Array.isArray(p?.stickers) ? p.stickers : []).map((s) => s?.id)))
      : [];
    if (!mergedText && !stickerIds.length) {
      showToast(t.toastEmpty(), "default");
      return;
    }
    if (mergedText) {
      const res = fillInput(mergedText);
      if (!res.ok) {
        dbg.lastError = res.error;
        showToast(res.error || t.toastEmpty(), "critical");
        return;
      }
      if (res.method === "clipboard") showToast(t.toastCopied(), "default");
    }
    if (!stickerIds.length) return;
    const channelId =
      btnChannelId ||
      safe(() => Stores.SelectedChannelStore?.getChannelId?.(), null) ||
      lastChannelId;
    if (!channelId) {
      showToast(t.toastNoChannel(), "critical");
      return;
    }
    // without the send patch the placeholder image would be sent as a file
    if (!StickerDraft.ready()) {
      showToast(t.toastStickersSkipped(), "default", 2800);
      return;
    }
    stickerIds.slice(0, MAX_STICKERS_PER_MSG).forEach((id) => StickerDraft.add(channelId, id));
    if (stickerIds.length > MAX_STICKERS_PER_MSG) showToast(t.toastStickersLimit(), "default", 2800);
  };

  // commandes / : ajoutées aux commandes intégrées de Discord
  const commandCache = new Map();
  let commandSeq = 0;
  const buildCommands = () => shortcuts.filter((c) => c.command).map((c) => {
    const key = `${c.id}|${c.command}|${c.name}`;
    if (!commandCache.has(key)) {
      commandCache.set(key, {
        id: String(-48300000 - commandSeq++),
        untranslatedName: c.command,
        displayName: c.command,
        name: c.command,
        untranslatedDescription: c.name,
        displayDescription: c.name,
        description: c.name,
        type: 1,
        inputType: 1,
        applicationId: "-1",
        options: [],
        // envoi direct, jamais de confirmation ; rien à retourner à Discord
        execute: (_args, ctx) => {
          const combo = shortcuts.find((x) => x.id === c.id);
          if (combo) sendShortcut(combo, ctx?.channel?.id);
        },
      });
    }
    return commandCache.get(key);
  });

  const unCommands = safe(() => f.getModules(f.filters.withProps("getBuiltInCommands"), (mod) => {
    safe(() => un.push(v.patcher.instead(mod, "getBuiltInCommands", (args, orig, self) => {
      const result = Reflect.apply(orig, self ?? mod, args);
      return safe(() => {
        const types = args[0];
        const wantsChat = Array.isArray(types) ? types.includes(1) : types == null || types === 1;
        if (!alive || !wantsChat || !Array.isArray(result)) return result;
        const mine = buildCommands().filter((c) => !result.some((r) => r?.id === c.id));
        return mine.length ? result.concat(mine) : result;
      }, result);
    })));
  }, { max: 1 }));
  if (typeof unCommands === "function") un.push(unCommands);

  const summarize = (combo) => {
    const parts = combo.parts || [];
    const stickers = parts.reduce((acc, p) => acc + (p.stickers?.length || 0), 0);
    const hasGif = parts.some((p) => /tenor\.com|giphy\.com|klipy\.com|\.gif(\?|$)/i.test(p.content || ""));
    const fullText = parts.map((p) => (p.label || p.content || "").trim()).filter(Boolean).join("\n");
    const charCount = fullText.length;
    const tags = [t.charsCount(charCount)];
    if (hasGif) tags.push("GIF");
    if (stickers) tags.push(t.stickersCount(stickers));
    const preview = fullText.replace(/\s+/g, " ").slice(0, 44);
    return { badge: tags.join(" \u00B7 "), preview };
  };

  const flattenElements = (node, out) => {
    if (node == null || typeof node === "boolean") return out;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) flattenElements(node[i], out);
      return out;
    }
    if (typeof node === "object" && node.type === Fragment && node.props?.children != null) {
      return flattenElements(node.props.children, out);
    }
    if (typeof node === "object" && node.$$typeof) out.push(node);
    return out;
  };

  const isInteractiveOrLeaf = (el) => {
    if (!el || typeof el !== "object") return true;
    const p = el.props;
    if (!p) return true;
    if (typeof p.onPress === "function" || typeof p.onLongPress === "function") return true;
    if (typeof p.accessibilityLabel === "string" && p.accessibilityLabel.trim()) return true;
    if (p.accessibilityRole === "button" || p.accessibilityRole === "switch") return true;
    return false;
  };

  const unwrapContainer = (res) => {
    if (Array.isArray(res) || (res && typeof res === "object" && res.type === Fragment)) {
      const items = flattenElements(res, []);
      if (items.length) return { outer: null, container: null, items };
    }
    if (res && typeof res === "object" && res.$$typeof && !isInteractiveOrLeaf(res) && res.props?.children != null) {
      const items = flattenElements(res.props.children, []);
      if (items.length >= 2) return { outer: null, container: res, items };
      if (items.length === 1 && !isInteractiveOrLeaf(items[0]) && items[0].props?.children != null) {
        const innerItems = flattenElements(items[0].props.children, []);
        if (innerItems.length >= 2) return { outer: res, container: items[0], items: innerItems };
      }
      if (items.length === 1) return { outer: null, container: res, items };
    }
    return { outer: null, container: null, items: [] };
  };

  const extractRightBarMeta = (items) => {
    const used = Object.create(null);
    return items.map((el, i) => {
      const rawName = nameOf(el?.type);
      let baseId = el?.key != null && String(el.key) !== "" ? String(el.key) : null;
      let kind = "other";
      let label = rawName || ("Button " + (i + 1));
      let exprComp = null;

      if (rawName === "TransitionItem") {
        kind = "transition";
        if (!baseId) baseId = "chat-gift";
        label = giftSlotKind === "thread" ? "Thread" : "Gift";
      } else if (rawName === "ExpressionButton") {
        kind = "emoji";
        if (!baseId) baseId = "chat-emoji";
        label = "Emoji";
        exprComp = el?.type || null;
        if (exprComp) capturedIcons.emoji = { comp: exprComp };
      } else if (!baseId) {
        baseId = "label:" + label;
      }

      const count = (used[baseId] || 0) + 1;
      used[baseId] = count;
      const id = count === 1 ? baseId : (baseId + "#" + count);
      return { id, kind, label, rawName, exprComp };
    });
  };

  const recordRightBar = (meta) => {
    const prevSig = rightBarMeta.map((m) => `${m.id}:${m.kind}`).join("|");
    const nextSig = meta.map((m) => `${m.id}:${m.kind}`).join("|");
    rightBarMeta = meta;
    if (nextSig !== prevSig) scheduleDetectedRebuild();
  };

  function QmBtn({ pos = 0, total = 0, insideSend = false, channelId = null }) {
    const [, rerender] = React.useReducer((x) => x + 1, 0);
    const [open, setOpen] = React.useState(false);
    const [view, setView] = React.useState("list");
    const [linkInput, setLinkInput] = React.useState("");
    const [linkError, setLinkError] = React.useState("");
    const [loadingLink, setLoadingLink] = React.useState(false);
    const [draft, setDraft] = React.useState(null);
    const [pendingCombo, setPendingCombo] = React.useState(null);
    const [kbHeight, setKbHeight] = React.useState(0);
    const [query, setQuery] = React.useState("");
    const [armDelete, setArmDelete] = React.useState(false);
    const [bots, setBots] = React.useState({ list: null, error: "" });
    const [botQuery, setBotQuery] = React.useState("");
    const [botSel, setBotSel] = React.useState(null);
    const [botVals, setBotVals] = React.useState({});
    const [userQuery, setUserQuery] = React.useState("");
    const slide = React.useRef(new RN.Animated.Value(0)).current;
    const sheetPan = React.useMemo(() => RN.PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => slide.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) { setOpen(false); setPendingCombo(null); setView("list"); }
        else RN.Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start();
      },
    }), []);

    React.useEffect(() => {
      if (!open) { setQuery(""); return; }
      slide.setValue(320);
      RN.Animated.spring(slide, { toValue: 0, damping: 24, stiffness: 260, mass: 0.8, useNativeDriver: true }).start();
    }, [open]);

    React.useEffect(() => { setArmDelete(false); }, [view, open]);

    React.useEffect(() => {
      dbg.mountCount++;
      uiListeners.add(rerender);
      globalThis.__zenoQM_open = () => { setOpen((o) => !o); setView("list"); setLinkError(""); setPendingCombo(null); };

      const s1 = RN.Keyboard?.addListener?.("keyboardWillShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s2 = RN.Keyboard?.addListener?.("keyboardDidShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s3 = RN.Keyboard?.addListener?.("keyboardWillHide", () => setKbHeight(0));
      const s4 = RN.Keyboard?.addListener?.("keyboardDidHide", () => setKbHeight(0));

      return () => {
        uiListeners.delete(rerender);
        if (globalThis.__zenoQM_open) delete globalThis.__zenoQM_open;
        s1?.remove?.(); s2?.remove?.(); s3?.remove?.(); s4?.remove?.();
      };
    }, []);

    const S = CFG.size;
    const delta = placeCfg.spacing - NATIVE_GAP;
    const hasLeft = pos > 0;
    const hasRight = pos < total;

    const fg = getColor(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5");
    const muted = getColor(["TEXT_MUTED", "INTERACTIVE_MUTED"], "#949BA4");
    const accent = getColor(["BRAND_500", "BUTTON_PRIMARY_BACKGROUND"], "#5865F2");
    const danger = getColor(["TEXT_DANGER", "STATUS_DANGER"], "#DA373C");
    const border = getColor(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.10)");

    const closeModal = () => {
      setOpen(false);
      setPendingCombo(null);
      setLinkError("");
      setView("list");
    };

    const toggle = () => {
      dbg.pressCount++;
      const resumed = resumeDraft;
      resumeDraft = null;
      recording = null;
      setOpen((prev) => {
        const next = !prev;
        if (next) { dbg.openCount++; setView("list"); setLinkError(""); setPendingCombo(null); } else { setPendingCombo(null); }
        return next;
      });
      if (resumed) { setDraft(resumed); setView("edit"); }
    };

    const submitLink = async () => {
      if (loadingLink) return;
      setLinkError("");
      setLoadingLink(true);
      const res = await fetchMessageByLink(linkInput);
      setLoadingLink(false);
      if (res.error) {
        setLinkError(res.error);
        return log("ERR", res.error);
      }
      setLinkInput("");
      setLinkError("");
      const part = res.part;
      if (draft) {
        setDraft((prev) => {
          const next = clone(prev);
          const isSingleEmpty =
            next.parts.length === 1 &&
            !next.parts[0].command &&
            !(next.parts[0].content || "").trim() &&
            !(Array.isArray(next.parts[0].stickers) && next.parts[0].stickers.length);
          if (isSingleEmpty) {
            next.parts[0] = { content: part.content, stickers: part.stickers };
          } else {
            next.parts.push({ content: part.content, stickers: part.stickers });
          }
          return next;
        });
      } else {
        setDraft({ id: uid(), name: "", parts: [{ content: part.content, stickers: part.stickers }] });
      }
      setView("edit");
    };

    const saveDraft = () => {
      if (!draft) return;
      const cleanParts = (draft.parts || [])
        .map((p) => Object.assign({ content: (p.content || "").trim(), stickers: p.stickers || [] }, p.command ? { command: p.command, label: p.label } : null))
        .filter((p) => p.content || p.stickers.length || p.command);
      if (!cleanParts.length) return;
      const shortcutName = (draft.name || "").trim() || `shortcut-${shortcuts.length + 1}`;
      const command = cleanCommand(draft.command);
      if (command && shortcuts.some((c) => c.id !== draft.id && c.command === command)) {
        showToast(t.commandUsed(), "critical");
        return;
      }
      const saved = { id: draft.id, name: shortcutName, command, parts: cleanParts };
      const list = shortcuts.slice();
      const idx = list.findIndex((c) => c.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.push(saved);
      persistShortcuts(list);
      setDraft(null);
      setView("list");
    };

    const card = getColor(["CARD_BACKGROUND_DEFAULT", "CARD_PRIMARY_BG", "BACKGROUND_SECONDARY"], "#2B2D31");
    const sheetBg = getColor(["BACKGROUND_SURFACE_HIGH", "BACKGROUND_BASE_LOWER", "BACKGROUND_PRIMARY"], "#1E1F22");
    const link = getColor(["TEXT_LINK"], "#00A8FC");
    const chipBg = getColor(["BACKGROUND_MOD_NORMAL", "BACKGROUND_MODIFIER_ACCENT"], "rgba(151,151,159,0.16)");
    const winH = RN.Dimensions.get("window").height;
    const scrollMax = Math.max(120, Math.min(winH * 0.52, winH - kbHeight - 260));
    const { View, Text, Pressable, ScrollView, TextInput, Image } = RN;
    const txt = (color, size, weight, extra) => Object.assign({ color, fontSize: size, fontWeight: weight }, extra);
    const press = (base, pressedBg) => ({ pressed }) => [base, pressed ? (pressedBg ? { backgroundColor: pressedBg } : { opacity: 0.7 }) : null];

    const button = (label, onPress, variant = "secondary", flex = true) =>
      h(Pressable, {
        onPress,
        accessibilityRole: "button",
        style: press({
          flex: flex ? 1 : undefined, minHeight: 44, borderRadius: 22, paddingHorizontal: 14,
          alignItems: "center", justifyContent: "center",
          backgroundColor: variant === "primary" ? accent : chipBg,
        }),
      }, h(Text, { numberOfLines: 1, style: txt(variant === "primary" ? "#FFFFFF" : variant === "danger" ? danger : fg, 15, "600") }, label));

    const group = (children) =>
      h(View, { style: { backgroundColor: card, borderRadius: 16, overflow: "hidden" } }, children);
    const label = (text, right) =>
      h(View, { style: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8, paddingHorizontal: 4 } },
        h(Text, { style: txt(muted, 13, "600") }, text), right || null);
    const field = (props, extra) =>
      h(TextInput, Object.assign({ placeholderTextColor: muted, selectionColor: accent }, props, {
        style: Object.assign({ backgroundColor: "rgba(0,0,0,0.22)", borderWidth: 1, borderColor: "rgba(151,151,159,0.45)", color: fg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 }, extra),
      }));
    const footer = (...children) => h(View, { style: { flexDirection: "row", gap: 8, marginTop: 16 } }, ...children);
    const scroller = (...children) => h(ScrollView, { style: { maxHeight: scrollMax }, keyboardShouldPersistTaps: "handled" }, ...children);

    const headerBtn = (glyph, a11y, onPress) =>
      h(Pressable, {
        onPress, hitSlop: 8, accessibilityRole: "button", accessibilityLabel: a11y,
        style: press({ width: 32, height: 32, borderRadius: 16, backgroundColor: chipBg, alignItems: "center", justifyContent: "center" }),
      }, h(Text, { style: txt(fg, glyph === "\u2039" ? 24 : 14, "600", glyph === "\u2039" ? { lineHeight: 28, marginTop: -2 } : null) }, glyph));

    const goBack = () => {
      setLinkError("");
      if (view === "link") return setView(draft ? "edit" : "list");
      if (view === "botopts") return setView("bots");
      if (view === "bots") return setView("edit");
      setPendingCombo(null);
      setDraft(null);
      setView("list");
    };

    const headerNode = h(View, { style: { flexDirection: "row", alignItems: "center", marginBottom: 16, gap: 8 } },
      h(View, { style: { width: 32 } }, view === "list" ? null : headerBtn("\u2039", t.back(), goBack)),
      h(View, { style: { flex: 1, alignItems: "center" } },
        h(Text, { numberOfLines: 1, style: txt(fg, 18, "700") },
          view === "bots" ? t.botPick() : view === "botopts" ? "/" + (botSel?.name || "") : view === "confirm" ? t.confirmSendTitle() : view === "edit" ? t.editShortcut() : view === "link" ? t.importFromLink() : t.pluginTitle()),
        view === "list" && placeCfg.autoSend ? h(Text, { style: txt(muted, 12, "500") }, t.badgeAutoSend()) : null),
      headerBtn("\u2715", t.cancel(), closeModal));

    const startNew = () => { setDraft({ id: uid(), name: "", parts: [{ content: "", stickers: [] }] }); setView("edit"); };
    const editCombo = (c) => { setDraft(clone(c)); setView("edit"); };
    const pickCombo = (c) => {
      if (placeCfg.autoSend && placeCfg.confirmAutoSend && buildSendPayloads(c, placeCfg).length > 0) {
        setPendingCombo(c);
        setView("confirm");
      } else {
        closeModal();
        triggerShortcut(c, channelId);
      }
    };

    const q = query.trim().toLowerCase();
    const visible = q
      ? shortcuts.filter((c) => (c.name + " " + (c.parts || []).map((p) => p.content || "").join(" ")).toLowerCase().includes(q))
      : shortcuts;

    const row = (c, i) => {
      const info = summarize(c);
      return h(View, { key: c.id },
        i ? h(View, { style: { height: 1, marginLeft: 64, backgroundColor: border } }) : null,
        h(Pressable, {
          onPress: () => pickCombo(c),
          onLongPress: () => editCombo(c),
          accessibilityRole: "button",
          style: press({ flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingLeft: 12, paddingRight: 6, gap: 12 }, chipBg),
        },
          h(View, { style: { width: 40, height: 40, borderRadius: 20, backgroundColor: chipBg, alignItems: "center", justifyContent: "center" } },
            h(Text, { style: txt(fg, 16, "700") }, (Array.from(c.name || "?")[0] || "?").toUpperCase())),
          h(View, { style: { flex: 1, minWidth: 0 } },
            h(Text, { numberOfLines: 1, style: txt(fg, 16, "600") }, c.name),
            h(Text, { numberOfLines: 1, style: txt(muted, 13, "400", { marginTop: 1 }) }, (c.command ? "/" + c.command + " \u00B7 " : "") + (info.preview || info.badge))),
          h(Pressable, {
            onPress: () => editCombo(c), hitSlop: 6, accessibilityRole: "button", accessibilityLabel: t.editShortcut(),
            style: press({ width: 40, height: 40, alignItems: "center", justifyContent: "center" }),
          }, h(EditIcon, { color: muted }))));
    };

    const listBody = h(Fragment, null,
      shortcuts.length > 5 ? field({ value: query, onChangeText: setQuery, placeholder: t.search(), autoCorrect: false }, { borderRadius: 22, marginBottom: 12 }) : null,
      shortcuts.length === 0
        ? h(View, { style: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 16 } },
            h(Text, { style: txt(muted, 36, "400", { marginBottom: 8 }) }, QM_ICON),
            h(Text, { style: txt(fg, 17, "700", { marginBottom: 4 }) }, t.noShortcutsTitle()),
            h(Text, { style: txt(muted, 14, "400", { textAlign: "center", lineHeight: 19 }) }, t.noShortcutsBody()))
        : scroller(group(visible.map(row))),
      footer(button(t.importFromLink(), () => { setDraft(null); setLinkError(""); setView("link"); }), button(t.addManually(), startNew, "primary")));

    const errorText = (msg) => h(Text, { style: txt(danger, 13, "500", { marginTop: 8, paddingHorizontal: 4 }) }, msg);

    const linkBody = h(Fragment, null,
      field({
        value: linkInput,
        placeholder: "https://discord.com/channels/...",
        autoCapitalize: "none",
        autoCorrect: false,
        onChangeText: (val) => { setLinkInput(val); if (linkError) setLinkError(""); },
      }, linkError ? { borderColor: danger } : null),
      linkError ? errorText(linkError) : h(Text, { style: txt(muted, 13, "400", { marginTop: 8, paddingHorizontal: 4 }) }, t.pasteLinkHint()),
      footer(button(loadingLink ? t.fetching() : t.importFromLink(), submitLink, "primary")));

    const patchDraft = (fn) => setDraft((p) => { const next = clone(p); fn(next); return next; });
    const exists = !!draft && shortcuts.some((c) => c.id === draft.id);
    const canSave = !!draft && (draft.parts || []).some((p) => (p.content || "").trim() || p.stickers?.length || p.command);

    const activeChannel = () => channelId || safe(() => Stores.SelectedChannelStore?.getChannelId?.(), null) || lastChannelId;
    const openBots = () => {
      setBots({ list: null, error: "" });
      setBotQuery("");
      setView("bots");
      loadBotCommands(activeChannel()).then(
        (list) => setBots({ list, error: "" }),
        (e) => setBots({ list: [], error: String(e?.message || e) }));
    };
    const recordBot = () => {
      recording = { draft: clone(draft), until: Date.now() + 120000 };
      resumeDraft = null;
      closeModal();
      showToast(t.botRecording(), "default", 6000);
    };

    const bq = botQuery.trim().toLowerCase().replace(/^\//, "");
    const botsBody = view !== "bots" ? null : h(Fragment, null,
      field({ value: botQuery, onChangeText: setBotQuery, placeholder: t.search(), autoCapitalize: "none", autoCorrect: false }, { marginBottom: 12 }),
      bots.error ? errorText(bots.error) : null,
      bots.list === null
        ? h(Text, { style: txt(muted, 14, "400", { textAlign: "center", padding: 16 }) }, t.fetching())
        : scroller(group((() => {
            const hits = bots.list.filter((e) => !bq || `${e.name} ${e.app}`.toLowerCase().includes(bq)).slice(0, 60);
            if (!hits.length) return h(Text, { style: txt(muted, 14, "400", { padding: 16 }) }, t.botNone());
            return hits.map((e) => h(Pressable, {
              key: e.key,
              onPress: () => { setBotSel(e); setBotVals({}); setUserQuery(""); setView("botopts"); },
              style: press({ paddingHorizontal: 14, paddingVertical: 10 }, chipBg),
            },
              h(Text, { style: txt(fg, 15, "600") }, "/" + e.name),
              h(Text, { numberOfLines: 1, style: txt(muted, 12, "400") }, [e.app, e.cmd.description].filter(Boolean).join(" \u00B7 "))));
          })())),
      footer(button(t.botRecord(), recordBot)));

    const setVal = (name, value) => setBotVals((p) => Object.assign({}, p, { [name]: value }));
    const chips = (o, items) => h(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 } },
      items.map((it) => h(Pressable, {
        key: String(it.value),
        onPress: () => setVal(o.name, botVals[o.name] === it.value ? undefined : it.value),
        style: press({ backgroundColor: botVals[o.name] === it.value ? accent : chipBg, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }),
      }, h(Text, { style: txt(botVals[o.name] === it.value ? "#FFFFFF" : fg, 13, "600") }, it.name))));
    const optionInput = (o) => {
      if (o.choices?.length) return chips(o, o.choices.map((c) => ({ name: c.name, value: c.value })));
      if (o.type === 5) return chips(o, [{ name: "True", value: true }, { name: "False", value: false }]);
      if (o.type === 6) return h(View, null,
        field({ value: userQuery, onChangeText: setUserQuery, placeholder: t.search(), autoCorrect: false }),
        chips(o, userChoices(activeChannel(), userQuery).map((u) => ({ name: u.name, value: u.id }))));
      // salon, rôle : identifiant à coller
      return field({ value: String(botVals[o.name] ?? ""), placeholder: o.type >= 7 && o.type <= 9 ? "ID" : o.description, onChangeText: (val) => setVal(o.name, val) });
    };
    const botPart = view === "botopts" && botSel ? buildBotPart(botSel, botVals) : null;
    const botOptsBody = view !== "botopts" || !botSel ? null : h(Fragment, null,
      scroller(botSel.options.map((o) => h(View, { key: o.name, style: { marginBottom: 14 } },
        label(o.required ? `${o.name} *` : `${o.name} (${t.botOptional()})`),
        optionInput(o)))),
      botPart ? null : errorText(t.botRequired()),
      footer(h(View, { style: { flex: 1, opacity: botPart ? 1 : 0.5 } }, button(t.botAdd(), () => {
        if (!botPart) return;
        patchDraft((n) => {
          n.parts = n.parts.filter((p) => p.command || (p.content || "").trim() || p.stickers?.length);
          n.parts.push(botPart);
        });
        setView("edit");
      }, "primary", false))));

    const editBody = draft
      ? h(Fragment, null,
          scroller(
            label(t.shortcutNameLabel()),
            field({ value: draft.name || "", placeholder: t.shortcutNamePlaceholder(), onChangeText: (val) => setDraft((p) => Object.assign({}, p, { name: val })) }, { marginBottom: 16 }),
            label(t.commandLabel()),
            field({ value: draft.command || "", placeholder: t.commandPlaceholder(), autoCapitalize: "none", autoCorrect: false, onChangeText: (val) => setDraft((p) => Object.assign({}, p, { command: cleanCommand(val) })) }),
            h(Text, { style: txt(muted, 12, "400", { marginTop: 6, marginBottom: 16, paddingHorizontal: 4 }) }, t.commandHint()),
            (draft.parts || []).map((part, idx) =>
              h(View, { key: "part-" + idx, style: { marginBottom: 12 } },
                draft.parts.length > 1 || part.command
                  ? label(t.partLabel(idx + 1), h(Pressable, { hitSlop: 8, onPress: () => patchDraft((n) => n.parts.splice(idx, 1)) },
                      h(Text, { style: txt(danger, 13, "600") }, t.remove())))
                  : null,
                part.command ? group(h(View, { style: { padding: 14, gap: 2 } },
                  h(Text, { style: txt(muted, 12, "600") }, t.botLabel()),
                  h(Text, { style: txt(fg, 15, "500") }, part.label))) : field({ value: part.content || "", multiline: true, placeholder: t.partPlaceholder(), onChangeText: (val) => patchDraft((n) => { n.parts[idx].content = val; }) },
                  { minHeight: 76, maxHeight: 160, textAlignVertical: "top" }),
                part.stickers?.length
                  ? h(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 } },
                      part.stickers.map((st, si) =>
                        h(Pressable, {
                          key: st.id + "-" + si,
                          onPress: () => patchDraft((n) => n.parts[idx].stickers.splice(si, 1)),
                          style: press({ backgroundColor: chipBg, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 }),
                        }, h(Text, { style: txt(fg, 13, "500") }, t.stickerChip(st.name)))))
                  : null)),
            h(View, { style: { flexDirection: "row", gap: 8 } },
              button(t.addPart(), () => patchDraft((n) => n.parts.push({ content: "", stickers: [] }))),
              button(t.addFromLink(), () => { setLinkError(""); setView("link"); })),
            h(View, { style: { marginTop: 8 } }, button(t.addBot(), openBots, "secondary", false)),
            exists
              ? h(View, { style: { marginTop: 16 } }, button(armDelete ? t.deleteConfirm() : t.deleteShortcut(), () => {
                  if (!armDelete) return setArmDelete(true);
                  persistShortcuts(shortcuts.filter((x) => x.id !== draft.id));
                  setDraft(null);
                  setView("list");
                }, "danger", false))
              : null),
          footer(
            button(t.cancel(), () => { setDraft(null); setView("list"); }),
            h(View, { style: { flex: 1, opacity: canSave ? 1 : 0.5 } }, button(t.save(), saveDraft, "primary", false))))
      : null;

    const confirmBody = (() => {
      if (view !== "confirm" || !pendingCombo) return null;
      const payloads = buildSendPayloads(pendingCombo, placeCfg);
      const activeCid = channelId || safe(() => Stores.SelectedChannelStore?.getChannelId?.(), null) || lastChannelId;
      const channelLabel = safe(() => {
        const ch = Stores.ChannelStore?.getChannel?.(activeCid);
        if (!ch) return "";
        if (ch.name) return "#" + ch.name;
        const u = Stores.UserStore?.getUser?.(ch.recipients?.[0]);
        const n = u?.globalName || u?.username;
        return n ? "@" + n : "";
      }, "");
      const me = safe(() => Stores.UserStore.getCurrentUser(), null);
      const myName = me?.globalName || me?.username || "";
      const avatar = safe(() => me.getAvatarURL(null, 80), null);

      return h(Fragment, null,
        label(channelLabel ? t.confirmToChannel(channelLabel) : pendingCombo.name, h(Text, { style: txt(muted, 13, "500") }, t.confirmMsgCount(payloads.length))),
        scroller(group(h(View, { style: { flexDirection: "row", padding: 12, gap: 12 } },
          avatar
            ? h(Image, { source: { uri: String(avatar) }, style: { width: 40, height: 40, borderRadius: 20 } })
            : h(View, { style: { width: 40, height: 40, borderRadius: 20, backgroundColor: chipBg } }),
          h(View, { style: { flex: 1, minWidth: 0, gap: 6 } },
            h(Text, { style: txt(fg, 16, "600") }, myName),
            payloads.map((p, idx) =>
              h(View, { key: "cfm-" + idx, style: { gap: 6 } },
                p.command ? h(Text, { style: txt(link, 15, "500") }, p.label) : null,
                p.content ? h(PreviewMessage, { content: p.content, restApi: restApiSafe(), linkColor: link, textStyle: txt(fg, 15, "400", { lineHeight: 20 }) }) : null,
                (p.sticker_ids || []).map((sid) =>
                  h(SafeBox, { key: String(sid) },
                    h(PreviewSticker, { id: String(sid) }))))))))),
        footer(
          button(t.cancel(), goBack),
          button(t.confirmSendBtn(), () => { const target = pendingCombo; closeModal(); triggerShortcut(target, channelId); }, "primary")));
    })();

    const panelContent = h(RN.Animated.View, {
        style: {
          width: "100%", maxWidth: 560, alignSelf: "center",
          backgroundColor: sheetBg,
          borderTopLeftRadius: 24, borderTopRightRadius: 24,
          paddingHorizontal: 16,
          paddingBottom: kbHeight ? 12 : 32,
          transform: [{ translateY: slide }],
        },
      },
      h(View, Object.assign({ style: { alignItems: "center", paddingTop: 8, paddingBottom: 12 } }, sheetPan.panHandlers),
        h(View, { style: { width: 36, height: 4, borderRadius: 2, backgroundColor: muted, opacity: 0.5 } })),
      headerNode,
      view === "bots" ? botsBody : view === "botopts" ? botOptsBody : view === "confirm" ? confirmBody : view === "edit" ? editBody : view === "link" ? linkBody : listBody);

    const modalNode = h(RN.Modal, {
        visible: open,
        transparent: true,
        animationType: "fade",
        statusBarTranslucent: true,
        onRequestClose: () => (view === "list" ? closeModal() : goBack()),
      },
      h(View, { style: { flex: 1, justifyContent: "flex-end", paddingBottom: kbHeight } },
        h(Pressable, { style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)" }, onPress: closeModal }),
        panelContent));

    return h(
      Fragment,
      null,
      h(
        RN.Pressable,
        {
          onPress: toggle,
          hitSlop: 8,
          accessibilityRole: "button",
          accessibilityLabel: t.pluginTitle(),
          style: ({ pressed }) => ({
            minWidth: 0, width: S, height: S, borderRadius: S / 2,
            alignItems: "center", justifyContent: "center",
            marginLeft: insideSend ? placeCfg.spacing : (hasLeft ? delta : 0),
            marginRight: insideSend ? 0 : (hasRight ? delta : 0),
            marginTop: 0,
            backgroundColor: "transparent",
            borderWidth: 0,
            opacity: pressed ? 0.6 : 1,
          }),
        },
        getSvg()?.Svg && getSvg()?.Path
          ? h(getSvg().Svg, { width: 24, height: 24, viewBox: "0 0 24 24" },
              h(getSvg().Path, { fill: muted, d: "M12 2c.6 0 1 .4 1.2 1l1.6 5.2a2 2 0 0 0 1 1L21 10.8c1.3.4 1.3 2 0 2.4l-5.2 1.6a2 2 0 0 0-1 1L13.2 21c-.4 1.3-2 1.3-2.4 0l-1.6-5.2a2 2 0 0 0-1-1L3 13.2c-1.3-.4-1.3-2 0-2.4l5.2-1.6a2 2 0 0 0 1-1L10.8 3c.2-.6.6-1 1.2-1z" }))
          : h(RN.Text, { style: { color: muted, fontSize: 20 } }, QM_ICON)
      ),
      modalNode
    );
  }

  const wrappedCache = new WeakMap();
  const wrappedSet = new WeakSet();

  const makeWrapper = (origType, makeFn) => {
    if (wrappedCache.has(origType)) return wrappedCache.get(origType);
    let spy = origType;
    if (typeof origType === "function" && !(origType.prototype && origType.prototype.isReactComponent)) {
      spy = makeFn(origType);
    } else if (origType && typeof origType === "object") {
      if (typeof origType.render === "function") {
        spy = Object.assign({}, origType, { render: makeFn(origType.render) });
      } else if (typeof origType.type === "function") {
        spy = Object.assign({}, origType, { type: makeFn(origType.type) });
      } else if (origType.type && typeof origType.type.render === "function") {
        spy = Object.assign({}, origType, { type: Object.assign({}, origType.type, { render: makeFn(origType.type.render) }) });
      }
    }
    if (spy !== origType) wrappedSet.add(spy);
    wrappedCache.set(origType, spy);
    return spy;
  };

  const wrapCIRA = (origType) =>
    makeWrapper(origType, (fn) => function QmChatBarHost() {
      const [, rerender] = React.useReducer((x) => x + 1, 0);
      React.useEffect(() => {
        uiListeners.add(rerender);
        return () => { uiListeners.delete(rerender); };
      }, []);
      const btnChannelId = arguments[0]?.channel?.id || null;
      if (btnChannelId) lastChannelId = btnChannelId;
      const res = fn.apply(this, arguments);
      if (!alive || !res) return res;
      return safe(() => {
        const { outer, container, items } = unwrapContainer(res);
        if (!items.length) return res;
        const meta = extractRightBarMeta(items);
        recordRightBar(meta);

        const rightIds = meta.map((m) => m.id);
        const allIds = hasSendSlot ? rightIds.concat(["chat-voice"]) : rightIds;
        const pos = getInsertIndex(allIds, placeCfg);
        const skipInsideRight = hasSendSlot && pos >= allIds.length;

        const out = [];
        for (let i = 0; i < items.length; i++) {
          if (!skipInsideRight && i === pos) {
            out.push(
              h(
                SafeBox,
                { key: "qm-safe" },
                h(QmBtn, { key: "qm", pos, total: allIds.length, insideSend: false, channelId: btnChannelId })
              )
            );
          }
          const el = items[i];
          const k = (el.key != null && String(el.key) !== "") ? el.key : ("qm-ci-" + meta[i].id);
          out.push(React.cloneElement(el, { key: k }));
        }
        if (!skipInsideRight && pos >= items.length) {
          out.push(
            h(
              SafeBox,
              { key: "qm-safe" },
              h(QmBtn, { key: "qm", pos, total: allIds.length, insideSend: false, channelId: btnChannelId })
            )
          );
        }
        if (container) {
          const nextContainer = React.cloneElement(container, null, ...out);
          return outer ? React.cloneElement(outer, null, nextContainer) : nextContainer;
        }
        return h(Fragment, null, out);
      }, res);
    });

  const wrapSend = (origType) =>
    makeWrapper(origType, (fn) => function QmSendHost() {
      const [, rerender] = React.useReducer((x) => x + 1, 0);
      React.useEffect(() => {
        uiListeners.add(rerender);
        return () => { uiListeners.delete(rerender); };
      }, []);
      const btnChannelId = arguments[0]?.channel?.id || null;
      if (btnChannelId) lastChannelId = btnChannelId;
      const res = fn.apply(this, arguments);
      if (!alive || !res) return res;
      if (!shouldRenderAfterSend()) return res;
      return safe(() => {
        const ids = buildDetectedButtons().map((b) => b.id);
        return h(
          RN.View,
          { style: { flexDirection: "row", alignItems: "center", flexShrink: 0 } },
          React.cloneElement(res, { key: "qm-send-orig" }),
          h(
            SafeBox,
            { key: "qm-send-safe" },
            h(QmBtn, { key: "qm", pos: ids.length, total: ids.length, insideSend: true, channelId: btnChannelId })
          )
        );
      }, res);
    });

  alive = true;
  const hook = (args, orig) => {
    if (!alive) return Reflect.apply(orig, R, args);
    const t = args[0];
    let props = args[1];
    const name = nameOf(t);

    if (t && typeof t !== "string") {
      if (name === "GiftIcon") {
        saveIconCap("gift", t, props);
      } else if (name === "MicrophoneIcon") {
        saveIconCap("voice", t, props);
      } else if (name === "SendMessageIcon") {
        saveIconCap("send", t, props);
      } else if (name === "ExpressionButton") {
        if (!capturedIcons.emoji || capturedIcons.emoji.comp !== t) {
          capturedIcons.emoji = { comp: t };
          scheduleDetectedRebuild();
        }
      }
    }

    if (name === "ChatInputActionButtonGift") {
      if (giftSlotKind !== "gift") {
        giftSlotKind = "gift";
        scheduleDetectedRebuild();
      }
    } else if (name === "ChatInputActionButtonGiftOrThread" && props && typeof props === "object") {
      const nextKind = props.shouldShowThread ? "thread" : "gift";
      if (giftSlotKind !== nextKind) {
        giftSlotKind = nextKind;
        scheduleDetectedRebuild();
      }
    } else if (name === "VoiceMessageButton") {
      if (props?.channelId) lastChannelId = props.channelId;
      if (!hasSendSlot || !sendSlotCanVoice) {
        hasSendSlot = true;
        sendSlotCanVoice = true;
        scheduleDetectedRebuild();
      }
    }

    if (props && typeof props === "object") {
      if (name === "ChatInput") {
        if (props.channel?.id) lastChannelId = props.channel.id;
        props = Object.assign({}, props, { ref: attachRef(props.ref, "input") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputSendButton") {
        if (props.channel?.id) lastChannelId = props.channel.id;
        const nextCanVoice = props.canSendVoiceMessage !== false;
        if (!hasSendSlot || sendSlotCanVoice !== nextCanVoice) {
          hasSendSlot = true;
          sendSlotCanVoice = nextCanVoice;
          scheduleDetectedRebuild();
        }
        props = Object.assign({}, props, { ref: attachRef(props.ref, "send") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputCharCounter") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "counter") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputRightActions" && props.channel?.id) {
        lastChannelId = props.channel.id;
      }
    }

    if (t && (typeof t === "function" || typeof t === "object") && !wrappedSet.has(t)) {
      if (name === CFG.target) {
        dbg.inputHookHits++;
        dbg.lastInputTarget = name;
        const spy = wrapCIRA(t);
        if (spy !== t) {
          const next = args.slice();
          next[0] = spy;
          return Reflect.apply(orig, R, next);
        }
        const el = Reflect.apply(orig, R, args);
        const isEnd = placeCfg.anchor === "__end__";
        const btn = orig.call(
          R,
          SafeBox,
          { children: orig.call(R, QmBtn, { pos: isEnd ? 1 : 0, total: 1, channelId: props?.channel?.id || null }, "qm") },
          "qm-safe"
        );
        return orig.call(R, Fragment, { children: isEnd ? [el, btn] : [btn, el] }, args[2]);
      }
      if (name === CFG.sendTarget) {
        dbg.sendHookHits++;
        const spy = wrapSend(t);
        if (spy !== t) {
          const next = args.slice();
          next[0] = spy;
          return Reflect.apply(orig, R, next);
        }
      }
    }
    return Reflect.apply(orig, R, args);
  };
  un.push(v.patcher.instead(R, "jsx", hook), v.patcher.instead(R, "jsxs", hook));

  globalThis.__zenoQM = {
    get cfg() { return placeCfg; },
    lang: () => getLang(),
    list: () => JSON.stringify(shortcuts, null, 2),
    detected: () => JSON.stringify(buildDetectedButtons().map((b) => ({
      id: b.id, label: b.label, kind: b.kind,
      hasIconCap: !!b.iconCap?.comp, hasExpr: !!b.exprComp, isSendSlot: !!b.isSendSlot,
    })), null, 2),
    logs: () => logs.join("\n"),
    open: () => globalThis.__zenoQM_open?.(),
    fill: (txt, opts) => fillInput(txt, opts),
    send: (combo) => sendShortcut(combo, lastChannelId),
    probe: () => JSON.stringify(dbg, null, 2),
  };
  log("INIT", "QuickMessages plugin loaded");
}

function onUnload() {
  alive = false;
  emitUi();
  chatInputRefs.clear();
  lastSendBtnRef = null;
  lastCounterRef = null;
  lastChannelId = null;
  sendingNow = false;
  rightBarMeta = [];
  hasSendSlot = false;
  sendSlotCanVoice = true;
  giftSlotKind = "gift";
  capturedIcons = { gift: null, voice: null, send: null, emoji: null };
  rebuildQueued = false;
  lastDetectedSig = "";
  delete globalThis.__zenoQM_chatInput;
  delete globalThis.__zenoQM_open;
  delete globalThis.__zenoQM;
  un.forEach((u) => { try { u(); } catch (e) {} });
  un = [];
  uiListeners.clear();
}

function FallbackGlyph({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const View = RN.View;
  const kind = item?.kind || "";

  if (kind === "gift") {
    return h(View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
      h(View, { style: { width: 18, height: 17, alignItems: "center", justifyContent: "flex-end" } },
        h(View, { style: { flexDirection: "row", marginBottom: -1 } },
          h(View, { style: { width: 5, height: 4, borderWidth: 1.5, borderColor: tint, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomLeftRadius: 1, marginRight: -1 } }),
          h(View, { style: { width: 5, height: 4, borderWidth: 1.5, borderColor: tint, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomRightRadius: 1 } })),
        h(View, { style: { width: 17, height: 4, borderWidth: 1.5, borderColor: tint, borderRadius: 1.5 } }),
        h(View, { style: { width: 14, height: 9, borderWidth: 1.5, borderTopWidth: 0, borderColor: tint, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, alignItems: "center" } },
          h(View, { style: { width: 1.5, height: 9, backgroundColor: tint } }))));
  }

  if (kind === "emoji") {
    return h(View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
      h(View, { style: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.8, borderColor: tint, alignItems: "center", justifyContent: "center" } },
        h(View, { style: { flexDirection: "row", gap: 4, marginTop: -2, marginBottom: 2 } },
          h(View, { style: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: tint } }),
          h(View, { style: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: tint } })),
        h(View, { style: { width: 8, height: 4, borderBottomWidth: 1.6, borderLeftWidth: 1, borderRightWidth: 1, borderColor: tint, borderBottomLeftRadius: 5, borderBottomRightRadius: 5 } })));
  }

  if (kind === "voice") {
    return h(View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
      h(View, { style: { alignItems: "center" } },
        h(View, { style: { width: 7, height: 11, borderRadius: 3.5, backgroundColor: tint } }),
        h(View, { style: { width: 13, height: 7, borderWidth: 1.7, borderTopWidth: 0, borderColor: tint, borderBottomLeftRadius: 6.5, borderBottomRightRadius: 6.5, marginTop: -5 } }),
        h(View, { style: { width: 1.8, height: 3, backgroundColor: tint } }),
        h(View, { style: { width: 8, height: 1.8, borderRadius: 1, backgroundColor: tint } })));
  }

  let glyph = "\u27A4";
  if (kind === "thread") glyph = "#";
  else if (kind === "send") glyph = "\u27A4";
  return h(View, { style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center" } },
    h(RN.Text, { style: { color: tint, fontSize: 15, fontWeight: "700" } }, glyph));
}

function PreviewNativeBtn({ item, tint }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const fb = h(FallbackGlyph, { item, tint });
  const wrap = (child) => h(RN.View, {
    pointerEvents: "none",
    style: { width: BTN_SIZE, height: BTN_SIZE, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  }, h(SafeBox, { fallback: fb }, child));

  if (item.iconCap?.comp) {
    return wrap(h(item.iconCap.comp, item.iconCap.props));
  }
  if (item.exprComp) {
    return wrap(h(item.exprComp, { active: false, showKeyboardIcon: false, onPress: () => {} }));
  }
  return fb;
}

function ToggleRow({ label, description, value, onToggle, disabled = false, brand, trackBg, textPrimary, textMuted }) {
  const h = valenced.react.React.createElement;
  const RN = valenced.react.ReactNative;
  const { View, Text, Pressable } = RN;

  return h(
    Pressable,
    {
      onPress: () => { if (!disabled) onToggle(!value); },
      accessibilityRole: "switch",
      accessibilityState: { checked: !!value, disabled: !!disabled },
      style: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        opacity: disabled ? 0.45 : 1,
        paddingVertical: 2,
      },
    },
    h(
      View,
      { style: { flex: 1, minWidth: 0, gap: 2 } },
      h(Text, { style: { color: textPrimary, fontSize: 16, fontWeight: "600" } }, label),
      description
        ? h(Text, { style: { color: textMuted, fontSize: 13, lineHeight: 18 } }, description)
        : null
    ),
    h(
      View,
      {
        style: {
          width: 44,
          height: 24,
          borderRadius: 12,
          padding: 3,
          backgroundColor: value ? brand : trackBg,
          justifyContent: "center",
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
    )
  );
}

function SpacingSlider({ value, min, max, nativeVal, onChange, onCommit, onDragChange, brand, trackBg, thumbBg, textPrimary, textMuted }) {
  const React = valenced.react.React;
  const RN = valenced.react.ReactNative;
  const h = React.createElement;
  const { View, Text, Pressable, PanResponder } = RN;

  const [dragging, setDragging] = React.useState(false);
  const trackWRef = React.useRef(260);
  const stateRef = React.useRef({ startX: 0, lastVal: value });
  const latestRef = React.useRef({ value, min, max, onChange, onCommit, onDragChange });
  latestRef.current = { value, min, max, onChange, onCommit, onDragChange };

  const xToVal = (x) => {
    const cur = latestRef.current;
    const w = Math.max(1, trackWRef.current);
    const ratio = clamp(x / w, 0, 1);
    return Math.round(cur.min + ratio * (cur.max - cur.min));
  };

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const cur = latestRef.current;
      const w = Math.max(1, trackWRef.current);
      const lx = clamp(e?.nativeEvent?.locationX ?? 0, 0, w);
      const next = xToVal(lx);
      stateRef.current = { startX: lx, lastVal: next };
      setDragging(true);
      cur.onDragChange(true);
      cur.onChange(next);
    },
    onPanResponderMove: (_, g) => {
      const cur = latestRef.current;
      const w = Math.max(1, trackWRef.current);
      const x = clamp(stateRef.current.startX + g.dx, 0, w);
      const next = xToVal(x);
      if (next !== stateRef.current.lastVal) {
        stateRef.current.lastVal = next;
        cur.onChange(next);
      }
    },
    onPanResponderRelease: () => {
      const cur = latestRef.current;
      setDragging(false);
      cur.onDragChange(false);
      cur.onCommit(stateRef.current.lastVal);
    },
    onPanResponderTerminate: () => {
      const cur = latestRef.current;
      setDragging(false);
      cur.onDragChange(false);
      cur.onCommit(stateRef.current.lastVal);
    },
  }), []);

  const pct = clamp(((value - min) / Math.max(1, max - min)) * 100, 0, 100);
  const nativePct = clamp(((nativeVal - min) / Math.max(1, max - min)) * 100, 0, 100);
  const thumbSize = dragging ? 26 : 22;

  return h(View, { style: { gap: 4 } },
    h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
      h(Text, { style: { color: textPrimary, fontSize: 14, fontWeight: "600" } }, t.spacing()),
      h(Text, { style: { color: value === nativeVal ? textMuted : brand, fontSize: 13, fontWeight: "700" } },
        value === nativeVal ? t.pxNative(value) : (value + " px"))),

    h(View, Object.assign({
      collapsable: false,
      onLayout: (e) => {
        const w = e?.nativeEvent?.layout?.width;
        if (typeof w === "number" && w > 0) trackWRef.current = w;
      },
      style: { height: 40, justifyContent: "center" },
    }, pan.panHandlers),
      h(View, {
        pointerEvents: "none",
        style: { height: 6, borderRadius: 3, backgroundColor: trackBg, width: "100%", overflow: "hidden" },
      },
        h(View, { style: { height: 6, width: pct + "%", backgroundColor: brand, borderRadius: 3 } })),
      h(View, {
        pointerEvents: "none",
        style: {
          position: "absolute",
          left: nativePct + "%",
          marginLeft: -1,
          width: 2,
          height: 14,
          borderRadius: 1,
          backgroundColor: value >= nativeVal ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.3)",
        },
      }),
      h(View, {
        pointerEvents: "none",
        style: {
          position: "absolute",
          left: pct + "%",
          marginLeft: -(thumbSize / 2),
          width: thumbSize,
          height: thumbSize,
          borderRadius: thumbSize / 2,
          backgroundColor: thumbBg,
          borderWidth: 2,
          borderColor: brand,
          elevation: dragging ? 6 : 3,
          shadowColor: "#000",
          shadowOpacity: dragging ? 0.35 : 0.22,
          shadowRadius: dragging ? 5 : 3,
          shadowOffset: { width: 0, height: 2 },
        },
      })),

    h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
      h(Text, { style: { color: textMuted, fontSize: 11 } }, min + " px"),
      h(Pressable, {
        hitSlop: 8,
        onPress: () => { onChange(nativeVal); onCommit(nativeVal); },
      }, h(Text, { style: { color: value === nativeVal ? textMuted : brand, fontSize: 11, fontWeight: "600" } },
        t.pxNativeTick(nativeVal))),
      h(Text, { style: { color: textMuted, fontSize: 11 } }, max + " px")));
}

function Settings({ api }) {
  const React = valenced.react.React;
  const RN = valenced.react.ReactNative;
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable, Animated, PanResponder } = RN;

  api.jsonStorage.use();
  const [, rerender] = React.useReducer((x) => x + 1, 0);
  const [sliderLock, setSliderLock] = React.useState(false);
  const [dragLock, setDragLock] = React.useState(false);
  const [dragSlot, setDragSlot] = React.useState(null);
  const [dragSpacing, setDragSpacing] = React.useState(null);

  React.useEffect(() => {
    uiListeners.add(rerender);
    return () => { uiListeners.delete(rerender); };
  }, []);

  const cfg = normalizeCfg(api.jsonStorage.cache);
  const spacing = dragSpacing !== null ? dragSpacing : cfg.spacing;

  const updateCfg = (patch) => {
    const nextCfg = normalizeCfg(Object.assign({}, cfg, patch));
    placeCfg = nextCfg;
    const curShortcuts = Array.isArray(api.jsonStorage.cache?.shortcuts)
      ? api.jsonStorage.cache.shortcuts
      : shortcuts;
    shortcuts = curShortcuts;
    api.jsonStorage.set(Object.assign({}, nextCfg, { shortcuts: curShortcuts }));
    emitUi();
  };

  const resetPosition = () => {
    setDragSpacing(null);
    updateCfg({ anchor: "__start__", side: "before", index: 0, spacing: NATIVE_GAP });
  };

  const list = buildDetectedButtons();
  const hasDetected = list.length > 0;
  const n = list.length;
  const ids = list.map((b) => b.id);
  const pos = getInsertIndex(ids, cfg);

  const panX = React.useRef(new Animated.Value(0)).current;
  const scaleAnim = React.useRef(new Animated.Value(1)).current;
  const nativeAnimsRef = React.useRef([]);
  if (nativeAnimsRef.current.length !== n) {
    nativeAnimsRef.current = list.map(() => new Animated.Value(0));
  }

  const holdTimerRef = React.useRef(null);
  const dragBtnRef = React.useRef({
    active: false, startSlot: pos, hoverSlot: pos, originDx: 0, lastDx: 0,
    baseXs: [], minDx: 0, maxDx: 0, spacing,
  });

  React.useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);

  React.useLayoutEffect(() => {
    if (!dragBtnRef.current.active) {
      panX.stopAnimation();
      panX.setValue(0);
      nativeAnimsRef.current.forEach((a) => {
        a.stopAnimation();
        a.setValue(0);
      });
    }
  }, [pos, ids.join("|")]);

  const latestRef = React.useRef({ pos, spacing, ids, n, updateCfg });
  latestRef.current = { pos, spacing, ids, n, updateCfg };

  const dragPan = React.useMemo(() => {
    const clearHold = () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
    const finish = () => {
      clearHold();
      const st = dragBtnRef.current;
      if (!st.active) return;
      const cur = latestRef.current;
      st.active = false;
      setDragLock(false);
      setDragSlot(null);
      Animated.timing(scaleAnim, { toValue: 1, duration: 110, useNativeDriver: true }).start();
      if (st.hoverSlot !== st.startSlot) {
        panX.stopAnimation();
        panX.setValue(0);
        nativeAnimsRef.current.forEach((a) => {
          a.stopAnimation();
          a.setValue(0);
        });
        cur.updateCfg(slotToConfig(cur.ids, st.hoverSlot));
      } else {
        Animated.timing(panX, { toValue: 0, duration: 120, useNativeDriver: true }).start();
        nativeAnimsRef.current.forEach((a) => {
          Animated.timing(a, { toValue: 0, duration: 120, useNativeDriver: true }).start();
        });
      }
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => latestRef.current.n > 0,
      onMoveShouldSetPanResponder: () => dragBtnRef.current.active,
      onPanResponderTerminationRequest: () => !dragBtnRef.current.active,
      onShouldBlockNativeResponder: () => dragBtnRef.current.active,
      onPanResponderGrant: () => {
        clearHold();
        if (latestRef.current.n === 0) return;
        dragBtnRef.current.active = false;
        dragBtnRef.current.lastDx = 0;
        holdTimerRef.current = setTimeout(() => {
          holdTimerRef.current = null;
          const cur = latestRef.current;
          if (cur.n === 0) return;
          const baseXs = computeLayout(cur.n, cur.pos, cur.spacing);
          const minDx = computeLayout(cur.n, 0, cur.spacing)[0] - baseXs[cur.pos];
          const maxDx = computeLayout(cur.n, cur.n, cur.spacing)[cur.n] - baseXs[cur.pos];
          dragBtnRef.current = {
            active: true,
            startSlot: cur.pos,
            hoverSlot: cur.pos,
            originDx: dragBtnRef.current.lastDx,
            lastDx: dragBtnRef.current.lastDx,
            baseXs,
            minDx,
            maxDx,
            spacing: cur.spacing,
          };
          setDragSlot(cur.pos);
          setDragLock(true);
          safe(() => RN.Vibration?.vibrate?.(18));
          Animated.timing(scaleAnim, { toValue: 1.18, duration: 110, useNativeDriver: true }).start();
        }, HOLD_MS);
      },
      onPanResponderMove: (_, g) => {
        const st = dragBtnRef.current;
        st.lastDx = g.dx;
        if (!st.active) {
          if (Math.abs(g.dy) > 10 || Math.abs(g.dx) > 14) clearHold();
          return;
        }
        const cur = latestRef.current;
        const dx = clamp(g.dx - st.originDx, st.minDx - 8, st.maxDx + 8);
        panX.setValue(dx);

        const liveCtrlX = st.baseXs[st.startSlot] + dx;
        let bestSlot = st.hoverSlot;
        let bestDist = Math.abs(liveCtrlX - computeLayout(cur.n, bestSlot, st.spacing)[bestSlot]);
        for (let k = 0; k <= cur.n; k++) {
          if (k === st.hoverSlot) continue;
          const d = Math.abs(liveCtrlX - computeLayout(cur.n, k, st.spacing)[k]);
          if (d + 2 < bestDist) {
            bestDist = d;
            bestSlot = k;
          }
        }
        if (bestSlot !== st.hoverSlot) {
          st.hoverSlot = bestSlot;
          setDragSlot(bestSlot);
          safe(() => RN.Vibration?.vibrate?.(8));
          const targetXs = computeLayout(cur.n, bestSlot, st.spacing);
          for (let bi = 0; bi < cur.n; bi++) {
            const anim = nativeAnimsRef.current[bi];
            if (!anim) continue;
            const off = targetXs[arrIdx(bi, bestSlot)] - st.baseXs[arrIdx(bi, st.startSlot)];
            Animated.timing(anim, { toValue: off, duration: 110, useNativeDriver: true }).start();
          }
        }
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  const cardBg = getColor(["CARD_PRIMARY_BG", "BACKGROUND_SECONDARY", "BACKGROUND_SURFACE_HIGH"], "#1E1F22");
  const pillBg = getColor(["BACKGROUND_SURFACE_HIGHEST", "BACKGROUND_FLOATING", "BACKGROUND_TERTIARY"], "#2B2D31");
  const pillBorder = getColor(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.08)");
  const trackBg = getColor(["BACKGROUND_MODIFIER_ACCENT", "BORDER_STRONG"], "rgba(255,255,255,0.16)");
  const textPrimary = getColor(["TEXT_DEFAULT", "TEXT_NORMAL", "HEADER_PRIMARY"], "#F2F3F5");
  const textMuted = getColor(["TEXT_MUTED", "CHANNEL_ICON"], "#949BA4");
  const tint = getColor(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_NORMAL"], "#FFFFFF");
  const brand = getColor(["BRAND_500", "BUTTON_FILLED_BRAND_BACKGROUND"], "#5865F2");

  const isDraggingCtrl = dragSlot !== null;
  const delta = spacing - NATIVE_GAP;
  const isDefaultPos = hasDetected
    ? (pos === 0 && cfg.spacing === NATIVE_GAP)
    : (cfg.anchor === "__start__" && cfg.spacing === NATIVE_GAP);

  let positionCardBody;
  if (!hasDetected) {
    positionCardBody = h(View, { style: { gap: 10 } },
      h(View, {
        style: {
          backgroundColor: pillBg,
          borderRadius: 14,
          paddingVertical: 18,
          paddingHorizontal: 14,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1,
          borderColor: pillBorder,
          gap: 6,
        },
      },
        h(View, {
          style: {
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(88,101,242,0.16)",
            borderWidth: 1,
            borderColor: brand,
            marginBottom: 2,
          },
        }, h(Text, { style: { color: tint, fontSize: 18, fontWeight: "400" } }, QM_ICON)),
        h(Text, {
          style: { color: textPrimary, fontSize: 14, fontWeight: "700", textAlign: "center" },
        }, t.openChannelTitle()),
        h(Text, {
          style: { color: textMuted, fontSize: 12, lineHeight: 17, textAlign: "center" },
        }, t.openChannelBody())),
      !isDefaultPos ? h(View, { style: { flexDirection: "row", justifyContent: "flex-end" } },
        h(Pressable, {
          onPress: resetPosition,
          hitSlop: 8,
        }, h(Text, { style: { color: brand, fontSize: 12, fontWeight: "600" } }, t.reset()))) : null);
  } else {
    const ctrlEl = h(Animated.View, Object.assign({
      key: "p-qm",
      collapsable: false,
      accessibilityRole: "adjustable",
      accessibilityLabel: t.a11yReorder(),
      style: {
        width: BTN_SIZE, height: BTN_SIZE, borderRadius: BTN_SIZE / 2,
        alignItems: "center", justifyContent: "center",
        marginLeft: pos > 0 ? delta : 0,
        marginRight: pos < n ? delta : 0,
        borderWidth: 1.5,
        borderColor: brand,
        backgroundColor: isDraggingCtrl ? "rgba(88,101,242,0.34)" : "rgba(88,101,242,0.18)",
        zIndex: isDraggingCtrl ? 50 : 2,
        elevation: isDraggingCtrl ? 10 : 0,
        transform: [{ translateX: panX }, { scale: scaleAnim }],
      },
    }, dragPan.panHandlers),
      h(Text, { style: { color: tint, fontSize: 18, fontWeight: "400" } }, QM_ICON));

    const previewBtns = [];
    for (let i = 0; i < n; i++) {
      if (i === pos) previewBtns.push(ctrlEl);
      previewBtns.push(h(Animated.View, {
        key: "p-" + list[i].id,
        pointerEvents: "none",
        style: {
          zIndex: 1,
          transform: [{ translateX: nativeAnimsRef.current[i] }],
        },
      }, h(PreviewNativeBtn, { item: list[i], tint })));
    }
    if (pos >= n) previewBtns.push(ctrlEl);

    const liveLabel = isDraggingCtrl ? describeSlot(list, dragSlot) : t.holdDragHint();
    const detectedLabels = list.map((b, i) => getButtonLabel(b, i)).join(", ");

    positionCardBody = h(View, { style: { gap: 12 } },
      h(View, {
        style: {
          backgroundColor: pillBg,
          borderRadius: 26,
          height: 52,
          paddingLeft: 16,
          paddingRight: 10,
          flexDirection: "row",
          alignItems: "center",
          borderWidth: 1,
          borderColor: isDraggingCtrl ? brand : pillBorder,
          gap: 8,
        },
      },
        h(Text, { numberOfLines: 1, style: { flex: 1, minWidth: 0, color: textMuted, fontSize: 14 } }, t.previewPlaceholder()),
        h(View, { style: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: NATIVE_GAP } }, previewBtns)),

      h(View, { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } },
        h(View, { style: { flex: 1, gap: 2 } },
          h(Text, { style: { color: isDraggingCtrl ? brand : textPrimary, fontSize: 13, fontWeight: "600" } }, liveLabel),
          h(Text, { style: { color: textMuted, fontSize: 11 } }, t.detectedCount(n, detectedLabels))),
        !isDefaultPos ? h(Pressable, {
          onPress: resetPosition,
          hitSlop: 8,
        }, h(Text, { style: { color: brand, fontSize: 12, fontWeight: "600", marginLeft: 10 } }, t.reset())) : null));
  }

  return h(ScrollView, {
    scrollEnabled: !(sliderLock || dragLock),
    contentContainerStyle: { padding: 16, gap: 16 },
  },
    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 13, fontWeight: "600", marginLeft: 4 } }, t.settingsPositionTitle()),
      h(View, {
        style: {
          backgroundColor: cardBg,
          borderRadius: 16,
          padding: 16,
        },
      }, positionCardBody)),

    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 13, fontWeight: "600", marginLeft: 4 } }, t.settingsSpacingTitle()),
      h(View, {
        style: {
          backgroundColor: cardBg,
          borderRadius: 16,
          padding: 16,
        },
      }, h(SpacingSlider, {
        value: spacing,
        min: MIN_SPACING,
        max: MAX_SPACING,
        nativeVal: NATIVE_GAP,
        brand,
        trackBg,
        thumbBg: textPrimary,
        textPrimary,
        textMuted,
        onDragChange: setSliderLock,
        onChange: (val) => {
          setDragSpacing(val);
          placeCfg = normalizeCfg(Object.assign({}, placeCfg, { spacing: val }));
          emitUi();
        },
        onCommit: (val) => {
          setDragSpacing(null);
          updateCfg({ spacing: val });
        },
      }))),

    h(View, { style: { gap: 8 } },
      h(Text, { style: { color: textMuted, fontSize: 13, fontWeight: "600", marginLeft: 4 } }, t.settingsSendingTitle()),
      h(View, {
        style: {
          backgroundColor: cardBg,
          borderRadius: 16,
          padding: 16,
          gap: 16,
        },
      },
        h(ToggleRow, {
          label: t.autoSendLabel(),
          description: t.autoSendDesc(),
          value: cfg.autoSend,
          onToggle: (val) => updateCfg({ autoSend: val }),
          brand, trackBg, textPrimary, textMuted,
        }),
        cfg.autoSend ? h(View, { key: "cfm-div", style: { height: 1, backgroundColor: pillBorder } }) : null,
        cfg.autoSend ? h(ToggleRow, {
          key: "cfm-row",
          label: t.confirmAutoSendLabel(),
          description: t.confirmAutoSendDesc(),
          value: cfg.confirmAutoSend,
          onToggle: (val) => updateCfg({ confirmAutoSend: val }),
          brand, trackBg, textPrimary, textMuted,
        }) : null,
        h(View, { style: { height: 1, backgroundColor: pillBorder } }),
        h(ToggleRow, {
          label: t.sendStickersLabel(),
          description: t.sendStickersDesc(),
          value: cfg.sendStickers,
          onToggle: (val) => updateCfg({ sendStickers: val }),
          brand, trackBg, textPrimary, textMuted,
        }),
        h(View, { style: { height: 1, backgroundColor: pillBorder } }),
        h(ToggleRow, {
          label: t.splitPartsLabel(),
          description: t.splitPartsDesc(),
          value: cfg.splitParts,
          disabled: !cfg.autoSend,
          onToggle: (val) => updateCfg({ splitParts: val }),
          brand, trackBg, textPrimary, textMuted,
        }))));
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_STORAGE },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage, plugin: self }) {
    if (self?.startedLate) {
      try { self?.requireReload?.(); } catch (e) {}
    }
    cleanup(() => {
      try { self?.requireReload?.(); } catch (e) {}
    });

    storageApi = jsonStorage;
    const apply = () => {
      const raw = jsonStorage.cache;
      placeCfg = normalizeCfg(raw);
      if (Array.isArray(raw?.shortcuts)) shortcuts = raw.shortcuts;
      emitUi();
    };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(apply).catch(() => {});
    startPlugin();
    cleanup(StickerDraft.start());
    cleanup(onUnload);
  },
});

return exports;
})({});