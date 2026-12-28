(function (exports) {
"use strict";

const DRAFT = 0; // the message box, among the places Discord keeps files for
const MAX_PARTS = 10; // more looks like spam to Discord
const PAUSE = 500; // between two parts, so they stay in order
const FENCE = "```";
// Accents are escaped: Valenced can read this file as Latin-1.
const TEXT = {
  en: {
    title: "Your message is too long", size: (length, limit) => `${length} characters, the limit is ${limit}.`,
    slow: "Slowmode is on here, so it can't be split.", split: (count) => `Send as ${count} messages`, file: "Send as a file", close: "Close",
    failed: (sent, count) => `Stopped after ${sent} of ${count} messages. The rest is back in the message box.`,
    noFile: "Couldn't make the file.", copied: "Your text was copied.",
  },
  fr: {
    title: "Ton message est trop long", size: (length, limit) => `${length} caract\u00e8res, la limite est de ${limit}.`,
    slow: "Le mode lent est activ\u00e9 ici, impossible de le couper.", split: (count) => `Envoyer en ${count} messages`, file: "Envoyer en fichier", close: "Fermer",
    failed: (sent, count) => `Arr\u00eat\u00e9 apr\u00e8s ${sent} message(s) sur ${count}. La suite est revenue dans la zone de texte.`,
    noFile: "Impossible de cr\u00e9er le fichier.", copied: "Ton texte a \u00e9t\u00e9 copi\u00e9.",
  },
};

const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const stores = () => valenced.discord.flux.Stores;
const text = () => TEXT[String(attempt(() => stores().LocaleStore.locale)).slice(0, 2)] || TEXT.en;

/** Cuts at a line, else at a space, else anywhere. A code block that is cut is closed, then opened again. */
const split = (content, limit) => {
  const parts = [];
  let rest = content, open = "";
  while (open.length + rest.length > limit) {
    const room = limit - open.length - FENCE.length - 1;
    const head = rest.slice(0, room + 1);
    let cut = head.lastIndexOf("\n");
    if (cut < room / 2) cut = Math.max(cut, head.lastIndexOf(" "));
    const clean = cut >= room / 2;
    if (!clean) {
      cut = room;
      // Not in the middle of a mention, a custom emoji or an emoji
      const tag = /<[^<>\s]*$/.exec(rest.slice(0, cut));
      if (tag && tag.index) cut = tag.index;
      else if (/[\ud800-\udbff]/.test(rest[cut - 1])) cut--;
    }
    let part = open + rest.slice(0, cut);
    rest = rest.slice(clean ? cut + 1 : cut);
    open = "";
    const fences = part.split(FENCE);
    if (fences.length % 2 === 0) {
      part += `\n${FENCE}`;
      const end = /^\s*```/.exec(rest);
      if (end) rest = rest.slice(end[0].length);
      else open = `${FENCE}${(/^[\w+#-]*(?=\n)/.exec(fences[fences.length - 1]) || [""])[0]}\n`;
    }
    parts.push(part);
  }
  return parts.concat(open + rest).filter((part) => part.trim());
};

/** What was typed, from what Discord sends. */
const typed = (content) => content
  .replace(/<a?:(\w+):\d+>/g, ":$1:")
  .replace(/<@!?(\d+)>/g, (tag, id) => { const name = attempt(() => stores().UserStore.getUser(id).username); return name ? `@${name}` : tag; })
  .replace(/<#(\d+)>/g, (tag, id) => { const name = attempt(() => stores().ChannelStore.getChannel(id).name); return name ? `#${name}` : tag; });

exports.default = plugin({
  start({ cleanup, plugin: self }) {
    const h = valenced.react.React.createElement;
    const { getModules, lookupModule, filters } = valenced.modules.finders;
    const { AlertActionCreators: alerts, ToastActionCreators: toasts } = valenced.discord.actions;
    const dispatch = (action) => valenced.discord.common.flux.Dispatcher.dispatch(action);
    const toast = (message) => attempt(() => toasts.open("long-messages", { text: message, variant: "critical", duration: 6000 }));
    const report = (e) => { attempt(() => self.reportError(e)); };

    let stopped = false;
    cleanup(() => { stopped = true; });
    // Valenced's patcher can throw on a function another plugin has already patched.
    const wrap = (object, key, run) => {
      const original = object[key];
      const mine = function (...args) { return stopped ? original.apply(this, args) : run.call(this, args, original); };
      object[key] = mine;
      return () => { if (object[key] === mine) object[key] = original; };
    };

    // ---- The message box ----
    const setText = (channelId, value) => {
      const input = attempt(() => lookupModule(filters.withProps("getBestActiveInputForChannelId"))[0].getBestActiveInputForChannelId(channelId));
      if (typeof input?.setText === "function") {
        input.setText(value);
        attempt(() => input.flushPendingDraftSave());
      } else if (value) {
        // Never lose what was written
        attempt(() => lookupModule(filters.withProps("setString", "getString"))[0].setString(value));
        toast(text().copied);
      }
    };
    const look = (channelId) => ({
      channelId,
      reply: attempt(() => stores().PendingReplyStore.getPendingReply(channelId)),
      uploads: attempt(() => stores().UploadAttachmentStore.getUploads(channelId, DRAFT)) || [],
    });
    const setExtras = ({ channelId, reply, uploads }, back) => {
      if (reply) dispatch(back ? { type: "CREATE_PENDING_REPLY", ...reply } : { type: "DELETE_PENDING_REPLY", channelId });
      if (uploads.length) dispatch({ type: "UPLOAD_ATTACHMENT_SET_UPLOADS", channelId, draftType: DRAFT, uploads: back ? uploads : [] });
    };

    // ---- Discord checks the length, then empties the message box and sends. We let it pass, and stop it at the sending ----
    let sending = false; // sendMessage is patched
    let before = null; // the reply and the files, as they were when you tapped send
    let limitOf = () => 2000;
    cleanup(getModules(filters.withProps("getMaxMessageLength"), (module) => {
      const original = module.getMaxMessageLength;
      limitOf = () => original.call(module);
      cleanup(wrap(module, "getMaxMessageLength", function (args, max) {
        // The counter asks too, and must stay right
        if (!sending || !String(new Error().stack).includes("chatInputValidateContentLength")) return max.apply(this, args);
        const channelId = attempt(() => stores().SelectedChannelStore.getChannelId());
        if (!channelId || attempt(() => stores().EditMessageStore.getEditingMessageId(channelId))) return max.apply(this, args);
        before = look(channelId);
        return 2 ** 30;
      }));
    }, { max: 1 }));

    const canSplit = (channelId) => {
      const channel = attempt(() => stores().ChannelStore.getChannel(channelId));
      return !(channel?.rateLimitPerUser > 0) || Boolean(attempt(() => lookupModule(filters.withProps("canBypassSlowmode"))[0].canBypassSlowmode(channel)));
    };

    const sendParts = (parts, send, [channelId, message, wait, options]) => parts.reduce((previous, content, i) => previous.then(() => {
      const sent = Promise.resolve(i ? send([channelId, { content, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] }, undefined, {}]) : send([channelId, { ...message, content }, wait, options]));
      return sent.then(() => new Promise((resolve) => setTimeout(resolve, PAUSE)), (e) => {
        report(e);
        toast(text().failed(i, parts.length));
        // Discord leaves the part that failed in the chat, with its own retry
        setText(channelId, typed(parts.slice(i + 1).join("\n")));
        throw e;
      });
    }), Promise.resolve()).catch(() => {});

    const attachFile = (channelId, content) => {
      const id = `long-message-${Date.now()}`;
      return valenced.discord.native.FileModule.writeFile("cache", `zeno/${id}.txt`, content, "utf8").then((path) => {
        const uri = /^\w+:\/\//.test(path) ? path : `file://${path}`;
        dispatch({
          type: "UPLOAD_ATTACHMENT_ADD_FILES", channelId, draftType: DRAFT,
          files: [{ id, origin: 0, platform: 0, uri, originalUri: uri, mimeType: "text/plain", filename: "message.txt" }],
        });
      });
    };

    const ask = (args, send, limit) => {
      const [channelId, { content }] = args, words = text(), raw = typed(content);
      const extras = before?.channelId === channelId ? before : look(channelId);
      before = null;
      const parts = split(content, limit), slow = !canSplit(channelId);
      let back = false, timer;
      // Discord is still emptying the message box
      const restored = new Promise((resolve) => {
        timer = setTimeout(() => { back = true; setText(channelId, raw); setExtras(extras, true); resolve(); }, 300);
      });
      const { AlertModal, AlertActionButton } = valenced.discord.design.Design;
      const button = (label, variant, onPress) => h(AlertActionButton, { key: label, text: label, variant, onPress });
      alerts.openAlert("long-messages", h(AlertModal, {
        title: words.title,
        content: words.size(content.length, limit) + (slow ? ` ${words.slow}` : ""),
        actions: h(valenced.react.React.Fragment, null,
          !slow && parts.length <= MAX_PARTS ? button(words.split(parts.length), "primary", () => {
            clearTimeout(timer);
            if (back) { setText(channelId, ""); setExtras(extras, false); }
            sendParts(parts, send, args);
          }) : null,
          button(words.file, "primary", () => {
            restored.then(() => attachFile(channelId, raw)).then(() => setText(channelId, ""), (e) => { report(e); toast(words.noFile); });
          }),
          button(words.close, "secondary")),
      }));
    };

    cleanup(getModules(filters.withProps("sendMessage", "editMessage"), (actions) => {
      cleanup(wrap(actions, "sendMessage", function (args, original) {
        const content = args[1]?.content, limit = limitOf();
        const send = (next) => original.apply(this, next);
        if (typeof content !== "string" || content.length <= limit) return send(args);
        ask(args, send, limit);
        return Promise.resolve();
      }));
      sending = true;
    }, { max: 1 }));
  },
});

return exports;
})({});
