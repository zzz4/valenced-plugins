(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const { patcher, react, discord } = valenced;
      const { Stores, onFluxEventDispatched } = discord.flux;
      let lastVibration = 0;

      // Synthetic notification-center items kept in memory for the active session
      const syntheticInbox = new Map(); // messageId -> notification-center-item

      const buildAvatarUrl = (author) => {
        if (!author?.id) return null;
        if (author.avatar) {
          const ext = String(author.avatar).startsWith("a_") ? "gif" : "png";
          return `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.${ext}?size=128`;
        }
        const idx = Number((BigInt(author.id) >> 22n) % 6n);
        return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
      };

      const buildInboxItem = (rawMsg) => {
        const cid = rawMsg.channel_id;
        const ch = Stores.ChannelStore?.getChannel?.(cid);
        const gid = rawMsg.guild_id ?? ch?.guild_id ?? rawMsg.message_reference?.guild_id ?? null;
        const guild = gid ? Stores.GuildStore?.getGuild?.(gid) : null;
        const author = rawMsg.author;
        const displayName =
          rawMsg.member?.nick ||
          author.global_name ||
          author.globalName ||
          author.username ||
          "Utilisateur";

        const serverPart = guild?.name ? `**${guild.name}** - ` : "";
        const channelPart = ch?.name ? `**#${ch.name}**` : "**DM**";
        const body = `**${displayName}** t'a répondu dans ${serverPart}${channelPart}\u00a0:`;

        const deeplink = gid
          ? `https://discord.com/channels/${gid}/${cid}/${rawMsg.id}`
          : `https://discord.com/channels/@me/${cid}/${rawMsg.id}`;

        const storeMsg = Stores.MessageStore?.getMessage?.(cid, rawMsg.id);
        const activeCid = Stores.SelectedChannelStore?.getChannelId?.();

        return {
          id: rawMsg.id,
          bundle_id: `rph-${rawMsg.id}`,
          type: "reply_mention",
          body,
          acked: activeCid === cid,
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
          message_content: rawMsg.content ?? "",
          message_embed_count: Array.isArray(rawMsg.embeds) ? rawMsg.embeds.length : 0,
          message_attachment_count: Array.isArray(rawMsg.attachments) ? rawMsg.attachments.length : 0,
          message_sticker_count: Array.isArray(rawMsg.sticker_items) ? rawMsg.sticker_items.length : 0,
          is_voice_message: false,
          kind: "notification-center-item",
        };
      };

      const mergeInboxItems = (baseItems) => {
        const list = Array.isArray(baseItems) ? baseItems : [];
        if (syntheticInbox.size === 0) return list;

        const existingIds = new Set(list.map((it) => it?.message_id || it?.id));
        const extras = [];
        for (const [mid, item] of syntheticInbox) {
          if (existingIds.has(mid)) continue;
          const liveMsg = Stores.MessageStore?.getMessage?.(item.message_channel_id, mid);
          if (liveMsg) item.message = liveMsg;
          extras.push(item);
        }
        if (extras.length === 0) return list;

        extras.sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
        return [...extras, ...list];
      };

      const emitInboxChange = () => {
        try {
          Stores.NotificationCenterItemsStore?.emitChange?.();
        } catch (_) {}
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

      const vibrate = (channelId) => {
        if (channelId === Stores.SelectedChannelStore?.getChannelId?.()) return;
        const now = Date.now();
        if (now - lastVibration < 1500) return;
        lastVibration = now;
        react.ReactNative?.Vibration?.vibrate(80);
      };

      // Wrap the `items` getter safely via Object.defineProperty + patch `getState`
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
        if (updated) emitInboxChange();
      };
      Stores.SelectedChannelStore?.addChangeListener?.(onChannelSelect);
      cleanup(() => Stores.SelectedChannelStore?.removeChangeListener?.(onChannelSelect));

      cleanup(
        onFluxEventDispatched("MESSAGE_CREATE", (payload) => {
          if (promote(payload.message) && !payload.optimistic) {
            const cid = payload.channelId ?? payload.message.channel_id;
            vibrate(cid);
            if (payload.message?.id) {
              syntheticInbox.set(payload.message.id, buildInboxItem(payload.message));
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
            item.message_content = payload.message.content;
            emitInboxChange();
          }
          return payload;
        }),
        onFluxEventDispatched("LOAD_MESSAGES_SUCCESS", (payload) => {
          payload.messages?.forEach(promote);
          return payload;
        }),
        () => {
          syntheticInbox.clear();
          emitInboxChange();
        }
      );
    },
  });

  return exports;
})({});