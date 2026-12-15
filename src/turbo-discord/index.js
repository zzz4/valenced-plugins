(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const DEFAULT_SETTINGS = {
    zeroAnim: true,
    reduceMotion: true,
    blockTelemetry: true,
    blockIncomingTyping: true,
    silentTyping: false,
  };

  let liveCfg = { ...DEFAULT_SETTINGS };
  let pluginStorage = null;

  function loadCfg(storage) {
    try {
      const saved = storage?.get?.("settings");
      if (saved && typeof saved === "object") {
        liveCfg = { ...DEFAULT_SETTINGS, ...saved };
      }
    } catch (_) {}
    return liveCfg;
  }

  function saveCfg(next) {
    liveCfg = next;
    try {
      pluginStorage?.set?.("settings", next);
    } catch (_) {}
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation } = RN;
      const patcher = valenced.patcher;
      const finders = valenced.modules.finders;

      pluginStorage = self?.storage || valenced.storage?.createStorage?.("zeno.turbo-discord");
      loadCfg(pluginStorage);

      // 1. Animated.timing -> 0ms
      if (Animated?.timing) {
        cleanup(
          patcher.instead(Animated, "timing", (args, orig) => {
            if (!liveCfg.zeroAnim) return Reflect.apply(orig, Animated, args);
            const [value, config] = args;
            if (config && typeof config === "object" && !config.__turboIgnore) {
              return Reflect.apply(orig, Animated, [
                value,
                { ...config, duration: 0, delay: 0 },
              ]);
            }
            return Reflect.apply(orig, Animated, args);
          })
        );
      }

      // 2. Animated.spring -> saut instantane 0ms
      if (Animated?.spring && Animated?.timing) {
        cleanup(
          patcher.instead(Animated, "spring", (args, orig) => {
            if (!liveCfg.zeroAnim) return Reflect.apply(orig, Animated, args);
            const [value, config] = args;
            if (!config || typeof config !== "object") {
              return Reflect.apply(orig, Animated, args);
            }
            return Animated.timing(value, {
              ...config,
              duration: 0,
              delay: 0,
              useNativeDriver: config.useNativeDriver ?? true,
            });
          })
        );
      }

      // 3. LayoutAnimation -> desactive
      if (LayoutAnimation?.configureNext) {
        cleanup(
          patcher.instead(LayoutAnimation, "configureNext", (args, orig) => {
            if (!liveCfg.zeroAnim) return Reflect.apply(orig, LayoutAnimation, args);
          })
        );
      }

      // 4. BottomSheet / ActionSheet / Profils / Menus de messages Discord
      const unsubSheets = finders.getModules(
        finders.filters.withProps("present", "dismiss"),
        (mod) => {
          if (typeof mod.present === "function") {
            cleanup(
              patcher.before(mod, "present", (args) => {
                if (!liveCfg.zeroAnim) return;
                if (args && args[1] && typeof args[1] === "object") {
                  args[1] = { ...args[1], animate: false, duration: 0 };
                }
              })
            );
          }
          if (typeof mod.dismiss === "function") {
            cleanup(
              patcher.before(mod, "dismiss", (args) => {
                if (!liveCfg.zeroAnim) return;
                if (args && args[0] && typeof args[0] === "object") {
                  args[0] = { ...args[0], animate: false, duration: 0 };
                }
              })
            );
          }
        }
      );
      cleanup(unsubSheets);

      // 5. Transitions d'ecrans React Navigation
      const unsubNav = finders.getModules(
        finders.filters.withProps("StackActions", "CommonActions"),
        (mod) => {
          if (mod.StackActions?.push) {
            cleanup(
              patcher.before(mod.StackActions, "push", (args) => {
                if (liveCfg.zeroAnim && args && args[1] && typeof args[1] === "object") {
                  args[1] = { ...args[1], animation: "none", animationEnabled: false };
                }
              })
            );
          }
        }
      );
      cleanup(unsubNav);

      // 6. Force reduceMotion natif
      const unsubA11y = finders.getModules(
        finders.filters.withProps("useReducedMotion", "isReduceMotionEnabled"),
        (mod) => {
          if (typeof mod.isReduceMotionEnabled === "function") {
            cleanup(
              patcher.instead(mod, "isReduceMotionEnabled", (args, orig) =>
                liveCfg.reduceMotion ? true : Reflect.apply(orig, mod, args)
              )
            );
          }
          if (typeof mod.useReducedMotion === "function") {
            cleanup(
              patcher.instead(mod, "useReducedMotion", (args, orig) =>
                liveCfg.reduceMotion ? true : Reflect.apply(orig, mod, args)
              )
            );
          }
        }
      );
      cleanup(unsubA11y);

      // 7. Bloque la telemetrie Discord (/science, /track)
      if (typeof globalThis.fetch === "function") {
        cleanup(
          patcher.instead(globalThis, "fetch", (args, orig) => {
            if (liveCfg.blockTelemetry) {
              const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
              if (/\/api\/v\d+\/(science|track)\b/i.test(url)) {
                return Promise.resolve(new Response(null, { status: 204 }));
              }
            }
            return Reflect.apply(orig, globalThis, args);
          })
        );
      }

      // 8. Bloque les evenements TYPING_START entrants (moins de re-renders dans le chat)
      const unsubDispatcher = finders.getModules(
        finders.filters.withProps("dispatch", "subscribe"),
        (dispatcher) => {
          if (typeof dispatcher.dispatch === "function") {
            cleanup(
              patcher.instead(dispatcher, "dispatch", (args, orig) => {
                if (liveCfg.blockIncomingTyping && args?.[0]?.type === "TYPING_START") {
                  return;
                }
                return Reflect.apply(orig, dispatcher, args);
              })
            );
          }
        }
      );
      cleanup(unsubDispatcher);

      // 9. Silent typing (optionnel)
      const unsubTyping = finders.getModules(
        finders.filters.withProps("startTyping", "stopTyping"),
        (mod) => {
          if (typeof mod.startTyping === "function") {
            cleanup(
              patcher.instead(mod, "startTyping", (args, orig) => {
                if (liveCfg.silentTyping) return;
                return Reflect.apply(orig, mod, args);
              })
            );
          }
        }
      );
      cleanup(unsubTyping);
    },

    Settings() {
      const React = valenced.react.React;
      const { ScrollView, View, Text, Switch, StyleSheet } = valenced.react.ReactNative;
      const h = React.createElement;

      const styles = StyleSheet.create({
        container: { flex: 1, padding: 16 },
        card: {
          backgroundColor: "rgba(255,255,255,0.05)",
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 6,
        },
        row: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(255,255,255,0.06)",
        },
        lastRow: { borderBottomWidth: 0 },
        textWrap: { flex: 1, paddingRight: 12 },
        title: { color: "#F2F3F5", fontSize: 15, fontWeight: "600" },
        desc: { color: "#B5BAC1", fontSize: 12, marginTop: 2 },
      });

      const ITEMS = [
        {
          key: "zeroAnim",
          title: "0 Animations Mode",
          desc: "Instant drawers, sheets, modals and screen transitions (0ms).",
        },
        {
          key: "reduceMotion",
          title: "Force Reduce Motion",
          desc: "Disables profile effects, confetti and heavy animated stickers.",
        },
        {
          key: "blockTelemetry",
          title: "Block Analytics & Telemetry",
          desc: "Drops /science and /track background requests to save CPU and data.",
        },
        {
          key: "blockIncomingTyping",
          title: "Ignore Incoming Typing Indicators",
          desc: "Stops chat re-renders when others type in busy channels.",
        },
        {
          key: "silentTyping",
          title: "Silent Typing",
          desc: "Prevents sending your typing indicator to Discord.",
        },
      ];

      function SettingsScreen() {
        const [state, setState] = React.useState(() => ({ ...liveCfg }));

        const toggle = (key) => {
          const next = { ...state, [key]: !state[key] };
          setState(next);
          saveCfg(next);
        };

        return h(
          ScrollView,
          { style: styles.container },
          h(
            View,
            { style: styles.card },
            ITEMS.map((item, idx) =>
              h(
                View,
                {
                  key: item.key,
                  style: [styles.row, idx === ITEMS.length - 1 && styles.lastRow],
                },
                h(
                  View,
                  { style: styles.textWrap },
                  h(Text, { style: styles.title }, item.title),
                  h(Text, { style: styles.desc }, item.desc)
                ),
                h(Switch, {
                  value: Boolean(state[item.key]),
                  onValueChange: () => toggle(item.key),
                })
              )
            )
          )
        );
      }

      return h(SettingsScreen, null);
    },
  });

  return exports;
})({});