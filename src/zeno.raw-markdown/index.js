(function (exports) {
const SCHEMA_VERSION = 2;

const SECTIONS = [
  {
    title: "Text Formatting",
    items: [
      { id: "em", label: "Italic", raw: "*text* / _text_", sample: "text", style: { fontStyle: "italic" } },
      { id: "strong", label: "Bold", raw: "**text**", sample: "text", style: { fontWeight: "700" } },
      { id: "u", label: "Underline", raw: "__text__", sample: "text", style: { textDecorationLine: "underline" } },
      { id: "s", label: "Strikethrough", raw: "~~text~~", sample: "text", style: { textDecorationLine: "line-through" } },
      { id: "spoiler", label: "Spoiler", raw: "||text||", sample: "hidden", style: { backgroundColor: "#1E1F22", color: "#B5BAC1", paddingHorizontal: 4, borderRadius: 4 } },
    ],
  },
  {
    title: "Organizational",
    items: [
      { id: "heading", label: "Headers", raw: "# H1 / ## H2 / ### H3", sample: "Heading", style: { fontWeight: "800", fontSize: 16 } },
      { id: "subtext", label: "Subtext", raw: "-# small text", sample: "small text", style: { fontSize: 11, color: "#949BA4" } },
      { id: "link", label: "Masked Links", raw: "[label](https://...)", sample: "label", style: { color: "#00A8FC", textDecorationLine: "underline" } },
      { id: "unorderedList", label: "Unordered Lists", raw: "- item / * item", sample: "• item", style: {} },
      { id: "orderedList", label: "Ordered Lists", raw: "1. item", sample: "1. item", style: {} },
    ],
  },
  {
    title: "Code & Quotes",
    items: [
      { id: "inlineCode", label: "Inline Code", raw: "`code`", sample: "code", style: { fontFamily: "monospace", backgroundColor: "#1E1F22", paddingHorizontal: 4, borderRadius: 4 } },
      { id: "codeBlock", label: "Code Block", raw: "```code```", sample: "code block", style: { fontFamily: "monospace", backgroundColor: "#1E1F22", paddingHorizontal: 6, borderRadius: 4 } },
      { id: "blockQuoteSingle", label: "Block Quote (>)", raw: "> single line", sample: "▎ single line", style: { color: "#B5BAC1" } },
      { id: "blockQuoteMulti", label: "Block Quote (>>>)", raw: ">>> multi-line", sample: "▎ multi-line", style: { color: "#B5BAC1" } },
    ],
  },
];

const DEFAULT_DISABLED = {
  em: true,
  strong: true,
  u: true,
  s: true,
  spoiler: true,
  heading: true,
  subtext: true,
  link: true,
  unorderedList: true,
  orderedList: true,
  inlineCode: true,
  codeBlock: true,
  blockQuoteSingle: true,
  blockQuoteMulti: true,
};

const DEFAULT_CFG = {
  schemaVersion: SCHEMA_VERSION,
  disabled: Object.assign({}, DEFAULT_DISABLED),
};

let cfg = {
  schemaVersion: SCHEMA_VERSION,
  disabled: Object.assign({}, DEFAULT_DISABLED),
};

let ruleBackups = [];

const normalizeConfig = (raw) => {
  if (!raw || raw.schemaVersion !== SCHEMA_VERSION) {
    return {
      schemaVersion: SCHEMA_VERSION,
      disabled: Object.assign({}, DEFAULT_DISABLED),
    };
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    disabled: Object.assign({}, DEFAULT_DISABLED, raw.disabled || {}),
  };
};

const isRuleDisabled = (ruleName, raw) => {
  if (!cfg.disabled) return false;

  if (ruleName === "list") {
    const trimmed = raw.replace(/^\s+/, "");
    const isOrdered = /^\d+\.\s/.test(trimmed);
    return isOrdered ? Boolean(cfg.disabled.orderedList) : Boolean(cfg.disabled.unorderedList);
  }

  if (ruleName === "blockQuote") {
    const isMulti = raw.trimStart().startsWith(">>>");
    return isMulti ? Boolean(cfg.disabled.blockQuoteMulti) : Boolean(cfg.disabled.blockQuoteSingle);
  }

  return Boolean(cfg.disabled[ruleName]);
};

const wrapRuleParse = (ruleName, origParse) => {
  const wrapped = function (capture, nestedParse, state) {
    const raw = capture && typeof capture[0] === "string" ? capture[0] : "";
    if (raw && isRuleDisabled(ruleName, raw)) {
      return {
        type: "text",
        content: raw,
      };
    }
    return origParse.apply(this, arguments);
  };
  wrapped.__zenoRawMd = true;
  return wrapped;
};

const TARGET_RULES = [
  "em",
  "strong",
  "u",
  "s",
  "spoiler",
  "heading",
  "subtext",
  "link",
  "list",
  "inlineCode",
  "codeBlock",
  "blockQuote",
];

const patchRulesObject = (rulesObj) => {
  if (!rulesObj || typeof rulesObj !== "object") return;
  for (let i = 0; i < TARGET_RULES.length; i++) {
    const name = TARGET_RULES[i];
    const rule = rulesObj[name];
    if (!rule || typeof rule.parse !== "function" || rule.parse.__zenoRawMd) continue;
    const orig = rule.parse;
    rule.parse = wrapRuleParse(name, orig);
    ruleBackups.push({ rule, orig });
  }
};

function startPlugin() {
  stopPlugin();

  const metro = valenced?.modules?.metro;
  if (!metro) return;

  const smd = metro.getInitializedModuleExports?.(2073);
  const dmdWrap = metro.getInitializedModuleExports?.(6669);
  const dmd = dmdWrap?.default || dmdWrap;

  if (dmd?.defaultRules) patchRulesObject(dmd.defaultRules);
  if (dmd?.topicRules) patchRulesObject(dmd.topicRules);
  if (dmd?.guildEventRules) patchRulesObject(dmd.guildEventRules);
  if (dmd?.notifCenterV2MessagePreviewRules) patchRulesObject(dmd.notifCenterV2MessagePreviewRules);
  if (dmd?.lockscreenWidgetMessageRules) patchRulesObject(dmd.lockscreenWidgetMessageRules);
  if (smd?.defaultRules) patchRulesObject(smd.defaultRules);
}

function stopPlugin() {
  for (let i = 0; i < ruleBackups.length; i++) {
    const b = ruleBackups[i];
    try { b.rule.parse = b.orig; } catch (e) {}
  }
  ruleBackups = [];
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;

  api.jsonStorage.use();
  const current = normalizeConfig(api.jsonStorage.cache);
  const disabled = current.disabled;

  React.useEffect(() => {
    const raw = api.jsonStorage.cache;
    if (!raw || raw.schemaVersion !== SCHEMA_VERSION) {
      api.jsonStorage.set(current);
    }
  }, []);

  const save = (nextDisabled) =>
    api.jsonStorage.set({
      schemaVersion: SCHEMA_VERSION,
      disabled: nextDisabled,
    });

  return h(
    ScrollView,
    { contentContainerStyle: { paddingBottom: 24 } },
    SECTIONS.map((section) =>
      h(
        TableRowGroup,
        { key: section.title, title: section.title },
        section.items.map((item) => {
          const isRaw = Boolean(disabled[item.id]);
            const subNode = h(
            View,
            { style: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 2 } },
            h(
                Text,
                { style: { color: isRaw ? "#DBDEE1" : "#949BA4", fontSize: 12, fontWeight: isRaw ? "600" : "400" } },
                item.raw
            ),
            h(
                Text,
                { style: { color: "#6D6F78", fontSize: 12 } },
                "  →  "
            ),
            h(
                Text,
                {
                style: Object.assign(
                    { color: isRaw ? "#6D6F78" : "#DBDEE1", fontSize: 12 },
                    item.style
                ),
                },
                item.sample
            )
            );


          return h(TableSwitchRow, {
            key: item.id,
            label: item.label,
            subLabel: subNode,
            value: isRaw,
            onValueChange: (val) =>
              save(Object.assign({}, disabled, { [item.id]: val })),
          });
        })
      )
    )
  );
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULT_CFG },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const apply = () => {
      const raw = jsonStorage.cache;
      cfg = normalizeConfig(raw);
      if (!raw || raw.schemaVersion !== SCHEMA_VERSION) {
        jsonStorage.set(cfg).catch(() => {});
      }
    };
    apply();
    cleanup(jsonStorage.subscribe(apply));
    jsonStorage.get().then(apply).catch(() => {});
    startPlugin();
    cleanup(stopPlugin);
  },
});

return exports;
})({});
