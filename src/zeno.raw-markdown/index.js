(function (exports) {
const SECTIONS = [
  {
    title: "Text Formatting",
    items: [
      { id: "em", label: "Italic", raw: "*text* / _text_", formatted: "text (italic)" },
      { id: "strong", label: "Bold", raw: "**text**", formatted: "text (bold)" },
      { id: "u", label: "Underline", raw: "__text__", formatted: "text (underline)" },
      { id: "s", label: "Strikethrough", raw: "~~text~~", formatted: "text (strikethrough)" },
      { id: "spoiler", label: "Spoiler", raw: "||text||", formatted: "hidden spoiler" },
    ],
  },
  {
    title: "Organizational",
    items: [
      { id: "heading", label: "Headers", raw: "# H1 / ## H2 / ### H3", formatted: "Large heading" },
      { id: "subtext", label: "Subtext", raw: "-# small text", formatted: "Small muted text" },
      { id: "link", label: "Masked Links", raw: "[label](https://...)", formatted: "label (clickable link)" },
      { id: "unorderedList", label: "Unordered Lists", raw: "- item / * item", formatted: "• item" },
      { id: "orderedList", label: "Ordered Lists", raw: "1. item", formatted: "1. item (numbered list)" },
    ],
  },
  {
    title: "Code & Quotes",
    items: [
      { id: "inlineCode", label: "Inline Code", raw: "`code`", formatted: "code (monospace box)" },
      { id: "codeBlock", label: "Code Block", raw: "```code```", formatted: "Multiline code block" },
      { id: "blockQuoteSingle", label: "Block Quote (>)", raw: "> single line", formatted: "▎ single line" },
      { id: "blockQuoteMulti", label: "Block Quote (>>>)", raw: ">>> multi-line", formatted: "▎ multi-line quote" },
    ],
  },
];

const DEFAULT_CFG = {
  disabled: {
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
  },
};

let cfg = {
  disabled: Object.assign({}, DEFAULT_CFG.disabled),
};

let ruleBackups = [];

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
  const { ScrollView } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;

  api.jsonStorage.use();
  const raw = api.jsonStorage.cache || {};
  const disabled = Object.assign({}, DEFAULT_CFG.disabled, raw.disabled || {});

  const save = (nextDisabled) => api.jsonStorage.set({ disabled: nextDisabled });

  return h(
    ScrollView,
    { contentContainerStyle: { paddingBottom: 24 } },
    SECTIONS.map((section) =>
      h(
        TableRowGroup,
        { key: section.title, title: section.title },
        section.items.map((item) => {
          const isRaw = Boolean(disabled[item.id]);
          const preview = isRaw
            ? "Preview: " + item.raw
            : "Preview: " + item.formatted;
          return h(TableSwitchRow, {
            key: item.id,
            label: item.label,
            subLabel: preview,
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
      const raw = jsonStorage.cache || {};
      cfg = {
        disabled: Object.assign({}, DEFAULT_CFG.disabled, raw.disabled || {}),
      };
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
