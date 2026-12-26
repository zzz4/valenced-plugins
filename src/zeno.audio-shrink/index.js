(function (exports) {
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

const MB = 1024 * 1024;
const DEFAULTS = { ask: true, lossless: false };
const AUDIO = /\.(flac|wav|wave|aiff?|mp3|m4a|m4b|aac|ogg|oga|opus|wma|ape|alac)$/i;
const LOSSLESS = /\.(flac|wav|wave|aiff?|ape|alac)$/i;
// Accents are escaped: Valenced can read this file as Latin-1.
const TEXT = {
  en: {
    ask: ["Ask before converting", "When off, songs are converted right away"],
    lossless: ["Include smaller lossless files", "FLAC and WAV, even when they fit your upload limit"],
    title: (count) => count > 1 ? `Convert ${count} songs?` : "Convert this song?",
    over: (size, limit) => `${size}, over your ${limit} limit`,
    convert: "Convert and attach",
    keep: "Attach the original",
    cancel: "Cancel",
    result: (size) => `Becomes Opus, about ${size}`,
    working: "Converting",
    done: (before, after, time) => `Converted: ${before} \u2192 ${after} \u00b7 ${time}`,
    cancelled: "Conversion cancelled",
    failed: (name, why) => `${name} was not converted. ${why}`,
  },
  fr: {
    ask: ["Demander avant de convertir", "Sinon, les morceaux sont convertis tout de suite"],
    lossless: ["Inclure les petits fichiers sans perte", "FLAC et WAV, m\u00eame s'ils passent sous ta limite d'envoi"],
    title: (count) => count > 1 ? `Convertir ${count} morceaux ?` : "Convertir ce morceau ?",
    over: (size, limit) => `${size}, ta limite est de ${limit}`,
    convert: "Convertir et joindre",
    keep: "Joindre l'original",
    cancel: "Annuler",
    result: (size) => `Deviendra un Opus d'environ ${size}`,
    working: "Conversion",
    done: (before, after, time) => `Converti : ${before} \u2192 ${after} \u00b7 ${time}`,
    cancelled: "Conversion annul\u00e9e",
    failed: (name, why) => `${name} n'a pas \u00e9t\u00e9 converti. ${why}`,
  },
};
const ICONS = { ask: ["ChatIcon", "ic_message"], lossless: ["MusicIcon"] };

const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const stores = () => valenced.discord.flux.Stores;
const text = () => TEXT[String(attempt(() => stores().LocaleStore.locale)).slice(0, 2)] || TEXT.en;
const size = (bytes) => `${(bytes / MB).toFixed(1).replace(/\.0$/, "")} MB`;
const time = (ms) => ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60000)}m${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}s`;
const native = (name, ...args) => valenced.modules.native.callNativeMethod(`zeno.audio-shrink.${name}`, args);

function Settings({ api }) {
  const h = valenced.react.React.createElement;
  const { ScrollView } = valenced.react.ReactNative;
  const { TableRow, TableRowGroup, TableSwitchRow } = valenced.discord.design.Design;
  api.jsonStorage.use();
  const cfg = { ...DEFAULTS, ...api.jsonStorage.cache };
  return h(ScrollView, { contentContainerStyle: { padding: 16 } },
    h(TableRowGroup, { title: "Audio Shrink" },
      Object.keys(DEFAULTS).map((key) => h(TableSwitchRow, {
        key,
        icon: h(TableRow.Icon, { source: ICONS[key].map((name) => valenced.assets.getAssetIdByName(name, "png")).find(Boolean) }),
        label: text()[key][0],
        subLabel: text()[key][1],
        value: cfg[key],
        onValueChange: (value) => api.jsonStorage.set({ [key]: value }),
      }))));
}

exports.default = plugin({
  jsonStorage: { load: true, default: DEFAULTS },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    const { filters, getModules, lookupModule } = valenced.modules.finders;
    const React = valenced.react.React, RN = valenced.react.ReactNative, h = React.createElement;
    const toasts = valenced.discord.actions.ToastActionCreators;
    let count = 0;
    let active = null; // the conversion shown in the toast

    // Discord's toasts let touches through: Cancel needs them. Same as Link to File.
    const runtime = valenced.react.ReactJSXRuntime;
    const touchable = (args, original) => {
      const props = args[1];
      if (props?.pointerEvents === "none" && "accessibilityElementsHidden" in props && attempt(() => {
        const style = RN.StyleSheet.flatten(props.style);
        return style.position === "absolute" && style.top === 0 && style.bottom === 0 && style.paddingHorizontal === 8;
      })) args = [args[0], { ...props, pointerEvents: "box-none" }, ...args.slice(2)];
      return original.apply(runtime, args);
    };
    cleanup(valenced.patcher.instead(runtime, "jsx", touchable), valenced.patcher.instead(runtime, "jsxs", touchable));

    function Working({ job }) {
      const [progress, setProgress] = React.useState(0);
      const [now, setNow] = React.useState(Date.now());
      React.useEffect(() => {
        const timer = setInterval(() => {
          setNow(Date.now());
          native("progress", job.id).then(setProgress).catch(() => {});
        }, 250);
        return () => {
          clearInterval(timer);
          // Another toast took its place: come back, so that Cancel stays reachable.
          if (active === job && job.shown < 6) setTimeout(() => { if (active === job) showWorking(job); }, 150);
        };
      }, [job]);
      const line = (style, value) => h(RN.Text, { numberOfLines: 1, style }, value);
      return h(RN.View, { style: { flexDirection: "row", alignItems: "center", paddingVertical: 2 } },
        h(RN.ActivityIndicator, { size: "small", color: "#8891F7" }),
        h(RN.View, { style: { marginLeft: 10, flexShrink: 1 } },
          line({ color: "#F2F3F5", fontSize: 13, fontWeight: "700" }, `${text().working}${job.step} ${Math.round(progress * 100)}% \u00b7 ${time(now - job.started)}`),
          line({ color: "#B5BAC1", fontSize: 12 }, job.name),
          line({ color: "#B5BAC1", fontSize: 12 }, job.sizes)),
        h(RN.Pressable, { onPressIn: job.cancel, onPress: job.cancel, hitSlop: 14, accessibilityRole: "button", style: { paddingHorizontal: 6, paddingVertical: 4, marginLeft: 10 } },
          h(RN.Text, { style: { color: "#FA777C", fontSize: 13, fontWeight: "700" } }, text().cancel)));
    }
    const showWorking = (job) => {
      active = job;
      job.shown++;
      attempt(() => toasts.open("audio-shrink-working", { text: h(Working, { job }), variant: "default", duration: 3600000 }));
    };
    // Opening another toast doesn't close this one.
    const hideWorking = () => {
      if (!active) return;
      active = null;
      attempt(() => toasts.close());
    };
    const toast = (message, variant) => {
      hideWorking();
      attempt(() => toasts.open("audio-shrink-done", { text: message, variant, duration: 3000 }));
    };
    cleanup(() => { active?.cancel(); hideWorking(); });

    // The two calls Discord makes for its own check: they know Nitro, boosts and experiments.
    const uploadLimit = (channelId) => attempt(() => {
      const guildId = stores().ChannelStore.getChannel(channelId)?.guild_id ?? null;
      const max = lookupModule(filters.withProps("maxFileSize"))[0].maxFileSize(guildId);
      return attempt(() => lookupModule(filters.withProps("getEffectiveUploadLimit"))[0].getEffectiveUploadLimit(max)) || max;
    }) || 10 * MB;

    // Same bitrate as Converter.java, and never more than the limit.
    const estimate = (song, limit) => song.seconds ? Math.min(song.seconds * 20000, limit * 0.92) : 0;

    /** Resolves to the file to attach: the converted one, the original if that fails, or null once cancelled. */
    const convert = ({ file, size: before, seconds }, limit, step) => {
      const about = estimate({ seconds }, limit);
      const job = { id: String(++count), name: file.filename, step, sizes: size(before) + (about ? ` \u2192 ~${size(about)}` : ""), started: Date.now(), shown: 0, cancelled: false };
      job.cancel = () => {
        if (job.cancelled) return;
        job.cancelled = true;
        native("cancel", job.id).catch(() => {});
        toast(text().cancelled, "default");
      };
      showWorking(job);
      return native("convert", file.uri, limit, job.id).then((out) => {
        if (job.cancelled) return null;
        toast(text().done(size(out.before), size(out.size), time(Date.now() - job.started)), "success");
        const filename = file.filename.replace(/\.[^.]*$/, "") + ".opus";
        return { ...file, uri: out.uri, originalUri: out.uri, filename, mimeType: "audio/ogg" };
      }).catch((e) => {
        if (job.cancelled) return null;
        const why = String(e?.message ?? e).split("\n")[0].replace(/^.*(Exception|Error|failed): /, "");
        toast(text().failed(file.filename, why), "critical");
        return file;
      });
    };

    /** Runs onConvert or onKeep. Cancelling attaches nothing. */
    const prompt = (songs, limit, onConvert, onKeep) => {
      const { AlertModal, AlertActionButton, Text } = valenced.discord.design.Design;
      const actions = valenced.discord.actions.AlertActionCreators;
      const key = "audio-shrink";
      const button = (label, variant, run) => h(AlertActionButton, {
        key: label,
        text: label,
        variant,
        onPress: () => {
          attempt(() => (actions.dismissAlert || actions.closeAlert).call(actions, key));
          run?.();
        },
      });
      const t = text();
      actions.openAlert(key, h(AlertModal, {
        title: t.title(songs.length),
        extraContent: h(Text, { variant: "text-sm/normal" }, songs.map((song) => {
          const about = estimate(song, limit);
          return [
            song.file.filename,
            song.size > limit ? t.over(size(song.size), size(limit)) : size(song.size),
            about ? t.result(size(about)) : "",
          ].filter(Boolean).join("\n");
        }).join("\n\n")),
        actions: h(React.Fragment, null,
          button(t.convert, "primary", onConvert),
          button(t.keep, "secondary", onKeep),
          button(t.cancel, "secondary")),
      }));
    };

    cleanup(getModules(filters.withProps("addFiles", "setUploads"), (module) => {
      // Called with the files just picked, before Discord looks at their size.
      cleanup(valenced.patcher.instead(module, "addFiles", function (args, original) {
        const request = args[0];
        const isSong = (file) => !!file?.uri && (AUDIO.test(file.filename) || /^audio\//.test(file.mimeType));
        const songs = attempt(() => request.files.filter(isSong)) || [];
        if (!songs.length) return original.apply(this, args);

        const attach = (files) => { if (files.length) original.call(this, { ...request, files }, ...args.slice(1)); };
        attach(request.files.filter((file) => !isSong(file)));
        const limit = uploadLimit(request.channelId);
        const cfg = { ...DEFAULTS, ...jsonStorage.cache };
        // A size that can't be read is left to Discord.
        Promise.all(songs.map((file) => native("info", file.uri).catch(() => ({ size: 0, seconds: 0 })).then((info) => ({ file, ...info })))).then((sized) => {
          const wanted = sized.filter((song) => song.size > limit || (cfg.lossless && song.size && LOSSLESS.test(song.file.filename)));
          attach(sized.filter((song) => !wanted.includes(song)).map((song) => song.file));
          if (!wanted.length) return;
          const keep = () => attach(wanted.map((song) => song.file));
          // One after the other. Cancelling one cancels the ones after it.
          const run = () => wanted.reduce((previous, song, i) => previous.then((go) => go && convert(song, limit, wanted.length > 1 ? ` ${i + 1}/${wanted.length}` : "").then((file) => {
            if (file) attach([file]);
            return !!file;
          })), Promise.resolve(true));
          if (!cfg.ask) return run();
          try { prompt(wanted, limit, run, keep); } catch (e) { keep(); }
        });
      }));
    }));
  },
});

return exports;
})({});
