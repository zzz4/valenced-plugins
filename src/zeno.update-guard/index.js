(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

  const SELF_ID = 'zeno.update-guard'
  const COMMUNITY_REPO = 'https://community.valenced.app/index.json'
  const ALERT_TEXT =
    'All (Non default) plugins has been disabled due to recent update, please wait for their respective updates to enable them'

  let isDisabling = false
  let onDisableFinished = null

  function getV(api) {
    if (api && api.unscoped) return api.unscoped
    if (typeof valenced !== 'undefined') return valenced
    return globalThis.valenced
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
      return createDefaultState()
    }
  }

  function saveState(v, next) {
    try {
      v.modules.native.fs.writeFileSync(statePath(v), JSON.stringify(next))
    } catch (e) {}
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
    return v.modules.native
      .callNativeMethod('valenced.plugins.setEnabled', [id, enabled, requiredByUser])
      .then(
        function (res) {
          return !(res && res.error)
        },
        function () {
          return false
        }
      )
  }

  function runSequential(items, task, done) {
    const succeeded = []
    const failed = []
    let chain = Promise.resolve()
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      chain = chain.then(function () {
        return task(item).then(function (ok) {
          if (ok) succeeded.push(item)
          else failed.push(item)
        })
      })
    }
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

  function disableTargets(v, fromVersion, toVersion) {
    let targets
    try {
      targets = collectEnabledTargets(v)
    } catch (e) {
      updateState(v, { lastVersion: toVersion })
      return
    }

    if (targets.length === 0) {
      updateState(v, { lastVersion: toVersion })
      return
    }

    isDisabling = true
    runSequential(
      targets,
      function (target) {
        return setPluginEnabled(v, target.id, false, false)
      },
      function (succeeded, failed) {
        isDisabling = false
        const latest = readState(v)
        const nextBackup = Object.assign({}, latest.disabledBackup)
        for (let i = 0; i < succeeded.length; i++) {
          nextBackup[succeeded[i].id] = { requiredByUser: succeeded[i].requiredByUser }
        }
        const notice = {
          from: fromVersion,
          to: toVersion,
          disabled: succeeded.length,
          failed: failed.length,
        }
        updateState(v, {
          lastVersion: toVersion,
          disabledBackup: nextBackup,
          pendingNotice: notice,
        })

        if (succeeded.length > 0) {
          try {
            v.modules.native.app.reloadApp()
            return
          } catch (e) {}
        }

        if (onDisableFinished) {
          const cb = onDisableFinished
          onDisableFinished = null
          cb(notice)
        }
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

  function reloadSafe(v) {
    try {
      v.modules.native.app.reloadApp()
    } catch (e) {}
  }

  function showUpdateNotice(v, notice) {
    const RN = v.react.ReactNative
    updateState(v, { pendingNotice: null })
    const backupCount = Object.keys(readState(v).disabledBackup).length
    const details =
      '\n\nValenced: ' +
      notice.from +
      ' -> ' +
      notice.to +
      '\nDisabled: ' +
      notice.disabled +
      (notice.failed > 0 ? '\nFailed: ' + notice.failed : '')

    const buttons = [{ text: 'OK', style: 'cancel' }]
    if (backupCount > 0) {
      buttons.push({
        text: 'Restore & Reload',
        onPress: function () {
          restoreBackedUpPlugins(v, function (restored, failed) {
            RN.Alert.alert(
              'Update Guard',
              'Restored ' + restored + ' plugin(s)' + (failed > 0 ? ' (' + failed + ' failed).' : '.'),
              [
                {
                  text: 'Reload Now',
                  onPress: function () {
                    reloadSafe(v)
                  },
                },
                { text: 'Later', style: 'cancel' },
              ]
            )
          })
        },
      })
    }

    RN.Alert.alert('Update Guard', ALERT_TEXT + details, buttons)
  }

  exports.default = plugin({
    preInit: function (api) {
      try {
        const v = getV(api)
        if (!v) return
        const currentVersion = getCurrentVersion(v)
        if (!currentVersion) return
        const state = readState(v)
        if (state.lastVersion === null) {
          updateState(v, { lastVersion: currentVersion })
          return
        }
        if (state.lastVersion === currentVersion) return
        disableTargets(v, state.lastVersion, currentVersion)
      } catch (e) {}
    },
    start: function (api) {
      try {
        const v = getV(api)
        if (!v) return
        if (isDisabling) {
          onDisableFinished = function (notice) {
            if (notice && (notice.disabled > 0 || notice.failed > 0)) {
              showUpdateNotice(v, notice)
            }
          }
          return
        }
        const state = readState(v)
        if (state.pendingNotice) {
          showUpdateNotice(v, state.pendingNotice)
        }
      } catch (e) {}
    },
  })

  return exports
})({})
