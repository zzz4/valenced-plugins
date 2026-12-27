(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const native = (name, ...args) => valenced.modules.native.callNativeMethod(`zeno.stream-preview.${name}`, args);

exports.default = plugin({
  jsonStorage: { load: true, default: { hidden: false } },
  start({ cleanup, jsonStorage }) {
    const React = valenced.react.React, RN = valenced.react.ReactNative, h = React.createElement;
    const runtime = valenced.react.ReactJSXRuntime;
    let alive = true;

    const isHidden = () => Boolean(jsonStorage.cache?.hidden);
    // Hidden, the stream isn't even read.
    const watch = () => { native("watch", !isHidden()).catch(() => {}); };
    cleanup(jsonStorage.subscribe(watch));
    jsonStorage.get().then(watch).catch(() => {});

    /** The view the native part draws the stream on. */
    function Preview() {
      const ref = React.useRef(null);
      const attach = () => {
        const view = ref.current;
        const tag = view?.__nativeTag ?? view?._nativeTag ?? RN.findNodeHandle?.(view);
        if (typeof tag === "number") native("attach", tag).catch(() => {});
      };
      return h(RN.View, { ref, collapsable: false, pointerEvents: "none", onLayout: attach, style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" } });
    }

    const childrenOf = (node) => node?.props?.children === undefined ? [] : [].concat(node.props.children).filter((child) => child && typeof child === "object");
    const isButton = (node) => typeof node?.props?.onPress === "function" && !childrenOf(node).some(isButton);
    const findButton = (node) => {
      if (isButton(node)) return node;
      for (const child of childrenOf(node)) { const found = findButton(child); if (found) return found; }
      return null;
    };

    const gestures = (() => {
      const { lookupModules, filters } = valenced.modules.finders;
      for (const [m] of lookupModules(filters.withProps("Gesture", "GestureDetector"))) if (m?.Gesture?.Tap && m.GestureDetector) return m;
      return null;
    })();

    /** Hides or shows the preview. Next to Discord's cross, or under its header in full screen. */
    function Eye({ hidden, big }) {
      const [wide, setWide] = React.useState(false);
      const toggle = () => { jsonStorage.set({ hidden: !isHidden() }); };
      // The tile itself opens full screen when tapped: only a gesture inside it goes first.
      const tap = React.useMemo(() => gestures?.Gesture.Tap().runOnJS(true).onEnd((_, ok) => { if (ok !== false) toggle(); }), []);
      const icon = valenced.assets.getAssetIdByName(hidden ? "EyeSlashIcon" : "EyeIcon", "png") ?? valenced.assets.getAssetIdByName("ic_eye", "png");
      const props = {
        collapsable: false,
        accessible: true,
        accessibilityRole: "button",
        accessibilityLabel: hidden ? "Show preview" : "Hide preview",
        style: { position: "absolute", top: big ? 96 : 2, left: big ? 4 : 42, width: 48, height: 48, alignItems: "center", justifyContent: "center" },
      };
      const image = h(RN.Image, { source: icon, style: { width: 24, height: 24, tintColor: "#fff", opacity: hidden ? 0.6 : 1 } });
      return h(RN.View, { pointerEvents: "box-none", onLayout: (e) => setWide(e.nativeEvent.layout.width > 240), style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } },
        // Not on the thumbnails
        !wide ? null : tap ? h(gestures.GestureDetector, { gesture: tap }, h(RN.View, { ...props, onAccessibilityTap: toggle }, image)) : h(RN.Pressable, { ...props, onPress: toggle }, image));
    }

    /** The tile with the preview in place of its texts. In full screen, its button stays, above the call's bar. */
    const withPreview = (tree, hidden) => {
      if (!React.isValidElement(tree)) return tree;
      const button = findButton(tree);
      const eye = h(Eye, { key: "zeno-eye", hidden, big: Boolean(button) });
      if (hidden) return React.cloneElement(tree, undefined, ...[].concat(tree.props.children), eye);
      return React.cloneElement(tree, undefined, h(Preview, { key: "zeno-preview" }),
        button && h(RN.View, { key: "zeno-button", pointerEvents: "box-none", style: { position: "absolute", bottom: 128, left: 0, right: 0, alignItems: "center" } }, button), eye);
    };

    function Tile({ Original, props }) {
      // Discord's own tile stays until there is an image to show.
      const [ready, setReady] = React.useState(false);
      const [hidden, setHidden] = React.useState(isHidden);
      React.useEffect(() => jsonStorage.subscribe(() => setHidden(isHidden())), []);
      React.useEffect(() => {
        if (hidden) return setReady(false);
        if (ready) return;
        let mounted = true;
        const ask = () => native("ready").then((yes) => { if (mounted && yes) setReady(true); }, () => {});
        ask();
        const timer = setInterval(ask, 1000);
        return () => { mounted = false; clearInterval(timer); };
      }, [ready, hidden]);
      const tree = Original(props);
      return alive && (hidden || ready) ? withPreview(tree, hidden) : tree;
    }

    // The tile isn't exported, so it's swapped where React creates it.
    const hook = (args, original) => {
      const type = args[0];
      const Original = typeof type === "function" ? type : type?.type;
      if (typeof Original !== "function" || Original.name !== "SelfStreamCard") return original.apply(runtime, args);
      return original.call(runtime, Tile, { Original, props: args[1] }, args[2]);
    };
    cleanup(valenced.patcher.instead(runtime, "jsx", hook), valenced.patcher.instead(runtime, "jsxs", hook), () => { alive = false; });
  },
});

return exports;
})({});
