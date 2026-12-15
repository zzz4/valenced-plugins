(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const RN = valenced.react.ReactNative;
      const { Animated, LayoutAnimation } = RN;
      const patcher = valenced.patcher;
      const finders = valenced.modules.finders;

      // 1. Animated.timing -> 0ms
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

      // 2. Animated.spring -> saut instantane 0ms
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

      // 3. LayoutAnimation -> desactive
      if (LayoutAnimation?.configureNext) {
        cleanup(patcher.instead(LayoutAnimation, "configureNext", () => {}));
      }

      // 4. Force reduceMotion natif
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

      // 5. Bloque la telemetrie Discord (/science, /track)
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

      // 6. Bloque les TYPING_START entrants (moins de re-renders du chat)
      const unsubDispatcher = finders.getModules(
        finders.filters.withProps("dispatch", "subscribe"),
        (dispatcher) => {
          if (typeof dispatcher.dispatch === "function") {
            cleanup(
              patcher.instead(dispatcher, "dispatch", (args, orig) => {
                if (args?.[0]?.type === "TYPING_START") return;
                return Reflect.apply(orig, dispatcher, args);
              })
            );
          }
        }
      );
      cleanup(unsubDispatcher);
    },
  });

  return exports;
})({});