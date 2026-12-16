(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  exports.default = plugin({
    start({ cleanup }) {
      const patcher = valenced.patcher;
      const Stores = valenced.discord?.flux?.Stores;
      const UserStore = Stores?.UserStore;
      const MessageStore = Stores?.MessageStore;
      const dispatcher = UserStore?._dispatcher;

      if (!UserStore || !dispatcher || typeof dispatcher.dispatch !== "function") {
        return;
      }

      const promoteReplyToMention = (msg, currentUser) => {
        if (!msg || typeof msg !== "object") return;
        // Ignorer nos propres messages
        if (msg.author?.id === currentUser.id) return;

        // Verifier si le message est une reponse (type 19 = REPLY, ou presence de message_reference)
        const ref = msg.message_reference || msg.messageReference;
        const isReply = msg.type === 19 || Boolean(ref?.message_id || ref?.messageId);
        if (!isReply) return;

        // Trouver l'auteur du message cible (via referenced_message ou cache MessageStore)
        let targetAuthorId =
          msg.referenced_message?.author?.id ||
          msg.referencedMessage?.author?.id;

        if (!targetAuthorId && MessageStore && ref) {
          const channelId = ref.channel_id || ref.channelId || msg.channel_id || msg.channelId;
          const refMsgId = ref.message_id || ref.messageId;
          if (channelId && refMsgId && typeof MessageStore.getMessage === "function") {
            const cached = MessageStore.getMessage(channelId, refMsgId);
            targetAuthorId = cached?.author?.id;
          }
        }

        if (targetAuthorId !== currentUser.id) return;

        // Ajouter l'utilisateur courant aux mentions et activer le flag mentioned (fond jaune + notif)
        if (!Array.isArray(msg.mentions)) {
          msg.mentions = [];
        }
        const alreadyMentioned = msg.mentions.some((u) => u?.id === currentUser.id);
        if (!alreadyMentioned) {
          msg.mentions.push({
            id: currentUser.id,
            username: currentUser.username,
            global_name: currentUser.globalName ?? currentUser.global_name ?? null,
            avatar: currentUser.avatar ?? null,
            discriminator: currentUser.discriminator ?? "0",
            bot: Boolean(currentUser.bot),
          });
        }
        msg.mentioned = true;
      };

      cleanup(
        patcher.before(dispatcher, "dispatch", (args) => {
          const action = args?.[0];
          if (!action || typeof action !== "object") return;

          const currentUser = UserStore.getCurrentUser?.();
          if (!currentUser?.id) return;

          if (action.type === "MESSAGE_CREATE" || action.type === "MESSAGE_UPDATE") {
            promoteReplyToMention(action.message, currentUser);
          } else if (action.type === "LOAD_MESSAGES_SUCCESS" && Array.isArray(action.messages)) {
            for (const msg of action.messages) {
              promoteReplyToMention(msg, currentUser);
            }
          }
        })
      );
    },
  });

  return exports;
})({});