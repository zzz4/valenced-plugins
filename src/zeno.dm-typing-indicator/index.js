(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const TITLES = {
  en: "Typing now", fr: "En train d'écrire", es: "Escribiendo ahora", de: "Schreibt gerade",
  it: "Sta scrivendo", pt: "Digitando agora", nl: "Aan het typen", pl: "Właśnie piszą",
  ru: "Сейчас печатают", tr: "Şu an yazıyor", ja: "入力中", ko: "입력 중", zh: "正在输入",
};
const BAR_NAME = "GuildsBarMessages";
const BUTTON_TOP = 6; // the DM button starts slightly below the top of its row
const TIMEOUT_MS = 10000; // Discord repeats TYPING_START while someone keeps typing

const safe = (fn, fallback) => {
  try {
    const value = fn();
    return value === undefined || value === null ? fallback : value;
  } catch (e) {
    return fallback;
  }
};

const DEFAULTS = { groups: true, ignoreMuted: true, avatar: true };
// [group DMs, ignore muted, avatar]
const LABELS = {
  en: ["Include group DMs", "Ignore muted conversations", "Show avatar on the button"],
  fr: ["Inclure les groupes", "Ignorer les conversations en sourdine", "Avatar sur le bouton"],
  es: ["Incluir grupos", "Ignorar conversaciones silenciadas", "Avatar en el botón"],
  de: ["Gruppen einbeziehen", "Stummgeschaltete ignorieren", "Avatar auf dem Button"],
  it: ["Includi i gruppi", "Ignora le conversazioni silenziate", "Avatar sul pulsante"],
  pt: ["Incluir grupos", "Ignorar conversas silenciadas", "Avatar no botão"],
  nl: ["Groepen meenemen", "Gedempte gesprekken negeren", "Avatar op de knop"],
  pl: ["Uwzględniaj grupy", "Ignoruj wyciszone rozmowy", "Awatar na przycisku"],
  ru: ["Учитывать группы", "Игнорировать заглушённые чаты", "Аватар на кнопке"],
  tr: ["Grupları dahil et", "Sessize alınanları yok say", "Düğmede avatar"],
  ja: ["グループDMを含める", "ミュートした会話を無視", "ボタンにアバターを表示"],
  ko: ["그룹 DM 포함", "알림을 끈 대화 무시", "버튼에 아바타 표시"],
  zh: ["包含群组私信", "忽略已静音的会话", "在按钮上显示头像"],
};

// Same order as LABELS.
const DESCRIPTIONS = {
  en: ["Also show typing in group DMs", "Muted conversations don't show the dots", "Shows who is typing on the DM button"],
  fr: ["Affiche aussi l'écriture dans les MP de groupe", "Les conversations en sourdine n'affichent pas les points", "Montre qui écrit sur le bouton des MP"],
  es: ["Muestra también quién escribe en los grupos", "Las conversaciones silenciadas no muestran los puntos", "Muestra quién escribe en el botón de MD"],
  de: ["Auch Tippen in Gruppenchats anzeigen", "Stummgeschaltete Chats zeigen keine Punkte", "Zeigt auf dem DM-Button, wer schreibt"],
  it: ["Mostra anche chi scrive nei gruppi", "Le conversazioni silenziate non mostrano i puntini", "Mostra chi scrive sul pulsante dei DM"],
  pt: ["Mostra também a digitação em grupos", "Conversas silenciadas não mostram os pontos", "Mostra quem está digitando no botão de MDs"],
  nl: ["Toon ook typen in groepsgesprekken", "Gedempte gesprekken tonen geen stippen", "Toont op de DM-knop wie er typt"],
  pl: ["Pokazuj też pisanie w grupach", "Wyciszone rozmowy nie pokazują kropek", "Pokazuje na przycisku, kto pisze"],
  ru: ["Показывать набор текста и в группах", "Для заглушённых чатов точки не показываются", "Показывает на кнопке, кто печатает"],
  tr: ["Grup mesajlarındaki yazmayı da göster", "Sessize alınan sohbetlerde noktalar görünmez", "DM düğmesinde kimin yazdığını gösterir"],
  ja: ["グループDMの入力中も表示", "ミュートした会話ではドットを表示しない", "DMボタンに入力中の人を表示"],
  ko: ["그룹 DM의 입력 중 표시", "알림을 끈 대화는 점을 표시하지 않음", "DM 버튼에 입력 중인 사람 표시"],
  zh: ["同时显示群组私信中的输入状态", "已静音的会话不显示圆点", "在私信按钮上显示正在输入的人"],
};
// Icon names differ between Discord builds: the first one found is used.
const ICONS = {
  groups: ["GroupIcon", "ic_group", "FriendsIcon"],
  ignoreMuted: ["BellSlashIcon", "ic_notif_off", "BellIcon"],
  avatar: ["UserCircleIcon", "UserIcon", "ic_profile_24px"],
};
const rowIcon = (names) => {
  const Icon = safe(() => valenced.discord.design.Design.TableRow.Icon);
  if (!Icon) return undefined;
  for (const name of names) {
    const source = safe(() => valenced.assets.getAssetIdByName(name));
    if (source) return valenced.react.React.createElement(Icon, { source });
  }
  return undefined;
};

function Settings({ api }) {
  const h = valenced.react.React.createElement;
  const { ScrollView } = valenced.react.ReactNative;
  const { TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;
  api.jsonStorage.use();
  const cfg = { ...DEFAULTS, ...api.jsonStorage.cache };
  const lang = String(safe(() => valenced.discord.flux.Stores.LocaleStore.locale, "en")).slice(0, 2);
  const labels = LABELS[lang] || LABELS.en;
  const descriptions = DESCRIPTIONS[lang] || DESCRIPTIONS.en;
  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(TableRowGroup, { title: "DM Typing Indicator" },
      ["groups", "ignoreMuted", "avatar"].map((key, i) => h(TableSwitchRow, {
        key,
        label: labels[i],
        subLabel: descriptions[i],
        icon: rowIcon(ICONS[key]),
        value: cfg[key],
        onValueChange: (value) => api.jsonStorage.set({ [key]: value }),
      }))));
}

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULTS },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const React = valenced.react.React, RN = valenced.react.ReactNative, h = React.createElement;
    const R = valenced.react.ReactJSXRuntime, F = valenced.discord.flux, S = F.Stores;
    const typing = new Map(); // "channelId:userId" -> { channelId, userId, timer }
    const subs = new Set();
    let alive = true;
    let navigation;

    const update = () => subs.forEach((f) => f());
    const config = () => ({ ...DEFAULTS, ...jsonStorage.cache });
    // Filtered at render time, so settings, and mutes apply immediately.
    const visible = () => {
      const cfg = config();
      return [...typing].filter(([, { channelId }]) => {
        if (!cfg.groups && safe(() => S.ChannelStore.getChannel(channelId).type) === 3) return false;
        return !(cfg.ignoreMuted && safe(() => S.UserGuildSettingsStore.isChannelMuted(null, channelId), false));
      });
    };
    const stop = (key) => {
      const entry = typing.get(key);
      if (!entry) return;
      clearTimeout(entry.timer);
      typing.delete(key);
      update();
    };

    const off = [
      F.onFluxEventDispatched("TYPING_START", (e) => {
        safe(() => {
          const type = S.ChannelStore?.getChannel?.(e.channelId)?.type;
          if (type !== 1 && type !== 3) return; // DMs and group DMs only
          if (e.userId === S.UserStore?.getCurrentUser?.()?.id) return;
          if (S.RelationshipStore?.isBlocked?.(e.userId)) return;
          const key = e.channelId + ":" + e.userId;
          clearTimeout(typing.get(key)?.timer);
          typing.set(key, { channelId: e.channelId, userId: e.userId, timer: setTimeout(() => stop(key), TIMEOUT_MS) });
          update();
        });
        return e;
      }),
      F.onFluxEventDispatched("TYPING_STOP", (e) => {
        stop(e.channelId + ":" + e.userId);
        return e;
      }),
      F.onFluxEventDispatched("MESSAGE_CREATE", (e) => {
        stop(e.channelId + ":" + e.message?.author?.id);
        return e;
      }),
    ];

    const findNavigation = () => {
      if (navigation) return navigation;
      for (let i = 0; i < 25000; i++) {
        const found = safe(() => {
          const mod = valenced.modules.metro.getInitializedModuleExports(i);
          return [mod, mod?.default].find((v) => v && v.__probe === undefined && typeof v.transitionToGuild === "function");
        });
        if (found) return (navigation = found);
      }
    };
    const openChannel = (channelId) => {
      const nav = findNavigation();
      if (nav) safe(() => nav.transitionToGuild("@me", channelId));
      else safe(() => RN.Linking.openURL("discord://-/channels/@me/" + channelId));
    };

    const userInfo = ({ channelId, userId }) => {
      const user = safe(() => S.UserStore.getUser(userId));
      const channel = safe(() => S.ChannelStore.getChannel(channelId));
      const fallback = safe(() => Number((BigInt(userId) >> BigInt(22)) % BigInt(6)), 0);
      return {
        name: user?.globalName || user?.username || userId,
        subtitle: channel?.type === 3 ? channel.name || "Group DM" : user?.username ? "@" + user.username : "",
        avatar: user?.avatar
          ? "https://cdn.discordapp.com/avatars/" + userId + "/" + user.avatar + ".png?size=96"
          : "https://cdn.discordapp.com/embed/avatars/" + fallback + ".png",
      };
    };

    function Menu({ entries, onPick, onClose }) {
      const light = safe(() => S.ThemeStore.theme) === "light";
      const lang = String(safe(() => S.LocaleStore.locale, "en")).slice(0, 2);
      const colors = light
        ? { sheet: "#FFFFFF", row: "#F2F3F5", text: "#060607", muted: "#5C5E66" }
        : { sheet: "#232428", row: "#2E3035", text: "#F2F3F5", muted: "#949BA4" };
      return h(RN.Modal, { transparent: true, visible: true, animationType: "slide", onRequestClose: onClose, statusBarTranslucent: true },
        h(RN.Pressable, { onPress: onClose, style: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" } },
          h(RN.Pressable, { onPress: () => {}, style: { backgroundColor: colors.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 32 } },
            h(RN.View, { style: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.muted, opacity: 0.5, marginBottom: 14 } }),
            h(RN.Text, { style: { color: colors.text, fontSize: 18, fontWeight: "700", marginBottom: 12 } }, TITLES[lang] || TITLES.en),
            h(RN.ScrollView, { style: { maxHeight: 360 } },
              entries.map((entry) => {
                const info = userInfo(entry);
                return h(RN.Pressable, {
                  key: entry.channelId + ":" + entry.userId,
                  onPress: () => onPick(entry.channelId),
                  android_ripple: { color: "rgba(128,128,128,0.25)" },
                  style: { flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 8, borderRadius: 16, backgroundColor: colors.row, overflow: "hidden" },
                },
                  h(RN.Image, { source: { uri: info.avatar }, style: { width: 40, height: 40, borderRadius: 20, marginRight: 12 } }),
                  h(RN.View, { style: { flex: 1 } },
                    h(RN.Text, { numberOfLines: 1, style: { color: colors.text, fontSize: 16, fontWeight: "600" } }, info.name),
                    info.subtitle ? h(RN.Text, { numberOfLines: 1, style: { color: colors.muted, fontSize: 13 } }, info.subtitle) : null));
              })))));
    }

    function Indicator() {
      const [, setTick] = React.useState(0);
      const [menu, setMenu] = React.useState(null); // rows shown while the menu is open
      const dots = React.useRef([0, 1, 2].map(() => new RN.Animated.Value(0))).current;
      const shown = alive ? visible() : [];
      const count = shown.length;
      const on = count > 0;

      React.useEffect(() => {
        const rerender = () => setTick((n) => n + 1);
        const stores = [S.SelectedGuildStore, S.UserGuildSettingsStore, S.ThemeStore];
        subs.add(rerender);
        stores.forEach((s) => s?.addChangeListener?.(rerender));
        const unsubscribe = jsonStorage.subscribe(rerender);
        jsonStorage.get().then(rerender).catch(() => {});
        return () => {
          subs.delete(rerender);
          stores.forEach((s) => s?.removeChangeListener?.(rerender));
          unsubscribe?.();
        };
      }, []);
      React.useEffect(() => {
        if (!on) return;
        const anim = RN.Animated.loop(RN.Animated.stagger(150, dots.map((v) => RN.Animated.sequence([
          RN.Animated.timing(v, { toValue: 1, duration: 300, useNativeDriver: true }),
          RN.Animated.timing(v, { toValue: 0, duration: 300, useNativeDriver: true }),
          RN.Animated.delay(300),
        ]))));
        anim.start();
        return () => anim.stop();
      }, [on]);

      if (!alive || (!on && !menu)) return null;

      // Rows stay in the menu once shown, so none of them moves away under your finger.
      let rows = null;
      if (menu) {
        shown.forEach(([key, entry]) => menu.set(key, { channelId: entry.channelId, userId: entry.userId }));
        rows = [...menu.values()];
      }
      const press = () => {
        if (count > 1) setMenu(new Map(shown));
        else if (count === 1) openChannel(shown[0][1].channelId);
      };
      const inDms = !safe(() => S.SelectedGuildStore.getGuildId());
      const light = safe(() => S.ThemeStore.theme) === "light";
      const background = inDms ? "#5865F2" : light ? "#FFFFFF" : "#232328";
      const dotColor = !inDms && light ? "#4E5058" : "#FFFFFF";
      const ring = light ? "#EBEDEF" : "#1E1F22";
      // One avatar per person, even if they type in several conversations.
      const people = [...new Map(shown.map(([, entry]) => [entry.userId, entry])).values()];
      const faces = config().avatar && people.length <= 5 ? people : [];

      return h(RN.View, { pointerEvents: "box-none", style: { position: "absolute", top: BUTTON_TOP, left: 0, right: 0, alignItems: "center" } },
        on ? h(RN.Pressable, { onPress: press, style: { width: 48, height: 48, borderRadius: 16, backgroundColor: background, flexDirection: "row", alignItems: "center", justifyContent: "center" } },
          dots.map((v, i) => h(RN.Animated.View, { key: i, style: {
            width: 5.5, height: 5.5, borderRadius: 2.75, marginHorizontal: 1.5, backgroundColor: dotColor,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }],
          } })),
          !faces.length && count > 1 ? h(RN.View, { style: { position: "absolute", right: -5, bottom: -5, minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: 10, borderWidth: 3, borderColor: ring, backgroundColor: "#F23F43", alignItems: "center", justifyContent: "center" } },
            h(RN.Text, { style: { color: "#fff", fontSize: 10, lineHeight: 13, fontWeight: "700" } }, count > 9 ? "9+" : String(count))) : null,
          faces.length ? h(RN.View, { style: { position: "absolute", right: -6, bottom: -6, flexDirection: "row" } },
            // The ring is a wrapper: a border on the Image itself would crop the picture.
            faces.map((entry, i) => h(RN.View, { key: entry.userId, style: { width: 22, height: 22, borderRadius: 11, marginLeft: i ? -13 : 0, backgroundColor: ring, alignItems: "center", justifyContent: "center" } },
              h(RN.Image, { source: { uri: userInfo(entry).avatar }, resizeMode: "cover", style: { width: 18, height: 18, borderRadius: 9 } })))) : null) : null,
        rows ? h(Menu, {
          entries: rows,
          onClose: () => setMenu(null),
          onPick: (channelId) => {
            setMenu(null);
            openChannel(channelId);
          },
        }) : null);
    }

    const Button = ({ Original, props }) => h(RN.View, null, h(Original, props), h(Indicator));
    const hook = (args, original) => alive && args[0]?.type?.name === BAR_NAME
      ? original.call(R, Button, { Original: args[0], props: args[1] }, args[2])
      : original.apply(R, args);
    const unpatch = [valenced.patcher.instead(R, "jsx", hook), valenced.patcher.instead(R, "jsxs", hook)];

    cleanup(() => {
      alive = false;
      unpatch.forEach((u) => u());
      off.forEach((u) => u?.());
      typing.forEach((entry) => clearTimeout(entry.timer));
      update();
      typing.clear();
    });
  },
});

return exports;
})({});