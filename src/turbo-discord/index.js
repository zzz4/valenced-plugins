(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation } = RN;
      const patcher = valenced.patcher;
      const finders = valenced.modules.finders;

      // 1. Animations Animated.timing instantanees (0ms) sans toucher aux objets geles
      if (Animated?.timing) {
        const unpatchTiming = patcher.instead(Animated, "timing", (args, orig) => {
          const [value, config] = args;
          if (config && typeof config === "object" && !config.__turboIgnore) {
            return Reflect.apply(orig, Animated, [
              value,
              {
                ...config,
                duration: 0,
                delay: 0,
              },
            ]);
          }
          return Reflect.apply(orig, Animated, args);
        });
        cleanup(unpatchTiming);
      }

      // 2. Remplace Animated.spring (tiroirs, modales) par un timing instantane de 0ms
      if (Animated?.spring && Animated?.timing) {
        const unpatchSpring = patcher.instead(Animated, "spring", (args, orig) => {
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
        });
        cleanup(unpatchSpring);
      }

      // 3. Desactive LayoutAnimation
      if (LayoutAnimation?.configureNext) {
        const unpatchLayout = patcher.instead(LayoutAnimation, "configureNext", () => {});
        cleanup(unpatchLayout);
      }

      // 4. Force reduceMotion natif dans Discord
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

      // 5. Bloque la telemetrie Discord (/science, /track) pour reduire la charge CPU/reseau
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

      // 6. Coupe l'envoi des indicateurs de frappe (moins de requetes + moins de re-renders)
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