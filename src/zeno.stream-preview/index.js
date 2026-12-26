(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const native = (name, ...args) => valenced.modules.native.callNativeMethod(`zeno.stream-preview.${name}`, args);

exports.default = plugin({
  start({ cleanup }) {
    const React = valenced.react.React, RN = valenced.react.ReactNative, h = React.createElement;
    const runtime = valenced.react.ReactJSXRuntime;
    let alive = true;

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

    /** The tile with the preview in place of its texts. Its button stays; the small tile has none. */
    const withPreview = (tree) => {
      if (!React.isValidElement(tree)) return tree;
      const button = findButton(tree);
      const children = [h(Preview, { key: "zeno-preview" })];
      if (button) children.push(h(RN.View, { key: "zeno-button", style: { position: "absolute", bottom: 24, left: 0, right: 0, alignItems: "center" } }, button));
      return React.cloneElement(tree, undefined, ...children);
    };

    function Tile({ Original, props }) {
      // Discord's own tile stays until there is an image to show.
      const [ready, setReady] = React.useState(false);
      React.useEffect(() => {
        if (ready) return;
        let mounted = true;
        const ask = () => native("ready").then((yes) => { if (mounted && yes) setReady(true); }, () => {});
        ask();
        const timer = setInterval(ask, 1000);
        return () => { mounted = false; clearInterval(timer); };
      }, [ready]);
      const tree = Original(props);
      if (!alive || !ready) return tree;
      return withPreview(tree);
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
