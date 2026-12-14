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

  function normalizeUrl(rawUrl, baseHost = "https://www.tikwm.com") {
    if (typeof rawUrl !== "string" || !rawUrl) return null;
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
    if (rawUrl.startsWith("//")) return `https:${rawUrl}`;
    if (rawUrl.startsWith("/")) return `${baseHost}${rawUrl}`;
    return null;
  }

  async function checkStreamSize(streamUrl, qualityLabel, fallbackName) {
    // Vérifie uniquement si HEAD répond 200 avec un Content-Length > 20 Mo.
    // Si le CDN bloque HEAD (403/405), on garde quand même l'URL pour le POST multipart.
    try {
      const head = await fetch(streamUrl, { method: "HEAD" });
      if (head.ok) {
        const len = Number(head.headers.get("content-length") || 0);
        if (len > MAX_BYTES) return { tooLarge: true };
        return {
          streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          filename: fallbackName || `video_${qualityLabel}.mp4`,
        };
      }
    } catch (_) {}

    return {
      streamUrl,
      sizeBytes: 0,
      quality: qualityLabel,
      filename: fallbackName || `video_${qualityLabel}.mp4`,
    };
  }

  async function resolveTikTok(videoUrl) {
    // Méthode 1 : tikwm.com en POST form-urlencoded (beaucoup plus fiable que GET)
    try {
      const res = await fetch("https://www.tikwm.com/api/", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `url=${encodeURIComponent(videoUrl)}&hd=1`,
      });

      if (res.ok) {
        const json = await res.json();
        const d = json?.data;
        if (d) {
          const candidates = [
            { url: normalizeUrl(d.hdplay), size: Number(d.hdsize || 0), q: "HD" },
            { url: normalizeUrl(d.play), size: Number(d.size || 0), q: "SD" },
          ].filter((c) => Boolean(c.url));

          for (const c of candidates) {
            if (c.size > 0 && c.size > MAX_BYTES) continue;
            const checked = await checkStreamSize(
              c.url,
              c.q,
              `tiktok_${d.id || Date.now()}.mp4`
            );
            if (checked && !checked.tooLarge) {
              if (!checked.sizeBytes && c.size > 0) checked.sizeBytes = c.size;
              return checked;
            }
          }
        }
      }
    } catch (_) {}

    // Méthode 2 : Fallback lovetik.com API
    try {
      const res2 = await fetch("https://lovetik.com/api/ajax/search", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `query=${encodeURIComponent(videoUrl)}`,
      });

      if (res2.ok) {
        const data2 = await res2.json();
        const links = Array.isArray(data2?.links) ? data2.links : [];
        const mp4Links = links.filter(
          (l) => typeof l?.a === "string" && l.a.startsWith("http") && /mp4/i.test(l.t || "")
        );
        for (const item of mp4Links) {
          const checked = await checkStreamSize(
            item.a,
            item.t?.includes("HD") ? "HD" : "SD",
            `tiktok_${Date.now()}.mp4`
          );
          if (checked && !checked.tooLarge) return checked;
        }
      }
    } catch (_) {}

    return null;
  }

  async function resolveBestStream(videoUrl) {
    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl);
      if (tt) return tt;
    }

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

          const checked = await checkStreamSize(
            streamUrl,
            `${quality}p`,
            data.filename || `video_${quality}p.mp4`
          );

          if (!checked) continue;
          if (checked.tooLarge) break;
          return checked;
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
    form.append("files[0]", {
      uri: fileData.streamUrl,
      type: "video/mp4",
      name: fileData.filename,
    });

    const payload = {
      content: extraText || "",
      attachments: [{ id: "0", filename: fileData.filename }],
    };
    form.append("payload_json", JSON.stringify(payload));

    const uploadRes = await fetch(
      `https://discord.com/api/v9/channels/${channelId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: token,
          "Content-Type": "multipart/form-data",
        },
        body: form,
      }
    );

    if (!uploadRes.ok) {
      if (uploadRes.status === 413) {
        throw new Error("File > 20MB limit (HTTP 413)");
      }
      const errText = await uploadRes.text().catch(() => "");
      throw new Error(`HTTP ${uploadRes.status}${errText ? `: ${errText.slice(0, 60)}` : ""}`);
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

        toast("Resolving video (≤20MB)...", "DownloadIcon");
        try {
          const result = await resolveBestStream(videoUrl);
          if (!result) {
            toast("Could not extract video stream. Sending link instead.", "CircleXIcon");
            if (originalMessage) {
              sendNormally(channelId, originalMessage);
            }
            return;
          }

          const sizeLabel =
            result.sizeBytes > 0
              ? ` (${(result.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
              : "";
          toast(`Uploading ${result.quality}${sizeLabel}...`, "UploadIcon");
          await uploadToDiscord(channelId, result, remainingText || "", TokenStore);
        } catch (err) {
          toast(`Video Shrink: ${err?.message || "Upload failed"}`, "CircleXIcon");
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

      const unsubLongPress = finders.getModules(
        finders.filters.withName("LongPressMessageActionSheet"),
        (mod) => {
          const unpatch = patcher.after(mod, "default", ([props], res) => {
            try {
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
                if (Array.isArray(node)) {
                  for (let i = 0; i < node.length; i++) {
                    if (attach(node[i])) return true;
                  }
                  return false;
                }
                if (node.type === Design.ActionSheet && node.props) {
                  const existing = Array.isArray(node.props.children)
                    ? node.props.children
                    : node.props.children
                    ? [node.props.children]
                    : [];
                  node.props.children = existing.concat([row]);
                  return true;
                }
                return attach(node.props?.children);
              };

              attach(res);
            } catch (_) {}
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