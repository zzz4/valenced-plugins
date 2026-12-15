(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation } = RN;
      const patcher = valenced.patcher;
      const finders = valenced.modules.finders;

      // 1. Animations Animated.timing instantanees (0ms)
      if (Animated?.timing) {
        const unpatchTiming = patcher.before(Animated, "timing", (args) => {
          const config = args && args[1];
          if (config && typeof config === "object" && !config.__turboIgnore) {
            config.duration = 0;
            config.delay = 0;
          }
        });
        cleanup(unpatchTiming);
      }

      // 2. Remplace Animated.spring (tiroirs, modales) par un saut instantane
      if (Animated?.spring && Animated?.timing) {
        const unpatchSpring = patcher.instead(Animated, "spring", (args) => {
          const [value, config] = args;
          return Animated.timing(value, {
            ...(config || {}),
            duration: 0,
            delay: 0,
            useNativeDriver: config?.useNativeDriver ?? true,
          });
        });
        cleanup(unpatchSpring);
      }

      // 3. Desactive LayoutAnimation
      if (LayoutAnimation?.configureNext) {
        const unpatchLayout = patcher.instead(LayoutAnimation, "configureNext", () => {});
        cleanup(unpatchLayout);
      }

      // 4. Accelere react-native-reanimated (withTiming / withSpring) si present
      const unsubReanimated = finders.getModules(
        finders.filters.withProps("withTiming", "withSpring"),
        (mod) => {
          if (typeof mod.withTiming === "function") {
            const u1 = patcher.before(mod, "withTiming", (args) => {
              if (args && args[1] && typeof args[1] === "object") {
                args[1].duration = 0;
              }
            });
            cleanup(u1);
          }
          if (typeof mod.withSpring === "function") {
            const u2 = patcher.instead(mod, "withSpring", (args) => {
              return mod.withTiming ? mod.withTiming(args[0], { duration: 0 }, args[2]) : args[0];
            });
            cleanup(u2);
          }
        }
      );
      cleanup(unsubReanimated);

      // 5. Force reduceMotion natif dans Discord
      const unsubA11y = finders.getModules(
        finders.filters.withProps("useReducedMotion", "isReduceMotionEnabled"),
        (mod) => {
          if (typeof mod.isReduceMotionEnabled === "function") {
            cleanup(patcher.instead(mod, "isReduceMotionEnabled", () => true));
          }
          if (typeof mod.useReducedMotion === "function") {
            cleanup(patcher.instead(mod, "useReducedMotion", () => true));
          }
        }
      );
      cleanup(unsubA11y);

      // 6. Bloque la telemetrie Discord (/science, /track) pour reduire la charge CPU/reseau
      if (typeof globalThis.fetch === "function") {
        const unpatchFetch = patcher.instead(globalThis, "fetch", (args, orig) => {
          const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
          if (/\/api\/v\d+\/(science|track)\b/i.test(url)) {
            return Promise.resolve(new Response(null, { status: 204 }));
          }
          return Reflect.apply(orig, globalThis, args);
        });
        cleanup(unpatchFetch);
      }

      // 7. Coupe l'envoi des indicateurs de frappe (moins de requetes + moins de re-renders)
      const unsubTyping = finders.getModules(
        finders.filters.withProps("startTyping", "stopTyping"),
        (mod) => {
          if (typeof mod.startTyping === "function") {
            cleanup(patcher.instead(mod, "startTyping", () => {}));
          }
        }
      );
      cleanup(unsubTyping);
    },
  });

  return exports;
})({});