(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const { Stores, onFluxEventDispatched } = valenced.discord.flux;
      let lastVibration = 0;

      // Adds me to msg.mentions before Discord's stores see the message.
      // Returns true only for a reply that was not already pinging me.
      const promote = (msg) => {
        // 19 = REPLY (pins and forwards also carry message_reference)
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
        // One buzz for a burst (e.g. replay after a reconnect)
        if (now - lastVibration < 1500) return;
        lastVibration = now;
        valenced.react.ReactNative?.Vibration?.vibrate(80);
      };

      cleanup(
        onFluxEventDispatched("MESSAGE_CREATE", (payload) => {
          if (promote(payload.message) && !payload.optimistic) {
            vibrate(payload.channelId ?? payload.message.channel_id);
          }
          return payload;
        }),
        onFluxEventDispatched("MESSAGE_UPDATE", (payload) => {
          promote(payload.message);
          return payload;
        }),
        onFluxEventDispatched("LOAD_MESSAGES_SUCCESS", (payload) => {
          payload.messages?.forEach(promote);
          return payload;
        }),
      );
    },
  });

  return exports;
})({});