(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

// Discord may load the latest messages first, so scrolls stay instant for a moment after the press.
const WINDOW = 1500;
const ACCENT = "#5865F2";
const MUTED = "#949BA4";

// Debug report: records what the button does for 15s, then copies the result.
const RECORD_MS = 15000;
const DBG = { status: "idle", report: "", stop: null, data: null, start: 0, listeners: new Set() };
const dbgSet = (status) => { DBG.status = status; DBG.listeners.forEach((l) => l()); };

// What the plugin found in this version of Discord
let found = { started: false };

// Only shapes, never text or IDs: the report must not contain messages or channels.
function shape(v) {
  if (v === null || v === undefined || typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v !== "object") return typeof v;
  return Array.isArray(v) ? "array" : "{" + Object.keys(v).slice(0, 8).map((k) => (/\d{5}/.test(k) ? "id" : k)).join(",") + "}";
}

function note(name, args, extra) {
  const events = DBG.data?.events;
  if (!events || events.length >= 80) return;
  events.push([Date.now() - DBG.start, name, Array.from(args || []).slice(0, 8).map(shape).join(" "), extra].filter((x) => x !== undefined));
}

function attempt(fn) {
  try { return fn(); } catch (e) { return "error: " + e; }
}

function discordInfo() {
  const RN = valenced.react.ReactNative;
  const out = { os: attempt(() => RN.Platform.OS + " " + RN.Platform.Version), version: null, build: null };
  for (const name of ["NativeClientInfoModule", "RTNClientInfoManager", "InfoDictionaryManager"]) {
    try {
      const m = RN.NativeModules[name] || RN.TurboModuleRegistry?.get(name);
      const c = m?.getConstants ? m.getConstants() : m;
      if (c?.Version) { out.version = c.Version; out.build = c.Build; break; }
    } catch (e) {}
  }
  return out;
}

function copyText(text) {
  const RN = valenced.react.ReactNative;
  const sources = [
    () => RN.Clipboard,
    () => RN.NativeModules.NativeClipboardModule || RN.TurboModuleRegistry?.get("NativeClipboardModule"),
    () => {
      const f = valenced.modules.finders;
      for (const pair of f.lookupModules(f.filters.withProps("setString", "getString"))) return pair[0];
    },
  ];
  for (const get of sources) {
    try {
      const c = get();
      if (typeof c?.setString === "function") { c.setString(text); return true; }
    } catch (e) {}
  }
  return false;
}

function copyReport() {
  const ok = copyText(DBG.report);
  const empty = DBG.report.includes('"events":[]');
  dbgSet(ok ? "copied" : "manual");
  try {
    valenced.react.ReactNative.Alert.alert(
      ok ? "Report copied" : "Copy failed",
      (ok ? "All good! The report is in your clipboard. Paste it in your message."
        : "Open the plugin settings, then select and copy the report text.") +
      (empty ? "\n\nNo tap on the ↓ button was seen. If you did not have time to tap it, record again." : ""));
  } catch (e) {}
}

function startRecording(version) {
  if (DBG.stop) return;
  const { before } = valenced.patcher;
  const { lookupModules, filters } = valenced.modules.finders;
  const RN = valenced.react.ReactNative;
  const R = valenced.react.ReactJSXRuntime;
  const data = {
    instantJump: version,
    valenced: attempt(() => String(valenced.modules.native.getBridgeInfo()?.version)),
    discord: discordInfo(),
    found,
    lists: [],
    components: {},
    events: [],
  };
  const undo = [];
  const stop = () => {
    clearTimeout(timer);
    undo.forEach((u) => { try { u(); } catch (e) {} });
    DBG.stop = null;
    DBG.data = null;
  };
  const spied = new Set();
  // Other ways Discord may scroll the chat, that the plugin does not handle yet
  const spy = (label, target) => {
    if (!target || (typeof target !== "object" && typeof target !== "function") || spied.has(target)) return;
    spied.add(target);
    const keys = Object.keys(target).filter((k) => /scroll|jump|present/i.test(k) && typeof target[k] === "function").slice(0, 20);
    data.lists.push(label + ": " + (keys.join(",") || "none"));
    keys.forEach((k) => {
      try { undo.push(before(target, k, (args) => { note(label + "." + k, args); return args; })); } catch (e) {}
    });
  };

  DBG.data = data;
  DBG.start = Date.now();
  const timer = setTimeout(() => {
    stop();
    DBG.report = JSON.stringify(data);
    copyReport();
  }, RECORD_MS);
  DBG.stop = stop;

  // Commands and jumpToPresent already report through the plugin's own patches
  (found.targets || []).forEach((t) => spied.add(t));
  try {
    let i = 0;
    for (const props of [["updateRows", "clearRows"], ["Commands"], ["jumpToPresent"], ["scrollToBottom"]]) {
      for (const [m] of lookupModules(filters.withProps(...props))) {
        if (i >= 12) break;
        const target = props[0] === "Commands" ? m.Commands : m;
        if (props[0] === "Commands" && !target?.updateRows && !target?.scrollToBottom) continue;
        if (!spied.has(target)) i++;
        spy(props[0] + i, target);
      }
    }
  } catch (e) { data.error = String(e); }
  attempt(() => undo.push(before(RN.UIManager, "dispatchViewManagerCommand", (args) => {
    if (/scroll|jump/i.test(String(args[1]))) note("native." + args[1], args[2]);
    return args;
  })));
  for (const k of ["jsx", "jsxs"]) {
    attempt(() => undo.push(before(R, k, (args) => {
      try {
        const t = args[0];
        const n = t?.displayName || t?.name || t?.type?.name || t?.render?.name || "";
        if (/jump|present/i.test(n)) data.components[n] = typeof t + " " + shape(args[1]);
      } catch (e) {}
      return args;
    })));
  }
  dbgSet("recording");
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, TextInput, Pressable, Modal } = valenced.react.ReactNative;
  const [, refresh] = React.useReducer((x) => x + 1, 0);
  const [popup, setPopup] = React.useState(false);
  React.useEffect(() => {
    DBG.listeners.add(refresh);
    refresh();
    return () => { DBG.listeners.delete(refresh); };
  }, []);

  const recording = DBG.status === "recording";
  const button = (label, onPress, disabled) => h(Pressable, {
    onPress,
    disabled,
    accessibilityRole: "button",
    style: { marginTop: 12, alignItems: "center", paddingVertical: 12, borderRadius: 12, backgroundColor: ACCENT, opacity: disabled ? 0.5 : 1 },
  }, h(Text, { style: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 } }, label));

  const help = {
    idle: "The ↓ button still scrolls? Record a report to help fix it.",
    recording: "Recording (15s). Close Settings, open a chat, scroll up, then tap the ↓ button.",
    copied: "Report copied. Paste it in your message.",
    manual: "Automatic copy failed. Select all the text below and copy it.",
  }[DBG.status];

  return h(ScrollView, { contentContainerStyle: { padding: 16, paddingBottom: 48 } },
    h(Text, { style: { color: MUTED, fontSize: 14, fontWeight: "700", marginBottom: 8, marginLeft: 4 } }, "Debug"),
    h(Text, { style: { color: MUTED, fontSize: 13, marginLeft: 4 } }, help),
    button(recording ? "Recording..." : "Record debug report (15s)", () => setPopup(true), recording),
    h(Modal, { visible: popup, transparent: true, animationType: "fade", onRequestClose: () => setPopup(false) },
      h(View, { style: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.7)" } },
        h(View, { style: { padding: 20, borderRadius: 20, backgroundColor: "#2B2D31" } },
          h(Text, { style: { color: "#FFFFFF", fontSize: 18, fontWeight: "800", marginBottom: 12 } }, "Debug report"),
          h(Text, { style: { color: "#DBDEE1", fontSize: 15, lineHeight: 23 } },
            "Read this first. After tapping Start report you have 15 seconds to:\n\n" +
            "1. Close Settings completely\n" +
            "2. Open a chat with a lot of messages\n" +
            "3. Scroll up until the ↓ button appears\n" +
            "4. Tap the ↓ button\n\n" +
            "A message tells you when it is done. The report is then in your clipboard: paste it in your message. It contains no messages, names or channels."),
          button("Start report", () => { setPopup(false); startRecording(api?.plugin?.manifest?.version?.nums?.join(".") ?? api?.plugin?.manifest?.version); }),
          h(Pressable, { onPress: () => setPopup(false), accessibilityRole: "button", style: { marginTop: 8, alignItems: "center", paddingVertical: 12 } },
            h(Text, { style: { color: "#DBDEE1", fontWeight: "700", fontSize: 14 } }, "Cancel"))))),
    DBG.report && !recording ? button("Copy last report again", copyReport) : null,
    DBG.status === "manual" ? h(TextInput, {
      value: DBG.report,
      multiline: true,
      selectTextOnFocus: true,
      showSoftInputOnFocus: false,
      style: { marginTop: 12, maxHeight: 160, padding: 12, borderRadius: 12, color: MUTED, backgroundColor: "rgba(128,128,128,0.12)", fontSize: 12 },
    }) : null);
}

