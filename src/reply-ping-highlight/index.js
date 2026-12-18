(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      if (self.startedLate) self.requireReload(); // restart needed when enabled
      cleanup(() => { try { self.requireReload(); } catch (e) {} }); // restart needed when disabled
      const { patcher, discord } = valenced;
      const { Stores, onFluxEventDispatched } = discord.flux;
      const FileModule = discord.native?.FileModule;

      const MAX_CACHE_ITEMS = 30;
      const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
      const BACKFILL_AGE_MS = 24 * 60 * 60 * 1000;
      const CACHE_FILE = "reply-ping-highlight-cache.json";

      let saveTimer = null;
      let isStopped = false;

      const syntheticInbox = new Map(); // messageId -> notification-center-item

      const getLang = () => {
        try {
          const loc =
            Stores.LocaleStore?.locale ||
            Stores.UserSettingsProtoStore?.settings?.localization?.locale?.value ||
            Intl?.DateTimeFormat?.().resolvedOptions?.().locale ||
            "en";
          return String(loc).toLowerCase().split(/[-_]/)[0];
        } catch (_) {
          return "en";
        }
      };

      const I18N = {
        en: { user: "User", replied: (n, s, c) => `**${n}** replied to you in ${s}${c}:` },
        fr: { user: "Utilisateur", replied: (n, s, c) => `**${n}** t'a répondu dans ${s}${c}\u00a0:` },
        es: { user: "Usuario", replied: (n, s, c) => `**${n}** te respondió en ${s}${c}:` },
        de: { user: "Benutzer", replied: (n, s, c) => `**${n}** hat dir in ${s}${c} geantwortet:` },
        pt: { user: "Usuário", replied: (n, s, c) => `**${n}** respondeu a você em ${s}${c}:` },
        it: { user: "Utente", replied: (n, s, c) => `**${n}** ti ha risposto in ${s}${c}:` },
        nl: { user: "Gebruiker", replied: (n, s, c) => `**${n}** heeft op je gereageerd in ${s}${c}:` },
        ru: { user: "Пользователь", replied: (n, s, c) => `**${n}** ответил(а) вам в ${s}${c}:` },
        pl: { user: "Użytkownik", replied: (n, s, c) => `**${n}** odpowiedział(a) ci w ${s}${c}:` },
        tr: { user: "Kullanıcı", replied: (n, s, c) => `**${n}** sana ${s}${c} kanalında yanıt verdi:` },
        ja: { user: "ユーザー", replied: (n, s, c) => `**${n}** が ${s}${c} であなたに返信しました:` },
        ko: { user: "사용자", replied: (n, s, c) => `**${n}**님이 ${s}${c}에서 회원님에게 답장했습니다:` },
        zh: { user: "用户", replied: (n, s, c) => `**${n}** 在 ${s}${c} 回复了你:` },
      };

      const getDict = () => I18N[getLang()] || I18N.en;

      const t = {
        unknownUser: () => getDict().user,
        repliedBody: (name, serverPart, channelPart) =>
          getDict().replied(name, serverPart, channelPart),
      };

      // Ids Discord (BigInt) : du plus recent au plus ancien.
      const compareIdsDesc = (a, b) => {
        const x = BigInt(a);
        const y = BigInt(b);
        return x === y ? 0 : y > x ? 1 : -1;
      };

      // Salon, categorie ou serveur en sourdine, ou statut "Ne pas deranger".
      const isSilenced = (channelId, guildId) => {
        if (Stores.SelfPresenceStore?.getStatus?.() === "dnd") return true;
        const settings = Stores.UserGuildSettingsStore;
        if (!settings) return false;
        if (guildId && settings.isMuted?.(guildId)) return true;
        let id = channelId;
        for (let depth = 0; depth < 3 && id; depth++) {
          if (settings.isChannelMuted?.(guildId, id)) return true;
          id = Stores.ChannelStore?.getChannel?.(id)?.parent_id;
        }
        return false;
      };

      // Pas d'entree inbox en MP (deja notifie par Discord), ni si c'est en sourdine.
      const wantsInboxEntry = (msg, fallbackChannelId) => {
        const cid = msg.channel_id ?? fallbackChannelId;
        const ch = Stores.ChannelStore?.getChannel?.(cid);
        const gid = msg.guild_id ?? ch?.guild_id ?? msg.message_reference?.guild_id ?? null;
        const isDM = ch ? ch.type === 1 || ch.type === 3 : !gid;
        return !isDM && !isSilenced(cid, gid);
      };

      const buildAvatarUrl = (author) => {
        if (!author?.id) return null;
        if (author.avatar) {
          const ext = String(author.avatar).startsWith("a_") ? "gif" : "png";
          return `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.${ext}?size=128`;
        }
        try {
          const idx = Number((BigInt(author.id) >> 22n) % 6n);
          return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
        } catch (_) {
          return "https://cdn.discordapp.com/embed/avatars/0.png";
        }
      };

      const inflateInboxItem = (compact) => {
        const storeMsg = Stores.MessageStore?.getMessage?.(compact.cid, compact.id);
        const fallbackMsg = {
          id: compact.id,
          channel_id: compact.cid,
          type: 19,
          content: compact.txt || "",
          timestamp: compact.ts || new Date().toISOString(),
          mentioned: true,
          mentions: [],
          attachments: [],
          embeds: [],
          author: {
            id: compact.uid,
            username: compact.uname || t.unknownUser(),
            globalName: compact.gname ?? null,
            avatar: compact.av ?? null,
            discriminator: "0",
          },
        };

        return {
          id: compact.id,
          bundle_id: String(compact.id).padStart(64, "0").slice(-64),
          type: "reply_mention",
          body: (() => { const m = String(compact.body || "").match(/^\*\*(.+?)\*\* .+ (?:in|dans|en|em) (.+?):?\s*$/); return m ? getDict().replied(m[1], "", m[2].replace(/\u00a0$/, "")) : String(compact.body || ""); })(),
          acked: Boolean(compact.acked),
          deeplink: compact.link,
          icon_url: buildAvatarUrl({ id: compact.uid, avatar: compact.av }),
          other_user: {
            id: compact.uid,
            username: compact.uname || t.unknownUser(),
            avatar: compact.av ?? null,
            discriminator: "0",
            globalName: compact.gname ?? null,
            publicFlags: 0,
          },
          message: storeMsg || fallbackMsg,
          item_enum: null,
          completed: false,
          guild_id: compact.gid ?? null,
          icon_name: null,
          message_id: compact.id,
          message_channel_id: compact.cid,
          guild_scheduled_event_id: null,
          disable_action: false,
          callout: null,
          application: null,
          emoji_id: null,
          emoji_name: null,
          message_content: compact.txt || "",
          message_embed_count: 0,
          message_attachment_count: compact.att || 0,
          message_sticker_count: 0,
          is_voice_message: false,
          kind: "notification-center-item",
          _savedAt: compact.at || Date.now(),
        };
      };

      const compactInboxItem = (item) => ({
        id: item.id,
        cid: item.message_channel_id,
        gid: item.guild_id ?? null,
        uid: item.other_user?.id || "",
        uname: item.other_user?.username || t.unknownUser(),
        gname: item.other_user?.globalName ?? null,
        av: item.other_user?.avatar ?? null,
        body: item.body,
        link: item.deeplink,
        txt: String(item.message_content || "").slice(0, 140),
        att: item.message_attachment_count || 0,
        ts: item.message?.timestamp || new Date().toISOString(),
        acked: Boolean(item.acked),
        at: item._savedAt || Date.now(),
      });

      const pruneInbox = () => {
        const now = Date.now();
        for (const [mid, item] of syntheticInbox) {
          if (now - (item._savedAt || now) > MAX_AGE_MS) {
            syntheticInbox.delete(mid);
          }
        }
        if (syntheticInbox.size > MAX_CACHE_ITEMS) {
          const sorted = Array.from(syntheticInbox.entries()).sort((a, b) => compareIdsDesc(a[0], b[0]));
          syntheticInbox.clear();
          for (const [mid, item] of sorted.slice(0, MAX_CACHE_ITEMS)) {
            syntheticInbox.set(mid, item);
          }
        }
      };

      const getFullCachePath = () => {
        const dir = FileModule?.getConstants?.()?.DocumentsDirPath;
        return dir ? `${dir}/${CACHE_FILE}` : null;
      };

      const writeCacheNow = async () => {
        if (!FileModule?.writeFile || isStopped) return;
        pruneInbox();
        const payload = JSON.stringify(Array.from(syntheticInbox.values()).map(compactInboxItem));
        try {
          await FileModule.writeFile("documents", CACHE_FILE, payload, "utf8");
          return;
        } catch (_) {}
        try {
          const full = getFullCachePath();
          if (full) await FileModule.writeFile(full, payload, "utf8");
        } catch (_) {}
      };

      const scheduleSave = () => {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saveTimer = null;
          writeCacheNow();
        }, 600);
      };

      let inboxVersion = 0;
      let lastBaseRef = null;
      let lastMergedVersion = -1;
      let lastMergedResult = null;

      const emitInboxChange = () => {
        inboxVersion++;
        try {
          Stores.NotificationCenterItemsStore?.emitChange?.();
        } catch (_) {}
      };

      const loadCache = async () => {
        if (!FileModule?.readFile) return;
        let raw = null;
        try {
          raw = await FileModule.readFile("documents", CACHE_FILE, "utf8");
        } catch (_) {}

        if (!raw) {
          try {
            const full = getFullCachePath();
            if (full) raw = await FileModule.readFile(full, "utf8");
          } catch (_) {}
        }

        if (!raw || isStopped) return;
        try {
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) return;
          const now = Date.now();
          for (const entry of parsed) {
            if (!entry?.id || !entry?.cid || !entry?.link || !entry.gid) continue; // !gid = MP
            if (now - (entry.at || now) > MAX_AGE_MS) continue;
            if (!syntheticInbox.has(entry.id)) {
              syntheticInbox.set(entry.id, inflateInboxItem(entry));
            }
          }
          pruneInbox();
          emitInboxChange();
        } catch (_) {}
      };

      const buildInboxItem = (rawMsg, forceAcked) => {
        const cid = rawMsg.channel_id;
        const ch = Stores.ChannelStore?.getChannel?.(cid);
        const gid = rawMsg.guild_id ?? ch?.guild_id ?? rawMsg.message_reference?.guild_id ?? null;
        const guild = gid ? Stores.GuildStore?.getGuild?.(gid) : null;
        const author = rawMsg.author;
        const displayName =
          rawMsg.member?.nick ||
          author.global_name ||
          author.globalName ||
          author.username || t.unknownUser();

        const serverPart = guild?.name ? `**${guild.name}** - ` : "";
        const channelPart = ch?.name ? `**${ch.name}**` : "**DM**";
        const body = t.repliedBody(displayName, serverPart, channelPart);

        const deeplink = gid
          ? `https://discord.com/channels/${gid}/${cid}/${rawMsg.id}`
          : `https://discord.com/channels/@me/${cid}/${rawMsg.id}`;

        const storeMsg = Stores.MessageStore?.getMessage?.(cid, rawMsg.id);
        const activeCid = Stores.SelectedChannelStore?.getChannelId?.();

        return {
          id: rawMsg.id,
          bundle_id: String(rawMsg.id).padStart(64, "0").slice(-64),
          type: "reply_mention",
          body,
          acked: forceAcked ?? false,
          deeplink,
          icon_url: buildAvatarUrl(author),
          other_user: {
            id: author.id,
            username: author.username,
            avatar: author.avatar ?? null,
            discriminator: author.discriminator ?? "0",
            globalName: author.global_name ?? author.globalName ?? null,
            publicFlags: author.public_flags ?? 0,
          },
          message: storeMsg || rawMsg,
          item_enum: null,
          completed: false,
          guild_id: gid,
          icon_name: null,
          message_id: rawMsg.id,
          message_channel_id: cid,
          guild_scheduled_event_id: null,
          disable_action: false,
          callout: null,
          application: null,
          emoji_id: null,
          emoji_name: null,
          message_content: String(rawMsg.content ?? "").slice(0, 140),
          message_embed_count: Array.isArray(rawMsg.embeds) ? rawMsg.embeds.length : 0,
          message_attachment_count: Array.isArray(rawMsg.attachments) ? rawMsg.attachments.length : 0,
          message_sticker_count: Array.isArray(rawMsg.sticker_items) ? rawMsg.sticker_items.length : 0,
          is_voice_message: false,
          kind: "notification-center-item",
          _savedAt: Date.now(),
        };
      };

      let cachedMsgRecordCtor = null;
      const toMessageRecord = (msg, baseList) => {
        if (!msg || msg.constructor?.name === "MessageRecord") return msg;
        if (!cachedMsgRecordCtor) {
          const list = Array.isArray(baseList) ? baseList : [];
          const nat = list.find((x) => x?.message?.constructor?.name === "MessageRecord");
          if (nat?.message?.constructor) cachedMsgRecordCtor = nat.message.constructor;
        }
        if (cachedMsgRecordCtor) {
          try {
            return new cachedMsgRecordCtor(msg);
          } catch (_) {}
        }
        return msg;
      };

      const mergeInboxItems = (baseItems) => {
        const list = Array.isArray(baseItems) ? baseItems : [];
        if (syntheticInbox.size === 0) return list;
        if (baseItems === lastBaseRef && lastMergedVersion === inboxVersion && lastMergedResult) {
          return lastMergedResult;
        }

        const existingIds = new Set();
        for (const it of list) {
          if (it?.id) existingIds.add(String(it.id));
          if (it?.message_id) existingIds.add(String(it.message_id));
        }
        const extras = [];
        for (const [mid, item] of syntheticInbox) {
          if (existingIds.has(String(mid)) || existingIds.has(String(item.id))) continue;
          const liveMsg = Stores.MessageStore?.getMessage?.(item.message_channel_id, mid);
          const clean = { ...item, message: toMessageRecord(liveMsg || item.message, list) };
          delete clean._savedAt;
          extras.push(clean);
        }
        const result = extras.length === 0
          ? list
          : [...extras.sort((a, b) => compareIdsDesc(a.id, b.id)), ...list];

        lastBaseRef = baseItems;
        lastMergedVersion = inboxVersion;
        lastMergedResult = result;
        return result;
      };

      const promote = (msg) => {
        if (msg?.type !== 19 || !msg.author) return false;

        const me = Stores.UserStore?.getCurrentUser?.();
        if (!me?.id || msg.author.id === me.id) return false;
        if (Stores.RelationshipStore?.isBlocked?.(msg.author.id)) return false;

        const ref = msg.message_reference;
        const targetId =
          msg.referenced_message?.author?.id ??
          Stores.MessageStore?.getMessage?.(ref?.channel_id ?? msg.channel_id, ref?.message_id)?.author?.id;
        if (targetId !== me.id) return false;

        const mentions = Array.isArray(msg.mentions) ? msg.mentions : [];
        if (mentions.some((u) => u?.id === me.id)) return false;

        msg.mentions = [
          ...mentions,
          {
            id: me.id,
            username: me.username,
            global_name: me.globalName ?? null,
            avatar: me.avatar ?? null,
            discriminator: me.discriminator ?? "0",
          },
        ];
        msg.mentioned = true;
        return true;
      };

      const NCStore = Stores.NotificationCenterItemsStore;
      if (NCStore) {
        const proto = Object.getPrototypeOf(NCStore);
        const origDesc = proto ? Object.getOwnPropertyDescriptor(proto, "items") : null;
        if (origDesc?.get) {
          Object.defineProperty(NCStore, "items", {
            configurable: true,
            enumerable: origDesc.enumerable ?? false,
            get() {
              return mergeInboxItems(origDesc.get.call(this));
            },
          });
          cleanup(() => {
            delete NCStore.items;
          });
        }

        if (typeof NCStore.getState === "function") {
          cleanup(
            patcher.after(NCStore, "getState", (_, res) => {
              if (!res || typeof res !== "object") return res;
              return { ...res, items: mergeInboxItems(res.items) };
            })
          );
        }
      }

      const onChannelSelect = () => {
        const activeCid = Stores.SelectedChannelStore?.getChannelId?.();
        if (!activeCid || syntheticInbox.size === 0) return;
        let updated = false;
        for (const item of syntheticInbox.values()) {
          if (item.message_channel_id === activeCid && !item.acked) {
            item.acked = true;
            updated = true;
          }
        }
        if (updated) {
          emitInboxChange();
          scheduleSave();
        }
      };
      Stores.SelectedChannelStore?.addChangeListener?.(onChannelSelect);
      cleanup(() => Stores.SelectedChannelStore?.removeChangeListener?.(onChannelSelect));

      // Load persisted cache on startup
      loadCache();

      cleanup(
        onFluxEventDispatched("MESSAGE_CREATE", (payload) => {
          if (promote(payload.message) && !payload.optimistic) {
            const cid = payload.channelId ?? payload.message.channel_id;
            if (payload.message.id && wantsInboxEntry(payload.message, cid)) {
              syntheticInbox.set(payload.message.id, buildInboxItem(payload.message));
              pruneInbox();
              scheduleSave();
              setTimeout(emitInboxChange, 50);
            }
          }
          return payload;
        }),
        onFluxEventDispatched("MESSAGE_UPDATE", (payload) => {
          promote(payload.message);
          const mid = payload.message?.id;
          if (mid && syntheticInbox.has(mid) && typeof payload.message.content === "string") {
            const item = syntheticInbox.get(mid);
            item.message_content = payload.message.content.slice(0, 140);
            emitInboxChange();
            scheduleSave();
          }
          return payload;
        }),

        onFluxEventDispatched("LOAD_MESSAGES_SUCCESS", (payload) => {
          let addedFromHistory = false;
          const now = Date.now();
          payload.messages?.forEach((m) => {
            if (promote(m) && m?.id && !syntheticInbox.has(m.id) && wantsInboxEntry(m)) {
              const ts = m.timestamp ? Date.parse(m.timestamp) : 0;
              if (ts && now - ts <= BACKFILL_AGE_MS) {
                syntheticInbox.set(m.id, buildInboxItem(m, true));
                addedFromHistory = true;
              }
            }
          });
          if (addedFromHistory) {
            pruneInbox();
            scheduleSave();
            setTimeout(emitInboxChange, 50);
          }
          return payload;
        }),
        () => {
          isStopped = true;
          if (saveTimer) clearTimeout(saveTimer);
          syntheticInbox.clear();
          emitInboxChange();
        }
      );
    },
  });

  return exports;
})({});