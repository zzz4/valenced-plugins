(function (exports) {
const DEFAULT_CFG = { speed: 1 };
const MIN_SPEED = 0.2;
const MAX_SPEED = 3;
const TICK_MS = 200; // how often the chat is redrawn
const MAX_MESSAGES = 8; // newest messages of the open channel that move
const CYCLE_MS = 3000; // one full rainbow at speed 1
const MARK = "\u200b"; // invisible character toggled to make Discord redraw a message

const STRINGS = {
  en: ["Speed", "Rainbow text", "Only you can see this effect."],
  fr: ["Vitesse", "Texte arc-en-ciel", "Toi seul vois cet effet."],
  es: ["Velocidad", "Texto arcoíris", "Solo tú ves este efecto."],
  de: ["Geschwindigkeit", "Regenbogentext", "Nur du siehst diesen Effekt."],
  it: ["Velocità", "Testo arcobaleno", "Solo tu vedi questo effetto."],
  pt: ["Velocidade", "Texto arco-íris", "Só você vê este efeito."],
  nl: ["Snelheid", "Regenboogtekst", "Alleen jij ziet dit effect."],
  pl: ["Szybkość", "Tęczowy tekst", "Tylko ty widzisz ten efekt."],
  ru: ["Скорость", "Радужный текст", "Эффект видите только вы."],
  tr: ["Hız", "Gökkuşağı metni", "Bu efekti yalnızca sen görürsün."],
  ja: ["速度", "虹色テキスト", "この効果はあなたにだけ表示されます。"],
  ko: ["속도", "무지개 텍스트", "이 효과는 나에게만 보여요."],
  zh: ["速度", "彩虹文字", "此效果仅你可见。"],
};

let cfg = Object.assign({}, DEFAULT_CFG);

const safeGet = (fn) => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};

const normalizeConfig = (raw) => {
  const speed = Number(raw?.speed);
  return { speed: speed >= MIN_SPEED && speed <= MAX_SPEED ? speed : DEFAULT_CFG.speed };
};

// ---------- Module lookup (ids differ between Discord versions) ----------

const cache = {};
const findModule = (key, knownId, test) => {
  if (cache[key]) return cache[key];
  const match = (id) => {
    const m = safeGet(() => valenced.modules.metro.getInitializedModuleExports(id));
    if (!m) return null;
    for (const c of [safeGet(() => m.default), m]) {
      // Catch-all proxies answer to any property name: skip them.
      if (c && safeGet(() => c.__rainbowProbe === undefined && test(c))) return c;
    }
    return null;
  };
  let value = match(knownId);
  for (let id = 0; !value && id < 30000; id++) value = match(id);
  return (cache[key] = value);
};

const isStore = (name) => (m) => m.getName?.() === name;
const getFlux = () =>
  findModule("flux", 572, (m) => ["dispatch", "subscribe", "register"].every((k) => typeof m[k] === "function"));
const getMessageStore = () => findModule("messages", -1, isStore("MessageStore"));
const getSelectedChannelStore = () => findModule("channel", 5091, isStore("SelectedChannelStore"));

// ---------- Colors ----------

const hueToRgb = (hue) => {
  const h = (((hue % 1) + 1) % 1) * 6;
  const x = Math.round(255 * (1 - Math.abs((h % 2) - 1)));
  return [[255, x, 0], [x, 255, 0], [0, 255, x], [0, x, 255], [x, 0, 255], [255, 0, x]][Math.floor(h) % 6];
};
// Signed ARGB integer, the format the native chat expects.
const argb = (hue) => {
  const [r, g, b] = hueToRgb(hue);
  return (0xff << 24) | (r << 16) | (g << 8) | b;
};

// ---------- Engine ----------

const startEngine = () => {
  let active = true;
  let phase = 0;
  let last = Date.now();
  let odd = false;
  const seen = new Map(); // channelId -> Set of message ids shown in the chat
  const touched = new Map(); // id -> channelId, to restore on stop

  const originalStringify = JSON.stringify;
  const patched = function (value, ...rest) {
    if (active && Array.isArray(value) && value[0] && typeof value[0] === "object") {
      try {
        if (value.some((r) => r?.message?.textColor !== undefined)) {
          value = value.map((r, i) => {
            const msg = r?.message;
            if (!msg?.id || msg.textColor === undefined) return r;
            if (!seen.has(msg.channelId)) seen.set(msg.channelId, new Set());
            seen.get(msg.channelId).add(msg.id);
            return Object.assign({}, r, {
              message: Object.assign({}, msg, { textColor: argb(phase + (r.index ?? i) * 0.08) }),
            });
          });
        }
      } catch {}
    }
    return originalStringify.call(JSON, value, ...rest);
  };
  JSON.stringify = patched;

  const redraw = (channelId, id, mark) => {
    const content = getMessageStore()?.getMessage?.(channelId, id)?.content;
    if (!content) return false;
    const clean = content.endsWith(MARK) ? content.slice(0, -1) : content;
    getFlux()?.dispatch({
      type: "MESSAGE_UPDATE",
      message: { id, channel_id: channelId, content: mark ? clean + MARK : clean },
    });
    return true;
  };

  // Newer snowflake ids are longer, or greater at the same length.
  const newestFirst = (a, b) => b.length - a.length || (a < b ? 1 : a > b ? -1 : 0);

  const timer = setInterval(() => {
    const now = Date.now();
    phase = (phase + ((now - last) / CYCLE_MS) * cfg.speed) % 1;
    last = now;
    // Nothing to draw while the app is in the background: save the battery.
    const appState = safeGet(() => valenced.react.ReactNative.AppState.currentState);
    if (appState && appState !== "active") return;
    safeGet(() => {
      const channelId = getSelectedChannelStore()?.getChannelId?.();
      const ids = seen.get(channelId);
      if (!ids) return;
      odd = !odd;
      for (const id of [...ids].sort(newestFirst).slice(0, MAX_MESSAGES)) {
        if (redraw(channelId, id, odd)) touched.set(id, channelId);
      }
    });
  }, TICK_MS);

  return () => {
    active = false;
    clearInterval(timer);
    // Put the original texts back.
    for (const [id, channelId] of touched) safeGet(() => redraw(channelId, id, false));
    if (JSON.stringify === patched) JSON.stringify = originalStringify;
  };
};

// ---------- Settings ----------

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, PanResponder } = valenced.react.ReactNative;

  api.jsonStorage.use();
  const saved = normalizeConfig(api.jsonStorage.cache);
  const [speed, setSpeed] = React.useState(saved.speed);
  const [phase, setPhase] = React.useState(0);
  const speedRef = React.useRef(speed);
  const widthRef = React.useRef(1);
  const startRef = React.useRef(0);
  const panRef = React.useRef(null);
  speedRef.current = speed;

  React.useEffect(() => {
    const timer = setInterval(() => setPhase((p) => (p + (80 / CYCLE_MS) * speedRef.current) % 1), 80);
    return () => clearInterval(timer);
  }, []);

  if (!panRef.current) {
    const apply = (x) => {
      const ratio = Math.min(1, Math.max(0, x / widthRef.current));
      const next = Math.round((MIN_SPEED + ratio * (MAX_SPEED - MIN_SPEED)) * 10) / 10;
      speedRef.current = next;
      cfg = { speed: next };
      setSpeed(next);
    };
    const save = () => safeGet(() => api.jsonStorage.set({ speed: speedRef.current }));
    panRef.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startRef.current = e.nativeEvent.locationX;
        apply(startRef.current);
      },
      onPanResponderMove: (_, g) => apply(startRef.current + g.dx),
      onPanResponderRelease: save,
      onPanResponderTerminate: save,
    });
  }

  const locale = safeGet(() => findModule("locale", -1, isStore("LocaleStore"))?.locale) || "en";
  const [speedLabel, sample, note] = STRINGS[String(locale).slice(0, 2)] || STRINGS.en;
  const ratio = (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);
  const card = { margin: 12, marginBottom: 0, padding: 16, borderRadius: 16, backgroundColor: "#2B2D31" };
  const color = (i) => `rgb(${hueToRgb(phase + i * 0.06).join(",")})`;

  return h(
    View,
    null,
    h(
      View,
      { style: card },
      h(
        Text,
        { style: { fontSize: 24, fontWeight: "700", textAlign: "center" } },
        Array.from(sample).map((letter, i) => h(Text, { key: i, style: { color: color(i) } }, letter))
      )
    ),
    h(
      View,
      { style: card },
      h(
        View,
        { style: { flexDirection: "row", justifyContent: "space-between" } },
        h(Text, { style: { color: "#F2F3F5", fontSize: 16, fontWeight: "600" } }, speedLabel),
        h(Text, { style: { color: "#B5BAC1", fontSize: 16 } }, `×${speed.toFixed(1)}`)
      ),
      h(
        View,
        Object.assign(
          {
            collapsable: false,
            style: { height: 44, justifyContent: "center", marginHorizontal: 10, marginTop: 6 },
            onLayout: (e) => {
              widthRef.current = e.nativeEvent.layout.width || 1;
            },
          },
          panRef.current.panHandlers
        ),
        // pointerEvents none: touch positions stay relative to the whole track
        h(
          View,
          { pointerEvents: "none", style: { height: 6, borderRadius: 3, backgroundColor: "#4E5058" } },
          h(View, { style: { width: `${ratio * 100}%`, height: 6, borderRadius: 3, backgroundColor: "#5865F2" } }),
          h(View, {
            style: {
              position: "absolute",
              left: `${ratio * 100}%`,
              top: -9,
              marginLeft: -12,
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: "#FFFFFF",
            },
          })
        )
      )
    ),
    h(Text, { style: { color: "#949BA4", fontSize: 13, textAlign: "center", marginTop: 12 } }, note)
  );
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const apply = (value) => {
      cfg = normalizeConfig(value !== undefined ? value : jsonStorage?.cache);
    };
    apply();
    safeGet(() => {
      const res = jsonStorage?.get?.();
      res?.then?.(apply)?.catch?.(() => {});
    });
    cleanup(startEngine());
  },
});

return exports;
})({});