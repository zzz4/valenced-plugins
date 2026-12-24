(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const BAR_NAME = "GuildsBarMessages";

exports.default = plugin({
  start({ cleanup, plugin: self }) {
    if (self.startedLate) self.requireReload();
    cleanup(() => { try { self.requireReload(); } catch (e) {} });

    const { React, ReactNative: RN, ReactJSXRuntime: R } = valenced.react;
    const S = valenced.discord.flux.Stores;
    const h = React.createElement;
    let alive = true;
    let unpatchBar = null;

    const read = () => S.GuildStore.getGuildCount?.() ?? Object.keys(S.GuildStore.getGuilds()).length;

    function Count() {
      const [n, setN] = React.useState(read);
      React.useEffect(() => {
        const update = () => setN(read());
        S.GuildStore.addChangeListener(update);
        update();
        return () => S.GuildStore.removeChangeListener(update);
      }, []);
      const color = S.ThemeStore?.theme === "light" ? "#4E5058" : "#B5BAC1";
      return h(RN.View, { style: { alignItems: "center", paddingVertical: 2 } },
        h(RN.Text, { style: { color, fontSize: 11, fontWeight: "700" }, numberOfLines: 1 },
          n + (n === 1 ? " Server" : " Servers")));
    }

    // Patch the bar's inner render, so other plugins' wrappers around it stay intact.
    const patchBar = (memo) => {
      if (unpatchBar || typeof memo?.type !== "function") return;
      unpatchBar = valenced.patcher.instead(memo, "type", function (args, render) {
        const out = render.apply(this, args);
        return alive ? h(React.Fragment, null, out, h(Count)) : out;
      });
      // Other plugins recognize the bar by this name.
      Object.defineProperty(memo.type, "name", { value: BAR_NAME, configurable: true });
    };

    const hook = (args, original) => {
      // args[1].Original: another plugin already wrapped the bar.
      const bar = [args[0], args[1]?.Original].find((t) => t?.type?.name === BAR_NAME);
      if (!alive || !bar) return original.apply(R, args);
      patchBar(bar);
      // A new key makes React remount an already mounted bar, so the patch applies.
      return original.apply(R, [args[0], args[1], (args[2] ?? "") + "~count"]);
    };
    const unpatch = ["jsx", "jsxs"].map((k) => valenced.patcher.instead(R, k, hook));

    cleanup(() => {
      alive = false;
      unpatch.forEach((u) => u());
      unpatchBar?.();
      unpatchBar = null;
    });
  },
});

return exports;
})({});