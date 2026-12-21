(function (exports) {
const SECTIONS = [
  {
    title: "Text Formatting",
    items: [
      { id: "em", label: "Italic", desc: "*text* or _text_", rules: ["em"] },
      { id: "strong", label: "Bold", desc: "**text**", rules: ["strong"] },
      { id: "u", label: "Underline", desc: "__text__", rules: ["u"] },
      { id: "s", label: "Strikethrough", desc: "~~text~~", rules: ["s"] },
      { id: "spoiler", label: "Spoiler", desc: "||text||", rules: ["spoiler"] },
    ],
  },
  {
    title: "Organizational",
    items: [
      { id: "heading", label: "Headers", desc: "# H1, ## H2, ### H3", rules: ["heading"] },
      { id: "subtext", label: "Subtext", desc: "-# small text", rules: ["subtext"] },
      { id: "link", label: "Masked Links", desc: "[label](https://...)", rules: ["link"] },
      { id: "unorderedList", label: "Unordered Lists", desc: "- item / * item", rules: ["list"], kind: "unordered" },
      { id: "orderedList", label: "Ordered Lists", desc: "1. item", rules: ["list"], kind: "ordered" },
    ],
  },
  {
    title: "Code & Quotes",
    items: [
      { id: "inlineCode", label: "Inline Code", desc: "`code`", rules: ["inlineCode"] },
      { id: "codeBlock", label: "Code Block", desc: "```code```", rules: ["codeBlock"] },
      { id: "blockQuoteSingle", label: "Block Quote (>)", desc: "> single line", rules: ["blockQuote"], kind: "single" },
      { id: "blockQuoteMulti", label: "Block Quote (>>>)", desc: ">>> multi-line", rules: ["blockQuote"], kind: "multi" },
    ],
  },
];

const ALL_ITEMS = SECTIONS.reduce((acc, s) => acc.concat(s.items), []);

const DEFAULT_CFG = {
  enabled: true,
  disabled: {
    em: true,
    strong: false,
    u: false,
    s: false,
    spoiler: false,
    heading: false,
    subtext: false,
    link: false,
    unorderedList: false,
    orderedList: false,
    inlineCode: false,
    codeBlock: false,
    blockQuoteSingle: false,
    blockQuoteMulti: false,
  },
};

let cfg = {
  enabled: DEFAULT_CFG.enabled,
  disabled: Object.assign({}, DEFAULT_CFG.disabled),
};

let unpatches = [];
let ruleBackups = [];

const isRuleDisabled = (ruleName, raw) => {
  if (!cfg.enabled || !cfg.disabled) return false;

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
  const patcher = valenced?.patcher;
  if (!metro || !patcher) return;

  const smd = metro.getInitializedModuleExports?.(2073);
  const dmdWrap = metro.getInitializedModuleExports?.(6669);
  const dmd = dmdWrap?.default || dmdWrap;

  if (dmd?.defaultRules) patchRulesObject(dmd.defaultRules);
  if (dmd?.topicRules) patchRulesObject(dmd.topicRules);
  if (dmd?.guildEventRules) patchRulesObject(dmd.guildEventRules);
  if (smd?.defaultRules) patchRulesObject(smd.defaultRules);

  if (smd && typeof smd.parserFor === "function") {
    unpatches.push(
      patcher.before(smd, "parserFor", (args) => {
        if (args && args[0] && typeof args[0] === "object") {
          patchRulesObject(args[0]);
        }
      })
    );
  }
  if (dmd && typeof dmd.astParserFor === "function") {
    unpatches.push(
      patcher.before(dmd, "astParserFor", (args) => {
        if (args && args[0] && typeof args[0] === "object") {
          patchRulesObject(args[0]);
        }
      })
    );
  }
  if (dmd && typeof dmd.reactParserFor === "function") {
    unpatches.push(
      patcher.before(dmd, "reactParserFor", (args) => {
        if (args && args[0] && typeof args[0] === "object") {
          patchRulesObject(args[0]);
        }
      })
    );
  }
}

function stopPlugin() {
  for (let i = 0; i < unpatches.length; i++) {
    try { unpatches[i](); } catch (e) {}
  }
  unpatches = [];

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
  const current = {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_CFG.enabled,
    disabled: Object.assign({}, DEFAULT_CFG.disabled, raw.disabled || {}),
  };

  const save = (next) => api.jsonStorage.set(next);

  return h(
    ScrollView,
    { contentContainerStyle: { paddingBottom: 24 } },
    h(
      TableRowGroup,
      { title: "Raw Markdown" },
      h(TableSwitchRow, {
        label: "Enabled",
        subLabel: "Show raw text for every enabled toggle below",
        value: current.enabled,
        onValueChange: (val) =>
          save({
            enabled: val,
            disabled: Object.assign({}, current.disabled),
          }),
      })
    ),
    SECTIONS.map((section) =>
      h(
        TableRowGroup,
        { key: section.title, title: section.title },
        section.items.map((item) =>
          h(TableSwitchRow, {
            key: item.id,
            label: item.label,
            subLabel: item.desc,
            value: Boolean(current.disabled[item.id]),
            onValueChange: (val) =>
              save({
                enabled: current.enabled,
                disabled: Object.assign({}, current.disabled, { [item.id]: val }),
              }),
          })
        )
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
        enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_CFG.enabled,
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
