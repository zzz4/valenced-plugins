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
  }

  const STRINGS = {
    en: {
      sheetTitle: "{user}'s reactions",
      sheetNone: "Nothing seen in this period. Only reactions received while Discord was running show up here.",
      searchServer: "Search this server",
      searchChat: "Search this chat",
      searchHint: "Checks the last 50 messages of each text and voice chat (not threads or forums). Shows when the message was sent, not when they reacted.",
      searchProgress: "{done}/{total} chats checked, {skipped} skipped, {hits} found",
      sentAt: "message sent {date}",
      statusLine: 'Status: {status} • {buffered} buffered • +{adds} ({deduped} deduped)',
      statusLive: 'live',
      statusOffline: 'offline',
      sectionSettings: 'Settings',
      optLive: 'Live tracking',
      optLiveSub: 'Log reactions in real time via FluxDispatcher',
      optPersist: 'Persist history',
      optPersistSub: 'Save last {max} events in state.json across restarts',
      clearBtn: 'Clear buffer & last scan',
      clearTitle: 'Clear history?',
      clearBody: 'This will erase buffered events, counters and the last scan results.',
      clearConfirm: 'Clear',
      cancelBtn: 'Cancel',
      sectionScan: 'Retroactive channel scan',
      scanMeta: 'Active channel: {channel} • Cached users: {cached}',
      phUserId: 'User ID (optional if emoji set)',
      phEmoji: 'Emoji (🔥, :name:, <:name:id> or ID)',
      phChannelId: 'Channel ID (blank = active channel)',
      phMaxMsgs: 'Max messages (default 200)',
      startScan: 'Start scan',
      stopScan: 'Stop scan',
      scanProgress: '{scanned}/{total} msgs • {req} req • {hits} hit(s)',
      scanSummary: 'Last scan ({channel}): {hits} hit(s) in {scanned} msgs / {req} req',
      scanAborted: ' (aborted)',
      errNoRest: 'RestAPI not found.',
      errRunning: 'A scan is already running.',
      errNoChannel: 'Open a channel or enter a channel ID.',
      errNoFilter: 'Enter at least a user ID or an emoji.',
      errScanFailed: 'Scan failed.',
      hitUsers: '{count} user(s)',
      hitSub: '{channel} • msg {date} (tap = open, hold = copy)',
      sectionLive: 'Recent live reactions ({count})',
      phFilterUser: 'Filter User ID',
      phFilterEmoji: 'Filter Emoji',
      phFilterMins: 'Last N minutes (blank = all)',
      noEvents: 'No matching events yet.',
      onAuthorMsg: 'on {author}\'s msg',
      dmLabel: 'DM',
      noneLabel: 'none',
    },
    fr: {
      sheetTitle: "Réactions de {user}",
      sheetNone: "Rien vu sur cette période. Seules les réactions reçues pendant que Discord tournait apparaissent ici.",
      searchServer: "Chercher dans ce serveur",
      searchChat: "Chercher dans ce salon",
      searchHint: "Vérifie les 50 derniers messages de chaque salon textuel et vocal (pas les fils ni les forums). Affiche la date du message, pas celle de la réaction.",
      searchProgress: "{done}/{total} salons vérifiés, {skipped} ignorés, {hits} trouvé(s)",
      sentAt: "message envoyé le {date}",
      statusLine: 'Statut : {status} • {buffered} en mémoire • +{adds} ({deduped} doublons ignorés)',
      statusLive: 'actif',
      statusOffline: 'hors ligne',
      sectionSettings: 'Paramètres',
      optLive: 'Suivi en direct',
      optLiveSub: 'Enregistre les réactions en temps réel via FluxDispatcher',
      optPersist: 'Persister l\'historique',
      optPersistSub: 'Sauvegarde les {max} derniers events dans state.json',
      clearBtn: 'Vider le buffer et le dernier scan',
      clearTitle: 'Vider l\'historique ?',
      clearBody: 'Les events en mémoire, les compteurs et le dernier scan seront effacés.',
      clearConfirm: 'Vider',
      cancelBtn: 'Annuler',
      sectionScan: 'Scan rétroactif de salon',
      scanMeta: 'Salon actif : {channel} • Users en cache : {cached}',
      phUserId: 'ID utilisateur (optionnel si emoji rempli)',
      phEmoji: 'Emoji (🔥, :nom:, <:nom:id> ou ID)',
      phChannelId: 'ID salon (vide = salon actif)',
      phMaxMsgs: 'Max messages (défaut 200)',
      startScan: 'Lancer le scan',
      stopScan: 'Arrêter le scan',
      scanProgress: '{scanned}/{total} msgs • {req} req • {hits} résultat(s)',
      scanSummary: 'Dernier scan ({channel}) : {hits} résultat(s) sur {scanned} msgs / {req} req',
      scanAborted: ' (interrompu)',
      errNoRest: 'RestAPI introuvable.',
      errRunning: 'Un scan est déjà en cours.',
      errNoChannel: 'Ouvre un salon ou renseigne un ID de salon.',
      errNoFilter: 'Renseigne au moins un ID utilisateur ou un emoji.',
      errScanFailed: 'Échec du scan.',
      hitUsers: '{count} user(s)',
      hitSub: '{channel} • msg {date} (tap = ouvrir, appui long = copier)',
      sectionLive: 'Réactions récentes ({count})',
      phFilterUser: 'Filtrer par ID user',
      phFilterEmoji: 'Filtrer par emoji',
      phFilterMins: 'Dernières N minutes (vide = tout)',
      noEvents: 'Aucun event correspondant pour le moment.',
      onAuthorMsg: 'sur le msg de {author}',
      dmLabel: 'DM',
      noneLabel: 'aucun',
    },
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
      const name = u.username || u.globalName || String(id)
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
    return c && c.name ? '#' + c.name : String(id)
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
          await sleep(waitMs)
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
  async function scanChannel(v, opts) {
    const targetV = v || runtimeV
    const o = opts || {}
    const deps = ensureDeps(targetV)
    if (!deps.RestAPI) return { ok: false, error: t(targetV, 'errNoRest') }
    if (state.scanning || (state.serverScanning && !o.fromServer)) return { ok: false, error: t(targetV, 'errRunning') }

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
    const guildId = (ch && (ch.guild_id || ch.guildId)) || null
    const cutoff = o.maxAgeMin ? Date.now() - Number(o.maxAgeMin) * 60000 : 0

    state.abortScan = false
    state.scanning = true
    notifyUI()

    let before = null
    let scannedMessages = 0
    let apiRequests = 0
    let aborted = false
    let error = null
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
              let after = null
              const collected = []
              let foundTarget = false

              while (true) {
                if (o.maxRequests && apiRequests >= o.maxRequests) break outer
                const rQuery = after
                  ? { limit: 100, type: rxType, after: after }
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
                  if (u && u.id && u.username) cacheUser(u.id, u.username)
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
        // text, voice, announcement and stage chats
        if ([0, 2, 5, 13].indexOf(c.type) === -1) return false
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

  async function scanServer(v, opts) {
    if (state.scanning || state.serverScanning) return { ok: false, error: t(v, 'errRunning') }
    ensureDeps(v)
    const list = opts.guildId
      ? searchableChannels(opts.guildId)
      : [{ id: opts.channelId }]
    const out = { done: 0, total: list.length, requests: 0, skipped: 0, hits: [], error: null }
    const budget = 400
    state.serverScanning = true
    state.cancelServer = false
    try {
      for (let i = 0; i < list.length; i++) {
        if (state.cancelServer || !state.serverScanning || out.requests >= budget) break
        const res = await scanChannel(v, {
          fromServer: true,
          channelId: list[i].id,
          userId: opts.userId,
          maxMessages: 50,
          delayMs: 600,
          maxRequests: budget - out.requests,
        })
        out.requests += res.apiRequests || 0
        out.hits = out.hits.concat(res.hits || [])
        if (res.ok) out.done++
        else out.skipped++
        if (isFn(opts.onProgress)) opts.onProgress(Object.assign({}, out))
        // Discord is rate limiting: stop instead of pushing on
        if (res.error && res.error.indexOf('HTTP 429') === 0) {
          out.error = res.error
          break
        }
      }
    } finally {
      state.serverScanning = false
    }
    return out
  }

  // --- Message long-press entry ---
  const WINDOWS = [[15, '15 min'], [60, '1 h'], [360, '6 h']]

  function shortEmoji(s) {
    return String(s).replace(/<a?(:[^:]+:)\d+>/, '$1')
  }

  function UserReactionsSheet(props) {
    const v = runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const Design = v.discord.design.Design
    const h = React.createElement
    const mins = React.useState(60)
    const result = React.useState(null)
    const busy = React.useState(false)
    const tick = React.useState(0)

    React.useEffect(function () {
      const rerender = function () { tick[1](function (n) { return n + 1 }) }
      state.uiListeners.add(rerender)
      return function () {
        state.uiListeners.delete(rerender)
        // closing the panel cancels its search
        stopScan()
      }
    }, [])

    const text = themeColor(v, ['TEXT_DEFAULT', 'TEXT_NORMAL'], '#f2f3f5')
    const muted = themeColor(v, ['TEXT_MUTED'], '#949ba4')
    const rowBg = themeColor(v, ['BACKGROUND_SECONDARY', 'BACKGROUND_SURFACE_HIGH'], '#2b2d31')
    const brand = themeColor(v, ['BUTTON_FILLED_BRAND_BACKGROUND', 'BRAND_500'], '#5865f2')

    const note = function (key, value) {
      return h(RN.Text, { key: key, style: { color: muted, fontSize: 12 } }, value)
    }
    const row = function (key, title, sub, link) {
      return h(
        RN.Pressable,
        {
          key: key,
          style: { backgroundColor: rowBg, borderRadius: 10, padding: 10 },
          onPress: function () {
            v.discord.actions.ActionSheetActionCreators.hideActionSheet()
            openLink(v, link)
          },
        },
        h(RN.Text, { style: { color: text, fontSize: 15, fontWeight: '600' } }, title),
        note('sub', sub)
      )
    }
    const button = function (key, label, active, onPress) {
      return h(
        RN.Pressable,
        {
          key: key,
          onPress: onPress,
          style: { flex: 1, alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: active ? brand : rowBg },
        },
        h(RN.Text, { style: { color: active ? '#ffffff' : text, fontWeight: '600' } }, label)
      )
    }

    const search = async function () {
      if (busy[0]) return stopScan()
      busy[1](true)
      try {
        const res = await scanServer(v, {
          guildId: props.guildId,
          channelId: props.channelId,
          userId: props.userId,
          onProgress: result[1],
        })
        result[1](res)
      } catch (e) {
        result[1]({ error: String((e && e.message) || e), hits: [] })
      }
      busy[1](false)
    }

    const live = findEvents({ userId: props.userId, minutes: mins[0], limit: 30 }, v)
    const found = result[0]

    return h(
      Design.ActionSheet,
      null,
      h(
        RN.View,
        { style: { padding: 16, gap: 8 } },
        h(RN.Text, { style: { color: text, fontSize: 18, fontWeight: '700' } }, t(v, 'sheetTitle', { user: props.name })),
        h(
          RN.View,
          { style: { flexDirection: 'row', gap: 8 } },
          WINDOWS.map(function (w) {
            return button(w[0], w[1], mins[0] === w[0], function () { mins[1](w[0]) })
          })
        ),
        live.length
          ? live.map(function (ev, i) {
              return row('live' + i, shortEmoji(ev.emoji), ev.at + ' • ' + ev.channel + ' (' + ev.guild + ')', ev.link)
            })
          : note('none', t(v, 'sheetNone')),
        h(
          RN.View,
          { style: { flexDirection: 'row' } },
          button('search', t(v, busy[0] ? 'stopScan' : props.guildId ? 'searchServer' : 'searchChat'), true, search)
        ),
        note('hint', t(v, 'searchHint')),
        found && found.total !== undefined
          ? note('progress', t(v, 'searchProgress', { done: found.done, total: found.total, skipped: found.skipped, hits: found.hits.length }))
          : null,
        found && found.error ? note('error', found.error) : null,
        found
          ? found.hits.slice(0, 30).map(function (hit, i) {
              const date = hit.msgAt ? new Date(hit.msgAt).toLocaleString() : '?'
              return row('hit' + i, shortEmoji(hit.emoji), hit.channel + ' • ' + t(v, 'sentAt', { date: date }), hit.link)
            })
          : null
      )
    )
  }

  function addSheetRow(v, groups, props) {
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

  // --- UI ---
  function SettingsView(props) {
    const v = getV(props && props.api) || runtimeV
    const React = v && v.react && v.react.React
    const RN = v && v.react && v.react.ReactNative
    if (!React || !RN || !RN.View || !RN.Text) return null

    if (props && props.api && props.api.jsonStorage) {
      fallbackStorage = props.api.jsonStorage
    }

    const h = React.createElement
    const lang = detectLang(v)

    const tickState = React.useState(0)
    const setTick = tickState[1]

    const scanUserState = React.useState('')
    const scanUserId = scanUserState[0]
    const setScanUserId = scanUserState[1]

    const scanEmojiState = React.useState('')
    const scanEmoji = scanEmojiState[0]
    const setScanEmoji = scanEmojiState[1]

    const scanChannelState = React.useState('')
    const scanChannelId = scanChannelState[0]
    const setScanChannelId = scanChannelState[1]

    const scanMaxState = React.useState(String(state.config.defaultMaxMessages))
    const scanMaxMsgs = scanMaxState[0]
    const setScanMaxMsgs = scanMaxState[1]

    const progressState = React.useState(null)
    const progress = progressState[0]
    const setProgress = progressState[1]

    const scanErrState = React.useState(null)
    const scanErr = scanErrState[0]
    const setScanErr = scanErrState[1]

    const filterUserState = React.useState('')
    const filterUserId = filterUserState[0]
    const setFilterUserId = filterUserState[1]

    const filterEmojiState = React.useState('')
    const filterEmoji = filterEmojiState[0]
    const setFilterEmoji = filterEmojiState[1]

    const filterMinsState = React.useState('')
    const filterMinutes = filterMinsState[0]
    const setFilterMinutes = filterMinsState[1]

    React.useEffect(function () {
      const rerender = function () {
        setTick(function (n) { return n + 1 })
      }
      state.uiListeners.add(rerender)
      const timer = setInterval(rerender, 2000)
      return function () {
        state.uiListeners.delete(rerender)
        clearInterval(timer)
      }
    }, [])

    const colors = {
      card: themeColor(v, ['CARD_PRIMARY_BG', 'BACKGROUND_SURFACE_HIGH', 'BACKGROUND_SECONDARY'], '#1e1f22'),
      input: themeColor(v, ['INPUT_BACKGROUND', 'BACKGROUND_TERTIARY', 'BACKGROUND_SECONDARY_ALT'], '#111214'),
      rowBg: themeColor(v, ['BACKGROUND_SECONDARY', 'BACKGROUND_SURFACE_HIGH'], '#2b2d31'),
      border: themeColor(v, ['BORDER_SUBTLE', 'BACKGROUND_MODIFIER_ACCENT'], 'rgba(255,255,255,0.08)'),
      text: themeColor(v, ['TEXT_DEFAULT', 'TEXT_NORMAL', 'HEADER_PRIMARY'], '#f2f3f5'),
      muted: themeColor(v, ['TEXT_MUTED', 'CHANNEL_ICON'], '#949ba4'),
      brand: themeColor(v, ['BUTTON_FILLED_BRAND_BACKGROUND', 'BRAND_500'], '#5865f2'),
      danger: themeColor(v, ['BUTTON_DANGER_BACKGROUND', 'STATUS_DANGER'], '#da373c'),
    }

    const styles = RN.StyleSheet.create({
      container: { flex: 1 },
      content: { padding: 16, gap: 16 },
      statusText: { color: colors.muted, fontSize: 13 },
      section: { gap: 8 },
      sectionLabel: {
        color: colors.muted,
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.4,
        marginLeft: 4,
      },
      card: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
      },
      cardPad: {
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        gap: 8,
      },
      row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 10,
      },
      rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
      rowTextWrap: { flex: 1 },
      rowTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
      rowSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
      input: {
        backgroundColor: colors.input,
        color: colors.text,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 12,
        paddingVertical: 9,
        fontSize: 13,
      },
      button: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 12,
        alignItems: 'center',
        backgroundColor: colors.brand,
      },
      buttonDanger: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 12,
        alignItems: 'center',
        backgroundColor: colors.danger,
      },
      buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
      meta: { color: colors.muted, fontSize: 12 },
      error: { color: colors.danger, fontSize: 12 },
      item: {
        backgroundColor: colors.rowBg,
        borderRadius: 10,
        padding: 10,
      },
      itemMain: { color: colors.text, fontSize: 13, fontWeight: '600' },
      itemSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
      empty: { color: colors.muted, fontSize: 13, textAlign: 'center', paddingVertical: 10 },
    })

    const currentCid = safeGet(function () {
      return state.deps.SelectedChannelStore && state.deps.SelectedChannelStore.getChannelId()
    })
    const currentLabel = currentCid ? channelLabel(currentCid) : t(v, 'noneLabel')

    const makeToggleRow = function (key, label, subLabel, value, onChange, hasBorder) {
      return h(
        RN.View,
        { key: key, style: [styles.row, hasBorder && styles.rowBorder] },
        h(
          RN.View,
          { style: styles.rowTextWrap },
          h(RN.Text, { style: styles.rowTitle }, label),
          h(RN.Text, { style: styles.rowSub }, subLabel)
        ),
        RN.Switch ? h(RN.Switch, { value: value, onValueChange: onChange }) : null
      )
    }

    const confirmClear = function () {
      showDiscordAlert(v, t(v, 'clearTitle'), t(v, 'clearBody'), [
        {
          text: t(v, 'clearConfirm'),
          variant: 'primary',
          onPress: function () {
            clearHistory(v)
          },
        },
        { text: t(v, 'cancelBtn'), variant: 'secondary' },
      ])
    }

    const runScan = async function () {
      setScanErr(null)
      const targetMax = Math.max(1, Math.min(2000, Number(scanMaxMsgs) || state.config.defaultMaxMessages))
      setProgress({ scannedMessages: 0, apiRequests: 0, hitsCount: 0, totalTarget: targetMax })
      const res = await scanChannel(v, {
        channelId: scanChannelId || undefined,
        userId: scanUserId || undefined,
        emoji: scanEmoji || undefined,
        maxMessages: targetMax,
        onProgress: function (p) {
          setProgress(p)
        },
      })
      if (!res.ok) setScanErr(res.error || t(v, 'errScanFailed'))
    }

    const liveItems = findEvents(
      {
        userId: filterUserId,
        emoji: filterEmoji,
        minutes: filterMinutes,
        limit: 30,
      },
      v
    )

    const scanHitEls = state.lastScan
      ? state.lastScan.hits.slice(0, 20).map(function (hit, idx) {
          const dateStr = hit.msgAt
            ? new Date(hit.msgAt).toLocaleString(lang === 'fr' ? 'fr-FR' : undefined)
            : '?'
          return h(
            RN.Pressable,
            {
              key: hit.messageId + '-' + idx,
              style: function (s) {
                return [styles.item, s && s.pressed && { opacity: 0.7 }]
              },
              onPress: function () { openLink(v, hit.link) },
              onLongPress: function () { copyText(v, hit.link) },
            },
            h(
              RN.Text,
              { style: styles.itemMain },
              hit.emoji + (hit.kind === 'burst' ? ' ⚡' : '') + ' • ' +
                (hit.user || t(v, 'hitUsers', { count: hit.count }))
            ),
            h(
              RN.Text,
              { style: styles.itemSub },
              t(v, 'hitSub', { channel: hit.channel, date: dateStr })
            )
          )
        })
      : []

    const liveEls = liveItems.length === 0
      ? [h(RN.Text, { key: 'empty', style: styles.empty }, t(v, 'noEvents'))]
      : liveItems.map(function (ev, idx) {
          const prefix = ev.type === 'add' ? '[+]' : ev.type === 'remove' ? '[-]' : '[x]'
          const authorPart = ev.messageAuthor
            ? ' • ' + t(v, 'onAuthorMsg', { author: ev.messageAuthor })
            : ''
          return h(
            RN.Pressable,
            {
              key: ev.ts + '-' + ev.type + '-' + idx,
              style: function (s) {
                return [styles.item, s && s.pressed && { opacity: 0.7 }]
              },
              onPress: function () { openLink(v, ev.link) },
              onLongPress: function () { copyText(v, ev.link) },
            },
            h(
              RN.Text,
              { style: styles.itemMain },
              prefix + ' ' + ev.emoji + (ev.burst ? ' ⚡' : '') + ' • ' + (ev.user || '*')
            ),
            h(
              RN.Text,
              { style: styles.itemSub },
              ev.at + ' • ' + ev.channel + ' (' + ev.guild + ')' + authorPart
            )
          )
        })

    return h(
      RN.ScrollView,
      { style: styles.container, contentContainerStyle: styles.content },
      // Status line
      h(
        RN.Text,
        { key: 'status', style: styles.statusText },
        t(v, 'statusLine', {
          status: state.subscribed ? t(v, 'statusLive') : t(v, 'statusOffline'),
          buffered: state.events.length,
          adds: state.counts.add,
          deduped: state.counts.deduped,
        })
      ),

      // Settings section
      h(
        RN.View,
        { key: 'settings', style: styles.section },
        h(RN.Text, { style: styles.sectionLabel }, t(v, 'sectionSettings').toUpperCase()),
        h(
          RN.View,
          { style: styles.card },
          makeToggleRow(
            'live',
            t(v, 'optLive'),
            t(v, 'optLiveSub'),
            state.config.trackLive,
            function (val) { updateConfig(v, { trackLive: Boolean(val) }) },
            false
          ),
          makeToggleRow(
            'persist',
            t(v, 'optPersist'),
            t(v, 'optPersistSub', { max: MAX_PERSISTED_EVENTS }),
            state.config.persistHistory,
            function (val) { updateConfig(v, { persistHistory: Boolean(val) }) },
            true
          ),
          h(
            RN.Pressable,
            {
              key: 'clear',
              style: function (s) {
                return [styles.row, styles.rowBorder, s && s.pressed && { opacity: 0.7 }]
              },
              onPress: confirmClear,
            },
            h(RN.Text, { style: [styles.rowTitle, { color: colors.danger }] }, t(v, 'clearBtn'))
          )
        )
      ),

      // Retroactive scan section
      h(
        RN.View,
        { key: 'scan', style: styles.section },
        h(RN.Text, { style: styles.sectionLabel }, t(v, 'sectionScan').toUpperCase()),
        h(
          RN.View,
          { style: styles.cardPad },
          h(
            RN.Text,
            { style: styles.meta },
            t(v, 'scanMeta', { channel: currentLabel, cached: state.userCache.size })
          ),
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: scanUserId,
                onChangeText: setScanUserId,
                placeholder: t(v, 'phUserId'),
                placeholderTextColor: colors.muted,
              })
            : null,
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: scanEmoji,
                onChangeText: setScanEmoji,
                placeholder: t(v, 'phEmoji'),
                placeholderTextColor: colors.muted,
              })
            : null,
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: scanChannelId,
                onChangeText: setScanChannelId,
                placeholder: t(v, 'phChannelId'),
                placeholderTextColor: colors.muted,
              })
            : null,
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: scanMaxMsgs,
                onChangeText: setScanMaxMsgs,
                keyboardType: 'numeric',
                placeholder: t(v, 'phMaxMsgs'),
                placeholderTextColor: colors.muted,
              })
            : null,
          h(
            RN.Pressable,
            {
              style: function (s) {
                return [state.scanning ? styles.buttonDanger : styles.button, s && s.pressed && { opacity: 0.7 }]
              },
              onPress: state.scanning ? stopScan : runScan,
            },
            h(RN.Text, { style: styles.buttonText }, state.scanning ? t(v, 'stopScan') : t(v, 'startScan'))
          ),
          progress
            ? h(
                RN.Text,
                { style: styles.meta },
                t(v, 'scanProgress', {
                  scanned: progress.scannedMessages,
                  total: progress.totalTarget,
                  req: progress.apiRequests,
                  hits: progress.hitsCount,
                })
              )
            : null,
          scanErr ? h(RN.Text, { style: styles.error }, scanErr) : null,
          state.lastScan
            ? h(
                RN.Text,
                { style: styles.meta },
                t(v, 'scanSummary', {
                  channel: state.lastScan.channel,
                  hits: state.lastScan.hitsCount,
                  scanned: state.lastScan.scannedMessages,
                  req: state.lastScan.apiRequests,
                }) + (state.lastScan.aborted ? t(v, 'scanAborted') : '')
              )
            : null,
          scanHitEls
        )
      ),

      // Recent live events section
      h(
        RN.View,
        { key: 'live', style: styles.section },
        h(
          RN.Text,
          { style: styles.sectionLabel },
          t(v, 'sectionLive', { count: liveItems.length }).toUpperCase()
        ),
        h(
          RN.View,
          { style: styles.cardPad },
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: filterUserId,
                onChangeText: setFilterUserId,
                placeholder: t(v, 'phFilterUser'),
                placeholderTextColor: colors.muted,
              })
            : null,
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: filterEmoji,
                onChangeText: setFilterEmoji,
                placeholder: t(v, 'phFilterEmoji'),
                placeholderTextColor: colors.muted,
              })
            : null,
          RN.TextInput
            ? h(RN.TextInput, {
                style: styles.input,
                value: filterMinutes,
                onChangeText: setFilterMinutes,
                keyboardType: 'numeric',
                placeholder: t(v, 'phFilterMins'),
                placeholderTextColor: colors.muted,
              })
            : null,
          liveEls
        )
      )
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