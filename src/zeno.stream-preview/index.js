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
      return h(RN.View, { ref, collapsable: false, pointerEvents: "none", onLayout: attach, style: { ...fill, backgroundColor: "#000" } });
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

    const fill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };
    const eyeIcon = (off) => valenced.assets.getAssetIdByName(off ? "EyeSlashIcon" : "EyeIcon", "png") ?? valenced.assets.getAssetIdByName("ic_eye", "png");

    /** A button inside a tile. The tile has its own taps: only a gesture inside it goes first. */
    function Press({ label, style, onPress, children }) {
      const press = React.useRef(onPress);
      press.current = onPress;
      const tap = React.useMemo(() => gestures?.Gesture.Tap().runOnJS(true).onEnd((_, ok) => { if (ok !== false) press.current(); }), []);
      const props = { collapsable: false, accessible: true, accessibilityRole: "button", accessibilityLabel: label, style };
      return tap ? h(gestures.GestureDetector, { gesture: tap }, h(RN.View, { ...props, onAccessibilityTap: onPress }, children))
        : h(RN.Pressable, { ...props, onPress }, children);
    }

    /** What's in children, only on tiles that aren't thumbnails. */
    function WhenWide({ children }) {
      const [wide, setWide] = React.useState(false);
      return h(RN.View, { pointerEvents: "box-none", onLayout: (e) => setWide(e.nativeEvent.layout.width > 240), style: fill }, wide ? children : null);
    }

    /** Hides or shows the preview. Next to Discord's cross, or under its header in full screen. */
    function Eye({ hidden, big }) {
      return h(WhenWide, null, h(Press, {
        label: hidden ? "Show preview" : "Hide preview",
        onPress: () => { jsonStorage.set({ hidden: !isHidden() }); },
        style: { position: "absolute", top: big ? 96 : 2, left: big ? 4 : 42, width: 48, height: 48, alignItems: "center", justifyContent: "center" },
      }, h(RN.Image, { source: eyeIcon(hidden), style: { width: 24, height: 24, tintColor: "#fff", opacity: hidden ? 0.6 : 1 } })));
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

    // ---- Other people's streams ----
    // Before you join, Discord only gives a picture, which the streamer's app sends now and then.
    const REFRESH = 60000, SLOW_DOWN = 300000;
    let quietUntil = 0;
    let HTTP = null;
    const http = () => {
      const { lookupModule, filters } = valenced.modules.finders;
      return HTTP ??= lookupModule(filters.withProps("HTTP", "getAPIBaseURL"))[0].HTTP;
    };
    const streamKey = (stream) => !stream?.channelId || !stream.ownerId ? null
      : stream.guildId ? `guild:${stream.guildId}:${stream.channelId}:${stream.ownerId}` : `call:${stream.channelId}:${stream.ownerId}`;
    const fetchPicture = (key) => {
      if (Date.now() < quietUntil || RN.AppState.currentState === "background") return Promise.resolve(null);
      return Promise.resolve().then(() => http().get({ url: `/streams/${key}/preview`, query: { version: Date.now() }, rejectWithError: false }))
        .then((res) => {
          if (res?.status === 429) quietUntil = Date.now() + SLOW_DOWN;
          return typeof res?.body?.url === "string" ? res.body.url : null;
        })
        .catch((e) => { if (e?.status === 429) quietUntil = Date.now() + SLOW_DOWN; return null; });
    };

    /** The picture alone, as large as the phone allows: turned when it's wide and the phone is upright. */
    function Viewer({ url, onClose }) {
      const { width, height } = RN.useWindowDimensions();
      const [wide, setWide] = React.useState(true);
      const turned = wide && height > width;
      return h(RN.Modal, { visible: true, transparent: true, statusBarTranslucent: true, animationType: "fade", supportedOrientations: ["portrait", "landscape"], onRequestClose: onClose },
        h(RN.Pressable, { accessibilityLabel: "Close preview", onPress: onClose, style: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" } },
          h(RN.View, { style: { width: turned ? height : width, height: turned ? width : height, transform: [{ rotate: turned ? "90deg" : "0deg" }] } },
            h(RN.Image, { source: { uri: url }, resizeMode: "contain", style: { flex: 1 }, onLoad: (e) => { const s = e.nativeEvent?.source; if (s?.width && s?.height) setWide(s.width >= s.height); } }),
            h(RN.Text, { style: { position: "absolute", bottom: 16, alignSelf: "center", color: "#fff", fontSize: 12, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: "hidden" } }, "Latest snapshot, not live. Tap to close."))));
    }

    const isClass = (type) => Boolean(type.prototype?.isReactComponent);
    /** What a component draws, with more on top. */
    const withExtra = (tree, extra) => !extra || !React.isValidElement(tree) || typeof tree.props.children === "function" ? tree
      : React.cloneElement(tree, undefined, ...[].concat(tree.props.children), ...extra);
    const extended = new WeakMap();
    /** A class can't be called like a function: this one draws the same, then adds `zenoExtra`. */
    const extend = (Original) => {
      if (!extended.has(Original)) {
        const Extended = function (...args) { return Reflect.construct(Original, args, Extended); };
        Object.setPrototypeOf(Extended, Original);
        Extended.prototype = Object.create(Original.prototype, {
          constructor: { value: Extended },
          render: { value() { return withExtra(Original.prototype.render.call(this), this.props.zenoExtra); } },
        });
        extended.set(Original, Extended);
      }
      return extended.get(Original);
    };

    function Other({ Original, props }) {
      const key = streamKey(props.stream);
      const [fresh, setFresh] = React.useState(null);
      const [open, setOpen] = React.useState(false);
      const url = (fresh?.key === key && fresh.url) || props.url;
      const missing = !url;
      React.useEffect(() => {
        if (!key) return;
        let mounted = true;
        const load = () => { fetchPicture(key).then((next) => { if (mounted && next) setFresh({ key, url: next }); }); };
        // Discord asks for the first one itself
        const first = missing ? setTimeout(load, 5000) : null;
        const timer = setInterval(load, REFRESH);
        return () => { mounted = false; clearTimeout(first); clearInterval(timer); };
      }, [key]);
      const extra = alive && url ? [
        h(WhenWide, { key: "zeno-eye" }, h(Press, {
          label: "Open preview",
          onPress: () => setOpen(true),
          style: { position: "absolute", top: 8, right: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
        }, h(RN.Image, { source: eyeIcon(false), style: { width: 22, height: 22, tintColor: "#fff" } }))),
        open ? h(Viewer, { key: "zeno-viewer", url, onClose: () => setOpen(false) }) : null,
      ] : null;
      const next = url === props.url ? props : { ...props, url, isFetching: false };
      return isClass(Original) ? h(extend(Original), { ...next, zenoExtra: extra }) : withExtra(Original(next), extra);
    }

    // The tiles aren't exported, so they're swapped where React creates them.
    const hook = (args, original) => {
      const type = args[0];
      const Original = typeof type === "function" ? type : type?.type;
      const name = typeof Original === "function" ? Original.name : null;
      // Two components have this name: the one that draws the picture gets its url
      const Mine = name === "SelfStreamCard" && !isClass(Original) ? Tile : name === "StreamPreview" && args[1] && "url" in args[1] ? Other : null;
      return Mine ? original.call(runtime, Mine, { Original, props: args[1] }, args[2]) : original.apply(runtime, args);
    };
    cleanup(valenced.patcher.instead(runtime, "jsx", hook), valenced.patcher.instead(runtime, "jsxs", hook), () => { alive = false; });
  },
});

return exports;
})({});
