(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs, Fragment } = jsxRuntime;
  const STORAGE_KEY = "zeno.chat-shortcuts.v1";

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { View, Text, Image, TouchableOpacity, ScrollView, StyleSheet } = RN;
      const Design = valenced.discord.design.Design;
      const { finders, patcher } = valenced;

      // --- 1. Références aux stores récupérées de façon asynchrone et sûre ---
      let SelectedChannelStore = null;
      let GuildStore = null;
      let UserStore = null;
      let ReadStateStore = null;
      let NavigationUtils = null;

      const watchStore = (propA, propB, assign) => {
        const unsub = finders.getModules(
          finders.filters.withProps(propA, propB),
          (mod) => assign(mod)
        );
        cleanup(unsub);
      };

      watchStore("getChannelId", "getVoiceChannelId", (m) => (SelectedChannelStore = m));
      watchStore("getGuild", "getGuilds", (m) => (GuildStore = m));
      watchStore("getUser", "getCurrentUser", (m) => (UserStore = m));
      watchStore("hasUnread", "getMentionCount", (m) => (ReadStateStore = m));
      watchStore("transitionToGuild", "selectPrivateChannel", (m) => (NavigationUtils = m));

      // --- 2. Stockage persistant ---
      function loadState() {
        try {
          const raw = valenced.jsonStorage?.get?.(STORAGE_KEY);
          if (raw) return JSON.parse(raw);
        } catch (_) {}
        return { collapsed: false, items: [] };
      }

      function saveState(state) {
        try {
          valenced.jsonStorage?.set?.(STORAGE_KEY, JSON.stringify(state));
        } catch (_) {}
      }

      let pluginState = loadState();
      const listeners = new Set();

      function setState(updater) {
        pluginState = typeof updater === "function" ? updater(pluginState) : updater;
        saveState(pluginState);
        listeners.forEach((fn) => fn(pluginState));
      }

      function useShortcutState() {
        const [state, setLocal] = React.useState(pluginState);
        React.useEffect(() => {
          listeners.add(setLocal);
          return () => listeners.delete(setLocal);
        }, []);
        return state;
      }

      // --- 3. Helpers Icônes & Navigation ---
      function getShortcutVisual(item) {
        if (item.type === "dm") {
          const user = UserStore?.getUser?.(item.userId);
          const avatarHash = user?.avatar || item.iconHash;
          const uri = avatarHash
            ? `https://cdn.discordapp.com/avatars/${item.userId}/${avatarHash}.png?size=128`
            : `https://cdn.discordapp.com/embed/avatars/${Number(item.userId || 0) % 5}.png`;
          return { uri, label: user?.globalName || user?.username || item.label || "DM" };
        }

        if (item.type === "guild" || item.type === "channel") {
          const guild = GuildStore?.getGuild?.(item.guildId);
          const iconHash = guild?.icon || item.iconHash;
          const uri = iconHash
            ? `https://cdn.discordapp.com/icons/${item.guildId}/${iconHash}.png?size=128`
            : null;
          return {
            uri,
            label: item.label || guild?.name || "#",
            initials: (guild?.name || item.label || "#")
              .split(/\s+/)
              .map((w) => w[0])
              .join("")
              .slice(0, 3),
          };
        }

        return { uri: null, label: item.label || "?", initials: "?" };
      }

      function openShortcut(item) {
        try {
          if (item.type === "dm") {
            NavigationUtils?.selectPrivateChannel?.(item.channelId);
          } else if (item.type === "guild") {
            NavigationUtils?.transitionToGuild?.(item.guildId);
          } else if (item.type === "channel") {
            NavigationUtils?.transitionToGuild?.(item.guildId, item.channelId);
          }
        } catch (_) {
          valenced.discord.actions.ToastActionCreators?.open?.("shortcut-nav-err", {
            text: "Failed to open shortcut",
          });
        }
      }

      function togglePin(newItem) {
        setState((prev) => {
          const exists = prev.items.some((i) => i.id === newItem.id);
          const items = exists
            ? prev.items.filter((i) => i.id !== newItem.id)
            : [...prev.items, newItem];

          valenced.discord.actions.ToastActionCreators?.open?.("shortcut-pin-toast", {
            text: exists ? `Unpinned ${newItem.label}` : `Pinned ${newItem.label}`,
          });

          return { ...prev, items };
        });
      }

      // --- 4. Styles & Composant UI Flottant ---
      const ITEM_SIZE = 48;
      const ITEM_GAP = 10;
      const MAX_SCROLL_HEIGHT = ITEM_SIZE * 3 + ITEM_GAP * 2 + 20;

      const styles = StyleSheet.create({
        container: {
          position: "absolute",
          right: 14,
          bottom: 78,
          alignItems: "center",
          zIndex: 999,
        },
        scrollArea: {
          marginBottom: 10,
          width: ITEM_SIZE + 8,
        },
        scrollContent: {
          alignItems: "center",
          gap: ITEM_GAP,
          paddingVertical: 2,
        },
        circleButton: {
          width: ITEM_SIZE,
          height: ITEM_SIZE,
          borderRadius: ITEM_SIZE / 2,
          backgroundColor: "#2B2D31",
          justifyContent: "center",
          alignItems: "center",
          elevation: 6,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.35,
          shadowRadius: 4,
          borderWidth: 1.5,
          borderColor: "rgba(255,255,255,0.12)",
        },
        avatar: {
          width: ITEM_SIZE - 3,
          height: ITEM_SIZE - 3,
          borderRadius: (ITEM_SIZE - 3) / 2,
        },
        fallbackCircle: {
          width: ITEM_SIZE - 3,
          height: ITEM_SIZE - 3,
          borderRadius: (ITEM_SIZE - 3) / 2,
          backgroundColor: "#5865F2",
          justifyContent: "center",
          alignItems: "center",
        },
        fallbackText: {
          color: "#FFFFFF",
          fontWeight: "700",
          fontSize: 13,
        },
        unreadDot: {
          position: "absolute",
          top: 0,
          right: 0,
          width: 12,
          height: 12,
          borderRadius: 6,
          backgroundColor: "#FFFFFF",
          borderWidth: 2,
          borderColor: "#1E1F22",
        },
        mentionBadge: {
          position: "absolute",
          top: -2,
          right: -4,
          minWidth: 18,
          height: 18,
          borderRadius: 9,
          paddingHorizontal: 4,
          backgroundColor: "#DA373C",
          justifyContent: "center",
          alignItems: "center",
          borderWidth: 2,
          borderColor: "#1E1F22",
        },
        mentionText: {
          color: "#FFFFFF",
          fontSize: 10,
          fontWeight: "800",
        },
        collapseButton: {
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: "#313338",
          justifyContent: "center",
          alignItems: "center",
          elevation: 6,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.4,
          shadowRadius: 4,
          borderWidth: 1.5,
          borderColor: "rgba(255,255,255,0.15)",
        },
        collapseArrow: {
          color: "#FFFFFF",
          fontSize: 16,
          fontWeight: "700",
        },
      });

      function FloatingShortcutsOverlay({ isChatOpen }) {
        const { collapsed, items } = useShortcutState();

        if (isChatOpen || !items || items.length === 0) {
          return null;
        }

        const isScrollable = items.length >= 4;
        const ChevronIcon = valenced.utils.discord.lookupGeneratedIconComponent?.(
          collapsed ? "ChevronSmallUpIcon" : "ChevronSmallDownIcon"
        );

        const renderItem = (item) => {
          const visual = getShortcutVisual(item);
          const hasUnread =
            item.channelId && ReadStateStore?.hasUnread?.(item.channelId);
          const mentionCount =
            item.channelId ? ReadStateStore?.getMentionCount?.(item.channelId) || 0 : 0;

          return jsx(
            TouchableOpacity,
            {
              key: item.id,
              activeOpacity: 0.8,
              onPress: () => openShortcut(item),
              onLongPress: () => togglePin(item),
              style: styles.circleButton,
              children: jsxs(Fragment, {
                children: [
                  visual.uri
                    ? jsx(Image, { source: { uri: visual.uri }, style: styles.avatar })
                    : jsx(View, {
                        style: styles.fallbackCircle,
                        children: jsx(Text, {
                          style: styles.fallbackText,
                          children: visual.initials,
                        }),
                      }),
                  mentionCount > 0
                    ? jsx(View, {
                        style: styles.mentionBadge,
                        children: jsx(Text, {
                          style: styles.mentionText,
                          children: mentionCount > 99 ? "99+" : String(mentionCount),
                        }),
                      })
                    : hasUnread
                    ? jsx(View, { style: styles.unreadDot })
                    : null,
                ],
              }),
            },
            item.id
          );
        };

        return jsxs(View, {
          pointerEvents: "box-none",
          style: styles.container,
          children: [
            !collapsed &&
              jsx(ScrollView, {
                style: [styles.scrollArea, isScrollable && { maxHeight: MAX_SCROLL_HEIGHT }],
                contentContainerStyle: styles.scrollContent,
                showsVerticalScrollIndicator: false,
                scrollEnabled: isScrollable,
                nestedScrollEnabled: true,
                children: items.map(renderItem),
              }),

            jsx(TouchableOpacity, {
              activeOpacity: 0.85,
              onPress: () => setState((prev) => ({ ...prev, collapsed: !prev.collapsed })),
              style: styles.collapseButton,
              children: ChevronIcon
                ? jsx(ChevronIcon, { width: 22, height: 22, color: "#FFFFFF" })
                : jsx(Text, {
                    style: styles.collapseArrow,
                    children: collapsed ? "▲" : "▼",
                  }),
            }),
          ],
        });
      }

      // --- 5. Injection ActionSheet (Appui long salon / MP / serveur) ---
      function injectActionSheetOption(tree, optionElement) {
        if (!tree || typeof tree !== "object") return false;
        if (Array.isArray(tree)) {
          for (const child of tree) {
            if (injectActionSheetOption(child, optionElement)) return true;
          }
          return false;
        }
        if (tree.type === Design.ActionSheet && tree.props) {
          tree.props.children = [
            ...[tree.props.children].flat().filter(Boolean),
            optionElement,
          ];
          return true;
        }
        return injectActionSheetOption(tree.props?.children, optionElement);
      }

      function makePinRow(item) {
        const isPinned = pluginState.items.some((i) => i.id === item.id);
        const ActionSheetRow = Design.ActionSheetRow;
        const PinIcon = valenced.utils.discord.lookupGeneratedIconComponent?.("PinIcon");

        return jsx(
          ActionSheetRow.Group,
          {
            children: jsx(ActionSheetRow, {
              label: isPinned ? "Remove from Chat Shortcuts" : "Pin to Chat Shortcuts",
              icon: PinIcon ? jsx(ActionSheetRow.Icon, { IconComponent: PinIcon }) : undefined,
              onPress: () => {
                valenced.discord.actions.ActionSheetActionCreators?.hideActionSheet?.();
                togglePin(item);
              },
            }),
          },
          "chat-shortcut-pin-group"
        );
      }

      try {
        const unsubPanels = finders.getModules(
          finders.filters.withName("PanelsView"),
          (mod) => {
            const unpatch = patcher.after(mod, "default", (_args, res) => {
              const isChatOpen = Boolean(
                SelectedChannelStore?.getChannelId?.() &&
                  res?.props?.currentPanel === "chat"
              );
              return jsxs(Fragment, {
                children: [res, jsx(FloatingShortcutsOverlay, { isChatOpen })],
              });
            });
            cleanup(unpatch);
          },
          { returnNamespace: true }
        );
        cleanup(unsubPanels);

        const unsubChannelSheet = finders.getModules(
          finders.filters.withName("ChannelLongPressActionSheet"),
          (mod) => {
            const unpatch = patcher.after(mod, "default", ([props], res) => {
              const ch = props?.channel;
              if (!ch) return res;
              const isDM = ch.type === 1 || ch.type === 3;
              const otherUserId = isDM ? ch.recipients?.[0] : undefined;
              const item = {
                id: `ch_${ch.id}`,
                type: isDM ? "dm" : "channel",
                channelId: ch.id,
                guildId: ch.guild_id,
                userId: otherUserId,
                label: ch.name || "DM",
              };
              injectActionSheetOption(res, makePinRow(item));
              return res;
            });
            cleanup(unpatch);
          },
          { returnNamespace: true }
        );
        cleanup(unsubChannelSheet);

        const unsubGuildSheet = finders.getModules(
          finders.filters.withName("GuildActionSheet"),
          (mod) => {
            const unpatch = patcher.after(mod, "default", ([props], res) => {
              const guild = props?.guild;
              if (!guild) return res;
              const item = {
                id: `guild_${guild.id}`,
                type: "guild",
                guildId: guild.id,
                iconHash: guild.icon,
                label: guild.name,
              };
              injectActionSheetOption(res, makePinRow(item));
              return res;
            });
            cleanup(unpatch);
          },
          { returnNamespace: true }
        );
        cleanup(unsubGuildSheet);
      } catch (err) {
        self.reportError?.(err);
      }
    },
  });

  return exports;
})({}, valenced.react.ReactJSXRuntime);