exports.default = plugin({
  SettingsComponent: Settings,
  start({ cleanup }) {
    const { getModules, filters } = valenced.modules.finders;
    const { before } = valenced.patcher;
    const patched = new Set();
    let until = 0;
    const arm = () => { until = Date.now() + WINDOW; };
    const state = found = { started: true, button: [], jumpToPresent: 0, commands: [] };
    // Not enumerable: kept out of the report
    Object.defineProperty(state, "targets", { value: [] });

    cleanup(
      () => { until = 0; DBG.stop?.(); DBG.status = "idle"; found = { started: false }; },
      getModules(filters.withName("JumpToPresentButton"), (button) => {
        state.button.push(typeof button?.default);
        if (typeof button?.default !== "function") return;
        cleanup(before(button, "default", (args) => {
          const [props, ...rest] = args;
          const jump = props?.onJumpToPresent;
          if (typeof jump !== "function") return args;
          return [{ ...props, onJumpToPresent(...a) { arm(); note("press"); return jump.apply(this, a); } }, ...rest];
        }));
      }, { returnNamespace: true }),
      getModules(filters.withProps("jumpToPresent", "jumpToMessage"), (actions) => {
        state.jumpToPresent++;
        state.targets.push(actions);
        cleanup(before(actions, "jumpToPresent", (args) => { arm(); note("jumpToPresent", args); return args; }));
      }, { max: 1 }),
      // The native chat list: scrollToBottom(list, animated), scrollTo(list, row, animated, ...)
      getModules(filters.withProps("Commands"), ({ Commands }) => {
        if (!Commands?.scrollToBottom || !Commands.updateRows || patched.has(Commands)) return;
        patched.add(Commands);
        state.targets.push(Commands);
        state.commands.push(Object.keys(Commands).join(","));
        // Hermes shares loop variables between closures, so a for loop would use the last value everywhere
        [["scrollToBottom", 1], ["scrollTo", 2]].forEach(([key, animated]) => {
          if (typeof Commands[key] !== "function") return;
          cleanup(before(Commands, key, (args) => {
            const instant = Date.now() < until && args[animated] !== false;
            note(key, args, instant ? "made instant" : "unchanged");
            if (!instant) return args;
            const next = [...args];
            next[animated] = false;
            return next;
          }));
        });
      }),
    );
  },
});

return exports;
})({});