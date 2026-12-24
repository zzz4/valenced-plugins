(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

// Discord may load the latest messages first, so scrolls stay instant for a moment after the press.
const WINDOW = 1500;

exports.default = plugin({
  start({ cleanup }) {
    const { getModules, filters } = valenced.modules.finders;
    const { before } = valenced.patcher;
    const patched = new Set();
    let until = 0;
    const arm = () => { until = Date.now() + WINDOW; };

    cleanup(
      () => { until = 0; },
      getModules(filters.withName("JumpToPresentButton"), (button) => {
        if (typeof button?.default !== "function") return;
        cleanup(before(button, "default", (args) => {
          const [props, ...rest] = args;
          const jump = props?.onJumpToPresent;
          if (typeof jump !== "function") return args;
          return [{ ...props, onJumpToPresent(...a) { arm(); return jump.apply(this, a); } }, ...rest];
        }));
      }, { returnNamespace: true }),
      getModules(filters.withProps("jumpToPresent", "jumpToMessage"), (actions) => {
        cleanup(before(actions, "jumpToPresent", (args) => { arm(); return args; }));
      }, { max: 1 }),
      // The native chat list: scrollToBottom(list, animated), scrollTo(list, row, animated, ...)
      getModules(filters.withProps("Commands"), ({ Commands }) => {
        if (!Commands?.scrollToBottom || !Commands.updateRows || patched.has(Commands)) return;
        patched.add(Commands);
        for (const [key, animated] of [["scrollToBottom", 1], ["scrollTo", 2]]) {
          if (typeof Commands[key] !== "function") continue;
          cleanup(before(Commands, key, (args) => {
            if (Date.now() >= until || args[animated] === false) return args;
            const next = [...args];
            next[animated] = false;
            return next;
          }));
        }
      }),
    );
  },
});

return exports;
})({});
