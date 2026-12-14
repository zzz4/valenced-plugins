(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, Fragment } = jsxRuntime;
  const MAX_BYTES = 20 * 1024 * 1024 - 128 * 1024; // 19.87 Mo
  const QUALITIES = ["720", "480", "360"];

  const COBALT_ENDPOINTS = [
    "https://api.cobalt.tools/",
    "https://cobalt-api.kwiatekmiki.com/",
    "https://cobalt.api.timelessnesses.me/"
  ];

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/|tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|(?:twitter|x)\.com\/[^/]+\/status\/|instagram\.com\/(?:reel|p|tv)\/|reddit\.com\/r\/[^/]+\/comments\/|v\.redd\.it\/|clips\.twitch\.tv\/|vimeo\.com\/)[^\s<>]+/i;

  const TIKTOK_REGEX = /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s<>]+/i;

  // Verrou anti-boucle
  const activeJobs = new Set();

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

  async function tryDownloadBuffer(streamUrl, qualityLabel, fallbackName) {
    try {
      const head = await fetch(streamUrl, { method: "HEAD" });
      const len = Number(head.headers.get("content-length") || 0);
      if (len > MAX_BYTES) return { tooLarge: true };
    } catch (_) {}

    const fileRes = await fetch(streamUrl);
    if (!fileRes.ok) return null;

    const buffer = await fileRes.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) return null;
    if (buffer.byteLength > MAX_BYTES) return { tooLarge: true };

    return {
      buffer,
      quality: qualityLabel,
      filename: fallbackName || `video_${qualityLabel}.mp4`,
    };
  }

  async function resolveTikTok(videoUrl) {
    try {
      const res = await fetch(
        `https://www.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`
      );
      if (!res.ok) return null;
      const json = await res.json();
      const d = json?.data;
      if (!d) return null;

      // Teste HD puis SD
      const candidates = [
        { url: d.hdplay, q: "HD" },
        { url: d.play, q: "SD" },
      ].filter((c) => typeof c.url === "string" && c.url.startsWith("http"));

      for (const c of candidates) {
        const dl = await tryDownloadBuffer(c.url, c.q, `tiktok_${d.id || Date.now()}.mp4`);
        if (dl && !dl.tooLarge) return dl;
      }
    } catch (_) {}
    return null;
  }

  async function resolveBestStream(videoUrl) {
    // 1. Extraction rapide dédiée TikTok si lien TikTok
    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl);
      if (tt) return tt;
    }

    // 2. Fallback Cobalt par paliers de qualité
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

          const dl = await tryDownloadBuffer(
            streamUrl,
            `${quality}p`,
            data.filename || `video_${quality}p.mp4`
          );

          if (!dl) continue;
          if (dl.tooLarge) break; // Trop lourd -> descend au palier inférieur
          return dl;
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
      attachments: [{ id: "0", filename: fileData.filename }],
    };
    form.append("payload_json", JSON.stringify(payload));

    const uploadRes = await fetch(
      `https://discord.com/api/v9/channels/${channelId}/messages`,
      {
        method: "POST",
        headers: { Authorization: token },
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

      function sendNormally(channelId, originalMessage) {
        if (!MessageActions?.sendMessage) return;
        MessageActions.sendMessage(channelId, {
          ...originalMessage,
          __videoShrinkBypass: true,
        });
      }

      async function processAndSend(channelId, videoUrl, remainingText, originalMessage) {
        const jobKey = `${channelId}:${videoUrl}`;
        if (activeJobs.has(jobKey)) return;
        activeJobs.add(jobKey);

        toast("Fetching & optimizing video (≤20MB)...", "DownloadIcon");
        try {
          const result = await resolveBestStream(videoUrl);
          if (!result) {
            toast("Video unavailable or >20MB. Sending link instead.", "CircleXIcon");
            if (originalMessage) {
              sendNormally(channelId, originalMessage);
            }
            return;
          }

          const sizeMB = (result.buffer.byteLength / (1024 * 1024)).toFixed(1);
          toast(`Uploading ${result.quality} (${sizeMB} MB)...`, "UploadIcon");
          await uploadToDiscord(channelId, result, remainingText || "", TokenStore);
        } catch (err) {
          toast(`Video Shrink error: ${err?.message || "Failed"}`, "CircleXIcon");
          if (originalMessage) {
            sendNormally(channelId, originalMessage);
          }
          self.reportError?.(err);
        } finally {
          activeJobs.delete(jobKey);
        }
      }

      function promptUploadChoice(channelId, originalMessage, videoUrl, remainingText) {
        const AlertModal = Design.AlertModal;
        const AlertActionButton = Design.AlertActionButton;
        const Text = Design.Text;
        const AlertActionCreators = valenced.discord?.actions?.AlertActionCreators;

        if (!AlertModal || !AlertActionButton || !AlertActionCreators?.openAlert) {
          // Fallback direct si AlertModal indisponible
          processAndSend(channelId, videoUrl, remainingText, originalMessage);
          return;
        }

        AlertActionCreators.openAlert(
          "video-shrink-prompt",
          jsx(AlertModal, {
            title: "Video Link Detected",
            extraContent: jsx(Text, {
              variant: "text-sm/normal",
              children:
                "Do you want to convert and upload this video directly (≤20MB), or send the link normally?",
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: "Upload Video (≤20MB)",
                    variant: "primary",
                    onPress: () =>
                      processAndSend(channelId, videoUrl, remainingText, originalMessage),
                  },
                  "upload-video"
                ),
                jsx(
                  AlertActionButton,
                  {
                    text: "Send Link Normally",
                    variant: "secondary",
                    onPress: () => sendNormally(channelId, originalMessage),
                  },
                  "send-normal"
                ),
              ],
            }),
          })
        );
      }

      // 1. Interception lors de l'envoi d'un message avec lien vidéo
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
                promptUploadChoice(channelId, message, videoUrl, remainingText);
                return Promise.resolve();
              }
            }

            return Reflect.apply(orig, this, args);
          });
          cleanup(unpatch);
        }
      );
      cleanup(unsubMessages);

      // 2. Option manuelle dans le menu d'appui long sur un message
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
                    processAndSend(channel.id, match[0], null, null);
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