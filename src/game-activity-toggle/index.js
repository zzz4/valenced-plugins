(function (exports) {
let un = [];
let alive = false;

function startPlugin() {
  const v = valenced, f = v.modules.finders, React = v.react.React, RN = v.react.ReactNative, R = v.react.ReactJSXRuntime;
  const Stores = v.discord.flux.Stores, h = React.createElement;
  const safe = (fn, d) => { try { return fn(); } catch (e) { return d; } };
  const toast = (text, variant) => safe(() => v.discord.actions.ToastActionCreators.open("gat", { text, variant: variant || "default", duration: 1800 }));
  const nameOf = (t) => t && (t.displayName || t.name || t.type?.displayName || t.type?.name || t.render?.displayName || t.render?.name);

  const CFG = { target: "YouBarNotificationsButton", side: "left", size: 32, margin: 4, marginTop: 0, last: null };
  const showing = () => Stores.UserSettingsProtoStore?.settings?.status?.showCurrentGame?.value !== false;

  let M = null;
  const getMod = () => {
    if (!M) {
      f.getModules(f.filters.withProps("PreloadedUserSettingsActionCreators"), (m) => {
        if (!M && m?.PreloadedUserSettingsActionCreators) M = m;
      });
    }
    return M;
  };

  let SVG = null;
  const getSvg = () => {
    if (SVG?.Svg) return SVG;
    safe(() => f.getModules(f.filters.withProps("Svg", "Path", "Mask", "Rect"), (m) => {
      if (SVG?.Svg) return;
      const cand = m?.Svg ? m : m?.default;
      if (cand?.Svg && cand?.Path) SVG = cand;
    }));
    if (!SVG?.Svg) {
      safe(() => f.getModules(f.filters.withProps("Svg", "Path"), (m) => {
        if (SVG?.Svg) return;
        const cand = m?.Svg ? m : m?.default;
        if (cand?.Svg && cand?.Path) SVG = cand;
      }));
    }
    return SVG;
  };

  const upd = (next) => (s) => { if (s.showCurrentGame) s.showCurrentGame.value = next; else s.showCurrentGame = { value: next }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let goodPath = null;

  const setShowing = async (next) => {
    const mod = getMod();
    if (!mod) throw new Error("module not found");
    const delay = mod.UserSettingsDelay?.INFREQUENT_USER_ACTION ?? 0;
    const paths = [
      ["Preloaded.updateAsync", () => mod.PreloadedUserSettingsActionCreators.updateAsync("status", upd(next), delay)],
      ["Preloaded.updateAsync(0)", () => mod.PreloadedUserSettingsActionCreators.updateAsync("status", upd(next), 0)],
      ["Proto.updateAsync", () => mod.UserSettingsProtoActionCreators.updateAsync("status", upd(next), 0)],
      ["ByType.status.updateAsync", () => mod.UserSettingsActionCreatorsByType.status.updateAsync("status", upd(next), 0)],
    ];
    const ordered = goodPath ? paths.filter((p) => p[0] === goodPath).concat(paths) : paths;
    for (const [label, run] of ordered) {
      try { await run(); } catch (e) { CFG.last = label + " -> " + String(e).slice(0, 120); continue; }
      await wait(500);
      if (showing() === next) { goodPath = label; CFG.last = "OK " + label; return; }
      CFG.last = label + " -> no effect";
    }
    throw new Error("no working path found");
  };

  const toggle = async () => {
    const next = !showing();
    try { await setShowing(next); }
    catch (e) { toast("Game Activity: error", "error"); }
  };

  const color = (names, fb) => safe(() => {
    const T = v.discord.common.tokens.Tokens.default, th = Stores.ThemeStore.theme;
    for (const n of names) if (T.colors[n]) return T.internal.resolveSemanticColor(th, T.colors[n]);
    return fb;
  }, fb);

  const GAME = "M3.06 20.4q-1.53 0-2.37-1.065T.06 16.74l1.26-9q.27-1.8 1.605-2.97T6.06 3.6h11.88q1.8 0 3.135 1.17t1.605 2.97l1.26 9q.21 1.53-.63 2.595T20.94 20.4q-.63 0-1.17-.225T18.78 19.5l-2.7-2.7H7.92l-2.7 2.7q-.45.45-.99.675t-1.17.225Zm14.94-7.2q.51 0 .855-.345T19.2 12q0-.51-.345-.855T18 10.8q-.51 0-.855.345T16.8 12q0 .51.345.855T18 13.2Zm-2.4-3.6q.51 0 .855-.345T16.8 8.4q0-.51-.345-.855T15.6 7.2q-.51 0-.855.345T14.4 8.4q0 .51.345.855T15.6 9.6ZM6.9 13.2h1.8v-2.1h2.1v-1.8h-2.1v-2.1h-1.8v2.1h-2.1v1.8h2.1v2.1Z";
  const RED_LINE = "M22.7 2.7a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4Z";
  const MASK_BLACK = "M23.27 4.73 19.27 .73 -.27 20.27 3.73 24.27Z";

  function Icon({ on, tint, red }) {
    const svgMod = getSvg();
    if (!svgMod?.Svg) return h(RN.Text, { style: { color: on ? tint : red, fontSize: 18 } }, "\uD83C\uDFAE");
    const { Svg, Path, Mask, Rect } = svgMod;
    return h(Svg, { width: 20, height: 20, viewBox: "0 0 24 24" },
      h(Path, { d: GAME, fill: on ? tint : red, mask: !on && Mask ? "url(#gameActivityMask)" : undefined }),
      on ? null : [
        h(Path, { key: "l", d: RED_LINE, fill: red }),
        Mask ? h(Mask, { key: "m", id: "gameActivityMask" },
          h(Rect, { fill: "white", x: 0, y: 0, width: 24, height: 24 }),
          h(Path, { fill: "black", d: MASK_BLACK })) : null,
      ]);
  }

  class Safe extends React.Component {
    constructor(p) { super(p); this.state = { bad: false }; }
    static getDerivedStateFromError() { return { bad: true }; }
    render() { return this.state.bad ? null : this.props.children; }
  }

  function Btn() {
    const [, rerender] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => {
      const s = Stores.UserSettingsProtoStore;
      s.addChangeListener(rerender);
      let tries = 0;
      const timer = getSvg()?.Svg ? null : setInterval(() => {
        tries++;
        if (getSvg()?.Svg || tries >= 20) {
          clearInterval(timer);
          if (SVG?.Svg) rerender();
        }
      }, 300);
      return () => {
        s.removeChangeListener(rerender);
        if (timer) clearInterval(timer);
      };
    }, []);
    const on = showing(), S = CFG.size;
    const tint = color(["INTERACTIVE_ICON_ACTIVE", "INTERACTIVE_NORMAL"], "#fff");
    const red = color(["STATUS_DANGER", "TEXT_DANGER"], "#f23f43");
    return h(RN.Pressable, {
      onPress: toggle, hitSlop: 8, accessibilityRole: "switch",
      accessibilityLabel: on ? "Disable Game Activity" : "Enable Game Activity",
      accessibilityState: { checked: !on },
      style: ({ pressed }) => ({
        minWidth: 0, width: S, height: S, borderRadius: S / 2, alignItems: "center", justifyContent: "center",
        marginHorizontal: CFG.margin, marginTop: CFG.marginTop,
        backgroundColor: "transparent",
        borderWidth: 0,
        opacity: pressed ? 0.6 : 1,
      }),
    }, h(Icon, { on, tint, red }));
  }

  alive = true;
  const hook = (args, orig) => {
    const el = Reflect.apply(orig, R, args);
    if (!alive || nameOf(args[0]) !== CFG.target) return el;
    const btn = orig.call(R, Safe, { children: orig.call(R, Btn, {}, "gat") }, "gat-safe");
    return orig.call(R, React.Fragment, { children: CFG.side === "left" ? [btn, el] : [el, btn] }, args[2]);
  };
  un = [v.patcher.instead(R, "jsx", hook), v.patcher.instead(R, "jsxs", hook)];
}

function onUnload() {
  alive = false;
  un.forEach((u) => { try { u(); } catch (e) {} });
  un = [];
}

Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

exports.default = plugin({
  start({ cleanup }) {
    startPlugin();
    cleanup(onUnload);
  },
});

return exports;
})({});