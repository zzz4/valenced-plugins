(function (exports) {
"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

// Accents are escaped: Valenced can read this file as Latin-1.
const TEXT = {
  en: {
    warnTitle: "Your token is your whole account",
    warn: "Anyone who gets this can read your DMs, send messages and change your account, with no password and no 2FA. Never paste it on a website, in a chat, or anywhere someone told you to. If it leaks, change your password right away: the old token stops working.",
    reveal: "Show my token", hide: "Hide", copy: "Copy", copied: "Copied. Paste it only into your own script, then clear your clipboard.",
    noCopy: "Couldn't copy. Hold the token to select it.",
    none: "No token found. Are you signed in?", botTitle: "Making a bot?", bot: "Using your token in a self-bot is against Discord's rules and can get your account banned. Create a real bot in the developer portal instead.",
  },
  fr: {
    warnTitle: "Ton token, c'est tout ton compte",
    warn: "Celui qui l'obtient peut lire tes MP, envoyer des messages et modifier ton compte, sans mot de passe ni double authentification. Ne le colle jamais sur un site, dans un chat, ni nulle part o\u00f9 on te le demande. S'il fuite, change tout de suite ton mot de passe\u00a0: l'ancien token ne marchera plus.",
    reveal: "Afficher mon token", hide: "Masquer", copy: "Copier", copied: "Copi\u00e9. Colle-le seulement dans ton propre script, puis vide ton presse-papier.",
    noCopy: "Copie impossible. Reste appuy\u00e9 sur le token pour le s\u00e9lectionner.",
    none: "Aucun token trouv\u00e9. Tu es bien connect\u00e9\u00a0?", botTitle: "Pour un bot\u00a0?", bot: "Utiliser ton token dans un self-bot est interdit par Discord et peut faire bannir ton compte. Cr\u00e9e plut\u00f4t un vrai bot sur le portail d\u00e9veloppeur.",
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

function Settings() {
  const React = valenced.react.React, h = React.createElement;
  const { ScrollView, View } = valenced.react.ReactNative;
  const { Text, Button, TableRow, TableRowGroup, Card } = valenced.discord.design.Design;
  const words = text();
  const [shown, setShown] = React.useState(false);
  const token = shown ? getToken() : null;

  const toast = (message, variant) => attempt(() => valenced.discord.actions.ToastActionCreators.open("my-token", { text: message, variant, duration: 4000 }));
  const copy = () => {
    const value = getToken();
    if (!value) return toast(words.none, "critical");
    const clip = attempt(() => valenced.modules.finders.lookupModule(valenced.modules.finders.filters.withProps("setString", "getString"))[0]);
    if (!clip) return toast(words.noCopy, "critical");
    clip.setString(value);
    toast(words.copied, "success");
  };

  return h(ScrollView, { contentContainerStyle: { padding: 16, gap: 16 } },
    h(TableRowGroup, null,
      h(TableRow, { label: words.warnTitle, subLabel: words.warn }),
      h(TableRow, { label: words.botTitle, subLabel: words.bot })),
    shown && token
      ? h(View, { style: { gap: 12 } },
          h(Card, { style: { padding: 12 } }, h(Text, { variant: "text-sm/medium", selectable: true }, token)),
          h(View, { style: { flexDirection: "row", gap: 8 } },
            h(Button, { style: { flex: 1 }, variant: "primary", text: words.copy, onPress: copy }),
            h(Button, { style: { flex: 1 }, variant: "secondary", text: words.hide, onPress: () => setShown(false) })))
      : h(Button, { variant: "destructive", text: words.reveal, onPress: () => (getToken() ? setShown(true) : toast(words.none, "critical")) }));
}

exports.default = plugin({ SettingsComponent: Settings, start() {} });

return exports;
})({});
