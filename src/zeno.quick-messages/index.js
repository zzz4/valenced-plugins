(function (exports) {
  "use strict";
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const v = typeof valenced !== "undefined" ? valenced : globalThis.valenced;
  const React = v.react.React;
  const RN = v.react.ReactNative;
  const R = v.react.ReactJSXRuntime;
  const Stores = v.discord.flux.Stores;
  const finders = v.modules.finders;
  const h = React.createElement;

  const STORAGE_KEY_DATA = "__zenoQM_data";
  const STORAGE_KEY_CFG = "__zenoQM_cfg";

  const DEFAULT_CFG = {
    inputTarget: "ChatInputRightActions",
    placement: "before", // "before" | "inside" | "after"
    slotIndex: 1,
    marginHorizontal: 2,
    buttonSize: 34,
    icon: "✦",
  };

  const getStore = () => {
    if (v.storage && typeof v.storage.get === "function" && typeof v.storage.set === "function") return v.storage;
    if (v.storage?.json && typeof v.storage.json.get === "function" && typeof v.storage.json.set === "function") return v.storage.json;
    if (v.jsonStorage && typeof v.jsonStorage.get === "function" && typeof v.jsonStorage.set === "function") return v.jsonStorage;
    return null;
  };

  const loadStored = (key, fallback) => {
    try {
      const store = getStore();
      const s = store ? store.get(key) : globalThis[key];
      if (s !== undefined && s !== null) {
        return typeof s === "string" ? JSON.parse(s) : s;
      }
    } catch (e) {}
    return fallback;
  };

  const saveStored = (key, val) => {
    globalThis[key] = val;
    try {
      const store = getStore();
      if (store) store.set(key, val);
    } catch (e) {}
  };

  let CFG = Object.assign({}, DEFAULT_CFG, loadStored(STORAGE_KEY_CFG, {}));
  let DATA = Array.isArray(loadStored(STORAGE_KEY_DATA, [])) ? loadStored(STORAGE_KEY_DATA, []) : [];

  const logs = [];
  const log = (level, ...args) => {
    const line = `[${new Date().toISOString().slice(11, 23)}] [${level}] ${args
      .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
      .join(" ")}`;
    logs.push(line);
    if (logs.length > 500) logs.shift();
    console.log("[QM]", line);
  };

  const dbg = {
    inputHookHits: 0,
    mountCount: 0,
    pressCount: 0,
    openCount: 0,
    chatInputRefs: 0,
    lastFill: null,
    lastError: null,
    lastInputTarget: null,
    detectedRightIcons: 0,
  };

  let alive = false;
  const un = [];
  const uiListeners = new Set();

  const chatInputRefs = new Set();
  let lastSendBtnRef = null;
  let lastCounterRef = null;

  const safe = (fn, d) => {
    try { return fn(); }
    catch (e) { dbg.lastError = String(e).slice(0, 160); log("ERR", dbg.lastError); return d; }
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const uid = () => "qm_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 1e5).toString(36);
  const notifyUI = () => uiListeners.forEach((fn) => safe(fn));
  const updateCfg = (patch) => {
    CFG = Object.assign({}, CFG, patch);
    saveStored(STORAGE_KEY_CFG, CFG);
    notifyUI();
  };
  const setData = (next) => {
    DATA = next;
    saveStored(STORAGE_KEY_DATA, DATA);
    notifyUI();
  };

  const findSvg = () => {
    let svgMod = null;
    safe(() => {
      for (const pair of finders.lookupModules(finders.filters.withProps("Svg", "Path"))) {
        const m = pair?.[0];
        if (m?.Svg && m?.Path) { svgMod = m; return; }
      }
    });
    return svgMod;
  };
  const SvgMod = findSvg();

  const EditIcon = ({ color }) => {
    if (SvgMod?.Svg && SvgMod?.Path) {
      return h(
        SvgMod.Svg,
        { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none" },
        h(SvgMod.Path, {
          d: "M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
          stroke: color,
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        })
      );
    }
    return h(RN.Text, { style: { color, fontSize: 13, fontWeight: "700" } }, "✎");
  };

  const colorCache = new Map();
  let cacheTheme;
  const color = (names, fallback) => {
    const theme = safe(() => Stores.ThemeStore.theme, null);
    if (theme !== cacheTheme) { colorCache.clear(); cacheTheme = theme; }
    const key = names.join(",");
    if (colorCache.has(key)) return colorCache.get(key);
    let out = fallback;
    safe(() => {
      const T = v.discord.common.tokens.Tokens.default;
      for (const n of names) {
        if (T.colors[n]) { out = T.internal.resolveSemanticColor(theme, T.colors[n]); break; }
      }
    });
    colorCache.set(key, out);
    return out;
  };

  const extractPart = (m) => {
    let content = typeof m?.content === "string" ? m.content : "";
    for (const e of Array.isArray(m?.embeds) ? m.embeds : []) {
      if (e?.type === "gifv" && e.url && !content.includes(e.url)) {
        content = content ? content + "\n" + e.url : e.url;
      }
    }
    const rawStickers = m?.stickerItems || m?.sticker_items || m?.stickers || [];
    const stickers = [];
    const seen = new Set();
    for (const st of rawStickers) {
      if (!st || st.id == null) continue;
      const id = String(st.id);
      if (seen.has(id)) continue;
      seen.add(id);
      stickers.push({ id, name: st.name || "Sticker" });
    }
    return { content: content.trim(), stickers };
  };

  const parseMessageLink = (raw) => {
    const s = String(raw || "").trim();
    const m = s.match(/(?:https?:\/\/)?(?:ptb\.|canary\.)?discord\.com\/channels\/(@me|\d+)\/(\d+)\/(\d+)/i);
    if (!m) return null;
    return { guildId: m[1], channelId: m[2], messageId: m[3] };
  };

  const restApiSafe = () => {
    let api = null;
    safe(() => {
      for (const pair of finders.lookupModules(finders.filters.withProps("get", "post", "put", "patch", "del"))) {
        const m = pair?.[0];
        if (m && typeof m.post === "function" && typeof m.get === "function" && typeof m.getAPIBaseURL === "function") {
          api = m;
          return;
        }
      }
    });
    return api;
  };

  const fetchMessageByLink = async (rawLink) => {
    const parsed = parseMessageLink(rawLink);
    if (!parsed) return { error: "Invalid Discord message link" };
    const cached = safe(() => Stores.MessageStore.getMessage?.(parsed.channelId, parsed.messageId), null);
    if (cached) return { part: extractPart(cached) };
    const restApi = restApiSafe();
    if (!restApi?.get) return { error: "Message not cached and REST API unavailable" };
    try {
      const res = await restApi.get({
        url: `/channels/${parsed.channelId}/messages/${parsed.messageId}`,
        rejectWithError: true,
      });
      const body = res?.body || res;
      if (!body || (!body.content && !body.sticker_items && !body.embeds?.length)) {
        return { error: "Message is empty or inaccessible" };
      }
      return { part: extractPart(body) };
    } catch (e) {
      return { error: String(e?.body?.message || e?.message || "Failed to fetch message") };
    }
  };

  const attachRef = (ref, kind) => {
    const record = (inst) => {
      if (!inst) return;
      if (kind === "input" && typeof inst.setText === "function") {
        chatInputRefs.add(inst);
        dbg.chatInputRefs = chatInputRefs.size;
        globalThis.__zenoQM_chatInput = inst;
      } else if (kind === "send" && typeof inst.setHasText === "function") {
        lastSendBtnRef = inst;
      } else if (kind === "counter" && typeof inst.onMessageLengthChanged === "function") {
        lastCounterRef = inst;
      }
    };
    if (!ref) return (inst) => record(inst);
    if (typeof ref === "function") {
      return (inst) => { record(inst); return safe(() => ref(inst)); };
    }
    if (typeof ref === "object" && "current" in ref) record(ref.current);
    return ref;
  };

  const fillInput = (text, { append = false } = {}) => {
    const content = String(text || "");
    if (!content) return { ok: false, error: "Empty text" };

    const candidates = [
      globalThis.__zenoQM_chatInput,
      ...Array.from(chatInputRefs).reverse(),
    ].filter((inst) => inst && typeof inst.setText === "function");

    for (const inst of candidates) {
      try {
        if (append && typeof inst.insertText === "function") {
          inst.insertText(content);
          dbg.lastFill = "ChatInput.insertText";
        } else {
          inst.setText(content);
          dbg.lastFill = "ChatInput.setText";
        }
        safe(() => inst.flushPendingDraftSave?.());
        safe(() => lastSendBtnRef?.setHasText?.(true));
        safe(() => lastCounterRef?.onMessageLengthChanged?.(content.length));
        dbg.lastError = null;
        log("INFO", "Inserted into input (" + dbg.lastFill + ")");
        return { ok: true, method: dbg.lastFill };
      } catch (e) {
        dbg.lastError = String(e).slice(0, 140);
        log("ERR", "fillInput ref error: " + dbg.lastError);
      }
    }

    const clip =
      RN.Clipboard ||
      safe(() => finders?.lookupModules?.(finders.filters.withProps("setString"))?.[0]?.[0], null);
    if (clip && typeof clip.setString === "function") {
      safe(() => clip.setString(content));
      dbg.lastFill = "clipboard";
      dbg.lastError = null;
      log("INFO", "Copied to clipboard (no ChatInput ref yet)");
      return { ok: true, method: "clipboard" };
    }

    return { ok: false, error: "ChatInput ref not mounted yet" };
  };

  const fillCombo = (combo) => {
    const parts = Array.isArray(combo?.parts) ? combo.parts : [];
    if (!parts.length) return log("INFO", "Empty shortcut");
    const mergedText = parts.map((p) => (p.content || "").trim()).filter(Boolean).join("\n");
    if (!mergedText) return log("INFO", "Shortcut has no text");
    const res = fillInput(mergedText);
    if (!res.ok) dbg.lastError = res.error;
  };

  const summarize = (combo) => {
    const parts = combo.parts || [];
    const stickers = parts.reduce((acc, p) => acc + (p.stickers?.length || 0), 0);
    const hasGif = parts.some((p) => /tenor\.com|giphy\.com|klipy\.com|\.gif(\?|$)/i.test(p.content || ""));
    const fullText = parts.map((p) => (p.content || "").trim()).filter(Boolean).join("\n");
    const charCount = fullText.length;
    const tags = [`${charCount} char${charCount === 1 ? "" : "s"}`];
    if (hasGif) tags.push("GIF");
    if (stickers) tags.push(`${stickers} sticker${stickers > 1 ? "s" : ""}`);
    const preview = fullText.replace(/\s+/g, " ").slice(0, 44);
    return { badge: tags.join(" · "), preview };
  };

  class SafeBoundary extends React.Component {
    constructor(p) { super(p); this.state = { bad: false }; }
    static getDerivedStateFromError(e) {
      dbg.lastError = "Boundary: " + String(e).slice(0, 120);
      log("BOUNDARY", dbg.lastError);
      return { bad: true };
    }
    render() { return this.state.bad ? null : this.props.children; }
  }

  function QmMain() {
    const [, bump] = React.useReducer((x) => x + 1, 0);
    const [open, setOpen] = React.useState(false);
    const [view, setView] = React.useState("list");
    const [linkInput, setLinkInput] = React.useState("");
    const [loadingLink, setLoadingLink] = React.useState(false);
    const [draft, setDraft] = React.useState(null);
    const [kbHeight, setKbHeight] = React.useState(0);

    React.useEffect(() => {
      dbg.mountCount++;
      const fn = () => { if (alive) bump(); };
      uiListeners.add(fn);
      globalThis.__zenoQM_open = () => { setOpen((o) => !o); setView("list"); };

      const s1 = RN.Keyboard?.addListener?.("keyboardWillShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s2 = RN.Keyboard?.addListener?.("keyboardDidShow", (e) => setKbHeight(e?.endCoordinates?.height || 0));
      const s3 = RN.Keyboard?.addListener?.("keyboardWillHide", () => setKbHeight(0));
      const s4 = RN.Keyboard?.addListener?.("keyboardDidHide", () => setKbHeight(0));

      return () => {
        uiListeners.delete(fn);
        if (globalThis.__zenoQM_open) delete globalThis.__zenoQM_open;
        s1?.remove?.(); s2?.remove?.(); s3?.remove?.(); s4?.remove?.();
      };
    }, []);

    const bg = color(["BACKGROUND_SECONDARY", "BACKGROUND_FLOATING"], "#232428");
    const cardBg = color(["BACKGROUND_TERTIARY", "BACKGROUND_SECONDARY_ALT"], "#1A1B1E");
    const inputBg = color(["BACKGROUND_PRIMARY", "INPUT_BACKGROUND"], "#111214");
    const fg = color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5");
    const muted = color(["TEXT_MUTED", "INTERACTIVE_MUTED"], "#949BA4");
    const accent = color(["BRAND_500", "BUTTON_PRIMARY_BACKGROUND"], "#5865F2");
    const danger = color(["TEXT_DANGER", "STATUS_DANGER"], "#DA373C");
    const border = color(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.10)");

    const winW = RN.Dimensions.get("window").width;
    const panelW = Math.min(352, Math.max(272, winW - 24));

    const toggle = () => {
      dbg.pressCount++;
      setOpen((prev) => {
        const next = !prev;
        if (next) { dbg.openCount++; setView("list"); }
        return next;
      });
    };

    const submitLink = async () => {
      if (loadingLink) return;
      setLoadingLink(true);
      const res = await fetchMessageByLink(linkInput);
      setLoadingLink(false);
      if (res.error) return log("ERR", res.error);
      setLinkInput("");
      const part = res.part;
      if (draft) {
        setDraft((prev) => {
          const next = clone(prev);
          next.parts.push({ content: part.content, stickers: part.stickers });
          return next;
        });
      } else {
        setDraft({ id: uid(), name: "", parts: [{ content: part.content, stickers: part.stickers }] });
      }
      setView("edit");
    };

    const saveDraft = () => {
      if (!draft) return;
      const cleanParts = (draft.parts || [])
        .map((p) => ({ content: (p.content || "").trim(), stickers: p.stickers || [] }))
        .filter((p) => p.content || p.stickers.length);
      if (!cleanParts.length) return;
      const shortcutName = (draft.name || "").trim() || `shortcut-${DATA.length + 1}`;
      const saved = { id: draft.id, name: shortcutName, parts: cleanParts };
      const list = DATA.slice();
      const idx = list.findIndex((c) => c.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.push(saved);
      setData(list);
      setDraft(null);
      setView("list");
    };

    const headerNode = h(
      RN.View,
      { style: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 } },
      h(
        RN.Text,
        { style: { color: fg, fontSize: 15, fontWeight: "800" } },
        view === "edit" ? "Edit Shortcut" : view === "link" ? "Import from link" : "Quick Messages"
      ),
      h(
        RN.TouchableOpacity,
        {
          onPress: () => { if (view === "link") setView(draft ? "edit" : "list"); else setOpen(false); },
          style: { paddingHorizontal: 6, paddingVertical: 2 },
        },
        h(RN.Text, { style: { color: muted, fontSize: 15, fontWeight: "700" } }, view === "link" ? "Back" : "✕")
      )
    );

    const listBody = h(
      React.Fragment,
      null,
      h(
        RN.ScrollView,
        { style: { maxHeight: 268 }, keyboardShouldPersistTaps: "handled" },
        DATA.length === 0
          ? h(
              RN.View,
              { style: { backgroundColor: cardBg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: border } },
              h(RN.Text, { style: { color: fg, fontSize: 13, fontWeight: "700", marginBottom: 4 } }, "No shortcuts yet"),
              h(
                RN.Text,
                { style: { color: muted, fontSize: 12, lineHeight: 17 } },
                "Tap Add manually to create one, or Import from link to import a Discord message."
              )
            )
          : DATA.map((c) => {
              const info = summarize(c);
              return h(
                RN.View,
                {
                  key: c.id,
                  style: {
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: cardBg,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: border,
                    marginBottom: 8,
                    overflow: "hidden",
                  },
                },
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => { setOpen(false); fillCombo(c); },
                    style: { flex: 1, paddingVertical: 10, paddingHorizontal: 12 },
                  },
                  h(
                    RN.View,
                    { style: { flexDirection: "row", alignItems: "center" } },
                    h(RN.Text, { numberOfLines: 1, style: { color: fg, fontSize: 14, fontWeight: "700", marginRight: 6 } }, c.name),
                    h(
                      RN.View,
                      { style: { backgroundColor: inputBg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 } },
                      h(RN.Text, { style: { color: muted, fontSize: 10, fontWeight: "600" } }, info.badge)
                    )
                  ),
                  info.preview
                    ? h(RN.Text, { numberOfLines: 1, style: { color: muted, fontSize: 11, marginTop: 3 } }, info.preview)
                    : null
                ),
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => { setDraft(clone(c)); setView("edit"); },
                    style: { paddingHorizontal: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
                  },
                  h(EditIcon, { color: muted })
                ),
                h(
                  RN.TouchableOpacity,
                  {
                    onPress: () => setData(DATA.filter((x) => x.id !== c.id)),
                    style: { paddingHorizontal: 10, paddingVertical: 12 },
                  },
                  h(RN.Text, { style: { color: danger, fontSize: 14, fontWeight: "700" } }, "✕")
                )
              );
            })
      ),
      h(
        RN.View,
        { style: { flexDirection: "row", marginTop: 10 } },
        h(
          RN.TouchableOpacity,
          {
            onPress: () => { setDraft(null); setView("link"); },
            style: { flex: 1, backgroundColor: accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center", marginRight: 6 },
          },
          h(RN.Text, { numberOfLines: 1, style: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" } }, "Import from link")
        ),
        h(
          RN.TouchableOpacity,
          {
            onPress: () => { setDraft({ id: uid(), name: "", parts: [{ content: "", stickers: [] }] }); setView("edit"); },
            style: { flex: 1, backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center" },
          },
          h(RN.Text, { numberOfLines: 1, style: { color: fg, fontSize: 12, fontWeight: "700" } }, "Add manually")
        )
      )
    );

    const linkBody = h(
      React.Fragment,
      null,
      h(RN.Text, { style: { color: muted, fontSize: 11, marginBottom: 6 } }, "Paste a Discord message link (https://discord.com/channels/...)"),
      h(RN.TextInput, {
        value: linkInput,
        placeholder: "https://discord.com/channels/...",
        placeholderTextColor: muted,
        autoCapitalize: "none",
        autoCorrect: false,
        onChangeText: setLinkInput,
        style: {
          backgroundColor: inputBg,
          color: fg,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: border,
          paddingHorizontal: 10,
          paddingVertical: 9,
          fontSize: 12,
          marginBottom: 10,
        },
      }),
      h(
        RN.TouchableOpacity,
        {
          onPress: submitLink,
          style: { backgroundColor: accent, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
        },
        h(RN.Text, { style: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" } }, loadingLink ? "Fetching…" : "Import from link")
      )
    );

    const editBody = draft
      ? h(
          React.Fragment,
          null,
          h(
            RN.ScrollView,
            { style: { maxHeight: 300 }, keyboardShouldPersistTaps: "handled" },
            h(RN.Text, { style: { color: muted, fontSize: 11, fontWeight: "700", marginBottom: 4 } }, "SHORTCUT NAME"),
            h(RN.TextInput, {
              value: draft.name || "",
              placeholder: "e.g. gn, gm, greet",
              placeholderTextColor: muted,
              onChangeText: (t) => setDraft((p) => Object.assign({}, p, { name: t })),
              style: {
                backgroundColor: inputBg,
                color: fg,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: border,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 13,
                marginBottom: 10,
              },
            }),
            (draft.parts || []).map((part, idx) =>
              h(
                RN.View,
                {
                  key: "part-" + idx,
                  style: { backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, padding: 8, marginBottom: 8 },
                },
                draft.parts.length > 1
                  ? h(
                      RN.View,
                      { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 } },
                      h(RN.Text, { style: { color: muted, fontSize: 10, fontWeight: "700" } }, `PART ${idx + 1}`),
                      h(
                        RN.TouchableOpacity,
                        { onPress: () => setDraft((p) => { const next = clone(p); next.parts.splice(idx, 1); return next; }) },
                        h(RN.Text, { style: { color: danger, fontSize: 11, fontWeight: "700" } }, "Remove")
                      )
                    )
                  : null,
                h(RN.TextInput, {
                  value: part.content || "",
                  multiline: true,
                  placeholder: "Text, emojis, GIF URL…",
                  placeholderTextColor: muted,
                  onChangeText: (t) => setDraft((p) => { const next = clone(p); next.parts[idx].content = t; return next; }),
                  style: { backgroundColor: inputBg, color: fg, borderRadius: 8, padding: 8, fontSize: 13, minHeight: 54, textAlignVertical: "top" },
                }),
                part.stickers?.length
                  ? h(
                      RN.View,
                      { style: { flexDirection: "row", flexWrap: "wrap", marginTop: 6 } },
                      part.stickers.map((st, si) =>
                        h(
                          RN.TouchableOpacity,
                          {
                            key: st.id + "-" + si,
                            onPress: () => setDraft((p) => { const next = clone(p); next.parts[idx].stickers.splice(si, 1); return next; }),
                            style: { backgroundColor: inputBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginRight: 6, marginTop: 4 },
                          },
                          h(RN.Text, { style: { color: fg, fontSize: 11 } }, `Sticker: ${st.name} ✕`)
                        )
                      )
                    )
                  : null
              )
            )
          ),
          h(
            RN.View,
            { style: { flexDirection: "row", marginTop: 10 } },
            h(
              RN.TouchableOpacity,
              {
                onPress: () => { setDraft(null); setView("list"); },
                style: { flex: 1, backgroundColor: cardBg, borderRadius: 10, borderWidth: 1, borderColor: border, paddingVertical: 10, alignItems: "center", marginRight: 8 },
              },
              h(RN.Text, { style: { color: fg, fontSize: 13, fontWeight: "700" } }, "Cancel")
            ),
            h(
              RN.TouchableOpacity,
              {
                onPress: saveDraft,
                style: { flex: 1, backgroundColor: accent, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
              },
              h(RN.Text, { style: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" } }, "Save")
            )
          )
        )
      : null;

    const panelContent = h(
      RN.View,
      {
        style: {
          width: panelW,
          maxHeight: 430,
          backgroundColor: bg,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: border,
          padding: 14,
        },
      },
      headerNode,
      view === "edit" ? editBody : view === "link" ? linkBody : listBody
    );

    const modalNode = h(
      RN.Modal,
      {
        visible: open,
        transparent: true,
        animationType: "fade",
        statusBarTranslucent: true,
        onRequestClose: () => setOpen(false),
      },
      h(
        RN.Pressable,
        {
          style: {
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.45)",
            justifyContent: "flex-end",
            alignItems: "flex-end",
            paddingHorizontal: 14,
            paddingBottom: 90 + kbHeight,
          },
          onPress: () => setOpen(false),
        },
        h(RN.Pressable, { onPress: (e) => e.stopPropagation?.() }, panelContent)
      )
    );

    return h(
      React.Fragment,
      null,
      h(
        RN.TouchableOpacity,
        {
          activeOpacity: 0.6,
          hitSlop: { top: 8, bottom: 8, left: 8, right: 8 },
          onPress: toggle,
          style: {
            width: CFG.buttonSize,
            height: CFG.buttonSize,
            alignItems: "center",
            justifyContent: "center",
            marginHorizontal: CFG.marginHorizontal,
          },
        },
        h(RN.Text, { style: { color: muted, fontSize: 20, fontWeight: "400" } }, CFG.icon)
      ),
      modalNode
    );
  }

  function Settings() {
    const [, bump] = React.useReducer((x) => x + 1, 0);

    React.useEffect(() => {
      const fn = () => bump();
      uiListeners.add(fn);
      return () => uiListeners.delete(fn);
    }, []);

    const bg = color(["BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_PRIMARY"], "#1E1F22");
    const cardBg = color(["BACKGROUND_SECONDARY", "BACKGROUND_MOBILE_SECONDARY"], "#2B2D31");
    const fg = color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5");
    const muted = color(["TEXT_MUTED", "INTERACTIVE_MUTED"], "#949BA4");
    const accent = color(["BRAND_500", "BUTTON_PRIMARY_BACKGROUND"], "#5865F2");
    const border = color(["BORDER_SUBTLE", "BACKGROUND_MODIFIER_ACCENT"], "rgba(255,255,255,0.08)");

    const rowStyle = {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderBottomWidth: 1,
      borderBottomColor: border,
    };

    const sectionTitle = (txt) =>
      h(
        RN.Text,
        {
          style: {
            color: muted,
            fontSize: 12,
            fontWeight: "700",
            letterSpacing: 0.4,
            marginTop: 18,
            marginBottom: 8,
            paddingHorizontal: 4,
          },
        },
        txt.toUpperCase()
      );

    const optionBtn = (label, active, onPress, key) =>
      h(
        RN.TouchableOpacity,
        {
          key,
          onPress,
          style: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: active ? accent : "transparent", alignItems: "center" },
        },
        h(RN.Text, { style: { color: active ? "#FFFFFF" : muted, fontSize: 12, fontWeight: "700" } }, label)
      );

    const stepperRow = (label, value, unit, onMinus, onPlus, last = false) =>
      h(
        RN.View,
        { style: Object.assign({}, rowStyle, last ? { borderBottomWidth: 0 } : null) },
        h(RN.Text, { style: { color: fg, fontSize: 15, fontWeight: "500" } }, label),
        h(
          RN.View,
          { style: { flexDirection: "row", alignItems: "center" } },
          h(
            RN.TouchableOpacity,
            {
              onPress: onMinus,
              style: { width: 30, height: 30, borderRadius: 15, backgroundColor: bg, alignItems: "center", justifyContent: "center" },
            },
            h(RN.Text, { style: { color: fg, fontSize: 16, fontWeight: "700" } }, "−")
          ),
          h(
            RN.Text,
            { style: { color: fg, fontSize: 14, fontWeight: "700", minWidth: 48, textAlign: "center" } },
            `${value}${unit}`
          ),
          h(
            RN.TouchableOpacity,
            {
              onPress: onPlus,
              style: { width: 30, height: 30, borderRadius: 15, backgroundColor: bg, alignItems: "center", justifyContent: "center" },
            },
            h(RN.Text, { style: { color: fg, fontSize: 16, fontWeight: "700" } }, "+")
          )
        )
      );

    const previewIcons = ["🎁", "😀", "🎤"];
    const insertAt =
      CFG.placement === "before"
        ? 0
        : CFG.placement === "after"
        ? previewIcons.length
        : Math.max(0, Math.min(previewIcons.length, CFG.slotIndex));
    previewIcons.splice(insertAt, 0, CFG.icon);

    return h(
      RN.ScrollView,
      { style: { flex: 1, backgroundColor: bg }, contentContainerStyle: { padding: 16 } },
      sectionTitle("Bar Preview"),
      h(
        RN.View,
        {
          style: {
            backgroundColor: cardBg,
            borderRadius: 14,
            padding: 14,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          },
        },
        h(RN.Text, { style: { color: muted, fontSize: 14 } }, "Message #channel…"),
        h(
          RN.View,
          { style: { flexDirection: "row", alignItems: "center" } },
          previewIcons.map((ic, idx) =>
            h(
              RN.View,
              {
                key: idx,
                style: {
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: ic === CFG.icon ? accent : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  marginHorizontal: CFG.marginHorizontal,
                },
              },
              h(RN.Text, { style: { color: "#FFFFFF", fontSize: 15 } }, ic)
            )
          )
        )
      ),
      sectionTitle("Position on Input Bar"),
      h(
        RN.View,
        { style: { backgroundColor: cardBg, borderRadius: 14, padding: 6, flexDirection: "row" } },
        optionBtn("Left", CFG.placement === "before", () => updateCfg({ placement: "before" }), "p-b"),
        optionBtn("Between Icons", CFG.placement === "inside", () => updateCfg({ placement: "inside" }), "p-i"),
        optionBtn("Right", CFG.placement === "after", () => updateCfg({ placement: "after" }), "p-a")
      ),
      sectionTitle("Fine Tuning"),
      h(
        RN.View,
        { style: { backgroundColor: cardBg, borderRadius: 14, overflow: "hidden" } },
        CFG.placement === "inside"
          ? stepperRow(
              "Slot between icons",
              CFG.slotIndex,
              "",
              () => updateCfg({ slotIndex: Math.max(0, CFG.slotIndex - 1) }),
              () => updateCfg({ slotIndex: Math.min(Math.max(4, dbg.detectedRightIcons || 4), CFG.slotIndex + 1) })
            )
          : null,
        stepperRow(
          "Horizontal spacing",
          CFG.marginHorizontal,
          "px",
          () => updateCfg({ marginHorizontal: Math.max(0, CFG.marginHorizontal - 1) }),
          () => updateCfg({ marginHorizontal: Math.min(12, CFG.marginHorizontal + 1) })
        ),
        stepperRow(
          "Button size",
          CFG.buttonSize,
          "px",
          () => updateCfg({ buttonSize: Math.max(24, CFG.buttonSize - 2) }),
          () => updateCfg({ buttonSize: Math.min(44, CFG.buttonSize + 2) }),
          true
        )
      ),
      h(
        RN.Text,
        { style: { color: muted, fontSize: 11, marginTop: 8, paddingHorizontal: 4 } },
        `Detected inner icons: ${dbg.detectedRightIcons} · Target: ${CFG.inputTarget}`
      ),
      h(
        RN.TouchableOpacity,
        {
          onPress: () => updateCfg(DEFAULT_CFG),
          style: { marginTop: 18, backgroundColor: cardBg, borderRadius: 14, paddingVertical: 13, alignItems: "center" },
        },
        h(RN.Text, { style: { color: "#DA373C", fontSize: 14, fontWeight: "700" } }, "Reset Position")
      )
    );
  }

  const getName = (t) => {
    if (!t) return null;
    if (typeof t === "string") return t;
    return t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name || null;
  };

  const injectIntoRightActions = (el, keyPrefix) => {
    const qmNode = React.createElement(
      SafeBoundary,
      { key: "qm-main-safe" },
      React.createElement(QmMain, { key: "qm-main" })
    );

    if (CFG.placement === "inside" && el?.props?.children) {
      try {
        const children = Array.isArray(el.props.children) ? el.props.children.slice() : [el.props.children];
        dbg.detectedRightIcons = children.length;
        const idx = Math.max(0, Math.min(children.length, CFG.slotIndex));
        children.splice(idx, 0, qmNode);
        return React.cloneElement(el, null, ...children);
      } catch (e) {
        dbg.lastError = "clone: " + String(e).slice(0, 120);
      }
    }

    if (CFG.placement === "after") {
      return React.createElement(
        RN.View,
        { key: keyPrefix + "-wrap", style: { flexDirection: "row", alignItems: "center" } },
        el,
        qmNode
      );
    }

    return React.createElement(
      RN.View,
      { key: keyPrefix + "-wrap", style: { flexDirection: "row", alignItems: "center" } },
      qmNode,
      el
    );
  };

  const hook = (args, orig) => {
    if (!alive) return Reflect.apply(orig, R, args);
    const t = args[0];
    let props = args[1];
    const name = getName(t);

    if (props && typeof props === "object") {
      if (name === "ChatInput") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "input") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputSendButton") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "send") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      } else if (name === "ChatInputCharCounter") {
        props = Object.assign({}, props, { ref: attachRef(props.ref, "counter") });
        args = [t, props].concat(Array.prototype.slice.call(args, 2));
      }
    }

    const el = Reflect.apply(orig, R, args);

    if (name === CFG.inputTarget) {
      dbg.inputHookHits++;
      dbg.lastInputTarget = name;
      return injectIntoRightActions(el, args[2] != null ? String(args[2]) : "qm-in");
    }

    return el;
  };

  const stopFn = () => {
    if (!alive) return;
    alive = false;
    chatInputRefs.clear();
    lastSendBtnRef = null;
    lastCounterRef = null;
    delete globalThis.__zenoQM_chatInput;
    un.forEach((u) => safe(u));
    un.length = 0;
    uiListeners.clear();
    delete globalThis.__zenoQM_open;
    delete globalThis.__zenoQM;
    log("INIT", "QuickMessages plugin unloaded");
  };

  const startFn = () => {
    if (alive) return stopFn;
    alive = true;
    un.push(v.patcher.instead(R, "jsx", hook), v.patcher.instead(R, "jsxs", hook));
    globalThis.__zenoQM = {
      get cfg() { return CFG; },
      tune: updateCfg,
      open: () => globalThis.__zenoQM_open?.(),
      list: () => JSON.stringify(DATA, null, 2),
      logs: () => logs.join("\n"),
      fill: (txt, opts) => fillInput(txt, opts),
      probe: () => JSON.stringify(dbg, null, 2),
    };
    log("INIT", "QuickMessages plugin loaded");
    return stopFn;
  };

  const def = {
    start: startFn,
    stop: stopFn,
    onLoad: startFn,
    onUnload: stopFn,
    SettingsComponent: Settings,
    settings: Settings,
  };

  exports.default = typeof plugin === "function" ? plugin(def) : def;
  return exports;
})({})