(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs } = jsxRuntime;

  const DEFAULT_SETTINGS = {
    zeroAnim: true,
    reduceMotion: true,
    blockTelemetry: true,
    blockIncomingTyping: true,
    silentTyping: false,
  };

  function getSettings(storage) {
    try {
      const saved = storage?.get?.("settings");
      if (saved && typeof saved === "object") {
        return { ...DEFAULT_SETTINGS, ...saved };
      }
    } catch (_) {}
    return { ...DEFAULT_SETTINGS };
  }

  function saveSettings(storage, next) {
    try {
      storage?.set?.("settings", next);
    } catch (_) {}
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation, Modal } = RN;
      const patcher = valenced.patcher;
      const finders = valenced.modules.finders;
      const storage = self?.storage || valenced.storage?.createStorage?.("zeno.turbo-discord");

      let cfg = getSettings(storage);

      // 1. Animated.timing -> 0ms
      if (Animated?.timing) {
        cleanup(
          patcher.instead(Animated, "timing", (args, orig) => {
            if (!cfg.zeroAnim) return Reflect.apply(orig, Animated, args);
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
            if (!cfg.zeroAnim) return Reflect.apply(orig, Animated, args);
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
            if (!cfg.zeroAnim) return Reflect.apply(orig, LayoutAnimation, args);
          })
        );
      }

      // 4. React Native Modal (feuilles / popups natifs) -> animationType = "none"
      if (Modal?.prototype?.render) {
        cleanup(
          patcher.before(Modal.prototype, "render", function () {
            if (cfg.zeroAnim && this.props && this.props.animationType !== "none") {
              try {
                this.props = { ...this.props, animationType: "none" };
              } catch (_) {}
            }
          })
        );
      }

      // 5. BottomSheet / ActionSheet / Profils / Menus de messages Discord (duration = 0, snap instantane)
      const unsubSheets = finders.getModules(
        finders.filters.withProps("present", "dismiss"),
        (mod) => {
          if (typeof mod.present === "function") {
            cleanup(
              patcher.before(mod, "present", (args) => {
                if (!cfg.zeroAnim) return;
                if (args && args[1] && typeof args[1] === "object") {
                  args[1] = { ...args[1], animate: false, duration: 0 };
                }
              })
            );
          }
          if (typeof mod.dismiss === "function") {
            cleanup(
              patcher.before(mod, "dismiss", (args) => {
                if (!cfg.zeroAnim) return;
                if (args && args[0] && typeof args[0] === "object") {
                  args[0] = { ...args[0], animate: false, duration: 0 };
                }
              })
            );
          }
        }
      );
      cleanup(unsubSheets);

      // 6. Transitions d'ecrans React Navigation (stack / drawer / bottom-sheet)
      const unsubNav = finders.getModules(
        finders.filters.withProps("StackActions", "CommonActions"),
        (mod) => {
          if (mod.StackActions?.push) {
            cleanup(
              patcher.before(mod.StackActions, "push", (args) => {
                if (cfg.zeroAnim && args && args[1] && typeof args[1] === "object") {
                  args[1] = { ...args[1], animation: "none", animationEnabled: false };
                }
              })
            );
          }
        }
      );
      cleanup(unsubNav);

      // 7. React.createElement intercept pour couper animationType / animationDuration sur les sheets Discord
      if (React?.createElement) {
        cleanup(
          patcher.before(React, "createElement", (args) => {
            if (!cfg.zeroAnim || !args || !args[1] || typeof args[1] !== "object") return;
            const props = args[1];
            if (props.animationType && props.animationType !== "none") {
              props.animationType = "none";
            }
            if (typeof props.animationDuration === "number" && props.animationDuration > 0) {
              props.animationDuration = 0;
            }
            if (props.enableContentPanningGesture !== undefined && props.animateOnMount === true) {
              props.animateOnMount = false;
            }
          })
        );
      }

      // 8. Force reduceMotion natif
      const unsubA11y = finders.getModules(
        finders.filters.withProps("useReducedMotion", "isReduceMotionEnabled"),
        (mod) => {
          if (typeof mod.isReduceMotionEnabled === "function") {
            cleanup(
              patcher.instead(mod, "isReduceMotionEnabled", (args, orig) =>
                cfg.reduceMotion ? true : Reflect.apply(orig, mod, args)
              )
            );
          }
          if (typeof mod.useReducedMotion === "function") {
            cleanup(
              patcher.instead(mod, "useReducedMotion", (args, orig) =>
                cfg.reduceMotion ? true : Reflect.apply(orig, mod, args)
              )
            );
          }
        }
      );
      cleanup(unsubA11y);

      // 9. Bloque la telemetrie Discord (/science, /track)
      if (typeof globalThis.fetch === "function") {
        cleanup(
          patcher.instead(globalThis, "fetch", (args, orig) => {
            if (cfg.blockTelemetry) {
              const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
              if (/\/api\/v\d+\/(science|track)\b/i.test(url)) {
                return Promise.resolve(new Response(null, { status: 204 }));
              }
            }
            return Reflect.apply(orig, globalThis, args);
          })
        );
      }

      // 10. Bloque les evenements TYPING_START entrants dans le Dispatcher (evite les re-renders du chat)
      const unsubDispatcher = finders.getModules(
        finders.filters.withProps("dispatch", "subscribe"),
        (dispatcher) => {
          if (typeof dispatcher.dispatch === "function") {
            cleanup(
              patcher.instead(dispatcher, "dispatch", (args, orig) => {
                if (cfg.blockIncomingTyping && args?.[0]?.type === "TYPING_START") {
                  return;
                }
                return Reflect.apply(orig, dispatcher, args);
              })
            );
          }
        }
      );
      cleanup(unsubDispatcher);

      // 11. Silent typing (optionnel)
      const unsubTyping = finders.getModules(
        finders.filters.withProps("startTyping", "stopTyping"),
        (mod) => {
          if (typeof mod.startTyping === "function") {
            cleanup(
              patcher.instead(mod, "startTyping", (args, orig) => {
                if (cfg.silentTyping) return;
                return Reflect.apply(orig, mod, args);
              })
            );
          }
        }
      );
      cleanup(unsubTyping);

      // Expose la mise a jour live pour la page de parametres
      self.__updateTurboCfg = (next) => {
        cfg = next;
        saveSettings(storage, next);
      };
      self.__getTurboCfg = () => cfg;
    },

    settings({ plugin: self }) {
      const React = valenced.react.React;
      const { ScrollView, View, Text, Switch, StyleSheet } = valenced.react.ReactNative;
      const storage = self?.storage || valenced.storage?.createStorage?.("zeno.turbo-discord");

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
          title: "Full 0 Animations",
          desc: "Instant profiles, message menus, sheets, drawers and screen transitions (0ms).",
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

      function SettingsPage() {
        const [state, setState] = React.useState(() =>
          self.__getTurboCfg ? self.__getTurboCfg() : getSettings(storage)
        );

        const toggle = (key) => {
          const next = { ...state, [key]: !state[key] };
          setState(next);
          if (self.__updateTurboCfg) {
            self.__updateTurboCfg(next);
          } else {
            saveSettings(storage, next);
          }
        };

        return jsx(ScrollView, {
          style: styles.container,
          children: jsx(View, {
            style: styles.card,
            children: ITEMS.map((item, idx) =>
              jsxs(
                View,
                {
                  style: [styles.row, idx === ITEMS.length - 1 && styles.lastRow],
                  children: [
                    jsxs(View, {
                      style: styles.textWrap,
                      children: [
                        jsx(Text, { style: styles.title, children: item.title }),
                        jsx(Text, { style: styles.desc, children: item.desc }),
                      ],
                    }),
                    jsx(Switch, {
                      value: Boolean(state[item.key]),
                      onValueChange: () => toggle(item.key),
                    }),
                  ],
                },
                item.key
              )
            ),
          }),
        });
      }

      return jsx(SettingsPage, {});
    },
  });

  return exports;
})({}, valenced.react.ReactJSXRuntime);