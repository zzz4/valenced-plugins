(function (exports) {
const MODES = ["smooth", "wave", "steps", "gradient", "blocks"];
const PALETTES = ["rainbow", "pastel", "cold"];
const DEFAULT_CFG = { mode: "wave", palette: "rainbow", speed: 1, spread: 0.08, block: 4, reverse: false };
const RANGES = { speed: [0.2, 3, 0.1], spread: [0.02, 0.25, 0.01], block: [1, 12, 1] };
const MAX_CHUNKS = 80; // colored pieces per message, keeps the chat fluid
const TICK_MS = 80; // same rate as the settings preview; // how often the chat is redrawn
const MAX_MESSAGES = 8; // newest messages of the open channel that move
const CYCLE_MS = 3000; // one full rainbow at speed 1
const MARK = "\u200b"; // invisible character toggled to make Discord redraw a message

const STRINGS = {
  en: ["Speed", "Rainbow text", "Only you can see this effect.", "Spread", "Block size", "Reverse", "Solid", "Wave", "Steps", "Gradient", "Blocks", "Rainbow", "Pastel", "Cold"],
  fr: ["Vitesse", "Texte arc-en-ciel", "Toi seul vois cet effet.", "Écart des couleurs", "Taille des blocs", "Inverser", "Uni fluide", "Vague", "Paliers", "Dégradé", "Blocs", "Arc-en-ciel", "Pastel", "Froid"],
  es: ["Velocidad", "Texto arcoíris", "Solo tú ves este efecto.", "Separación", "Tamaño de bloque", "Invertir", "Uniforme", "Ola", "Saltos", "Degradado", "Bloques", "Arcoíris", "Pastel", "Frío"],
  de: ["Geschwindigkeit", "Regenbogentext", "Nur du siehst diesen Effekt.", "Farbabstand", "Blockgröße", "Umkehren", "Einfarbig", "Welle", "Stufen", "Verlauf", "Blöcke", "Regenbogen", "Pastell", "Kalt"],
  it: ["Velocità", "Testo arcobaleno", "Solo tu vedi questo effetto.", "Distanza colori", "Dimensione blocchi", "Inverti", "Uniforme", "Onda", "Scatti", "Sfumatura", "Blocchi", "Arcobaleno", "Pastello", "Freddo"],
  pt: ["Velocidade", "Texto arco-íris", "Só você vê este efeito.", "Espaçamento", "Tamanho do bloco", "Inverter", "Uniforme", "Onda", "Saltos", "Degradê", "Blocos", "Arco-íris", "Pastel", "Frio"],
  nl: ["Snelheid", "Regenboogtekst", "Alleen jij ziet dit effect.", "Kleurafstand", "Blokgrootte", "Omkeren", "Effen", "Golf", "Stappen", "Verloop", "Blokken", "Regenboog", "Pastel", "Koel"],
  pl: ["Szybkość", "Tęczowy tekst", "Tylko ty widzisz ten efekt.", "Rozstaw kolorów", "Rozmiar bloku", "Odwróć", "Jednolity", "Fala", "Skoki", "Gradient", "Bloki", "Tęcza", "Pastel", "Chłodny"],
  ru: ["Скорость", "Радужный текст", "Эффект видите только вы.", "Разброс цветов", "Размер блока", "Обратно", "Сплошной", "Волна", "Шаги", "Градиент", "Блоки", "Радуга", "Пастель", "Холодный"],
  tr: ["Hız", "Gökkuşağı metni", "Bu efekti yalnızca sen görürsün.", "Renk aralığı", "Blok boyutu", "Ters çevir", "Tek renk", "Dalga", "Adımlar", "Geçiş", "Bloklar", "Gökkuşağı", "Pastel", "Soğuk"],
  ja: ["速度", "虹色テキスト", "この効果はあなたにだけ表示されます。", "色の間隔", "ブロックの大きさ", "逆方向", "単色", "波", "段階", "グラデーション", "ブロック", "虹", "パステル", "寒色"],
  ko: ["속도", "무지개 텍스트", "이 효과는 나에게만 보여요.", "색 간격", "블록 크기", "반대로", "단색", "물결", "단계", "그라데이션", "블록", "무지개", "파스텔", "차가운 색"],
  zh: ["速度", "彩虹文字", "此效果仅你可见。", "颜色间距", "色块大小", "反向", "纯色", "波浪", "跳色", "渐变", "色块", "彩虹", "粉彩", "冷色"],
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
  const out = Object.assign({}, DEFAULT_CFG);
  if (MODES.includes(raw?.mode)) out.mode = raw.mode;
  if (PALETTES.includes(raw?.palette)) out.palette = raw.palette;
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const n = Number(raw?.[key]);
    if (n >= min && n <= max) out[key] = n;
  }
  out.reverse = raw?.reverse === true;
  return out;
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
const colorRgb = (hue, palette) => {
  const h = ((hue % 1) + 1) % 1;
  // cold: go back and forth between cyan and violet
  if (palette === "cold") return hueToRgb(0.48 + (1 - Math.abs(2 * h - 1)) * 0.32);
  const rgb = hueToRgb(h);
  return palette === "pastel" ? rgb.map((v) => Math.round(v + (255 - v) * 0.5)) : rgb;
};
// Signed ARGB integer, the format the native chat expects.
const argb = ([r, g, b]) => (0xff << 24) | (r << 16) | (g << 8) | b;

// Color of the piece number i (letter, block or message) for the current mode.
const hueAt = (c, phase, i) => {
  const move = c.reverse ? phase : -phase;
  if (c.mode === "smooth") return move;
  const hue = i * c.spread + move;
  if (c.mode === "steps") return Math.floor((((hue % 1) + 1) % 1) * 6) / 6;
  if (c.mode === "blocks") return i / 6 + Math.floor(move * 6) / 6;
  return hue;
};

// The chat only takes one text color per message. To color inside a message, the
// text is split into "mention" nodes, the only ones with their own color.
const colorContent = (message, phase) => {
  const content = message.content;
  const length = content.reduce((n, p) => n + (p?.type === "text" ? String(p.content).length : 0), 0);
  const min = cfg.mode === "blocks" ? cfg.block : 1;
  const size = Math.max(min, Math.ceil(length / MAX_CHUNKS));
  let index = 0;
  const walk = (parts) => parts.flatMap((part) => {
    // bold, italic, underline, strikethrough: color the text inside
    if (["strong", "em", "u", "s"].includes(part?.type) && Array.isArray(part.content)) {
      return [Object.assign({}, part, { content: walk(part.content) })];
    }
    if (part?.type !== "text" || typeof part.content !== "string") return [part];
    if (cfg.mode === "gradient") {
      if (!part.content.replace(/[\s\u200b]/g, "")) return [part];
      // the three colors rotate with time, which makes the gradient flow
      const move = cfg.reverse ? phase : -phase;
      const [primaryColor, secondaryColor, tertiaryColor] = [0, 1, 2].map(
        (k) => argb(colorRgb(move + k / 3, cfg.palette)) & 0xffffff
      );
      return [
        {
          type: "mention",
          channelId: message.channelId,
          guildId: message.guildId || "0",
          roleId: "0",
          roleName: part.content,
          roleColor: primaryColor,
          roleColors: { primaryColor, secondaryColor, tertiaryColor },
          color: primaryColor,
          colorString: "#" + primaryColor.toString(16).padStart(6, "0"),
          content: [{ type: "text", content: part.content }],
        },
      ];
    }
    const chars = Array.from(part.content);
    const out = [];
    for (let k = 0; k < chars.length; k += size) {
      const text = chars.slice(k, k + size).join("");
      if (!text.replace(/[\s\u200b]/g, "")) {
        out.push({ type: "text", content: text });
        continue;
      }
      const rgb = colorRgb(hueAt(cfg, phase, index++), cfg.palette);
      const color = argb(rgb) & 0xffffff;
      // every field of a real role mention is needed, or the color is ignored
      out.push({
        type: "mention",
        channelId: message.channelId,
        guildId: message.guildId || "0",
        roleId: "0",
        roleName: text,
        roleColor: color,
        roleColors: null,
        color,
        colorString: "#" + color.toString(16).padStart(6, "0"),
        content: [{ type: "text", content: text }],
      });
    }
    return out;
  });
  return walk(content);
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
            const color = argb(colorRgb(hueAt(cfg, phase, r.index ?? i), cfg.palette));
            const next = Object.assign({}, msg, { textColor: color });
            if ((cfg.mode === "gradient" || cfg.mode === "blocks") && Array.isArray(msg.content)) {
              next.content = colorContent(msg, phase);
            }
            return Object.assign({}, r, { message: next });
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

function Slider({ label, shown, range, value, onChange, onDone, style }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, PanResponder } = valenced.react.ReactNative;
  const [min, max, step] = range;
  const widthRef = React.useRef(1);
  const startRef = React.useRef(0);
  const panRef = React.useRef(null);
  const callbacks = React.useRef({});
  callbacks.current = { onChange, onDone };

  if (!panRef.current) {
    const apply = (x) => {
      const ratio = Math.min(1, Math.max(0, x / widthRef.current));
      const next = min + Math.round((ratio * (max - min)) / step) * step;
      callbacks.current.onChange(Math.min(max, Math.round(next * 100) / 100));
    };
    const done = () => callbacks.current.onDone();
    panRef.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startRef.current = e.nativeEvent.locationX;
        apply(startRef.current);
      },
      onPanResponderMove: (_, g) => apply(startRef.current + g.dx),
      onPanResponderRelease: done,
      onPanResponderTerminate: done,
    });
  }

  const ratio = (value - min) / (max - min);
  return h(
    View,
    { style },
    h(
      View,
      { style: { flexDirection: "row", justifyContent: "space-between" } },
      h(Text, { style: { color: "#F2F3F5", fontSize: 16, fontWeight: "600" } }, label),
      h(Text, { style: { color: "#B5BAC1", fontSize: 16 } }, shown)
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
  );
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { View, Text, PanResponder, Pressable } = valenced.react.ReactNative;

  api.jsonStorage.use();
  const [conf, setConf] = React.useState(() => normalizeConfig(api.jsonStorage.cache));
  const [phase, setPhase] = React.useState(0);
  const confRef = React.useRef(conf);
  const initialRef = React.useRef(JSON.stringify(conf));

  React.useEffect(
    () => () => {
      if (JSON.stringify(confRef.current) !== initialRef.current) safeGet(() => api.plugin.requireReload());
    },
    []
  );

  React.useEffect(() => {
    const timer = setInterval(
      () => setPhase((p) => (p + (80 / CYCLE_MS) * confRef.current.speed) % 1),
      80
    );
    return () => clearInterval(timer);
  }, []);

  const save = () => safeGet(() => api.jsonStorage.set(confRef.current));
  const update = (patch) => {
    cfg = confRef.current = Object.assign({}, confRef.current, patch);
    setConf(cfg);
  };

  const locale = safeGet(() => findModule("locale", -1, isStore("LocaleStore"))?.locale) || "en";
  const t = STRINGS[String(locale).slice(0, 2)] || STRINGS.en;
  const [speedLabel, sample, note, spreadLabel, blockLabel, reverseLabel] = t;
  const modeNames = t.slice(6, 11);
  const paletteNames = t.slice(11);
  const card = { margin: 12, marginBottom: 0, padding: 16, borderRadius: 16, backgroundColor: "#2B2D31" };

  const letters = Array.from(sample);
  const perLetter = conf.mode === "gradient" || conf.mode === "blocks";
  const pieceOf = (i) => (conf.mode === "blocks" ? Math.floor(i / conf.block) : conf.mode === "gradient" ? i : 0);
  const color = (i) => `rgb(${colorRgb(hueAt(conf.mode === "gradient" ? Object.assign({}, conf, { spread: 1 / 12 }) : conf, phase, i), conf.palette).join(",")})`;

  const chip = (key, label, selected, patch) =>
    h(
      Pressable,
      {
        key,
        onPress: () => {
          update(patch);
          save();
        },
        style: {
          paddingVertical: 8,
          paddingHorizontal: 14,
          margin: 4,
          borderRadius: 18,
          backgroundColor: selected ? "#5865F2" : "#4E5058",
        },
      },
      h(Text, { style: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" } }, label)
    );
  const chips = (children) =>
    h(View, { style: [card, { flexDirection: "row", flexWrap: "wrap", padding: 8 }] }, children);
  const slider = (key, label, shown) =>
    h(Slider, {
      key,
      label,
      shown,
      range: RANGES[key],
      value: conf[key],
      onChange: (v) => update({ [key]: v }),
      onDone: save,
      style: card,
    });

  return h(
    View,
    { style: { paddingBottom: 24 } },
    h(
      View,
      { style: card },
      // three sample lines, to show how the colors move from one message to the next
      [0, 1, 2].map((row) =>
        h(
          Text,
          { key: row, style: { fontSize: 22, fontWeight: "700", textAlign: "center" } },
          letters.map((letter, i) =>
            h(Text, { key: i, style: { color: color(perLetter ? pieceOf(i) : row) } }, letter)
          )
        )
      )
    ),
    chips(MODES.map((m, i) => chip(m, modeNames[i], conf.mode === m, { mode: m }))),
    chips([
      ...PALETTES.map((p, i) => chip(p, paletteNames[i], conf.palette === p, { palette: p })),
      chip("reverse", "⇄ " + reverseLabel, conf.reverse, { reverse: !conf.reverse }),
    ]),
    slider("speed", speedLabel, `×${conf.speed.toFixed(1)}`),
    ["wave", "steps"].includes(conf.mode) ? slider("spread", spreadLabel, `${Math.round(conf.spread * 100)}%`) : null,
    conf.mode === "blocks" ? slider("block", blockLabel, String(conf.block)) : null,
    h(Text, { style: { color: "#949BA4", fontSize: 13, textAlign: "center", marginTop: 12 } }, note)
  );
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage, plugin }) {
    if (plugin?.startedLate) plugin.requireReload();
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
  stop({ plugin }) {
    plugin?.requireReload();
  },
});

return exports;
})({});