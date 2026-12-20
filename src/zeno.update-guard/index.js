(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

  const SELF_ID = 'zeno.update-guard'
  const COMMUNITY_REPO = 'https://community.valenced.app/index.json'

  const STRINGS = {
    en: {
      title: 'Update Guard',
      promptBody:
        'A new Valenced update has been detected ({from} -> {to}).\n\n{count} non-default plugin(s) are enabled and may crash after the update. Disable them now?\n\nYou can restore them later from the Update Guard settings.',
      keepBtn: 'Keep enabled',
      disableBtn: 'Disable them',
      disabledTitle: 'Plugins disabled',
      disabledBody: '{disabled} plugin(s) disabled. Reload the app to apply.',
      failedLine: '\nFailed to disable: {failed}',
      restoredTitle: 'Plugins Restored',
      restoredBody: 'Restored {restored} plugin(s).',
      restoredFailed: ' ({failed} failed)',
      reloadNow: 'Reload Now',
      later: 'Later',
      statusCurrent: 'Current Valenced: {version}',
      statusLast: 'Last seen: {version}',
      statusBackup: 'Backed-up disabled plugins: {count}',
      restoreBtn: 'Restore disabled plugins ({count})',
      noBackup: 'No backed-up plugins to restore.',
    },
    fr: {
      title: 'Update Guard',
      promptBody:
        'Une nouvelle mise à jour de Valenced a été détectée ({from} -> {to}).\n\n{count} plugin(s) non officiel(s) sont activés et peuvent planter après la mise à jour. Les désactiver maintenant ?\n\nTu pourras les restaurer plus tard depuis les réglages de Update Guard.',
      keepBtn: 'Les garder',
      disableBtn: 'Les désactiver',
      disabledTitle: 'Plugins désactivés',
      disabledBody: '{disabled} plugin(s) désactivé(s). Recharge l\'app pour appliquer.',
      failedLine: '\nÉchec de désactivation : {failed}',
      restoredTitle: 'Plugins restaurés',
      restoredBody: '{restored} plugin(s) restauré(s).',
      restoredFailed: ' ({failed} en échec)',
      reloadNow: 'Recharger maintenant',
      later: 'Plus tard',
      statusCurrent: 'Valenced actuel : {version}',
      statusLast: 'Dernière version vue : {version}',
      statusBackup: 'Plugins désactivés sauvegardés : {count}',
      restoreBtn: 'Restaurer les plugins désactivés ({count})',
      noBackup: 'Aucun plugin sauvegardé à restaurer.',
    },
  }

  const LOG = []
  function dbg(msg) {
    LOG.push(Date.now() + ' ' + msg)
    if (LOG.length > 60) LOG.shift()
  }

  let runtimeV = null

  function hasNative(x) {
    try {
      return !!(x && x.modules && x.modules.native && x.modules.native.callNativeMethodSync)
    } catch (e) {
      return false
    }
  }

  // The plugin-scoped `valenced` may lack modules.native: pick the first candidate that has it.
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
    return cands[0]
  }

  function detectLang(v) {
    try {
      const i18n = v?.discord?.modules?.i18n || v?.modules?.discord?.i18n
      const loc =
        i18n?.getLocale?.() ||
        v?.react?.ReactNative?.NativeModules?.I18nManager?.localeIdentifier ||
        (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().locale) ||
        'en'
      if (String(loc).toLowerCase().startsWith('fr')) return 'fr'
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

  function createDefaultState() {
    return {
      lastVersion: null,
      disabledBackup: {},
      pendingNotice: null,
    }
  }

  function statePath(v) {
    return v.plugins.constants.pluginStorageDirFor(SELF_ID) + '/state.json'
  }

  function readState(v) {
    try {
      const fs = v.modules.native.fs
      const file = statePath(v)
      if (!fs.existsSync(file)) return createDefaultState()
      const parsed = JSON.parse(fs.readFileSync(file))
      if (!parsed || typeof parsed !== 'object') return createDefaultState()
      return {
        lastVersion: typeof parsed.lastVersion === 'string' ? parsed.lastVersion : null,
        disabledBackup:
          parsed.disabledBackup && typeof parsed.disabledBackup === 'object'
            ? parsed.disabledBackup
            : {},
        pendingNotice:
          parsed.pendingNotice && typeof parsed.pendingNotice === 'object'
            ? parsed.pendingNotice
            : null,
      }
    } catch (e) {
      dbg('readState ERR ' + e)
      return createDefaultState()
    }
  }

  function saveState(v, next) {
    try {
      v.modules.native.fs.writeFileSync(statePath(v), JSON.stringify(next))
    } catch (e) {
      dbg('saveState ERR ' + e)
    }
  }

  function updateState(v, patch) {
    const next = Object.assign({}, readState(v), patch)
    saveState(v, next)
    return next
  }

  function getCurrentVersion(v) {
    try {
      const info = v.modules.native.getBridgeInfo()
      if (info && info.version != null) return String(info.version)
    } catch (e) {}
    try {
      const raw = v.modules.native.callNativeMethodSync('valenced.info', [])
      const info = raw && raw.result !== undefined ? raw.result : raw
      if (info && info.version != null) return String(info.version)
    } catch (e) {}
    return null
  }

  function getActiveSlot(v) {
    try {
      const parts = v.plugins.constants.pluginStorageDirFor(SELF_ID).split('/').filter(Boolean)
      if (parts.length >= 2) return parts[parts.length - 2]
    } catch (e) {}
    return 'primary'
  }

  function readPluginList(v) {
    const raw = v.modules.native.callNativeMethodSync('valenced.plugins.list', [])
    const list = raw && raw.result !== undefined ? raw.result : raw
    return Array.isArray(list) ? list : []
  }

  function readPluginStates(v) {
    const raw = v.modules.native.callNativeMethodSync('valenced.plugins.states.read', [])
    const slots = raw && raw.result !== undefined ? raw.result : raw
    if (!slots || typeof slots !== 'object') return {}
    const active = getActiveSlot(v)
    if (slots[active] && typeof slots[active] === 'object') return slots[active]
    if (slots.primary && typeof slots.primary === 'object') return slots.primary
    const first = Object.values(slots)[0]
    return first && typeof first === 'object' ? first : {}
  }

  function isUnofficialTarget(entry) {
    const id = entry && entry.manifest && entry.manifest.id
    if (!id || id === SELF_ID) return false
    if (entry.internal || entry.essential || entry.api) return false
    if (id.startsWith('valenced.') && entry.source && entry.source.repo === COMMUNITY_REPO) {
      return false
    }
    return true
  }

  function setPluginEnabled(v, id, enabled, requiredByUser) {
    dbg('setEnabled ' + id + ' ' + enabled)
    return v.modules.native
      .callNativeMethod('valenced.plugins.setEnabled', [id, enabled, requiredByUser])
      .then(
        function (res) {
          dbg('setEnabled done ' + id + ' res=' + JSON.stringify(res))
          return !(res && res.error)
        },
        function (err) {
          dbg('setEnabled REJECT ' + id + ' ' + err)
          return false
        }
      )
  }

  function runSequential(items, task, done) {
    const succeeded = []
    const failed = []
    let chain = Promise.resolve()
    // forEach gives each callback its own scope: loop-scoped closures captured the
    // last item on this runtime (all calls hit the same plugin id).
    items.forEach(function (item) {
      chain = chain.then(function () {
        return task(item).then(function (ok) {
          if (ok) succeeded.push(item)
          else failed.push(item)
        })
      })
    })
    chain.then(function () {
      done(succeeded, failed)
    })
  }

  function collectEnabledTargets(v) {
    const list = readPluginList(v)
    const states = readPluginStates(v)
    const targets = []
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]
      const id = entry && entry.manifest && entry.manifest.id
      if (!id || !isUnofficialTarget(entry)) continue
      const st = states[id]
      if (st && st.enabled === true) {
        targets.push({ id: id, requiredByUser: Boolean(st.requiredByUser) })
      }
    }
    return targets
  }

  function doDisable(v, toVersion) {
    let targets = []
    try {
      targets = collectEnabledTargets(v)
    } catch (e) {
      dbg('collectEnabledTargets ERR ' + e)
    }
    runSequential(
      targets,
      function (target) {
        return setPluginEnabled(v, target.id, false, false)
      },
      function (succeeded, failed) {
        const latest = readState(v)
        const nextBackup = Object.assign({}, latest.disabledBackup)
        succeeded.forEach(function (item) {
          nextBackup[item.id] = { requiredByUser: item.requiredByUser }
        })
        updateState(v, { lastVersion: toVersion, disabledBackup: nextBackup, pendingNotice: null })
        let body = t(v, 'disabledBody', { disabled: succeeded.length })
        if (failed.length > 0) body += t(v, 'failedLine', { failed: failed.length })
        // Désactiver des plugins à chaud fait re-render l'UI avec des hooks en moins (crash
        // "Cannot create property 'current'"). On recharge donc tout de suite, sans popup intermédiaire.
        if (failed.length === 0) {
          reloadNow(v)
          return
        }
        showDiscordAlert(v, t(v, 'disabledTitle'), body, [
          {
            text: t(v, 'reloadNow'),
            variant: 'primary',
            onPress: function () {
              reloadSafe(v)
            },
          },
          { text: t(v, 'later'), variant: 'secondary' },
        ])
      }
    )
  }

  function restoreBackedUpPlugins(v, onComplete) {
    const state = readState(v)
    const entries = Object.keys(state.disabledBackup).map(function (id) {
      const data = state.disabledBackup[id]
      return { id: id, requiredByUser: Boolean(data && data.requiredByUser) }
    })

    if (entries.length === 0) {
      onComplete(0, 0)
      return
    }

    runSequential(
      entries,
      function (entry) {
        return setPluginEnabled(v, entry.id, true, entry.requiredByUser)
      },
      function (succeeded, failed) {
        const latest = readState(v)
        const nextBackup = Object.assign({}, latest.disabledBackup)
        for (let i = 0; i < succeeded.length; i++) {
          delete nextBackup[succeeded[i].id]
        }
        updateState(v, { disabledBackup: nextBackup })
        onComplete(succeeded.length, failed.length)
      }
    )
  }

  // Popup au style Discord (AlertModal natif). Repli sur Alert.alert si les modules sont introuvables.
  // buttons: [{ text, variant: 'primary' | 'secondary', onPress }]
  let alertSeq = 0
  function showDiscordAlert(v, title, body, buttons) {
    const key = 'update-guard-' + ++alertSeq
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
    // Repli natif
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
      { cancelable: false }
    )
  }

  function reloadNow(v) {
    // Petit délai pour laisser le state.json s'écrire, mais assez court pour passer avant un re-render.
    if (typeof setTimeout === 'function') setTimeout(function () { reloadSafe(v) }, 100)
    else reloadSafe(v)
  }

  function reloadSafe(v) {
    try {
      v.modules.native.app.reloadApp()
    } catch (e) {}
  }

  function showUpdatePrompt(v, prompt) {
    showDiscordAlert(
      v,
      t(v, 'title'),
      t(v, 'promptBody', { from: prompt.from, to: prompt.to, count: prompt.count }),
      [
        {
          text: t(v, 'disableBtn'),
          variant: 'primary',
          onPress: function () {
            doDisable(v, prompt.to)
          },
        },
        {
          text: t(v, 'keepBtn'),
          variant: 'secondary',
          onPress: function () {
            updateState(v, { lastVersion: prompt.to })
          },
        },
      ]
    )
  }

  function SettingsView(props) {
    const v = getV(props && props.api) || runtimeV
    const React = v.react.React
    const RN = v.react.ReactNative
    const h = React.createElement

    const statePair = React.useState(function () {
      return readState(v)
    })
    const state = statePair[0]
    const setState = statePair[1]

    const busyPair = React.useState(false)
    const busy = busyPair[0]
    const setBusy = busyPair[1]

    const currentVersion = getCurrentVersion(v) || 'unknown'
    const backupCount = Object.keys(state.disabledBackup).length

    const styles = RN.StyleSheet.create({
      container: { flex: 1 },
      content: { padding: 16, gap: 12 },
      card: {
        padding: 14,
        borderRadius: 10,
        backgroundColor: 'rgba(128,128,128,0.14)',
        gap: 6,
      },
      label: { color: '#f2f3f5', fontSize: 14 },
      button: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 10,
        alignItems: 'center',
        backgroundColor: '#5865f2',
      },
      buttonDisabled: { opacity: 0.45 },
      buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
    })

    function handleRestore() {
      if (busy || backupCount === 0) return
      setBusy(true)
      restoreBackedUpPlugins(v, function (restored, failed) {
        setBusy(false)
        setState(readState(v))
        const msg =
          t(v, 'restoredBody', { restored: restored }) +
          (failed > 0 ? t(v, 'restoredFailed', { failed: failed }) : '')
        if (failed === 0 && restored > 0) {
          reloadNow(v)
          return
        }
        showDiscordAlert(v, t(v, 'restoredTitle'), msg, [
          {
            text: t(v, 'reloadNow'),
            variant: 'primary',
            onPress: function () {
              reloadSafe(v)
            },
          },
          { text: t(v, 'later'), variant: 'secondary' },
        ])
      })
    }

    return h(
      RN.ScrollView,
      { style: styles.container, contentContainerStyle: styles.content },
      h(
        RN.View,
        { style: styles.card },
        h(RN.Text, { style: styles.label }, t(v, 'statusCurrent', { version: currentVersion })),
        h(
          RN.Text,
          { style: styles.label },
          t(v, 'statusLast', { version: state.lastVersion || 'none' })
        ),
        h(RN.Text, { style: styles.label }, t(v, 'statusBackup', { count: backupCount }))
      ),
      h(
        RN.View,
        { style: styles.card },
        h(RN.Text, { style: styles.label, selectable: true }, 'DEBUG (build 7)\n' + LOG.join('\n'))
      ),
      h(
        RN.Pressable,
        {
          style: [styles.button, (busy || backupCount === 0) && styles.buttonDisabled],
          disabled: busy || backupCount === 0,
          onPress: handleRestore,
        },
        h(
          RN.Text,
          { style: styles.buttonText },
          backupCount > 0 ? t(v, 'restoreBtn', { count: backupCount }) : t(v, 'noBackup')
        )
      )
    )
  }

  let guardRan = false
  let pendingPrompt = null
  let promptShown = false

  function runGuard(api) {
    if (guardRan) return
    try {
      const v = getV(api)
      if (!hasNative(v)) return
      runtimeV = v
      const currentVersion = getCurrentVersion(v)
      if (!currentVersion) return
      const state = readState(v)
      guardRan = true
      dbg('current=' + currentVersion + ' last=' + state.lastVersion)
      if (state.lastVersion === null) {
        updateState(v, { lastVersion: currentVersion })
        return
      }
      if (state.lastVersion === currentVersion) return
      const targets = collectEnabledTargets(v)
      if (targets.length === 0) {
        updateState(v, { lastVersion: currentVersion })
        return
      }
      pendingPrompt = { from: state.lastVersion, to: currentVersion, count: targets.length }
      dbg('update detected, ' + targets.length + ' plugin(s), waiting for user choice')
    } catch (e) {
      dbg('runGuard ERR ' + (e && e.stack || e))
    }
  }

  runGuard(undefined)

  exports.default = plugin({
    SettingsComponent: SettingsView,
    start: function (api) {
      try {
        const v = getV(api)
        if (!v) return
        runtimeV = v
        runGuard(api)
        if (pendingPrompt && !promptShown) {
          promptShown = true
          const prompt = pendingPrompt
          const show = function () {
            try {
              showUpdatePrompt(getV(api) || v, prompt)
            } catch (e) {
              dbg('prompt ERR ' + e)
            }
          }
          if (typeof setTimeout === 'function') setTimeout(show, 1500)
          else show()
        }
      } catch (e) {
        dbg('start ERR ' + (e && e.stack || e))
      }
    },
  })

  return exports
})({})