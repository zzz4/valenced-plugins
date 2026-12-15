(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation, AccessibilityInfo } = RN;
      const patcher = valenced.patcher;
      const Stores = valenced.discord?.flux?.Stores;
      const Design = valenced.discord?.design?.Design;

      // 0. Force le drapeau natif C++/JS de Reanimated (_REANIMATED_IS_REDUCED_MOTION)
      const prevReanimatedReduced = globalThis._REANIMATED_IS_REDUCED_MOTION;
      try {
        Object.defineProperty(globalThis, "_REANIMATED_IS_REDUCED_MOTION", {
          configurable: true,
          get: () => true,
          set: () => {},
        });
        cleanup(() => {
          try {
            delete globalThis._REANIMATED_IS_REDUCED_MOTION;
            globalThis._REANIMATED_IS_REDUCED_MOTION = prevReanimatedReduced;
          } catch (_) {}
        });
      } catch (_) {
        globalThis._REANIMATED_IS_REDUCED_MOTION = true;
      }

      // 1. Patch direct des getters de AccessibilityStore (coupe effets de profil, cadres, bannieres, stickers, crossfades)
      const a11y = Stores?.AccessibilityStore;
      if (a11y) {
        const proto = Object.getPrototypeOf(a11y);
        const trueGetters = [
          "useReducedMotion",
          "prefersReducedMotion",
          "rawPrefersReducedMotion",
          "systemPrefersReducedMotion",
          "systemPrefersCrossfades",
        ];
        const falseGetters = [
          "animateYouBarNameplate",
          "animateYouBarAvatarDeco",
        ];

        for (const key of trueGetters) {
          const desc = Object.getOwnPropertyDescriptor(proto, key);
          if (desc) {
            Object.defineProperty(a11y, key, {
              configurable: true,
              get: () => true,
            });
            cleanup(() => {
              try {
                delete a11y[key];
              } catch (_) {}
            });
          }
        }

        for (const key of falseGetters) {
          const desc = Object.getOwnPropertyDescriptor(proto, key);
          if (desc) {
            Object.defineProperty(a11y, key, {
              configurable: true,
              get: () => false,
            });
            cleanup(() => {
              try {
                delete a11y[key];
              } catch (_) {}
            });
          }
        }

        try {
          a11y.emitChange?.();
        } catch (_) {}
      }

      // 2. AccessibilityInfo RN -> true
      if (AccessibilityInfo) {
        if (typeof AccessibilityInfo.isReduceMotionEnabled === "function") {
          cleanup(patcher.instead(AccessibilityInfo, "isReduceMotionEnabled", () => Promise.resolve(true)));
        }
        if (typeof AccessibilityInfo.prefersCrossFadeTransitions === "function") {
          cleanup(patcher.instead(AccessibilityInfo, "prefersCrossFadeTransitions", () => Promise.resolve(true)));
        }
      }

      // 3. Animated.timing & Animated.spring -> 0ms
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

      // 5. Props des feuilles Discord + delai d'appui long reduit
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

      // 6. Bloque la telemetrie Discord (/science, /track)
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

      // 7. Bloque les TYPING_START entrants directement sur _dispatcher (evite les re-renders du chat)
      const dispatcher = a11y?._dispatcher || Stores?.UserStore?._dispatcher;
      if (dispatcher && typeof dispatcher.dispatch === "function") {
        cleanup(
          patcher.instead(dispatcher, "dispatch", (args, orig) => {
            if (args?.[0]?.type === "TYPING_START") return;
            return Reflect.apply(orig, dispatcher, args);
          })
        );
      }
    },
  });

  return exports;
})({});