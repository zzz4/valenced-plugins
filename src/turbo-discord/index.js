(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation, AccessibilityInfo } = RN;
      const patcher = valenced.patcher;
      const { lookupModules, filters } = valenced.modules.finders;
      const Design = valenced.discord?.design?.Design;

      const eachModule = (filter, cb) => {
        try {
          for (const entry of lookupModules(filter)) {
            const mod = Array.isArray(entry) ? entry[1] : entry;
            if (mod && typeof mod === "object") cb(mod);
          }
        } catch (_) {}
      };

      // 1. Force AccessibilityInfo.isReduceMotionEnabled et prefersCrossFadeTransitions au niveau React Native
      if (AccessibilityInfo) {
        if (typeof AccessibilityInfo.isReduceMotionEnabled === "function") {
          cleanup(
            patcher.instead(AccessibilityInfo, "isReduceMotionEnabled", () => Promise.resolve(true))
          );
        }
        if (typeof AccessibilityInfo.prefersCrossFadeTransitions === "function") {
          cleanup(
            patcher.instead(AccessibilityInfo, "prefersCrossFadeTransitions", () => Promise.resolve(true))
          );
        }
      }

      // 2. Animated.timing -> 0ms
      if (Animated?.timing) {
        cleanup(
          patcher.instead(Animated, "timing", (args, orig) => {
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

      // 3. Animated.spring -> saut instantane 0ms
      if (Animated?.spring && Animated?.timing) {
        cleanup(
          patcher.instead(Animated, "spring", (args, orig) => {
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

      // 4. LayoutAnimation -> desactive
      if (LayoutAnimation?.configureNext) {
        cleanup(patcher.instead(LayoutAnimation, "configureNext", () => {}));
      }

      // 5. Coupe les animations des feuilles Discord (Profils, ActionSheet, BottomSheet, Modal)
      if (Design) {
        const sheetComponents = [
          "BottomSheet",
          "ActionSheet",
          "SimpleActionSheet",
          "PromoSheet",
          "Modal",
          "StepModal",
          "AlertModal",
          "MenuPopout",
          "AnimatedEnterExitItem",
        ];

        for (const compName of sheetComponents) {
          if (typeof Design[compName] === "function") {
            cleanup(
              patcher.before(Design, compName, (args) => {
                const props = args && args[0];
                if (props && typeof props === "object") {
                  args[0] = {
                    ...props,
                    animateOnMount: false,
                    animationDuration: 0,
                    animationType: "none",
                    enableSpring: false,
                    duration: 0,
                  };
                }
              })
            );
          }
        }

        if (typeof Design.CONTEXT_MENU_LONG_PRESS_DURATION_MS === "number") {
          const origDelay = Design.CONTEXT_MENU_LONG_PRESS_DURATION_MS;
          try {
            Design.CONTEXT_MENU_LONG_PRESS_DURATION_MS = 180;
            cleanup(() => {
              try {
                Design.CONTEXT_MENU_LONG_PRESS_DURATION_MS = origDelay;
              } catch (_) {}
            });
          } catch (_) {}
        }
      }

      // 6. Force reduceMotion sur les stores/hooks internes Discord
      eachModule(
        filters.withProps("useReducedMotion", "isReduceMotionEnabled"),
        (mod) => {
          if (typeof mod.isReduceMotionEnabled === "function") {
            cleanup(patcher.instead(mod, "isReduceMotionEnabled", () => true));
          }
          if (typeof mod.useReducedMotion === "function") {
            cleanup(patcher.instead(mod, "useReducedMotion", () => true));
          }
        }
      );

      // 7. Bloque la telemetrie Discord (/science, /track)
      if (typeof globalThis.fetch === "function") {
        cleanup(
          patcher.instead(globalThis, "fetch", (args, orig) => {
            const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
            if (/\/api\/v\d+\/(science|track)\b/i.test(url)) {
              return Promise.resolve(new Response(null, { status: 204 }));
            }
            return Reflect.apply(orig, globalThis, args);
          })
        );
      }

      // 8. Bloque les TYPING_START entrants (evite les re-renders du chat)
      eachModule(filters.withProps("dispatch", "subscribe"), (dispatcher) => {
        if (typeof dispatcher.dispatch === "function") {
          cleanup(
            patcher.instead(dispatcher, "dispatch", (args, orig) => {
              if (args?.[0]?.type === "TYPING_START") return;
              return Reflect.apply(orig, dispatcher, args);
            })
          );
        }
      });

      // 9. Coupe l'envoi de startTyping
      eachModule(filters.withProps("startTyping", "stopTyping"), (mod) => {
        if (typeof mod.startTyping === "function") {
          cleanup(patcher.instead(mod, "startTyping", () => {}));
        }
      });
    },
  });

  return exports;
})({});