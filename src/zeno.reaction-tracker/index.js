(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

  const SELF_ID = 'zeno.reaction-tracker'
  const DEDUP_WINDOW_MS = 2000
  const MAX_PERSISTED_EVENTS = 3000
  const MAX_USER_CACHE = 5000

  const DEFAULT_CONFIG = {
    trackLive: true,
    persistHistory: true,
    retentionHours: 6,
    maxEvents: 3000,
    scanDelayMs: 350,
    defaultMaxMessages: 200,
    serverDepth: 50,
    ignoreBots: false,
    ignoreSelf: false,
  }

  const STRINGS = {
    "en": {
        "secSettings": "Settings",
        "secSearch": "Search",
        "ignoreBots": "Ignore bots",
        "ignoreBotsSub": "Hide bots from the lists",
        "ignoreSelf": "Ignore myself",
        "ignoreSelfSub": "Hide my own reactions from the lists",
        "liveTitle": "Live (time known)",
        "deeper": "Search further",
        "quick": "Quick",
        "here": "This chat",
        "full": "Full",
        "quickSub": "Chats active in the last 24 h, 25 messages each",
        "hereSub": "The open chat only, up to 500 messages",
        "fullSub": "All chats and threads, {n} messages each",
        "emojiPh": "Specific emoji (optional)",
        "launch": "Start search",
        "isNew": "New",
        "recent": "Recent people",
        "more": "Show all ({n})",
        "less": "Show less",
        "limited": "Request limit reached: some chats were not checked.",
        "person": "See someone's reactions",
        "phId": "Paste a user ID",
        "open": "Show reactions",
        "title": "Reaction Tracker",
        "status_on": "Active",
        "status_off": "Paused",
        "seen": "{n} reactions in memory",
        "general": "General",
        "live": "Live tracking",
        "liveSub": "Record reactions while Discord runs",
        "keep": "Keep after restart",
        "keepSub": "Saves history on this phone",
        "history": "History length",
        "depth": "Messages per chat (Full mode)",
        "depthSub": "Messages checked per channel. Fewer is faster.",
        "clear": "Clear history",
        "clearTitle": "Clear history?",
        "clearBody": "All recorded reactions will be erased.",
        "clearConfirm": "Clear",
        "cancelBtn": "Cancel",
        "sheetTitle": "{user}'s reactions",
        "sheetSub": "Hold any message to check its author",
        "empty": "No reaction seen in this period",
        "search": "Search this server",
        "searchChat": "Search this chat",
        "stop": "Stop",
        "progress": "{done} of {total} channels, {hits} found",
        "older": "Older reactions found",
        "sentAt": "message from {date}",
        "noHits": "Nothing found",
        "jumpFail": "Can't jump. Link copied.",
        "errRunning": "A search is already running.",
        "errNoRest": "RestAPI not found.",
        "errNoChannel": "No channel.",
        "errNoFilter": "Nothing to search for.",
        "dmLabel": "DM"
    },
    "fr": {
        "secSettings": "Paramètres",
        "secSearch": "Recherche",
        "ignoreBots": "Ignorer les bots",
        "ignoreBotsSub": "Masque les bots dans les listes",
        "ignoreSelf": "M'ignorer",
        "ignoreSelfSub": "Masque mes propres réactions dans les listes",
        "liveTitle": "En direct (heure connue)",
        "deeper": "Chercher plus loin",
        "quick": "Rapide",
        "here": "Ce salon",
        "full": "Complet",
        "quickSub": "Salons actifs depuis 24 h, 25 messages chacun",
        "hereSub": "Le salon ouvert seulement, jusqu'à 500 messages",
        "fullSub": "Tous les salons et fils, {n} messages chacun",
        "emojiPh": "Emoji précis (optionnel)",
        "launch": "Lancer la recherche",
        "isNew": "Nouveau",
        "recent": "Personnes récentes",
        "more": "Voir tout ({n})",
        "less": "Réduire",
        "limited": "Limite de requêtes atteinte : certains salons n'ont pas été vérifiés.",
        "person": "Voir les réactions de quelqu'un",
        "phId": "Colle un ID utilisateur",
        "open": "Voir ses réactions",
        "title": "Reaction Tracker",
        "status_on": "Actif",
        "status_off": "En pause",
        "seen": "{n} réactions en mémoire",
        "general": "Général",
        "live": "Suivi en direct",
        "liveSub": "Enregistre les réactions tant que Discord tourne",
        "keep": "Garder après redémarrage",
        "keepSub": "Sauvegarde l'historique sur ce téléphone",
        "history": "Durée de l'historique",
        "depth": "Messages par salon (mode Complet)",
        "depthSub": "Messages vérifiés par salon. Moins = plus rapide.",
        "clear": "Effacer l'historique",
        "clearTitle": "Effacer l'historique ?",
        "clearBody": "Toutes les réactions enregistrées seront supprimées.",
        "clearConfirm": "Effacer",
        "cancelBtn": "Annuler",
        "sheetTitle": "Réactions de {user}",
        "sheetSub": "Maintiens un message pour voir les réactions de son auteur",
        "empty": "Aucune réaction vue sur cette période",
        "search": "Chercher dans ce serveur",
        "searchChat": "Chercher dans ce salon",
        "stop": "Arrêter",
        "progress": "{done} salons sur {total}, {hits} trouvé(s)",
        "older": "Réactions plus anciennes trouvées",
        "sentAt": "message du {date}",
        "noHits": "Rien trouvé",
        "jumpFail": "Saut impossible. Lien copié.",
        "errRunning": "Une recherche est déjà en cours.",
        "errNoRest": "RestAPI introuvable.",
        "errNoChannel": "Aucun salon.",
        "errNoFilter": "Rien à chercher.",
        "dmLabel": "MP"
    }
}

  let runtimeV = null
  let fallbackStorage = null
  let saveTimer = null
  let alertSeq = 0

  const state = {
    running: false,
    subscribed: false,
    config: Object.assign({}, DEFAULT_CONFIG),
    events: [],
    counts: { add: 0, addMany: 0, remove: 0, removeEmoji: 0, removeAll: 0, deduped: 0 },
    recentKeys: new Map(),
    userCache: new Map(),
    scanning: false,
    serverScanning: false,
    cancelServer: false,
    pauseUntil: 0,
    threadNames: new Map(),
    fromSettings: false,
    lastRoutes: null,
    searches: {},
    namesAsked: new Set(),
    unpatchSheet: null,
    abortScan: false,
    lastScan: null,
    deps: {
      FluxDispatcher: null,
      RestAPI: null,
      ChannelStore: null,
      SelectedChannelStore: null,
      SelectedGuildStore: null,
      UserStore: null,
      GuildStore: null,
      GuildMemberStore: null,
    },
    uiListeners: new Set(),
  }

  function dbg() {}

  function isFn(x) {
    return typeof x === 'function'
  }

  function isObj(x) {
    return x !== null && typeof x === 'object'
  }

  function safeGet(fn, fallback) {
    try {
      const r = fn()
      return r !== undefined && r !== null ? r : (fallback !== undefined ? fallback : null)
    } catch (e) {
      return fallback !== undefined ? fallback : null
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms)
    })
  }

  function hasNative(x) {
    try {
      return !!(x && x.modules && x.modules.native && x.modules.native.callNativeMethodSync)
    } catch (e) {
      return false
    }
  }

  function getV(api) {
    const cands = []
    try {
      if (api && api.unscoped) cands.push(api.unscoped)
    } catch (e) {}
    try {
      if (typeof globalThis !== 'undefined' && globalThis.valenced) cands.push(globalThis.valenced)
    } catch (e) {}
    try {
      if (typeof valenced !== 'undefined' && valenced) cands.push(valenced)
    } catch (e) {}
    for (let i = 0; i < cands.length; i++) {
      if (hasNative(cands[i])) return cands[i]
    }
    return cands[0] || runtimeV
  }

  function resolveLang(loc) {
    const l = String(loc || '').toLowerCase().replace(/_/g, '-')
    if (STRINGS[l]) return l
    const base = l.split('-')[0]
    if (STRINGS[base]) return base
    return 'en'
  }

  function detectLang(v) {
    try {
      const i18n = (v && v.discord && v.discord.modules && v.discord.modules.i18n) ||
        (v && v.modules && v.modules.discord && v.modules.discord.i18n)
      const loc =
        (i18n && isFn(i18n.getLocale) && i18n.getLocale()) ||
        (v && v.react && v.react.ReactNative && v.react.ReactNative.NativeModules &&
          v.react.ReactNative.NativeModules.I18nManager &&
          v.react.ReactNative.NativeModules.I18nManager.localeIdentifier) ||
        (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().locale) ||
        'en'
      return resolveLang(loc)
    } catch (e) {}
    return 'en'
  }

  function t(v, key, vars) {
    const lang = detectLang(v)
    let str = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.replace('{' + k + '}', String(vars[k]))
      })
    }
    return str
  }

  function themeColor(v, names, fallback) {
    try {
      const T = v.discord.common.tokens.Tokens.default
      const theme = v.discord.flux.Stores.ThemeStore.theme
      for (let i = 0; i < names.length; i++) {
        if (T.colors[names[i]]) return T.internal.resolveSemanticColor(theme, T.colors[names[i]])
      }
    } catch (e) {}
    return fallback
  }

  function showDiscordAlert(v, title, body, buttons) {
    const key = 'reaction-tracker-' + ++alertSeq
    try {
      const Design = v.discord && v.discord.design && v.discord.design.Design
      const actions = v.discord && v.discord.actions && v.discord.actions.AlertActionCreators
      const rt = v.react && v.react.ReactJSXRuntime
      const AlertModal = Design && Design.AlertModal
      const AlertActionButton = Design && Design.AlertActionButton
      const DText = Design && Design.Text
      if (!AlertModal || !AlertActionButton || !DText || !actions || !actions.openAlert || !rt) {
        throw new Error('discord alert modules missing')
      }
      const close = function () {
        try {
          const fn = actions.dismissAlert || actions.closeAlert
          if (fn) fn.call(actions, key)
        } catch (e) {}
      }
      const buttonEls = buttons.map(function (b, i) {
        return rt.jsx(
          AlertActionButton,
          {
            text: b.text,
            variant: b.variant || 'secondary',
            onPress: function () {
              close()
              if (b.onPress) {
                try {
                  b.onPress()
                } catch (e) {
                  dbg('alert button ERR ' + e)
                }
              }
            },
          },
          key + '-btn-' + i
        )
      })
      actions.openAlert(
        key,
        rt.jsx(AlertModal, {
          title: title,
          extraContent: rt.jsx(DText, { variant: 'text-sm/normal', children: body }),
          actions: rt.jsx(rt.Fragment, { children: buttonEls }),
        })
      )
      return
    } catch (e) {
      dbg('discord alert fallback: ' + e)
    }
    try {
      v.react.ReactNative.Alert.alert(
        title,
        body,
        buttons.map(function (b) {
          return {
            text: b.text,
            style: b.variant === 'primary' ? 'default' : 'cancel',
            onPress: b.onPress,
          }
        }),
        { cancelable: true }
      )
    } catch (e) {}
  }

  function createDefaultState() {
    return {
      config: Object.assign({}, DEFAULT_CONFIG),
      events: [],
      users: {},
    }
  }

  function statePath(v) {
    return v.plugins.constants.pluginStorageDirFor(SELF_ID) + '/state.json'
  }

  function readState(v) {
    try {
      if (v && v.modules && v.modules.native && v.modules.native.fs) {
        const fs = v.modules.native.fs
        const file = statePath(v)
        if (!fs.existsSync(file)) return createDefaultState()
        const parsed = JSON.parse(fs.readFileSync(file))
        if (!isObj(parsed)) return createDefaultState()
        return {
          config: Object.assign({}, DEFAULT_CONFIG, isObj(parsed.config) ? parsed.config : {}),
          events: Array.isArray(parsed.events) ? parsed.events : [],
          searches: isObj(parsed.searches) ? parsed.searches : {},
          users: isObj(parsed.users) ? parsed.users : {},
        }
      }
    } catch (e) {
      dbg('readState fs ERR ' + e)
    }
    try {
      if (fallbackStorage && isFn(fallbackStorage.get)) {
        const raw = fallbackStorage.get('state')
        if (isObj(raw)) {
          return {
            config: Object.assign({}, DEFAULT_CONFIG, isObj(raw.config) ? raw.config : {}),
            events: Array.isArray(raw.events) ? raw.events : [],
            searches: isObj(raw.searches) ? raw.searches : {},
            users: isObj(raw.users) ? raw.users : {},
          }
        }
      }
    } catch (e) {}
    return createDefaultState()
  }

  function saveStateNow(v) {
    const targetV = v || runtimeV
    const payload = {
      config: Object.assign({}, state.config),
      events: state.config.persistHistory ? state.events.slice(-MAX_PERSISTED_EVENTS) : [],
      searches: state.config.persistHistory ? state.searches : {},
      users: state.config.persistHistory
        ? Object.fromEntries(Array.from(state.userCache.entries()).slice(-500))
        : {},
    }
    try {
      if (targetV && targetV.modules && targetV.modules.native && targetV.modules.native.fs) {
        targetV.modules.native.fs.writeFileSync(statePath(targetV), JSON.stringify(payload))
        return
      }
    } catch (e) {
      dbg('saveState fs ERR ' + e)
    }
    try {
      if (fallbackStorage && isFn(fallbackStorage.set)) {
        fallbackStorage.set('state', payload)
      }
    } catch (e) {}
  }

  function scheduleSave(v) {
    if (saveTimer) return
    saveTimer = setTimeout(function () {
      saveTimer = null
      saveStateNow(v)
    }, 10000)
  }

  function notifyUI() {
    state.uiListeners.forEach(function (cb) {
      try {
        cb()
      } catch (e) {}
    })
  }

  function updateConfig(v, patch) {
    state.config = Object.assign({}, state.config, patch)
    prune()
    saveStateNow(v)
    notifyUI()
  }

  // --- Helpers emoji & liens ---
  function stripVS(s) {
    return String(s || '').replace(/\uFE0F/g, '')
  }

  function normEmoji(e) {
    return e ? { id: e.id !== undefined ? e.id : null, name: e.name || '', animated: Boolean(e.animated) } : null
  }

  function emojiDisplay(e) {
    if (!e) return '?'
    return e.id ? '<' + (e.animated ? 'a' : '') + ':' + e.name + ':' + e.id + '>' : (e.name || '?')
  }

  function emojiDedupKey(e) {
    if (!e) return '*'
    return e.id ? 'id:' + e.id : 'u:' + stripVS(e.name)
  }

  function emojiRestKey(e) {
    return encodeURIComponent(e && e.id ? (e.name || 'emoji') + ':' + e.id : (e && e.name) || '')
  }

  function matchesEmoji(e, query) {
    if (!query) return true
    if (!e) return false
    const q = String(query).trim()
    const mention = q.match(/^<a?:([^:>]+):(\d+)>$/)
    if (mention) return e.id === mention[2]
    const nameId = q.match(/^([^:]+):(\d+)$/)
    if (nameId) return e.id === nameId[2]
    if (/^\d{15,22}$/.test(q)) return e.id === q
    if (e.id) return String(e.name || '').toLowerCase() === q.replace(/^:|:$/g, '').toLowerCase()
    return stripVS(e.name) === stripVS(q)
  }

  function msgLink(guildId, channelId, messageId) {
    return 'https://discord.com/channels/' + (guildId || '@me') + '/' + channelId + '/' + messageId
  }

  // --- Résolution des modules Valenced ---
  function unwrap(raw) {
    if (raw === null || raw === undefined) return null
    if (
      Array.isArray(raw) &&
      raw.length === 2 &&
      (typeof raw[1] === 'number' || typeof raw[1] === 'string') &&
      isObj(raw[0])
    ) {
      return raw[0]
    }
    return raw
  }

  function isFlux(m) {
    return isObj(m) && isFn(m.dispatch) && isFn(m.subscribe) && isFn(m.unsubscribe)
  }

  function isRest(m) {
    return isObj(m) && isFn(m.get) && isFn(m.post) && isFn(m.put) && isFn(m.del) && !isFn(m.dispatch)
  }

  function scoreRest(m) {
    let s = 0
    if (isFn(m.patch)) s += 10
    if ('interceptors' in m || Array.isArray(m.interceptors)) s += 10
    if (isFn(m.getAPIBaseURL)) s += 10
    if ('getHeader' in m || 'getToken' in m) s += 5
    if (isFn(m.addInterceptor) || isFn(m.setRequestHandler)) s += 8
    if (isFn(m.getName)) s -= 15
    if ('prototype' in m && m.prototype) s -= 5
    return s
  }

  function matchValidator(raw, validator) {
    const m = unwrap(raw)
    if (!m) return null
    if (validator(m)) return m
    if (isObj(m.default) && validator(m.default)) return m.default
    return null
  }

  function ensureDeps(v) {
    const targetV = v || runtimeV || getV(undefined)
    const discord = targetV && targetV.discord
    const flux = discord && discord.flux
    const stores = flux && flux.Stores
    const finders = targetV && targetV.modules && targetV.modules.finders
    const filters = finders && finders.filters

    const storeNames = [
      'ChannelStore',
      'SelectedChannelStore',
      'SelectedGuildStore',
      'UserStore',
      'GuildStore',
      'GuildMemberStore',
    ]
    storeNames.forEach(function (name) {
      if (state.deps[name]) return
      state.deps[name] =
        safeGet(function () { return isFn(stores && stores.get) ? stores.get(name) : stores[name] }) ||
        safeGet(function () { return flux && flux.getStore && flux.getStore(name) }) ||
        null
    })

    if (!state.deps.FluxDispatcher) {
      const direct = (flux && flux.FluxDispatcher) ||
        (flux && flux.default && flux.default.FluxDispatcher) ||
        (discord && discord.FluxDispatcher)
      if (isFlux(direct)) {
        state.deps.FluxDispatcher = direct
      } else if (finders && isFn(finders.lookupModule)) {
        const candidates = []
        if (filters && isFn(filters.withProps)) {
          try { candidates.push(filters.withProps('dispatch', 'subscribe', 'unsubscribe')) } catch (e) {}
          try { candidates.push(filters.withProps(['dispatch', 'subscribe', 'unsubscribe'])) } catch (e) {}
        }
        candidates.push(isFlux)
        candidates.forEach(function (flt) {
          if (state.deps.FluxDispatcher || !flt) return
          const hit = safeGet(function () { return matchValidator(finders.lookupModule(flt), isFlux) })
          if (hit) state.deps.FluxDispatcher = hit
        })
      }
    }

    if (!state.deps.RestAPI) {
      const directSlots = [
        discord && discord.RestAPI,
        discord && discord.rest,
        discord && discord.http,
        discord && discord.HTTP,
        discord && discord.api,
      ]
      directSlots.forEach(function (cand) {
        if (!state.deps.RestAPI && isRest(cand)) state.deps.RestAPI = cand
      })
      if (!state.deps.RestAPI && finders && isFn(finders.lookupModules)) {
        const fltList = []
        if (filters && isFn(filters.withProps)) {
          try { fltList.push(filters.withProps('get', 'post', 'put', 'del')) } catch (e) {}
          try { fltList.push(filters.withProps('get', 'post', 'put', 'patch', 'del')) } catch (e) {}
          try { fltList.push(filters.withProps(['get', 'post', 'put', 'del'])) } catch (e) {}
        }
        fltList.push(isRest)

        const seen = new Set()
        const found = []
        fltList.forEach(function (flt) {
          if (!flt) return
          try {
            const iter = finders.lookupModules(flt)
            if (!iter || !isFn(iter[Symbol.iterator])) return
            let n = 0
            for (const raw of iter) {
              if (++n > 150) break
              const hit = matchValidator(raw, isRest)
              if (hit && !seen.has(hit)) {
                seen.add(hit)
                found.push({ mod: hit, score: scoreRest(hit) })
              }
            }
          } catch (e) {}
        })
        found.sort(function (a, b) { return b.score - a.score })
        if (found.length > 0) state.deps.RestAPI = found[0].mod
      }
    }

    return state.deps
  }

  // --- Cache & formatage ---
  function cacheUser(id, name) {
    if (!id || !name) return
    const key = String(id)
    if (state.userCache.has(key)) state.userCache.delete(key)
    state.userCache.set(key, String(name))
    if (state.userCache.size > MAX_USER_CACHE) {
      const oldest = state.userCache.keys().next().value
      state.userCache.delete(oldest)
    }
  }

  function resolveUsername(id, fallbackName) {
    if (!id) return null
    const u = safeGet(function () {
      return state.deps.UserStore && state.deps.UserStore.getUser && state.deps.UserStore.getUser(String(id))
    })
    if (u) {
      const name = u.globalName || u.username || String(id)
      cacheUser(id, name)
      return name
    }
    return state.userCache.get(String(id)) || fallbackName || String(id)
  }

  function channelObj(id) {
    return safeGet(function () {
      return state.deps.ChannelStore && state.deps.ChannelStore.getChannel && state.deps.ChannelStore.getChannel(String(id))
    })
  }

  function channelLabel(id) {
    if (!id) return '?'
    const c = channelObj(id)
    return c && c.name ? '#' + c.name : state.threadNames.get(String(id)) || String(id)
  }

  function guildLabel(id, v) {
    if (!id) return t(v || runtimeV, 'dmLabel')
    const g = safeGet(function () {
      return state.deps.GuildStore && state.deps.GuildStore.getGuild && state.deps.GuildStore.getGuild(String(id))
    })
    return (g && g.name) || String(id)
  }

  function resolveGuildId(e, channelId) {
    const ch = channelObj(channelId)
    return (e && (e.guildId || e.guild_id)) || (ch && (ch.guild_id || ch.guildId)) || null
  }

  function prune() {
    const retentionMs = Math.max(1, Number(state.config.retentionHours) || 6) * 3600000
    const cutoff = Date.now() - retentionMs
    while (state.events.length && state.events[0].ts < cutoff) {
      state.events.shift()
    }
    const maxEvents = Math.max(100, Number(state.config.maxEvents) || 3000)
    if (state.events.length > maxEvents) {
      state.events.splice(0, state.events.length - maxEvents)
    }
  }

  function shouldDedupe(type, channelId, messageId, userId, emoji, burst) {
    const now = Date.now()
    const suffix = channelId + '|' + messageId + '|' + (userId || '*') + '|' + emojiDedupKey(emoji) + '|' + (burst ? 1 : 0)
    const key = type + '|' + suffix

    const last = state.recentKeys.get(key)
    if (last && now - last < DEDUP_WINDOW_MS) {
      state.counts.deduped++
      return true
    }

    state.recentKeys.set(key, now)
    if (type === 'add') state.recentKeys.delete('remove|' + suffix)
    else if (type === 'remove') state.recentKeys.delete('add|' + suffix)

    if (state.recentKeys.size > 300) {
      state.recentKeys.forEach(function (ts, k) {
        if (now - ts >= DEDUP_WINDOW_MS) state.recentKeys.delete(k)
      })
    }
    return false
  }

  function pushEvent(entry) {
    state.events.push(entry)
    prune()
    if (state.config.persistHistory) scheduleSave(runtimeV)
    notifyUI()
  }

  function formatEntry(ev, v) {
    const lang = detectLang(v || runtimeV)
    return {
      ts: ev.ts,
      at: new Date(ev.ts).toLocaleTimeString(lang === 'fr' ? 'fr-FR' : undefined),
      type: ev.type,
      userId: ev.userId,
      user: ev.userId ? resolveUsername(ev.userId, ev.username) : null,
      messageAuthorId: ev.messageAuthorId || null,
      messageAuthor: ev.messageAuthorId ? resolveUsername(ev.messageAuthorId) : null,
      emoji: emojiDisplay(ev.emoji),
      burst: Boolean(ev.burst),
      channelId: ev.channelId,
      channel: channelLabel(ev.channelId),
      guild: guildLabel(ev.guildId, v),
      link: msgLink(ev.guildId, ev.channelId, ev.messageId),
    }
  }

  function isIgnored(userId) {
    const users = state.deps.UserStore
    if (state.config.ignoreSelf) {
      const me = safeGet(function () { return users.getCurrentUser().id })
      if (userId === me) return true
    }
    return Boolean(state.config.ignoreBots && safeGet(function () { return users.getUser(userId).bot }, false))
  }

  function findEvents(opts, v) {
    prune()
    const o = opts || {}
    const targetUser = o.userId ? String(o.userId).trim() : null
    const targetGuild = o.guildId ? String(o.guildId).trim() : null
    const targetChannel = o.channelId ? String(o.channelId).trim() : null
    const targetEmoji = o.emoji ? String(o.emoji).trim() : null
    const mins = Number(o.minutes)
    const cutoff = Number.isFinite(mins) && mins > 0 ? Date.now() - mins * 60000 : 0
    const limit = o.limit || 40

    const out = []
    for (let i = state.events.length - 1; i >= 0 && out.length < limit; i--) {
      const ev = state.events[i]
      if (cutoff && ev.ts < cutoff) break
      if (ev.type !== 'add' || ev.burst) continue
      if (targetUser && ev.userId !== targetUser) continue
      if (!targetUser && isIgnored(ev.userId)) continue
      if (targetGuild && ev.guildId !== targetGuild) continue
      if (targetChannel && ev.channelId !== targetChannel) continue
      if (targetEmoji && (!ev.emoji || !matchesEmoji(ev.emoji, targetEmoji))) continue
      out.push(formatEntry(ev, v))
    }
    return out
  }

  // --- Handlers Flux ---
  function onAdd(e) {
    try {
      if (!state.config.trackLive) return
      const channelId = e && (e.channelId || e.channel_id)
      const messageId = e && (e.messageId || e.message_id)
      const userId = e && (e.userId || e.user_id)
      const reactionType = Number(e && (e.reactionType !== undefined ? e.reactionType : (e.burst ? 1 : 0)))
      const burst = Boolean((e && e.burst) || reactionType === 1)
      const emoji = normEmoji(e && e.emoji)
      if (!channelId || !messageId || !userId || burst) return
      if (shouldDedupe('add', channelId, messageId, userId, emoji, burst)) return

      state.counts.add++
      const username = resolveUsername(userId)
      pushEvent({
        type: 'add',
        ts: Date.now(),
        guildId: resolveGuildId(e, channelId),
        channelId: channelId,
        messageId: messageId,
        userId: userId,
        username: username !== userId ? username : null,
        messageAuthorId: (e && (e.messageAuthorId || e.message_author_id)) || null,
        emoji: emoji,
        burst: burst,
      })
    } catch (err) {
      dbg('onAdd ERR ' + err)
    }
  }

  function onAddMany(e) {
    try {
      if (!state.config.trackLive) return
      const channelId = e && (e.channelId || e.channel_id)
      const messageId = e && (e.messageId || e.message_id)
      if (!channelId || !messageId) return
      const guildId = resolveGuildId(e, channelId)
      const reactions = e && Array.isArray(e.reactions) ? e.reactions : []
      state.counts.addMany++

      reactions.forEach(function (r) {
        if (r && (r.burst || Number(r.reactionType) === 1)) return
        const emoji = normEmoji(r && r.emoji)
        const users = r && Array.isArray(r.users) ? r.users : []
        users.forEach(function (uid) {
          if (shouldDedupe('add', channelId, messageId, uid, emoji, false)) return
          const username = resolveUsername(uid)
          pushEvent({
            type: 'add',
            ts: Date.now(),
            guildId: guildId,
            channelId: channelId,
            messageId: messageId,
            userId: uid,
            username: username !== uid ? username : null,
            messageAuthorId: null,
            emoji: emoji,
            burst: false,
          })
        })
      })
    } catch (err) {
      dbg('onAddMany ERR ' + err)
    }
  }

  const SUBS = [
    ['MESSAGE_REACTION_ADD', onAdd],
    ['MESSAGE_REACTION_ADD_MANY', onAddMany],
  ]

  // --- REST helper avec backoff 429 ---
  async function apiGet(v, url, query, opts) {
    const deps = ensureDeps(v)
    if (!deps.RestAPI) throw { fatal: true, status: 0, url: 'RestAPI unavailable' }
    const delayMs = opts && opts.delayMs !== undefined ? opts.delayMs : 350
    const maxRetries = opts && opts.maxRetries !== undefined ? opts.maxRetries : 5

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (state.abortScan) throw { aborted: true }
      if (delayMs > 0) await sleep(delayMs)
      // a rate limit pauses every parallel worker
      while (state.pauseUntil > Date.now() && !state.abortScan) await sleep(250)
      try {
        const res = await deps.RestAPI.get({ url: url, query: query })
        if (Array.isArray(res)) return res
        if (res && Array.isArray(res.body)) return res.body
        if (res && typeof res.text === 'string') {
          try {
            return JSON.parse(res.text)
          } catch (e) {}
        }
        return (res && res.body !== undefined) ? res.body : res
      } catch (err) {
        const status = err && (err.status || err.statusCode)
        if (status === 429 && attempt < maxRetries) {
          const bodyRa = Number(err && err.body && err.body.retry_after)
          const hdrRa = Number(err && err.headers && (err.headers['retry-after'] || err.headers['Retry-After']))
          const waitMs =
            Number.isFinite(bodyRa) && bodyRa > 0
              ? Math.ceil(bodyRa * 1000) + 150
              : Number.isFinite(hdrRa) && hdrRa > 0
              ? Math.ceil(hdrRa * 1000) + 150
              : 1500 * (attempt + 1)
          state.pauseUntil = Date.now() + waitMs
          continue
        }
        if (status === 429 || status === 401 || status === 403 || status === 404) {
          throw { fatal: true, status: status, url: url }
        }
        if (attempt === maxRetries) throw err
        await sleep(1000 * (attempt + 1))
      }
    }
  }

  // --- Scanner rétroactif ---
  // user ID minus one: "after" it, the first reactor is that user if they reacted
  function previousId(id) {
    return String(id).replace(/([1-9])(0*)$/, function (m, d, zeros) {
      return String(d - 1) + zeros.replace(/0/g, '9')
    })
  }

  async function scanChannel(v, opts) {
    const targetV = v || runtimeV
    const o = opts || {}
    const deps = ensureDeps(targetV)
    if (!deps.RestAPI) return { ok: false, error: t(targetV, 'errNoRest') }
    if (!o.fromServer && (state.scanning || state.serverScanning)) return { ok: false, error: t(targetV, 'errRunning') }

    const targetChannel = String(o.channelId || '').trim() ||
      safeGet(function () { return deps.SelectedChannelStore && deps.SelectedChannelStore.getChannelId() })
    const targetUser = String(o.userId || '').trim() || null
    const targetEmoji = String(o.emoji || '').trim() || null
    const msgLimit = Math.max(1, Math.min(2000, Number(o.maxMessages) || state.config.defaultMaxMessages))
    const paceMs = Math.max(100, Number(o.delayMs) || state.config.scanDelayMs)
    const maxUsersPerReaction = o.maxUsersPerReaction || 500
    const stopOnFirst = Boolean(o.stopOnFirst)

    if (!targetChannel) return { ok: false, error: t(targetV, 'errNoChannel') }
    if (!targetUser && !targetEmoji) return { ok: false, error: t(targetV, 'errNoFilter') }

    const ch = channelObj(targetChannel)
    const guildId = o.guildId || (ch && (ch.guild_id || ch.guildId)) || null
    const cutoff = o.maxAgeMin ? Date.now() - Number(o.maxAgeMin) * 60000 : 0

    state.abortScan = false
    state.scanning = true
    notifyUI()

    let before = null
    let scannedMessages = 0
    let apiRequests = 0
    let aborted = false
    let error = null
    let truncated = false
    let newest = null
    let oldest = null
    const hits = []

    const report = function () {
      if (isFn(o.onProgress)) {
        try {
          o.onProgress({
            scannedMessages: scannedMessages,
            apiRequests: apiRequests,
            hitsCount: hits.length,
            totalTarget: msgLimit,
          })
        } catch (e) {}
      }
    }

    try {
      outer: while (scannedMessages < msgLimit) {
        const batchSize = Math.min(100, msgLimit - scannedMessages)
        const query = before ? { limit: batchSize, before: before } : { limit: batchSize }
        apiRequests++
        const batch = await apiGet(targetV, '/channels/' + targetChannel + '/messages', query, { delayMs: paceMs })
        if (!Array.isArray(batch) || batch.length === 0) break

        for (let bi = 0; bi < batch.length; bi++) {
          const m = batch[bi]
          scannedMessages++
          if (!newest) newest = m.id
          oldest = m.id
          report()
          const msgTs = m.timestamp ? Date.parse(m.timestamp) : null
          if (cutoff && msgTs && msgTs < cutoff) break outer
          if (!Array.isArray(m.reactions) || m.reactions.length === 0) continue

          const candidates = m.reactions.filter(function (r) {
            return !targetEmoji || matchesEmoji(r.emoji, targetEmoji)
          })
          for (let ci = 0; ci < candidates.length; ci++) {
            const r = candidates[ci]
            const details = r.count_details
            const types = !details || details.normal > 0 ? [0] : []

            for (let ti = 0; ti < types.length; ti++) {
              const rxType = types[ti]
              let after = targetUser ? previousId(targetUser) : null
              const collected = []
              let foundTarget = false

              while (true) {
                if (o.maxRequests && apiRequests >= o.maxRequests) {
                  truncated = true
                  break outer
                }
                const rQuery = after
                  ? { limit: targetUser ? 1 : 100, type: rxType, after: after }
                  : { limit: 100, type: rxType }
                apiRequests++
                report()
                const users = await apiGet(
                  targetV,
                  '/channels/' + targetChannel + '/messages/' + m.id + '/reactions/' + emojiRestKey(r.emoji),
                  rQuery,
                  { delayMs: paceMs }
                )
                if (!Array.isArray(users) || users.length === 0) break

                users.forEach(function (u) {
                  if (u && u.id && u.username) cacheUser(u.id, u.global_name || u.username)
                })

                if (targetUser) {
                  if (users.some(function (u) { return u.id === targetUser })) {
                    foundTarget = true
                    break
                  }
                } else {
                  for (let ui = 0; ui < users.length; ui++) {
                    collected.push({ id: users[ui].id, username: users[ui].username })
                    if (collected.length >= maxUsersPerReaction) break
                  }
                  if (collected.length >= maxUsersPerReaction) break
                }

                if (users.length < 100) break
                after = users[users.length - 1].id
              }

              if (targetUser && foundTarget) {
                hits.push({
                  messageId: m.id,
                  channelId: targetChannel,
                  channel: channelLabel(targetChannel),
                  msgAt: m.timestamp || null,
                  emoji: emojiDisplay(r.emoji),
                  kind: rxType === 1 ? 'burst' : 'normal',
                  user: resolveUsername(targetUser),
                  userId: targetUser,
                  link: msgLink(guildId, targetChannel, m.id),
                })
                report()
                if (stopOnFirst) break outer
              } else if (!targetUser && collected.length > 0) {
                hits.push({
                  messageId: m.id,
                  channelId: targetChannel,
                  channel: channelLabel(targetChannel),
                  msgAt: m.timestamp || null,
                  emoji: emojiDisplay(r.emoji),
                  kind: rxType === 1 ? 'burst' : 'normal',
                  count: collected.length,
                  users: collected,
                  link: msgLink(guildId, targetChannel, m.id),
                })
                report()
                if (stopOnFirst) break outer
              }
            }
          }
        }

        if (batch.length < batchSize) break
        before = batch[batch.length - 1].id
      }
    } catch (err) {
      if (err && err.aborted) aborted = true
      else if (err && err.fatal) error = 'HTTP ' + err.status + ' (' + err.url + ')'
      else error = String((err && err.message) || err)
    } finally {
      state.scanning = false
      notifyUI()
    }

    const result = {
      ok: !error,
      aborted: aborted,
      error: error,
      channel: channelLabel(targetChannel),
      channelId: targetChannel,
      scannedMessages: scannedMessages,
      apiRequests: apiRequests,
      hitsCount: hits.length,
      hits: hits,
      range: !error && !aborted && !truncated && !state.abortScan && newest ? { newest: newest, oldest: oldest } : null,
    }
    state.lastScan = result
    if (state.config.persistHistory) scheduleSave(targetV)
    notifyUI()
    return result
  }

  function stopScan() {
    state.cancelServer = true
    state.abortScan = true
  }

  function clearHistory(v) {
    state.events = []
    state.recentKeys.clear()
    state.lastScan = null
    stopScan()
    state.searches = {}
    state.counts = { add: 0, addMany: 0, remove: 0, removeEmoji: 0, removeAll: 0, deduped: 0 }
    saveStateNow(v)
    notifyUI()
  }

  function openLink(v, url) {
    try {
      const RN = (v && v.react && v.react.ReactNative) || globalThis.ReactNative
      if (RN && RN.Linking && isFn(RN.Linking.openURL)) RN.Linking.openURL(url)
    } catch (e) {}
  }

  function copyText(v, text) {
    try {
      const RN = (v && v.react && v.react.ReactNative) || globalThis.ReactNative
      if (RN && RN.Clipboard && isFn(RN.Clipboard.setString)) return RN.Clipboard.setString(text)
      if (v && v.discord && v.discord.native && v.discord.native.Clipboard && isFn(v.discord.native.Clipboard.setString)) {
        return v.discord.native.Clipboard.setString(text)
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && isFn(navigator.clipboard.writeText)) {
        return navigator.clipboard.writeText(text)
      }
    } catch (e) {}
  }

  // --- Server-wide search ---
  function searchableChannels(guildId) {
    const Store = state.deps.ChannelStore
    const map = safeGet(function () { return Store.getMutableGuildChannelsForGuild(guildId) }, {})
    const flux = runtimeV.discord.flux
    const Perms = safeGet(function () {
      return isFn(flux.Stores.get) ? flux.Stores.get('PermissionStore') : flux.Stores.PermissionStore
    }) || safeGet(function () { return flux.getStore('PermissionStore') })
    return Object.values(map)
      .filter(function (c) {
        // text, voice, announcement, stage, forum and media channels
        if ([0, 2, 5, 13, 15, 16].indexOf(c.type) === -1) return false
        // VIEW_CHANNEL + READ_MESSAGE_HISTORY
        return safeGet(function () { return Perms.can(BigInt(1024), c) && Perms.can(BigInt(65536), c) }, true)
      })
      .sort(function (a, b) {
        // most recently active first (longer snowflake = newer)
        const x = String(a.lastMessageId || '')
        const y = String(b.lastMessageId || '')
        return y.length - x.length || (y > x ? 1 : y < x ? -1 : 0)
      })
  }

  // active and archived threads / forum posts of one channel, most recent first
  async function listThreads(v, parentId) {
    const res = await apiGet(
      v,
      '/channels/' + parentId + '/threads/search',
      { sort_by: 'last_message_time', sort_order: 'desc', limit: 25 },
      { delayMs: 150, maxRetries: 2 }
    )
    return res && Array.isArray(res.threads) ? res.threads : []
  }

  async function scanServer(v, opts) {
    if (state.scanning || state.serverScanning) return { ok: false, error: t(v, 'errRunning') }
    ensureDeps(v)
    const mode = opts.guildId ? opts.mode || 'quick' : 'here'
    const list = mode === 'here' ? [{ id: opts.channelId }] : searchableChannels(opts.guildId)
    // quick mode: only chats with a message in the last 24 h
    const recent = function (lastId) {
      if (mode !== 'quick') return true
      return Number(lastId) / 4194304 + 1420070400000 > Date.now() - 86400000
    }
    const depth = mode === 'here' ? 500 : mode === 'quick' ? 25 : state.config.serverDepth
    const out = { done: 0, total: 0, requests: 0, skipped: 0, threads: 0, threadErrors: 0, limited: false, hits: [], ranges: {}, error: null }
    const budget = 1500
    // forum and media channels hold no messages themselves, only posts
    const queue = list.filter(function (c) {
      return c.type !== 15 && c.type !== 16 && (mode === 'here' || recent(c.lastMessageId))
    })
    const parents = mode !== 'here'
      ? list.filter(function (c) { return [0, 5, 15, 16].indexOf(c.type) !== -1 })
      : []
    out.total = queue.length + parents.length
    let next = 0
    let nextParent = 0
    state.serverScanning = true
    state.cancelServer = false

    const stopped = function () {
      return state.cancelServer || Boolean(out.error) || out.requests >= budget
    }
    const report = function () {
      if (isFn(opts.onProgress)) opts.onProgress(Object.assign({}, out))
    }

    // step 1: find the threads and add them to the queue
    const finder = async function () {
      while (nextParent < parents.length && !stopped()) {
        const parent = parents[nextParent++]
        try {
          out.requests++
          const threads = await listThreads(v, parent.id)
          const wanted = threads.filter(function (th) { return recent(th.last_message_id) })
          wanted.forEach(function (th) {
            state.threadNames.set(th.id, '#' + th.name)
            queue.push({ id: th.id })
          })
          out.threads += wanted.length
          out.total += wanted.length
          out.done++
        } catch (e) {
          out.threadErrors++
          out.skipped++
          if (e && e.status === 429) out.error = 'HTTP 429'
        }
        report()
      }
    }

    // step 2: scan channels and threads
    const worker = async function () {
      while (next < queue.length && !stopped()) {
        const channelId = queue[next].id
        const pending = scanChannel(v, {
          fromServer: true,
          channelId: queue[next].id,
          guildId: opts.guildId,
          emoji: opts.emoji,
          userId: opts.userId,
          maxMessages: depth,
          delayMs: 150,
          maxRequests: mode === 'here' ? budget : Math.ceil((budget - out.requests) / 4),
        })
        next++
        const res = await pending
        if (res.range) out.ranges[channelId] = res.range
        out.requests += res.apiRequests || 0
        out.hits = out.hits.concat(res.hits || [])
        if (res.ok) out.done++
        else out.skipped++
        // still rate limited after retries: stop
        if (res.error && res.error.indexOf('HTTP 429') === 0) out.error = res.error
        report()
      }
    }

    try {
      await Promise.all([finder(), finder(), finder(), finder()])
      await Promise.all([worker(), worker(), worker(), worker()])
      out.limited = out.requests >= budget
    } finally {
      state.serverScanning = false
    }
    return out
  }

  // --- In-app jump ---
  function findModule(v, props) {
    const finders = safeGet(function () { return v.modules.finders })
    return safeGet(function () {
      const mod = unwrap(finders.lookupModule(finders.filters.withProps.apply(null, props)))
      return mod && isFn(mod[props[0]]) ? mod : mod && mod.default
    })
  }

  // Settings is a screen of the root navigator, not only a modal
  function closeSettings(v, done) {
    safeGet(function () { findModule(v, ['popAllModals', 'pushModal']).popAllModals() })
    try {
      const ref = findModule(v, ['getRootNavigationRef']).getRootNavigationRef()
      const root = ref.getRootState()
      const names = []
      for (let st = root; st && st.routes; st = st.routes[st.index || 0].state) {
        names.push(st.routes.map(function (r) { return r.name }).join('>'))
      }
      state.lastRoutes = names
      if (root.index > 0) ref.dispatch({ type: 'POP_TO_TOP' })
      // settings pages are nested: one goBack only leaves the last one
      const back = function (left) {
        if (left > 0 && safeGet(function () { return ref.canGoBack() })) {
          safeGet(function () { ref.goBack() })
          setTimeout(function () { back(left - 1) }, 100)
        } else done()
      }
      back(8)
    } catch (e) {
      console.warn('[Reaction Tracker] could not close settings', e)
      done()
    }
  }

  // The chat rows are recoloured on their way to the native list
  const HIGHLIGHT_MS = 3000
  let jumpSeq = 0
  let endHighlight = null

  function highlight(v, channelId, messageId) {
    ensureDeps(v)
    if (endHighlight) endHighlight()
    const finders = v.modules.finders
    const RN = v.react.ReactNative
    const blue = {
      backgroundColor: RN.processColor('rgba(88,101,242,0.25)'),
      gutterColor: RN.processColor('#5865f2'),
    }
    const targets = []
    const seen = new Set()
    // the hook may stay in place if something else wrapped it, so it also gets switched off
    let active = true
    const pairs = safeGet(function () { return finders.lookupModules(finders.filters.withProps('updateRows')) }) || []
    // Hermes shares loop variables between closures, so a for loop would use the last value everywhere
    Array.from(pairs).forEach(function (pair) {
      const obj = Array.isArray(pair) ? pair[0] : pair
      if (!obj || seen.has(obj) || !isFn(obj.updateRows)) return
      seen.add(obj)
      const orig = obj.updateRows
      const hooked = function (...args) {
        const rows = args[1] && args[1].rows
        if (active && Array.isArray(rows)) {
          args[1] = Object.assign({}, args[1], {
            rows: rows.map(function (r) {
              return r && r.message && r.message.id === messageId ? Object.assign({}, r, { backgroundHighlight: blue }) : r
            }),
          })
        }
        return orig.apply(this, args)
      }
      safeGet(function () { obj.updateRows = hooked })
      if (obj.updateRows === hooked) targets.push({ obj: obj, orig: orig, hooked: hooked })
    })
    if (!targets.length) {
      console.warn('[Reaction Tracker] chat rows not found, no highlight')
      return
    }

    // an invisible character in the text, on this phone only, makes the row redraw
    let original = null
    let marked = null
    const current = function () {
      return safeGet(function () { return v.discord.flux.Stores.MessageStore.getMessage(channelId, messageId) })
    }
    const setContent = function (content) {
      try {
        // on some builds the dispatcher is not on v.discord.flux
        const fd = state.deps.FluxDispatcher || v.discord.flux.FluxDispatcher
        fd.dispatch({ type: 'MESSAGE_UPDATE', message: { id: messageId, channel_id: channelId, content: content }, log_edit: false })
      } catch (e) {
        console.warn('[Reaction Tracker] highlight redraw failed', e)
      }
    }
    const mark = function () {
      const message = current()
      if (!message || typeof message.content !== 'string') return false
      original = message.content
      marked = original + '\u200B'
      setContent(marked)
      return true
    }
    // leaves the text alone if the message was really edited meanwhile
    const unmark = function () {
      const message = current()
      if (marked !== null && message && message.content === marked) setContent(original)
    }

    let startTimer = null
    let endTimer = null
    const end = function () {
      clearTimeout(startTimer)
      clearTimeout(endTimer)
      endHighlight = null
      active = false
      targets.forEach(function (x) { if (x.obj.updateRows === x.hooked) x.obj.updateRows = x.orig })
      unmark()
    }
    endHighlight = end
    // old messages take a moment to load after the jump
    const begin = function (left) {
      if (mark() || left <= 0) endTimer = setTimeout(end, HIGHLIGHT_MS)
      else startTimer = setTimeout(function () { begin(left - 1) }, 300)
    }
    startTimer = setTimeout(function () { begin(15) }, 700)
  }

  function jumpTo(v, link, afterSettings) {
    const seq = ++jumpSeq
    const parts = link.split('/channels/')[1].split('/')
    const channelId = parts[1]
    const messageId = parts[2]
    if (state.fromSettings) {
      state.fromSettings = false
      // let the screens close before moving to the message
      return closeSettings(v, function () {
        setTimeout(function () { jumpTo(v, link, true) }, 400)
      })
    }
    try {
      const router = findModule(v, ['transitionToChannel', 'transitionToThread'])
      const messages = findModule(v, ['jumpToMessage'])
      if (router && messages) {
        router.transitionToChannel(channelId)
        // wait for the channel to be on screen, otherwise the flash is lost
        setTimeout(function () {
          // a newer jump replaces this one
          if (seq !== jumpSeq) return
          try {
            highlight(v, channelId, messageId)
            messages.jumpToMessage({ channelId: channelId, messageId: messageId, flash: false, jumpType: 'ANIMATED' })
          } catch (e) {
            console.warn('[Reaction Tracker] highlight failed', e)
          }
        }, afterSettings ? 1500 : 600)
        return
      }
      const navigation = findModule(v, ['transitionTo', 'replaceWith'])
      if (navigation) return navigation.transitionTo('/channels/' + parts.join('/'))
      throw new Error('no navigation module')
    } catch (e) {
      console.warn('[Reaction Tracker] jump failed', e)
      copyText(v, link)
      showDiscordAlert(v, 'Reaction Tracker', t(v, 'jumpFail'), [{ text: 'OK' }])
    }
  }

  // --- Saved searches: they keep running and stay visible after the panel closes ---
  function newerOrSame(a, b) {
    return a.length > b.length || (a.length === b.length && a >= b)
  }

  function mergeHits(old, fresh, covered, emoji) {
    const map = new Map()
    old.forEach(function (h) { map.set(h.messageId + h.emoji, Object.assign({}, h, { isNew: false })) })
    fresh.forEach(function (h) {
      const key = h.messageId + h.emoji
      const known = map.get(key)
      const range = covered[h.channelId + '|'] || covered[h.channelId + '|' + emoji]
      const isNew = !known && Boolean(range) &&
        newerOrSame(h.messageId, range.oldest) && newerOrSame(range.newest, h.messageId)
      map.set(key, Object.assign({}, h, { isNew: isNew }))
    })
    return Array.from(map.values())
      .sort(function (x, y) { return Number(y.isNew) - Number(x.isNew) || String(y.msgAt).localeCompare(String(x.msgAt)) })
      .slice(0, 200)
  }

  async function startSearch(v, target) {
    if (state.serverScanning || state.scanning) return
    const id = target.userId
    const prev = state.searches[id] || {}
    const old = prev.hits || []
    const covered = prev.covered || {}
    const emoji = String(target.emoji || '').trim()
    delete state.searches[id]
    const entry = (state.searches[id] = { busy: true, done: 0, total: 0, hits: old, covered: covered, at: Date.now() })
    // keep the 10 most recent people
    Object.keys(state.searches)
      .sort(function (a, b) { return state.searches[b].at - state.searches[a].at })
      .slice(10)
      .forEach(function (k) { delete state.searches[k] })

    const update = function (res) {
      Object.assign(entry, {
        done: res.done, total: res.total, limited: res.limited, error: res.error,
        hits: mergeHits(old, res.hits || [], covered, emoji),
      })
      const next = Object.assign({}, covered)
      Object.keys(res.ranges || {}).forEach(function (cid) { next[cid + '|' + emoji] = res.ranges[cid] })
      entry.covered = next
      if (state.config.persistHistory) scheduleSave(v)
      notifyUI()
    }
    notifyUI()
    try {
      update(await scanServer(v, Object.assign({ onProgress: update }, target)))
    } catch (e) {
      entry.error = String((e && e.message) || e)
    }
    entry.busy = false
    saveStateNow(v)
    notifyUI()
  }

  // --- Names, profiles, servers ---
  function askName(v, userId) {
    if (state.namesAsked.has(userId)) return
    state.namesAsked.add(userId)
    const save = function (u) {
      const name = u && (u.globalName || u.global_name || u.username)
      if (!name) throw new Error('no name')
      cacheUser(userId, name)
      notifyUI()
    }
    const viaRest = function () {
      return state.deps.RestAPI.get({ url: '/users/' + userId }).then(function (res) { save(res && res.body) })
    }
    const actions = findModule(v, ['getUser', 'fetchProfile'])
    const first = actions
      ? Promise.resolve().then(function () { return actions.getUser(userId) }).then(save).catch(viaRest)
      : Promise.resolve().then(viaRest)
    first.catch(function (e) {
      console.warn('[Reaction Tracker] no name for ' + userId, (e && (e.status || e.message)) || e)
    })
  }

  // server nickname, else display name, else username
  function nameOf(v, userId, guildId) {
    const nick = safeGet(function () { return state.deps.GuildMemberStore.getNick(guildId, userId) })
    if (nick) return nick
    const name = resolveUsername(userId)
    if (name === userId) askName(v, userId)
    return name
  }

  function findProfileOpener(v) {
    const mod = safeGet(function () {
      const metro = v.modules.metro
      if (metro && metro.isModuleInitialized && metro.isModuleInitialized(16334)) {
        return metro.getInitializedModuleExports(16334)
      }
      const req = globalThis.__r || globalThis.metroRequire
      return req ? req(16334) : null
    })
    if (!mod || !isFn(mod.openUserProfile)) return null
    return { fn: function (payload) { return mod.openUserProfile(payload) }, how: '16334:openUserProfile' }
  }

  async function openProfile(v, userId) {
    const opener = findProfileOpener(v)
    if (!opener) {
      console.warn('[Reaction Tracker] profile function not found')
      return 'not found'
    }
    try {
      // the profile sheet needs the user to be loaded
      const loaded = safeGet(function () { return state.deps.UserStore.getUser(userId) })
      const actions = loaded ? null : findModule(v, ['getUser', 'fetchProfile'])
      if (actions) await Promise.resolve(actions.getUser(userId)).catch(function () {})
      const channelId = safeGet(function () { return state.deps.SelectedChannelStore.getChannelId() })
      const guildId = safeGet(function () { return v.discord.flux.Stores.SelectedGuildStore.getGuildId() })
      const payload = { userId: userId }
      if (guildId) payload.guildId = guildId
      if (channelId) payload.channelId = channelId
      await opener.fn(payload)
      console.log('[Reaction Tracker] profile opened with ' + opener.how)
      return 'called ' + opener.how
    } catch (e) {
      console.warn('[Reaction Tracker] profile failed', e)
      return 'error ' + opener.how + ': ' + String((e && e.message) || e)
    }
  }

  function guildInfo(link) {
    const id = link.split('/channels/')[1].split('/')[0]
    if (id === '@me') return { name: t(runtimeV, 'dmLabel') }
    const g = safeGet(function () { return state.deps.GuildStore.getGuild(id) })
    return {
      name: (g && g.name) || id,
      icon: g && g.icon ? 'https://cdn.discordapp.com/icons/' + id + '/' + g.icon + '.png?size=64' : null,
    }
  }

  // --- UI kit ---
  function uiKit(v) {
    const RN = v.react.ReactNative
    const h = v.react.React.createElement
    const c = {
      text: themeColor(v, ['TEXT_DEFAULT', 'TEXT_NORMAL'], '#f2f3f5'),
      muted: themeColor(v, ['TEXT_MUTED'], '#949ba4'),
      card: themeColor(v, ['BACKGROUND_SECONDARY', 'BACKGROUND_SURFACE_HIGH'], '#2b2d31'),
      track: themeColor(v, ['BACKGROUND_TERTIARY', 'INPUT_BACKGROUND'], '#1e1f22'),
      brand: themeColor(v, ['BUTTON_FILLED_BRAND_BACKGROUND', 'BRAND_500'], '#5865f2'),
      danger: themeColor(v, ['STATUS_DANGER'], '#da373c'),
    }
    const text = function (value, size, color, weight, key) {
      return h(RN.Text, { key: key, style: { fontSize: size, color: color, fontWeight: weight || '400' } }, value)
    }
    return {
      c: c,
      title: function (value, sub) {
        return h(RN.View, { style: { gap: 2 } }, text(value, 20, c.text, '700'), text(sub, 13, c.muted))
      },
      label: function (value) { return text(value, 13, c.muted, '600') },
      note: function (value) { return text(value, 12, c.muted) },
      card: function () {
        const children = Array.prototype.slice.call(arguments)
        return h.apply(null, [RN.View, { style: { backgroundColor: c.card, borderRadius: 16, padding: 14, gap: 12 } }].concat(children))
      },
      segmented: function (options, value, onChange) {
        return h(
          RN.View,
          { style: { flexDirection: 'row', backgroundColor: c.track, borderRadius: 12, padding: 3 } },
          options.map(function (o) {
            const on = o[0] === value
            return h(
              RN.Pressable,
              {
                key: o[0],
                onPress: function () { onChange(o[0]) },
                style: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: on ? c.brand : 'transparent' },
              },
              text(o[1], 13, on ? '#ffffff' : c.muted, '600')
            )
          })
        )
      },
      button: function (key, label, color, onPress) {
        return h(
          RN.Pressable,
          {
            key: key,
            onPress: onPress,
            style: function (s) {
              return { alignItems: 'center', padding: 13, borderRadius: 14, backgroundColor: color, opacity: s && s.pressed ? 0.7 : 1 }
            },
          },
          text(label, 15, '#ffffff', '600')
        )
      },
      mention: function (name, onPress) {
        return h(
          RN.Pressable,
          {
            key: 'mention',
            onPress: onPress,
            style: { alignSelf: 'flex-start', backgroundColor: 'rgba(88,101,242,0.3)', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
          },
          text('@' + name, 15, '#c9cdfb', '600')
        )
      },
      // o: emoji, link, sub, onPress, and optionally user + onUser
      reaction: function (key, o) {
        const custom = String(o.emoji).match(/^<a?:([^:]+):(\d+)>$/)
        const icon = custom && RN.Image
          ? h(RN.Image, { source: { uri: 'https://cdn.discordapp.com/emojis/' + custom[2] + '.png?size=64' }, style: { width: 28, height: 28 } })
          : text(custom ? ':' + custom[1] + ':' : o.emoji, custom ? 10 : 24, c.text)
        const guild = guildInfo(o.link)
        const channel = channelObj(o.link.split('/')[5])
        let sub = o.sub
        let voiceIcon = null
        if (channel && (channel.type === 2 || channel.type === 13)) {
          const asset = safeGet(function () {
            return runtimeV.assets.getAssetIdByName(channel.type === 13 ? 'StageIcon' : 'VoiceNormalIcon')
          })
          sub = sub.replace(/^#/, '')
          if (asset && RN.Image) voiceIcon = h(RN.Image, { source: asset, style: { width: 14, height: 14, tintColor: c.muted } })
          else sub = '\uD83D\uDD0A ' + sub
        }
        return h(
          RN.Pressable,
          {
            key: key,
            onPress: o.onPress,
            style: function (s) {
              return { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, backgroundColor: c.card, opacity: s && s.pressed ? 0.7 : 1 }
            },
          },
          h(RN.View, { style: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.track, alignItems: 'center', justifyContent: 'center' } }, icon),
          h(
            RN.View,
            { style: { flex: 1, gap: 3 } },
            o.user ? this.mention(o.user, o.onUser) : null,
            h(
              RN.View,
              { style: { flexDirection: 'row', alignItems: 'center', gap: 5 } },
              guild.icon && RN.Image ? h(RN.Image, { source: { uri: guild.icon }, style: { width: 16, height: 16, borderRadius: 5 } }) : null,
              text(guild.name, 13, c.text, '600')
            ),
            h(
              RN.View,
              { style: { flexDirection: 'row', alignItems: 'center', gap: 4 } },
              voiceIcon,
              text(sub, 12, c.muted)
            )
          ),
          o.time ? h(RN.View, { style: { alignSelf: 'flex-start' } }, text(o.time, 12, c.muted)) : null,
          o.isNew
            ? h(RN.View, { style: { backgroundColor: 'rgba(35,165,90,0.25)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 } }, text(t(runtimeV, 'isNew'), 11, '#3ba55d', '700'))
            : null
        )
      },
    }
  }

  // --- Message long-press entry ---
  const WINDOWS = [[15, '15 min'], [60, '1 h'], [360, '6 h'], [1440, '24 h']]

  function UserReactionsSheet(props) {
    const v = runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const h = React.createElement
    const ui = uiKit(v)
    const mins = React.useState(1440)
    const all = React.useState(false)
    const mode = React.useState(props.guildId ? 'quick' : 'here')
    const emoji = React.useState('')
    const tick = React.useState(0)

    React.useEffect(function () {
      const rerender = function () { tick[1](function (n) { return n + 1 }) }
      state.uiListeners.add(rerender)
      return function () { state.uiListeners.delete(rerender) }
    }, [])

    const hide = function () { v.discord.actions.ActionSheetActionCreators.hideActionSheet() }
    const open = function (link) {
      return function () {
        hide()
        jumpTo(v, link)
      }
    }

    const found = state.searches[props.userId]
    const busy = Boolean(found && found.busy)
    const search = function () {
      if (busy) return stopScan()
      startSearch(v, { guildId: props.guildId, channelId: props.channelId, userId: props.userId, mode: mode[0], emoji: emoji[0].trim() })
    }
    const name = nameOf(v, props.userId, props.guildId)

    const live = findEvents({ userId: props.userId, minutes: mins[0], limit: 30 }, v)
    const ratio = found && found.total ? found.done / found.total : 0

    return h(
      v.discord.design.Design.ActionSheet,
      null,
      h(
        RN.View,
        { style: { padding: 16, gap: 12 } },
        ui.title(t(v, 'sheetTitle', { user: name }), t(v, 'sheetSub')),
        ui.mention(name, function () {
          hide()
          // let this panel finish closing, or it takes the profile down with it
          setTimeout(function () { openProfile(v, props.userId) }, 400)
        }),
        ui.label(t(v, 'liveTitle')),
        ui.segmented(WINDOWS, mins[0], mins[1]),
        live.length
          ? live.slice(0, all[0] ? 30 : 3).map(function (ev, i) {
              return ui.reaction('live' + i, { emoji: ev.emoji, link: ev.link, sub: ev.channel + ', ' + ev.at, onPress: open(ev.link) })
            })
          : ui.card(ui.note(t(v, 'empty'))),
        live.length > 3
          ? ui.button('more', t(v, all[0] ? 'less' : 'more', { n: live.length }), ui.c.card, function () { all[1](!all[0]) })
          : null,
        ui.label(t(v, 'deeper')),
        props.guildId
          ? ui.segmented([['quick', t(v, 'quick')], ['here', t(v, 'here')], ['full', t(v, 'full')]], mode[0], mode[1])
          : null,
        ui.note(t(v, mode[0] + 'Sub', { n: state.config.serverDepth })),
        h(RN.TextInput, {
          value: emoji[0],
          onChangeText: emoji[1],
          placeholder: t(v, 'emojiPh'),
          placeholderTextColor: ui.c.muted,
          style: { color: ui.c.text, backgroundColor: ui.c.track, borderRadius: 12, padding: 12 },
        }),
        ui.button('search', t(v, busy ? 'stop' : 'launch'), busy ? ui.c.danger : ui.c.brand, search),
        !busy && state.serverScanning ? ui.note(t(v, 'errRunning')) : null,
        busy
          ? h(
              RN.View,
              { style: { height: 6, borderRadius: 3, backgroundColor: ui.c.track, overflow: 'hidden' } },
              h(RN.View, { style: { height: 6, width: Math.round(ratio * 100) + '%', backgroundColor: ui.c.brand } })
            )
          : null,
        found ? ui.note(found.error || t(v, 'progress', { done: found.done, total: found.total, hits: found.hits.length })) : null,
        found && found.limited ? ui.note(t(v, 'limited')) : null,
        found && found.hits.length ? ui.label(t(v, 'older')) : null,
        found
          ? found.hits.slice(0, 30).map(function (hit, i) {
              const date = hit.msgAt ? new Date(hit.msgAt).toLocaleString() : '?'
              return ui.reaction('hit' + i, { emoji: hit.emoji, link: hit.link, sub: hit.channel + ', ' + t(v, 'sentAt', { date: date }), isNew: hit.isNew, onPress: open(hit.link) })
            })
          : null,
        found && !busy && !found.hits.length ? ui.note(t(v, 'noHits')) : null
      )
    )
  }

  function addSheetRow(v, groups, props) {
    state.fromSettings = false
    const message = props && props.message
    const author = message && message.author
    if (!author || !Array.isArray(groups)) return
    if (groups.some(function (g) { return g && g.key === 'rx-tracker' })) return

    const h = v.react.React.createElement
    const Row = v.discord.design.Design.ActionSheetRow
    const sheets = v.discord.actions.ActionSheetActionCreators
    const name = author.globalName || author.username

    groups.unshift(
      h(
        Row.Group,
        { key: 'rx-tracker' },
        h(Row, {
          label: t(v, 'sheetTitle', { user: name }),
          onPress: function () {
            sheets.hideActionSheet()
            const channelId = message.channel_id || message.channelId
            sheets.openLazy(Promise.resolve({ default: UserReactionsSheet }), 'ReactionTrackerSheet', {
              userId: author.id,
              name: name,
              channelId: channelId,
              guildId: resolveGuildId(null, channelId),
            })
          },
        })
      )
    )
  }

  // Own hook on the message menu: no patcher library, no Valenced patcher
  function hookMessageSheet(v) {
    const sheets = v.discord.actions && v.discord.actions.ActionSheetActionCreators
    if (!sheets || !isFn(sheets.openLazy)) throw new Error('openLazy not found')
    const Row = v.discord.design.Design.ActionSheetRow
    const original = sheets.openLazy
    const restores = []
    const patched = new WeakSet()
    const wrappedTypes = new WeakMap()
    let active = true
    let current = null

    // the array holding the menu's row groups
    function findGroups(node, depth) {
      if (!node || depth > 12) return null
      if (Array.isArray(node)) {
        const isGroup = node.some(function (n) {
          return n && n.type && (n.type === Row.Group || n.type.name === 'ActionSheetRowGroup')
        })
        if (isGroup) return node
        for (let i = 0; i < node.length; i++) {
          const hit = findGroups(node[i], depth + 1)
          if (hit) return hit
        }
        return null
      }
      return node.props ? findGroups(node.props.children, depth + 1) : null
    }

    function inject(tree) {
      try {
        const groups = active && current && findGroups(tree, 0)
        if (groups) addSheetRow(v, groups, current)
        return Boolean(groups)
      } catch (e) {
        console.warn('[Reaction Tracker] menu entry failed', e)
        return false
      }
    }

    function wrapRender(render) {
      return function () {
        const tree = render.apply(this, arguments)
        // rows can be one component deeper
        if (!inject(tree) && tree && isFn(tree.type)) {
          let inner = wrappedTypes.get(tree.type)
          if (!inner) {
            const type = tree.type
            inner = function () {
              const out = type.apply(this, arguments)
              inject(out)
              return out
            }
            wrappedTypes.set(type, inner)
          }
          return Object.assign({}, tree, { type: inner })
        }
        return tree
      }
    }

    function patchModule(mod) {
      const memo = mod && mod.default && typeof mod.default === 'object'
      const parent = memo ? mod.default : mod
      const key = memo ? 'type' : 'default'
      if (!parent || !isFn(parent[key]) || patched.has(parent)) return
      const before = parent[key]
      const wrapper = wrapRender(before)
      parent[key] = wrapper
      patched.add(parent)
      restores.push(function () {
        if (parent[key] === wrapper) parent[key] = before
      })
    }

    const hooked = function (sheet, key, props) {
      if (active && key === 'MessageLongPressActionSheet') {
        current = props
        if (sheet && isFn(sheet.then)) {
          sheet.then(patchModule).catch(function (e) {
            console.warn('[Reaction Tracker] menu hook failed', e)
          })
        }
      }
      return original.apply(this, arguments)
    }
    sheets.openLazy = hooked

    return function () {
      active = false
      restores.forEach(function (fn) { try { fn() } catch (e) {} })
      if (sheets.openLazy === hooked) sheets.openLazy = original
    }
  }

  // --- Lifecycle ---
  function unsubscribeAll() {
    const fd = state.deps.FluxDispatcher
    if (!fd || !state.subscribed) return
    SUBS.forEach(function (pair) {
      try {
        fd.unsubscribe(pair[0], pair[1])
      } catch (e) {}
    })
    state.subscribed = false
  }

  function stopPlugin() {
    if (endHighlight) endHighlight()
    state.abortScan = true
    state.cancelServer = true
    state.running = false
    if (state.unpatchSheet) {
      state.unpatchSheet()
      state.unpatchSheet = null
    }
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    saveStateNow(runtimeV)
    unsubscribeAll()
    if (typeof globalThis !== 'undefined') {
      try { delete globalThis.__rxPlugin } catch (e) {}
      try {
        if (globalThis.__rxPluginStop === stopPlugin) delete globalThis.__rxPluginStop
      } catch (e) {}
    }
    notifyUI()
  }

  // --- Settings ---
  function openUser(v, userId) {
    state.fromSettings = true
    ensureDeps(v)
    const deps = state.deps
    v.discord.actions.ActionSheetActionCreators.openLazy(Promise.resolve({ default: UserReactionsSheet }), 'ReactionTrackerSheet', {
      userId: userId,
      name: resolveUsername(userId),
      guildId: safeGet(function () { return deps.SelectedGuildStore.getGuildId() }),
      channelId: safeGet(function () { return deps.SelectedChannelStore.getChannelId() }),
    })
  }

  function SettingsView(props) {
    const v = getV(props && props.api) || runtimeV
    const React = v && v.react && v.react.React
    const RN = v && v.react && v.react.ReactNative
    if (!React || !RN) return null
    if (props && props.api && props.api.jsonStorage) fallbackStorage = props.api.jsonStorage

    const h = React.createElement
    const ui = uiKit(v)
    const tick = React.useState(0)
    const id = React.useState('')
    const all = React.useState(false)

    React.useEffect(function () {
      const rerender = function () { tick[1](function (n) { return n + 1 }) }
      state.uiListeners.add(rerender)
      return function () { state.uiListeners.delete(rerender) }
    }, [])

    const Design = v.discord.design.Design
    // first icon name this Discord build knows, or no icon
    const icon = function (names) {
      const Icon = safeGet(function () { return Design.TableRow.Icon })
      if (!Icon) return undefined
      for (let i = 0; i < names.length; i++) {
        const source = safeGet(function () { return v.assets.getAssetIdByName(names[i]) })
        if (source) return h(Icon, { source: source })
      }
      return undefined
    }
    const toggle = function (key, title, sub, icons) {
      return h(Design.TableSwitchRow, {
        key: key,
        icon: icon(icons),
        label: t(v, title),
        subLabel: t(v, sub),
        value: Boolean(state.config[key]),
        onValueChange: function (value) {
          const patch = {}
          patch[key] = value
          updateConfig(v, patch)
        },
      })
    }
    const choice = function (key, options) {
      return ui.segmented(options, state.config[key], function (value) {
        const patch = {}
        patch[key] = value
        updateConfig(v, patch)
      })
    }
    const confirmClear = function () {
      showDiscordAlert(v, t(v, 'clearTitle'), t(v, 'clearBody'), [
        { text: t(v, 'clearConfirm'), variant: 'primary', onPress: function () { clearHistory(v) } },
        { text: t(v, 'cancelBtn') },
      ])
    }

    // latest reaction of each recently seen person
    const people = new Map()
    findEvents({ limit: 200 }, v).forEach(function (ev) {
      if (!people.has(ev.userId) && people.size < 20) people.set(ev.userId, ev)
    })

    const section = function (title) {
      return h(
        RN.View,
        { style: { borderTopWidth: 1, borderTopColor: ui.c.card, paddingTop: 16, marginTop: 8 } },
        h(RN.Text, { style: { color: ui.c.text, fontSize: 18, fontWeight: '700' } }, t(v, title))
      )
    }

    return h(
      RN.ScrollView,
      { style: { flex: 1 }, contentContainerStyle: { padding: 16, gap: 12, paddingBottom: 48 } },
      ui.title(t(v, state.subscribed && state.config.trackLive ? 'status_on' : 'status_off'), t(v, 'seen', { n: state.events.length })),

      section('secSettings'),
      h(
        Design.TableRowGroup,
        null,
        toggle('trackLive', 'live', 'liveSub', ['ReactionIcon', 'ic_add_reaction']),
        toggle('persistHistory', 'keep', 'keepSub', ['ClockIcon', 'ic_clock']),
        toggle('ignoreBots', 'ignoreBots', 'ignoreBotsSub', ['RobotIcon', 'ic_robot_24px']),
        toggle('ignoreSelf', 'ignoreSelf', 'ignoreSelfSub', ['UserIcon', 'ic_profile_24px'])
      ),
      ui.label(t(v, 'history')),
      choice('retentionHours', [[1, '1 h'], [6, '6 h'], [24, '24 h']]),
      ui.label(t(v, 'depth')),
      choice('serverDepth', [[25, '25'], [50, '50'], [100, '100']]),
      ui.button('clear', t(v, 'clear'), ui.c.danger, confirmClear),

      section('secSearch'),
      ui.label(t(v, 'person')),
      ui.card(
        h(RN.TextInput, {
          value: id[0],
          onChangeText: id[1],
          keyboardType: 'numeric',
          placeholder: t(v, 'phId'),
          placeholderTextColor: ui.c.muted,
          style: { color: ui.c.text, backgroundColor: ui.c.track, borderRadius: 12, padding: 12 },
        }),
        ui.button('open', t(v, 'open'), ui.c.brand, function () {
          if (/^\d{15,22}$/.test(id[0].trim())) openUser(v, id[0].trim())
        })
      ),
      ui.label(t(v, 'recent')),
      Array.from(people.values()).slice(0, all[0] ? 20 : 3).map(function (ev) {
        return ui.reaction(ev.userId, {
          emoji: ev.emoji,
          link: ev.link,
          user: nameOf(v, ev.userId, ev.link.split('/')[4]),
          sub: ev.channel,
          time: ev.at,
          onUser: function () { openProfile(v, ev.userId) },
          onPress: function () { openUser(v, ev.userId) },
        })
      }),
      people.size > 3
        ? ui.button('more', t(v, all[0] ? 'less' : 'more', { n: people.size }), ui.c.card, function () { all[1](!all[0]) })
        : null
    )
  }

  exports.default = plugin({
    SettingsComponent: SettingsView,
    start: function (api) {
      try {
        if (typeof globalThis !== 'undefined' && isFn(globalThis.__rxPluginStop)) {
          try { globalThis.__rxPluginStop() } catch (e) {}
        }
        const v = getV(api)
        if (!v) return
        runtimeV = v
        if (api && api.jsonStorage) fallbackStorage = api.jsonStorage

        unsubscribeAll()
        state.running = true

        const loaded = readState(v)
        state.config = Object.assign({}, DEFAULT_CONFIG, loaded.config)
        if (state.config.persistHistory) {
          state.events = Array.isArray(loaded.events) ? loaded.events : []
          if (isObj(loaded.users)) {
            Object.keys(loaded.users).forEach(function (uid) {
              cacheUser(uid, loaded.users[uid])
            })
          }
          state.searches = loaded.searches || {}
          Object.values(state.searches).forEach(function (e) { e.busy = false })
          prune()
        }

        const deps = ensureDeps(v)
        if (deps.FluxDispatcher) {
          SUBS.forEach(function (pair) {
            deps.FluxDispatcher.subscribe(pair[0], pair[1])
          })
          state.subscribed = true
        }

        try {
          state.unpatchSheet = hookMessageSheet(v)
        } catch (e) {
          console.warn('[Reaction Tracker] could not hook the message menu', e)
        }

        if (typeof globalThis !== 'undefined') {
          globalThis.__rxPluginStop = stopPlugin
          globalThis.__rxPlugin = {
            profile: function (userId) {
              return openProfile(v, userId || state.deps.UserStore.getCurrentUser().id)
            },
            debug: async function () {
              const out = { version: '1.7.2', hasRest: Boolean(ensureDeps(v).RestAPI), subscribed: state.subscribed, menuHook: Boolean(state.unpatchSheet) }
              try {
                const guildId = state.deps.SelectedGuildStore.getGuildId()
                const list = searchableChannels(guildId)
                out.channelsByType = {}
                list.forEach(function (c) { out.channelsByType[c.type] = (out.channelsByType[c.type] || 0) + 1 })
                out.modules = {
                  router: Boolean(findModule(v, ['transitionToChannel', 'transitionToThread'])),
                  profile: (findProfileOpener(v) || {}).how || false,
                  lastRoutes: state.lastRoutes,
                  userFetch: Boolean(findModule(v, ['getUser', 'fetchProfile'])),
                  jump: Boolean(findModule(v, ['jumpToMessage'])),
                  popAll: Boolean(findModule(v, ['popAllModals', 'pushModal'])),
                }
                const parent = list.find(function (c) { return c.id === state.deps.SelectedChannelStore.getChannelId() }) ||
                  list.find(function (c) { return c.type === 0 || c.type === 15 })
                const threads = await listThreads(v, parent.id)
                out.threadTest = { parentType: parent.type, found: threads.length }
              } catch (e) {
                out.error = String((e && (e.status || e.message)) || JSON.stringify(e))
              }
              console.log('[Reaction Tracker] debug ' + JSON.stringify(out))
              return out
            },
            status: function () {
              return {
                running: state.running,
                subscribed: state.subscribed,
                hasRest: Boolean(state.deps.RestAPI),
                buffered: state.events.length,
                counts: Object.assign({}, state.counts),
                cachedUsers: state.userCache.size,
              }
            },
            recent: function (n) {
              return state.events.slice(-(n || 20)).reverse().map(function (ev) {
                return formatEntry(ev, runtimeV)
              })
            },
            find: function (opts) { return findEvents(opts, runtimeV) },
            scan: function (opts) { return scanChannel(runtimeV, opts) },
            stopScan: stopScan,
            clear: function () { clearHistory(runtimeV) },
          }
        }

        if (api && isFn(api.cleanup)) api.cleanup(stopPlugin)
        else if (api && isFn(api.onStop)) api.onStop(stopPlugin)

        notifyUI()
        return stopPlugin
      } catch (e) {
        dbg('start ERR ' + ((e && e.stack) || e))
      }
    },
  })

  return exports
})({})