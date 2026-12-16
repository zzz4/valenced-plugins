(function (exports) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  // Type de message Discord pour une reponse (REPLY).
  const REPLY_TYPE = 19;
  // Actions qui transportent des messages deja formates (historique charge dans un salon).
  const BATCH_ACTIONS = new Set(["LOAD_MESSAGES_SUCCESS", "LOAD_MESSAGES_AROUND_SUCCESS"]);

  exports.default = plugin({
    start({ cleanup }) {
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;

      let UserStore = valenced.discord?.flux?.Stores?.UserStore || null;
      let MessageStore = valenced.discord?.flux?.Stores?.MessageStore || null;
      let patched = false;

      if (!UserStore) {
        cleanup(
          finders.getModules(finders.filters.withProps("getUser", "getCurrentUser"), (m) => {
            UserStore = m;
          })
        );
      }
      if (!MessageStore) {
        cleanup(
          finders.getModules(finders.filters.withProps("getMessage", "getMessages"), (m) => {
            MessageStore = m;
          })
        );
      }

      // Transforme une reponse a l'un de MES messages en reponse "avec ping".
      function promoteReplyToMention(msg, currentUser) {
        if (!msg || typeof msg !== "object") return;
        if (msg.type !== REPLY_TYPE) return; // exclut transferts, fils, etc.
        if (msg.author?.id === currentUser.id) return; // pas de ping sur ses propres messages

        const ref = msg.message_reference || msg.messageReference;
        if (!ref) return;

        // Auteur du message cite : champ referenced_message, sinon cache local.
        let targetAuthorId =
          msg.referenced_message?.author?.id || msg.referencedMessage?.author?.id;

        if (!targetAuthorId && MessageStore && typeof MessageStore.getMessage === "function") {
          const channelId = ref.channel_id || ref.channelId || msg.channel_id || msg.channelId;
          const refMsgId = ref.message_id || ref.messageId;
          if (channelId && refMsgId) {
            targetAuthorId = MessageStore.getMessage(channelId, refMsgId)?.author?.id;
          }
        }

        if (targetAuthorId !== currentUser.id) return;

        if (!Array.isArray(msg.mentions)) msg.mentions = [];
        const already = msg.mentions.some((u) => (typeof u === "string" ? u : u?.id) === currentUser.id);
        if (!already) {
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
      }

      function processAction(action) {
        if (!action || typeof action !== "object") return;
        const type = action.type;
        if (type !== "MESSAGE_CREATE" && type !== "MESSAGE_UPDATE" && !BATCH_ACTIONS.has(type)) return;

        const currentUser = UserStore?.getCurrentUser?.();
        if (!currentUser?.id) return;

        if (type === "MESSAGE_CREATE" || type === "MESSAGE_UPDATE") {
          promoteReplyToMention(action.message, currentUser);
        } else if (Array.isArray(action.messages)) {
          for (const msg of action.messages) promoteReplyToMention(msg, currentUser);
        }
      }

      function installPatch(dispatcher) {
        if (patched || !dispatcher || typeof dispatcher.dispatch !== "function") return;
        patched = true;
        const unpatch = patcher.instead(dispatcher, "dispatch", function (args, orig) {
          try {
            processAction(args && args[0]);
          } catch (_) {
            // Ne jamais casser le dispatcher de Discord.
          }
          return Reflect.apply(orig, this, args);
        });
        cleanup(unpatch);
      }

      // Le dispatcher Flux : plusieurs voies, la premiere qui repond gagne.
      installPatch(valenced.discord?.flux?.Dispatcher || valenced.discord?.flux?.FluxDispatcher);
      cleanup(
        finders.getModules(
          finders.filters.withProps("_currentDispatchActionType", "_subscriptions"),
          installPatch
        )
      );
      installPatch(UserStore?._dispatcher);
    },
  });

  return exports;
})({});