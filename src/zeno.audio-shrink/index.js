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
    working: (name) => `Converting ${name}...`,
    done: (before, after) => `Converted: ${before} to ${after}`,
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
    working: (name) => `Conversion de ${name}...`,
    done: (before, after) => `Converti : ${before} \u2192 ${after}`,
    failed: (name, why) => `${name} n'a pas \u00e9t\u00e9 converti. ${why}`,
  },
};
const ICONS = { ask: ["ChatIcon", "ic_message"], lossless: ["MusicIcon"] };

const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const stores = () => valenced.discord.flux.Stores;
const text = () => TEXT[String(attempt(() => stores().LocaleStore.locale)).slice(0, 2)] || TEXT.en;
const size = (bytes) => `${(bytes / MB).toFixed(1).replace(/\.0$/, "")} MB`;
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
    let count = 0;

    const toast = (key, message, variant, duration = 4000) => attempt(() =>
      valenced.discord.actions.ToastActionCreators.open(key, { text: message, variant, duration }));

    // The two calls Discord makes for its own check: they know Nitro, boosts and experiments.
    const uploadLimit = (channelId) => attempt(() => {
      const guildId = stores().ChannelStore.getChannel(channelId)?.guild_id ?? null;
      const max = lookupModule(filters.withProps("maxFileSize"))[0].maxFileSize(guildId);
      return attempt(() => lookupModule(filters.withProps("getEffectiveUploadLimit"))[0].getEffectiveUploadLimit(max)) || max;
    }) || 10 * MB;

    /** Resolves to the file to attach: the converted one, or the original if that fails. */
    const convert = (file, limit) => {
      const key = `audio-shrink-${++count}`;
      toast(key, text().working(file.filename), "default", 120000); // until the next one replaces it
      return native("convert", file.uri, limit).then((out) => {
        toast(key, text().done(size(out.before), size(out.size)), "success");
        const filename = file.filename.replace(/\.[^.]*$/, "") + ".opus";
        return { ...file, uri: out.uri, originalUri: out.uri, filename, mimeType: "audio/ogg" };
      }).catch((e) => {
        const why = String(e?.message ?? e).split("\n")[0].replace(/^.*(Exception|Error|failed): /, "");
        toast(key, text().failed(file.filename, why), "critical");
        return file;
      });
    };

    /** Runs onConvert or onKeep. Cancelling attaches nothing. */
    const prompt = (songs, limit, onConvert, onKeep) => {
      const { createElement: h, Fragment } = valenced.react.React;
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
        extraContent: h(Text, { variant: "text-sm/normal" }, songs.map((song) =>
          `${song.file.filename}\n${song.size > limit ? t.over(size(song.size), size(limit)) : size(song.size)}`).join("\n\n")),
        actions: h(Fragment, null,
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
        Promise.all(songs.map((file) => native("size", file.uri).catch(() => 0).then((bytes) => ({ file, size: bytes })))).then((sized) => {
          const wanted = sized.filter((song) => song.size > limit || (cfg.lossless && song.size && LOSSLESS.test(song.file.filename)));
          attach(sized.filter((song) => !wanted.includes(song)).map((song) => song.file));
          if (!wanted.length) return;
          const keep = () => attach(wanted.map((song) => song.file));
          const run = () => wanted.reduce((done, song) => done.then(() => convert(song.file, limit)).then((file) => attach([file])), Promise.resolve());
          if (!cfg.ask) return run();
          try { prompt(wanted, limit, run, keep); } catch (e) { keep(); }
        });
      }));
    }));
  },
});

return exports;
})({});
