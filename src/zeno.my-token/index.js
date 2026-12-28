(function (exports) {
"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

// Accents are escaped: Valenced can read this file as Latin-1.
const TEXT = {
  en: {
    title: "Your token is your whole account", hint: "Never give it to anyone.",
    reveal: "Show my token", hide: "Hide", copy: "Copy", copied: "Copied",
    noCopy: "Couldn't copy. Hold the token to select it.", none: "No token found. Are you signed in?",
  },
  fr: {
    title: "Ton token, c'est tout ton compte", hint: "Ne le donne \u00e0 personne.",
    reveal: "Afficher mon token", hide: "Masquer", copy: "Copier", copied: "Copi\u00e9",
    noCopy: "Copie impossible. Reste appuy\u00e9 sur le token pour le s\u00e9lectionner.", none: "Aucun token trouv\u00e9. Tu es bien connect\u00e9\u00a0?",
  },
};
const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const text = () => TEXT[String(attempt(() => valenced.discord.flux.Stores.LocaleStore.locale)).slice(0, 2)] || TEXT.en;

// Only read to be shown or copied on this phone, never sent anywhere.
const getToken = () => {
  const { lookupModule, filters } = valenced.modules.finders;
  const fromStore = attempt(() => valenced.discord.flux.Stores.AuthenticationStore?.getToken?.());
  if (fromStore) return fromStore;
  return attempt(() => lookupModule(filters.withProps("getToken"))[0]?.getToken?.()) || null;
};

/** The first of Discord's colors that exists, in your theme. */
const color = (names, fallback) => attempt(() => {
  const T = valenced.discord.common.tokens.Tokens.default;
  return T.internal.resolveSemanticColor(valenced.discord.flux.Stores.ThemeStore.theme, T.colors[names.find((name) => T.colors[name])]);
}) || fallback;

function Settings() {
  const React = valenced.react.React, h = React.createElement;
  const { ScrollView, View, Image } = valenced.react.ReactNative;
  const { Text, Button } = valenced.discord.design.Design;
  const words = text();
  const [shown, setShown] = React.useState(false);
  const token = shown ? getToken() : null;

  const strong = color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5"), muted = color(["TEXT_MUTED"], "#949BA4");
  const toast = (message, variant) => attempt(() => valenced.discord.actions.ToastActionCreators.open("my-token", { text: message, variant, duration: 3000 }));
  const copy = () => {
    const value = getToken();
    if (!value) return toast(words.none, "critical");
    const { lookupModule, filters } = valenced.modules.finders;
    const clip = attempt(() => lookupModule(filters.withProps("setString", "getString"))[0]);
    if (!clip) return toast(words.noCopy, "critical");
    clip.setString(value);
    toast(words.copied, "success");
  };
  const button = (label, variant, onPress) => h(View, { key: label, style: { flex: 1 } }, h(Button, { text: label, variant, size: "md", onPress }));

  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(View, { style: { padding: 20, gap: 16, borderRadius: 16, backgroundColor: color(["CARD_BACKGROUND_DEFAULT", "BACKGROUND_BASE_LOW", "BACKGROUND_SECONDARY"], "#232428") } },
      h(View, { style: { flexDirection: "row", alignItems: "center", gap: 14 } },
        h(Image, { source: attempt(() => valenced.assets.getAssetIdByName("KeyIcon", "png")), style: { width: 28, height: 28, tintColor: strong } }),
        h(View, { style: { flex: 1, gap: 2 } },
          h(Text, { variant: "text-md/semibold", style: { color: strong } }, words.title),
          h(Text, { variant: "text-sm/medium", style: { color: muted } }, words.hint))),
      h(View, { style: {
        minHeight: 48, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, borderWidth: 1,
        borderColor: token ? "#5865F2" : color(["BORDER_SUBTLE"], "#2F3036"),
        backgroundColor: color(["INPUT_BACKGROUND_DEFAULT", "INPUT_BACKGROUND", "BACKGROUND_TERTIARY"], "#121214"),
      } },
        token ? h(Text, { variant: "text-md/medium", selectable: true, style: { color: strong, fontFamily: "monospace" } }, token)
          : h(View, { style: { flexDirection: "row", justifyContent: "space-between" } },
            Array.from({ length: 24 }, (_, i) => h(View, { key: i, style: { width: 6, height: 6, borderRadius: 3, backgroundColor: muted } })))),
      h(View, { style: { flexDirection: "row", gap: 8 } }, token
        ? [button(words.copy, "primary", copy), button(words.hide, "secondary", () => setShown(false))]
        : button(words.reveal, "destructive", () => (getToken() ? setShown(true) : toast(words.none, "critical"))))));
}

exports.default = plugin({ SettingsComponent: Settings, start() {} });

return exports;
})({});
