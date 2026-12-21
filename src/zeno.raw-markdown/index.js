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
      { id: "spoiler", label: "Spoiler", raw: "||text||", sample: "hidden", style: { backgroundColor: "#1E1F22", color: "#DBDEE1", paddingHorizontal: 4, borderRadius: 4 } },
    ],
  },
  {
    title: "Organizational",
    items: [
      { id: "heading", label: "Headers", raw: "# H1 / ## H2 / ### H3", sample: "Heading", style: { fontWeight: "800", fontSize: 18 } },
      { id: "subtext", label: "Subtext", raw: "-# small text", sample: "small text", style: { fontSize: 12, color: "#B5BAC1" } },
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
      { id: "blockQuoteSingle", label: "Block Quote (>)", raw: "> single line", sample: "▎ single line", style: { color: "#DBDEE1" } },
      { id: "blockQuoteMulti", label: "Block Quote (>>>)", raw: ">>> multi-line", sample: "▎ multi-line", style: { color: "#DBDEE1" } },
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

const RULE_KEYS = Object.keys(DEFAULT_DISABLED);
const serializeDisabled = (d) =>
  RULE_KEYS.map((k) => (d && d[k] ? "1" : "0")).join("");

const DEFAULT_CFG = {
  schemaVersion: SCHEMA_VERSION,
  disabled: Object.assign({}, DEFAULT_DISABLED),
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

let cfg = {
  schemaVersion: SCHEMA_VERSION,
  disabled: Object.assign({}, DEFAULT_DISABLED),
};

let pluginRef = null;
let ruleBackups = [];
let fnBackups = [];
let retryTimer = null;
let allRuleSetsReady = false;

const diag = {
  startRuns: 0,
  retries: 0,
  patchedSets: [],
  patchedCount: 0,
  m8501Calls: 0,
  hits: 0,
  lastHit: null,
  lastErr: null,
};

const safeGet = (fn) => {
  try { return fn(); } catch { return undefined; }
};

const resetPreviewCache = () => {
  try {
    const m10878 = safeGet(() => valenced.modules.metro.getInitializedModuleExports(10878));
    const cache = m10878?.messagePreviewASTCache;
    if (cache && typeof cache.reset === "function") {
      cache.reset();
    }
  } catch {}
};

const reloadDiscord = () => {
  try {
    resetPreviewCache();
    const fn = safeGet(() => valenced.modules.native.app.reloadApp);
    if (typeof fn === "function") {
      fn();
    }
  } catch (e) {
    diag.lastErr = "reload: " + String(e?.message || e);
  }
};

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
  const wrapped = function (capture) {
    const raw = capture && typeof capture[0] === "string" ? capture[0] : "";
    if (raw) {
      const disabled = isRuleDisabled(ruleName, raw);
      if (disabled) {
        diag.hits++;
        diag.lastHit = ruleName + ":" + raw.slice(0, 24);
        return {
          type: "text",
          content: raw,
        };
      }
    }
    return origParse.apply(this, arguments);
  };
  wrapped.__zenoRawMd = true;
  return wrapped;
};

const patchRulesObject = (label, rulesObj) => {
  if (!rulesObj || typeof rulesObj !== "object") return 0;
  let added = 0;
  for (let i = 0; i < TARGET_RULES.length; i++) {
    const name = TARGET_RULES[i];
    const rule = rulesObj[name];
    if (!rule || typeof rule.parse !== "function" || rule.parse.__zenoRawMd) continue;
    const orig = rule.parse;
    rule.parse = wrapRuleParse(name, orig);
    ruleBackups.push({ rule, orig });
    added++;
  }
  if (added > 0 && diag.patchedSets.indexOf(label) === -1) {
    diag.patchedSets.push(label);
  }
  diag.patchedCount = ruleBackups.length;
  return added;
};

const patchEntry = (label, obj, key, onCall) => {
  if (!obj || typeof obj !== "object") return false;
  const d = safeGet(() => Object.getOwnPropertyDescriptor(obj, key));
  if (!d || typeof d.value !== "function") return false;
  if (d.value.__zenoRawMd) return true;
  if (!d.writable && !d.configurable) return false;
  const orig = d.value;
  const wrapped = function () {
    if (onCall) onCall();
    return orig.apply(this, arguments);
  };
  wrapped.__zenoRawMd = true;
  try {
    Object.defineProperty(obj, key, {
      value: wrapped,
      writable: true,
      configurable: true,
      enumerable: d.enumerable,
    });
    fnBackups.push({ obj, key, desc: d, orig });
    if (diag.patchedSets.indexOf(label) === -1) {
      diag.patchedSets.push(label);
    }
    return true;
  } catch (e) {
    diag.lastErr = label + ": " + String(e?.message || e);
    return false;
  }
};

function applyPatches() {
  const metro = safeGet(() => valenced.modules.metro);
  if (!metro || typeof metro.getInitializedModuleExports !== "function") {
    diag.lastErr = "metro unavailable";
    return { hasDmd: false, hasSmd: false, hasMsgRules: false, hasM8501: false };
  }

  const smd = safeGet(() => metro.getInitializedModuleExports(2073));
  const dmdWrap = safeGet(() => metro.getInitializedModuleExports(6669));
  const dmd = dmdWrap?.default || dmdWrap;
  const msgRulesWrap = safeGet(() => metro.getInitializedModuleExports(6674));
  const msgRules = msgRulesWrap?.default || msgRulesWrap;
  const m8501 = safeGet(() => metro.getInitializedModuleExports(8501));

  if (dmd) {
    patchRulesObject("dmd.default", dmd.defaultRules);
    patchRulesObject("dmd.topic", dmd.topicRules);
    patchRulesObject("dmd.guildEvent", dmd.guildEventRules);
    patchRulesObject("dmd.guildEventLoc", dmd.guildEventLocationRules);
    patchRulesObject("dmd.notifPreview", dmd.notifCenterV2MessagePreviewRules);
    patchRulesObject("dmd.lockscreen", dmd.lockscreenWidgetMessageRules);
  }
  if (smd) {
    patchRulesObject("smd.default", smd.defaultRules);
  }
  if (msgRules) {
    patchRulesObject("m6674.RULES", msgRules.RULES);
    patchRulesObject("m6674.CHANNEL_TOPIC_RULES", msgRules.CHANNEL_TOPIC_RULES);
    patchRulesObject("m6674.VOICE_CHANNEL_STATUS_RULES", msgRules.VOICE_CHANNEL_STATUS_RULES);
    patchRulesObject("m6674.EMBED_TITLE_RULES", msgRules.EMBED_TITLE_RULES);
    patchRulesObject("m6674.INLINE_REPLY_RULES", msgRules.INLINE_REPLY_RULES);
    patchRulesObject("m6674.GUILD_VERIFICATION_FORM_RULES", msgRules.GUILD_VERIFICATION_FORM_RULES);
    patchRulesObject("m6674.GUILD_EVENT_RULES", msgRules.GUILD_EVENT_RULES);
    patchRulesObject("m6674.PROFILE_BIO_RULES", msgRules.PROFILE_BIO_RULES);
    patchRulesObject("m6674.AUTO_MODERATION_SYSTEM_MESSAGE_RULES", msgRules.AUTO_MODERATION_SYSTEM_MESSAGE_RULES);
    patchRulesObject("m6674.NATIVE_SEARCH_RESULT_LINK_RULES", msgRules.NATIVE_SEARCH_RESULT_LINK_RULES);
    patchRulesObject("m6674.POLL_RULES", msgRules.POLL_RULES);
  }

  const hasM8501 = patchEntry("m8501.parseMessageMarkup", m8501, "parseMessageMarkup", () => {
    diag.m8501Calls++;
    if (!allRuleSetsReady) ensurePatched();
  });

  if (dmd) {
    patchEntry("dmd.parseInlineReplyToAST", dmd, "parseInlineReplyToAST", () => {
      if (!allRuleSetsReady) ensurePatched();
    });
  }

  const hasDmd = Boolean(dmd?.defaultRules);
  const hasSmd = Boolean(smd?.defaultRules);
  const hasMsgRules = Boolean(msgRules?.RULES);
  allRuleSetsReady = hasDmd && hasSmd && hasMsgRules;

  return { hasDmd, hasSmd, hasMsgRules, hasM8501 };
}

function ensurePatched() {
  if (allRuleSetsReady) return;
  applyPatches();
}

function clearRetry() {
  if (retryTimer !== null) {
    clearInterval(retryTimer);
    retryTimer = null;
  }
}

function startPlugin() {
  stopPlugin();
  diag.startRuns++;
  diag.retries = 0;
  diag.patchedSets = [];
  diag.patchedCount = 0;
  diag.m8501Calls = 0;
  diag.hits = 0;
  diag.lastHit = null;
  diag.lastErr = null;
  allRuleSetsReady = false;
  globalThis.__zenoRawMd = diag;

  const status = applyPatches();
  resetPreviewCache();

  if (!status.hasDmd || !status.hasSmd || !status.hasMsgRules || !status.hasM8501) {
    retryTimer = setInterval(() => {
      diag.retries++;
      const s = applyPatches();
      if ((s.hasDmd && s.hasSmd && s.hasMsgRules && s.hasM8501) || diag.retries >= 200) {
        clearRetry();
      }
    }, 50);
  }
}

function stopPlugin() {
  clearRetry();
  for (let i = fnBackups.length - 1; i >= 0; i--) {
    const b = fnBackups[i];
    try {
      Object.defineProperty(b.obj, b.key, b.desc);
    } catch {
      try { b.obj[b.key] = b.orig; } catch {}
    }
  }
  fnBackups = [];
  for (let i = 0; i < ruleBackups.length; i++) {
    const b = ruleBackups[i];
    try { b.rule.parse = b.orig; } catch {}
  }
  ruleBackups = [];
  allRuleSetsReady = false;
  diag.patchedCount = 0;
  resetPreviewCache();
  if (globalThis.__zenoRawMd === diag) {
    delete globalThis.__zenoRawMd;
  }
}

function Settings({ api }) {
  const React = valenced.react.React;
  const h = React.createElement;
  const { ScrollView, View, Text, Pressable } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow, TableRow } = valenced.discord.design.Design;

  api.jsonStorage.use();
  const current = normalizeConfig(api.jsonStorage.cache);
  const disabled = current.disabled;

  const hasInteractedRef = React.useRef(false);
  const initialDisabledRef = React.useRef(null);
  const latestDisabledRef = React.useRef(disabled);
  latestDisabledRef.current = disabled;

  React.useEffect(() => {
    const raw = api.jsonStorage.cache;
    if (raw && raw.schemaVersion !== SCHEMA_VERSION) {
      try { api.jsonStorage.set(current); } catch {}
    }
    return () => {
      if (
        hasInteractedRef.current &&
        initialDisabledRef.current &&
        serializeDisabled(latestDisabledRef.current) !==
          serializeDisabled(initialDisabledRef.current)
      ) {
        try {
          pluginRef?.requireReload?.();
        } catch {}
      }
    };
  }, []);

  const onManualReload = () => {
    hasInteractedRef.current = false;
    reloadDiscord();
  };

  const save = (nextDisabled) => {
    if (!hasInteractedRef.current) {
      initialDisabledRef.current = Object.assign({}, disabled);
      hasInteractedRef.current = true;
    }
    latestDisabledRef.current = nextDisabled;

    const next = {
      schemaVersion: SCHEMA_VERSION,
      disabled: nextDisabled,
    };
    cfg = next;
    resetPreviewCache();
    try {
      const res = api.jsonStorage.set(next);
      if (res && typeof res.catch === "function") res.catch(() => {});
    } catch {}
  };

  return h(
    ScrollView,
    { contentContainerStyle: { paddingBottom: 24 } },
    h(
      TableRowGroup,
      { title: "Refresh" },
      TableRow
        ? h(TableRow, {
            label: "Reload Discord",
            subLabel: "Updates already-open chats (leaving settings prompts to reload if modified)",
            onPress: onManualReload,
          })
        : h(
            Pressable,
            {
              onPress: onManualReload,
              style: { paddingHorizontal: 16, paddingVertical: 14 },
            },
            h(Text, { style: { color: "#DBDEE1", fontSize: 16, fontWeight: "600" } }, "Reload Discord"),
            h(
              Text,
              { style: { color: "#B5BAC1", fontSize: 13, marginTop: 2 } },
              "Updates already-open chats (leaving settings prompts to reload if modified)"
            )
          )
    ),
    SECTIONS.map((section) =>
      h(
        TableRowGroup,
        { key: section.title, title: section.title },
        section.items.map((item) => {
          const isRaw = Boolean(disabled[item.id]);
          const subNode = h(
            View,
            { style: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 4 } },
            h(
              Text,
              { style: { color: "#DBDEE1", fontSize: 14, lineHeight: 20, fontWeight: "400" } },
              item.raw
            ),
            h(
              Text,
              { style: { color: "#B5BAC1", fontSize: 14, lineHeight: 20 } },
              "  →  "
            ),
            h(
              Text,
              {
                style: Object.assign(
                  { color: "#DBDEE1", fontSize: 14, lineHeight: 20 },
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
  start({ cleanup, plugin: self, jsonStorage }) {
    pluginRef = self;

    const safeSave = (val) => {
      try {
        const res = jsonStorage.set(val);
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch (e) {
        diag.lastErr = "save: " + String(e?.message || e);
      }
    };

    const apply = (loaded) => {
      try {
        const raw = loaded !== undefined ? loaded : jsonStorage?.cache;
        cfg = normalizeConfig(raw);
        resetPreviewCache();
        if (raw && raw.schemaVersion !== SCHEMA_VERSION) {
          safeSave(cfg);
        }
      } catch (e) {
        diag.lastErr = "apply: " + String(e?.message || e);
      }
    };

    apply();
    startPlugin();
    cleanup(stopPlugin);

    if (self?.startedLate) {
      try { self.requireReload(); } catch (e) {}
    }
    cleanup(() => {
      try { self?.requireReload?.(); } catch (e) {}
      pluginRef = null;
    });

    try {
      const unsub = jsonStorage?.subscribe?.(() => apply());
      if (typeof unsub === "function") cleanup(unsub);
    } catch (e) {
      diag.lastErr = "sub: " + String(e?.message || e);
    }

    try {
      const res = jsonStorage?.get?.();
      if (res && typeof res.then === "function") {
        res.then((loaded) => apply(loaded)).catch(() => {});
      }
    } catch (e) {
      diag.lastErr = "get: " + String(e?.message || e);
    }
  },
});

return exports;
})({});
