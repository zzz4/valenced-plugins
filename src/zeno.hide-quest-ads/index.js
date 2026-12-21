(function (exports) {
const diag = { patched: [], missing: [], errors: [], blocked: {} };

const safe = (fn) => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};
const isFn = (v) => typeof v === "function";
const isStore = (name) => (m) => isFn(m.getName) && m.getName() === name;

const MATCHERS = {
  QuestStore: isStore("QuestStore"),
  QuestDockStore: isStore("QuestDockStore"),
  actions: (m) => isFn(m.fetchQuestToDeliver) && isFn(m.dismissQuestContent),
};

// [module, function, replacement result]
const PATCHES = [
  ["actions", "fetchQuestToDeliver", () => Promise.resolve()],
  ["actions", "fetchEarnedQuestToDeliver", () => Promise.resolve()],
  ["QuestStore", "isAdContentDismissed", () => true],
];

const found = {};

const scan = () => {
  let missing = Object.keys(MATCHERS).filter((key) => !found[key]);
  for (let id = 0; id < 60000 && missing.length; id++) {
    const raw = safe(() => valenced.modules.metro.getInitializedModuleExports(id));
    if (!raw) continue;
    for (const m of [raw, safe(() => raw.default)]) {
      if (!m || safe(() => m.__zenoProbe__) !== undefined) continue;
      missing = missing.filter((key) => {
        if (!safe(() => MATCHERS[key](m))) return true;
        found[key] = m;
        return false;
      });
    }
  }
};

const report = () =>
  JSON.stringify({
    ...diag,
    dockState: safe(() => found.QuestDockStore?.getState?.()) ?? null,
  });

function Settings() {
  const React = valenced.react.React;
  const { View, Text, Pressable, Share } = valenced.react.ReactNative;
  const h = React.createElement;
  return h(
    View,
    { style: { padding: 16 } },
    h(
      Pressable,
      {
        onPress: () => Share.share({ message: report() }),
        style: { backgroundColor: "#5865F2", borderRadius: 12, padding: 14, alignItems: "center" },
      },
      h(Text, { style: { color: "#FFFFFF", fontWeight: "600" } }, "Share debug info")
    )
  );
}

exports.default = plugin({
  SettingsComponent: Settings,
  start({ cleanup }) {
    const unpatches = [];
    const done = new Set();
    let timer = null;
    let tries = 0;

    const apply = () => {
      timer = null;
      scan();
      for (const [mod, key, result] of PATCHES) {
        const name = mod + "." + key;
        if (done.has(name) || !isFn(found[mod]?.[key])) continue;
        try {
          unpatches.push(
            valenced.patcher.instead(found[mod], key, () => {
              diag.blocked[name] = (diag.blocked[name] || 0) + 1;
              return result();
            })
          );
          done.add(name);
          diag.patched.push(name);
          safe(() => found[mod].emitChange?.());
        } catch (e) {
          diag.errors.push(name + ": " + (e?.message || e));
        }
      }
      diag.missing = PATCHES.map(([m, k]) => m + "." + k).filter((n) => !done.has(n));
      // Some modules load late: retry for a while.
      if (diag.missing.length && ++tries < 20) timer = setTimeout(apply, 3000);
    };

    apply();

    cleanup(() => {
      if (timer !== null) clearTimeout(timer);
      unpatches.splice(0).forEach((unpatch) => safe(unpatch));
      diag.patched = [];
      diag.blocked = {};
      diag.errors = [];
    });
  },
});

return exports;
})({});