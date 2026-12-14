(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx } = jsxRuntime;
  const MAX_BYTES = 20 * 1024 * 1024 - 128 * 1024; // 19.87 Mo pour garder une marge de sécurité
  const QUALITIES = ["720", "480", "360"];

  // Instances Cobalt publiques (fallback automatique)
  const COBALT_ENDPOINTS = [
    "https://api.cobalt.tools/",
    "https://cobalt-api.kwiatekmiki.com/",
    "https://cobalt.api.timelessnesses.me/"
  ];

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/|tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|(?:twitter|x)\.com\/[^/]+\/status\/|instagram\.com\/(?:reel|p|tv)\/|reddit\.com\/r\/[^/]+\/comments\/|v\.redd\.it\/|clips\.twitch\.tv\/|vimeo\.com\/)[^\s<>]+/i;

  function toast(text, iconName) {
    try {
      const icon = iconName
        ? valenced.utils?.discord?.lookupGeneratedIconComponent?.(iconName)
        : undefined;
      valenced.discord?.actions?.ToastActionCreators?.open?.(
        `video-shrink-${Date.now()}`,
        { text, icon }
      );
    } catch (_) {}
  }

  async function resolveBestStream(videoUrl) {
    for (const quality of QUALITIES) {
      for (const endpoint of COBALT_ENDPOINTS) {
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              url: videoUrl,
              videoQuality: quality,
              filenameStyle: "basic",
              downloadMode: "auto",
            }),
          });

          if (!res.ok) continue;
          const data = await res.json();
          const streamUrl =
            data.url ||
            (Array.isArray(data.picker) && data.picker[0]?.url) ||
            null;

          if (!streamUrl) continue;

          // Vérification préalable de la taille si le serveur expose Content-Length
          try {
            const head = await fetch(streamUrl, { method: "HEAD" });
            const len = Number(head.headers.get("content-length") || 0);
            if (len > MAX_BYTES) {
              // Trop lourd en cette qualité -> on passe directement à la résolution inférieure
              break;
            }
          } catch (_) {}

          const fileRes = await fetch(streamUrl);
          if (!fileRes.ok) continue;

          const buffer = await fileRes.arrayBuffer();
          if (buffer.byteLength === 0) continue;

          if (buffer.byteLength <= MAX_BYTES) {
            return {
              buffer,
              quality,
              filename: data.filename || `video_${quality}p.mp4`,
            };
          }

          // Dépasse 20 Mo -> on descend au palier de qualité suivant
          break;
        } catch (_) {
          continue;
        }
      }
    }
    return null;
  }

  async function uploadToDiscord(channelId, fileData, extraText, TokenStore) {
    const token = TokenStore?.getToken?.();
    if (!token) throw new Error("Missing Discord auth token");

    const form = new FormData();
    const blob = new Blob([fileData.buffer], { type: "video/mp4" });
    form.append("files[0]", blob, fileData.filename);

    const payload = {
      content: extraText || "",
      attachments: [
        {
          id: "0",
          filename: fileData.filename,
        },
      ],
    };
    form.append("payload_json", JSON.stringify(payload));

    const uploadRes = await fetch(
      `https://discord.com/api/v9/channels/${channelId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: token,
        },
        body: form,
      }
    );

    if (!uploadRes.ok) {
      throw new Error(`Upload failed (${uploadRes.status})`);
    }
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;
      const Design = valenced.discord.design.Design;

      let TokenStore = null;
      let MessageActions = null;

      const unsubToken = finders.getModules(
        finders.filters.withProps("getToken", "setToken"),
        (m) => (TokenStore = m)
      );
      cleanup(unsubToken);

      async function processAndSend(channelId, videoUrl, remainingText) {
        toast("Fetching & optimizing video (≤20MB)...", "DownloadIcon");
        try {
          const result = await resolveBestStream(videoUrl);
          if (!result) {
            toast("Video too large (>20MB even at 360p) or unsupported.", "CircleXIcon");
            // Si c'était un envoi intercepté, on renvoie au moins le lien texte
            if (remainingText !== null && MessageActions?.sendMessage) {
              MessageActions.sendMessage(channelId, {
                content: [remainingText, videoUrl].filter(Boolean).join("\n"),
              });
            }
            return;
          }

          const sizeMB = (result.buffer.byteLength / (1024 * 1024)).toFixed(1);
          toast(`Uploading ${result.quality}p (${sizeMB} MB)...`, "UploadIcon");
          await uploadToDiscord(channelId, result, remainingText || "", TokenStore);
        } catch (err) {
          toast(`Video Shrink error: ${err?.message || "Failed"}`, "CircleXIcon");
          self.reportError?.(err);
        }
      }

      // 1. Interception automatique lors de l'envoi d'un message avec lien vidéo
      const unsubMessages = finders.getModules(
        finders.filters.withProps("sendMessage", "editMessage"),
        (mod) => {
          MessageActions = mod;
          const unpatch = patcher.instead(mod, "sendMessage", function (args, orig) {
            const [channelId, message] = args;
            const content = message?.content;

            if (typeof content === "string" && !message?.__videoShrinkBypass) {
              const match = content.match(VIDEO_URL_REGEX);
              if (match) {
                const videoUrl = match[0];
                const remainingText = content.replace(videoUrl, "").trim();
                processAndSend(channelId, videoUrl, remainingText);
                return Promise.resolve();
              }
            }

            return Reflect.apply(orig, this, args);
          });
          cleanup(unpatch);
        }
      );
      cleanup(unsubMessages);

      // 2. Option manuelle dans le menu d'appui long sur un message contenant un lien vidéo
      const unsubLongPress = finders.getModules(
        finders.filters.withName("LongPressMessageActionSheet"),
        (mod) => {
          const unpatch = patcher.after(mod, "default", ([props], res) => {
            const msg = props?.message;
            const channel = props?.channel;
            const match = msg?.content?.match?.(VIDEO_URL_REGEX);
            if (!match || !channel?.id) return res;

            const ActionSheetRow = Design.ActionSheetRow;
            const VideoIcon =
              valenced.utils?.discord?.lookupGeneratedIconComponent?.("VideoIcon");

            const row = jsx(
              ActionSheetRow.Group,
              {
                children: jsx(ActionSheetRow, {
                  label: "Convert & Upload (≤20MB)",
                  icon: VideoIcon
                    ? jsx(ActionSheetRow.Icon, { IconComponent: VideoIcon })
                    : undefined,
                  onPress: () => {
                    valenced.discord?.actions?.ActionSheetActionCreators?.hideActionSheet?.();
                    processAndSend(channel.id, match[0], null);
                  },
                }),
              },
              "video-shrink-action"
            );

            const attach = (node) => {
              if (!node || typeof node !== "object") return false;
              if (Array.isArray(node)) return node.some(attach);
              if (node.type === Design.ActionSheet && node.props) {
                node.props.children = [
                  ...[node.props.children].flat().filter(Boolean),
                  row,
                ];
                return true;
              }
              return attach(node.props?.children);
            };

            attach(res);
            return res;
          });
          cleanup(unpatch);
        },
        { returnNamespace: true }
      );
      cleanup(unsubLongPress);
    },
  });

  return exports;
})({}, valenced.react.ReactJSXRuntime);