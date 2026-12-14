(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs, Fragment } = jsxRuntime;
  const MB = 1024 * 1024;

  const COBALT_ENDPOINTS = [
    "https://api.cobalt.tools/",
    "https://cobalt-api.kwiatekmiki.com/",
    "https://cobalt.api.timelessnesses.me/"
  ];

  const PIPED_INSTANCES = [
    "https://pipedapi.kavin.rocks",
    "https://api.piped.private.coffee",
    "https://pipedapi.adminforge.de"
  ];

  const INVIDIOUS_INSTANCES = [
    "https://inv.nadeko.net",
    "https://yewtu.be",
    "https://vid.puffyan.us"
  ];

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/|tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|(?:twitter|x)\.com\/[^/]+\/status\/|instagram\.com\/(?:reel|p|tv)\/|reddit\.com\/r\/[^/]+\/comments\/|v\.redd\.it\/|clips\.twitch\.tv\/|vimeo\.com\/)[^\s<>]+/i;

  const TIKTOK_REGEX = /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s<>]+/i;
  const YOUTUBE_REGEX = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i;

  const activeJobs = new Set();

  function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
    if (typeof AbortController === "undefined") {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  function getNitroUploadProfile(UserStore) {
    try {
      const user = UserStore?.getCurrentUser?.();
      const premiumType = Number(user?.premiumType || 0);

      if (premiumType === 2) {
        return {
          tierName: "Nitro",
          labelMB: "1GB",
          maxBytes: 1000 * MB,
          qualities: ["1080", "720", "480", "360"],
        };
      }

      if (premiumType === 1 || premiumType === 3) {
        return {
          tierName: premiumType === 3 ? "Nitro Basic" : "Nitro Classic",
          labelMB: "50MB",
          maxBytes: 49.5 * MB,
          qualities: ["1080", "720", "480", "360"],
        };
      }
    } catch (_) {}

    return {
      tierName: "Free",
      labelMB: "20MB",
      maxBytes: 19.8 * MB,
      qualities: ["720", "480", "360"],
    };
  }

  function normalizeUrl(rawUrl, baseHost = "https://www.tikwm.com") {
    if (typeof rawUrl !== "string" || !rawUrl) return null;
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) return rawUrl;
    if (rawUrl.startsWith("//")) return `https:${rawUrl}`;
    if (rawUrl.startsWith("/")) return `${baseHost}${rawUrl}`;
    return null;
  }

  function extractYouTubeId(url) {
    const m = String(url || "").match(YOUTUBE_REGEX);
    return m ? m[1] : null;
  }

  async function checkStreamSize(streamUrl, qualityLabel, fallbackName, maxBytes) {
    if (typeof streamUrl !== "string" || !/^https?:\/\//i.test(streamUrl)) {
      return null;
    }

    try {
      const head = await fetchWithTimeout(streamUrl, { method: "HEAD" }, 5000);
      if (head.ok) {
        const len = Number(head.headers.get("content-length") || 0);
        if (len > 0 && len > maxBytes) return { tooLarge: true };
        return {
          streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          filename: fallbackName || `video_${qualityLabel}.mp4`,
        };
      }
    } catch (_) {}

    try {
      const probe = await fetchWithTimeout(
        streamUrl,
        {
          method: "GET",
          headers: { Range: "bytes=0-1" },
        },
        5000
      );
      if (probe.ok || probe.status === 206) {
        const cr = probe.headers.get("content-range") || "";
        const totalMatch = cr.match(/\/(\d+)$/);
        const len = totalMatch
          ? Number(totalMatch[1])
          : Number(probe.headers.get("content-length") || 0);
        if (len > 0 && len > maxBytes) return { tooLarge: true };
        return {
          streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          filename: fallbackName || `video_${qualityLabel}.mp4`,
        };
      }
    } catch (_) {}

    return null;
  }

  async function resolveTikTok(videoUrl, maxBytes) {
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
            if (c.size > 0 && c.size > maxBytes) continue;
            const checked = await checkStreamSize(
              c.url,
              c.q,
              `tiktok_${d.id || Date.now()}.mp4`,
              maxBytes
            );
            if (checked && !checked.tooLarge) {
              if (!checked.sizeBytes && c.size > 0) checked.sizeBytes = c.size;
              return checked;
            }
          }
        }
      }
    } catch (_) {}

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
            `tiktok_${Date.now()}.mp4`,
            maxBytes
          );
          if (checked && !checked.tooLarge) return checked;
        }
      }
    } catch (_) {}

    return null;
  }

  async function resolveYouTubeFallback(videoUrl, profile, errorsLog) {
    const videoId = extractYouTubeId(videoUrl);
    if (!videoId) return null;

    for (const base of PIPED_INSTANCES) {
      try {
        const res = await fetchWithTimeout(
          `${base}/streams/${videoId}`,
          { headers: { Accept: "application/json" } },
          6000
        );
        if (!res.ok) {
          errorsLog?.push(`${base}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const streams = Array.isArray(data?.videoStreams) ? data.videoStreams : [];
        const mp4Streams = streams
          .filter(
            (s) =>
              typeof s?.url === "string" &&
              s.url.startsWith("http") &&
              /mp4/i.test(s?.mimeType || "") &&
              Boolean(s?.videoOnly) === false
          )
          .sort((a, b) => (Number(b?.height) || 0) - (Number(a?.height) || 0));

        for (const s of mp4Streams) {
          const q = s.quality || (s.height ? `${s.height}p` : "MP4");
          const checked = await checkStreamSize(
            s.url,
            q,
            `yt_${videoId}_${q}.mp4`,
            profile.maxBytes
          );
          if (checked && !checked.tooLarge) return checked;
        }
      } catch (e) {
        errorsLog?.push(`${base}: ${e?.message || String(e)}`);
      }
    }

    for (const base of INVIDIOUS_INSTANCES) {
      try {
        const res = await fetchWithTimeout(
          `${base}/api/v1/videos/${videoId}`,
          { headers: { Accept: "application/json" } },
          6000
        );
        if (!res.ok) {
          errorsLog?.push(`${base}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const formats = Array.isArray(data?.formatStreams) ? data.formatStreams : [];
        const mp4Formats = formats
          .filter(
            (f) =>
              typeof f?.url === "string" &&
              f.url.startsWith("http") &&
              /mp4/i.test(f?.type || "")
          )
          .sort((a, b) => (parseInt(b?.qualityLabel, 10) || 0) - (parseInt(a?.qualityLabel, 10) || 0));

        for (const f of mp4Formats) {
          const rawUrl = f.url.startsWith("http") ? f.url : `${base}${f.url}`;
          const q = f.qualityLabel || "MP4";
          const checked = await checkStreamSize(
            rawUrl,
            q,
            `yt_${videoId}_${q}.mp4`,
            profile.maxBytes
          );
          if (checked && !checked.tooLarge) return checked;
        }
      } catch (e) {
        errorsLog?.push(`${base}: ${e?.message || String(e)}`);
      }
    }

    return null;
  }

  function extractCobaltCandidates(data) {
    if (!data || typeof data !== "object") return [];
    const list = [];

    if (typeof data.url === "string" && data.url) {
      list.push({ url: data.url, filename: data.filename });
    }

    if (Array.isArray(data.picker)) {
      for (const item of data.picker) {
        if (item && typeof item.url === "string" && item.url) {
          list.push({
            url: item.url,
            filename: item.filename || data.filename,
          });
        }
      }
    }

    return list;
  }

  async function resolveBestStream(videoUrl, profile, errorsLog) {
    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl, profile.maxBytes);
      if (tt) return tt;
      errorsLog?.push("TikTok: no playable stream under size limit");
    }

    const deadEndpoints = new Set();

    for (const quality of profile.qualities) {
      for (const endpoint of COBALT_ENDPOINTS) {
        if (deadEndpoints.has(endpoint)) continue;
        try {
          const baseEndpoint = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
          const res = await fetchWithTimeout(
            baseEndpoint,
            {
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
            },
            6000
          );

          if (!res.ok) {
            errorsLog?.push(`${baseEndpoint} (${quality}p): HTTP ${res.status}`);
            if (res.status === 400 || res.status === 401 || res.status === 403) {
              deadEndpoints.add(endpoint);
            }
            continue;
          }
          const data = await res.json();
          if (data?.status === "error") {
            const errCode = data?.error?.code || data?.text || "cobalt error";
            errorsLog?.push(`${baseEndpoint} (${quality}p): ${errCode}`);
            continue;
          }

          const candidates = extractCobaltCandidates(data);
          if (!candidates.length) {
            errorsLog?.push(`${baseEndpoint} (${quality}p): empty stream list`);
            continue;
          }

          for (const cand of candidates) {
            const checked = await checkStreamSize(
              cand.url,
              `${quality}p`,
              cand.filename || `video_${quality}p.mp4`,
              profile.maxBytes
            );
            if (!checked) continue;
            if (checked.tooLarge) {
              errorsLog?.push(`${baseEndpoint} (${quality}p): exceeded ${profile.labelMB}`);
              continue;
            }
            return checked;
          }
        } catch (e) {
          errorsLog?.push(`${endpoint}: ${e?.message || String(e)}`);
          deadEndpoints.add(endpoint);
          continue;
        }
      }
    }

    if (YOUTUBE_REGEX.test(videoUrl)) {
      const yt = await resolveYouTubeFallback(videoUrl, profile, errorsLog);
      if (yt) return yt;
    }

    return null;
  }

  function uploadToDiscord(channelId, fileData, extraText, TokenStore, labelMB) {
    return new Promise((resolve, reject) => {
      const token = TokenStore?.getToken?.();
      if (!token) {
        reject(new Error("Missing Discord auth token"));
        return;
      }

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

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `https://discord.com/api/v9/channels/${channelId}/messages`);
      xhr.setRequestHeader("Authorization", token);

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else if (xhr.status === 413) {
          reject(new Error(`File > ${labelMB} limit (HTTP 413)`));
        } else {
          const snippet = typeof xhr.responseText === "string" ? xhr.responseText.slice(0, 120) : "";
          reject(new Error(`HTTP ${xhr.status}${snippet ? `: ${snippet}` : ""}`));
        }
      };

      xhr.onerror = () => reject(new Error("Network error during upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out"));
      xhr.send(form);
    });
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { View, Text, Animated, Easing, StyleSheet } = RN;
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;
      const Design = valenced.discord.design.Design;

      let TokenStore = null;
      let UserStore = null;
      let MessageActions = null;
      let ClipboardMod = RN?.Clipboard || null;

      const unsubToken = finders.getModules(
        finders.filters.withProps("getToken", "setToken"),
        (m) => (TokenStore = m)
      );
      cleanup(unsubToken);

      const unsubUser = finders.getModules(
        finders.filters.withProps("getUser", "getCurrentUser"),
        (m) => (UserStore = m)
      );
      cleanup(unsubUser);

      const unsubClip = finders.getModules(
        finders.filters.withProps("setString"),
        (m) => {
          if (!ClipboardMod) ClipboardMod = m;
        }
      );
      cleanup(unsubClip);

      function tryGetClipboardMod() {
        if (ClipboardMod) return ClipboardMod;
        try {
          if (RN?.Clipboard) {
            ClipboardMod = RN.Clipboard;
            return ClipboardMod;
          }
        } catch (_) {}
        try {
          const found = finders.findByProps?.("setString");
          if (found) {
            ClipboardMod = found;
            return ClipboardMod;
          }
        } catch (_) {}
        return null;
      }

      async function copyToClipboard(text) {
        const str = String(text || "");
        if (!str) return false;
        const clip = tryGetClipboardMod();

        try {
          if (typeof clip?.setString === "function") {
            const ret = clip.setString(str);
            if (ret && typeof ret.then === "function") await ret;
            return true;
          }
        } catch (_) {}

        try {
          if (typeof clip?.setClipboard === "function") {
            const ret = clip.setClipboard(str);
            if (ret && typeof ret.then === "function") await ret;
            return true;
          }
        } catch (_) {}

        try {
          if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(str);
            return true;
          }
        } catch (_) {}

        return false;
      }

      const styles = StyleSheet.create({
        row: {
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 2,
        },
        spinner: {
          width: 14,
          height: 14,
          borderRadius: 999,
          borderWidth: 2,
          borderColor: "rgba(255, 255, 255, 0.25)",
          borderTopColor: "#5865F2",
        },
        label: {
          color: "#F2F3F5",
          fontSize: 13,
          fontWeight: "600",
          marginLeft: 8,
        },
      });

      function SendingBadge() {
        const spin = React.useRef(new Animated.Value(0)).current;

        React.useEffect(() => {
          const anim = Animated.loop(
            Animated.timing(spin, {
              toValue: 1,
              duration: 750,
              easing: Easing.linear,
              useNativeDriver: true,
            })
          );
          anim.start();
          return () => anim.stop();
        }, [spin]);

        const rotate = spin.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", "360deg"],
        });

        return jsxs(View, {
          style: styles.row,
          children: [
            jsx(Animated.View, {
              style: [styles.spinner, { transform: [{ rotate }] }],
            }),
            jsx(Text, {
              style: styles.label,
              children: "Sending...",
            }),
          ],
        });
      }

      const ToastActionCreators = valenced.discord?.actions?.ToastActionCreators;
      const icon = valenced.utils?.discord?.lookupGeneratedIconComponent?.("DownloadIcon");

      function showSendingToast() {
        try {
          ToastActionCreators?.open?.("video-shrink-sending", {
            text: jsx(SendingBadge, {}),
            variant: "default",
            duration: 30000,
          });
        } catch (_) {}
      }

      function hideSendingToast() {
        try {
          ToastActionCreators?.close?.();
        } catch (_) {}
      }

      function showDoneToast(text, variant = "success") {
        try {
          ToastActionCreators?.open?.("video-shrink-done", {
            text,
            icon,
            variant,
            duration: 2000,
          });
        } catch (_) {}
      }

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

        const profile = getNitroUploadProfile(UserStore);
        const errorsLog = [];
        showSendingToast();

        try {
          const result = await resolveBestStream(videoUrl, profile, errorsLog);
          if (!result) {
            const detail = errorsLog.length
              ? errorsLog.join(" | ")
              : `No playable stream for ${videoUrl}`;
            await copyToClipboard(`[Video Shrink] ${detail}`);
            hideSendingToast();
            if (originalMessage) {
              sendNormally(channelId, originalMessage);
            }
            showDoneToast("Sent link", "default");
            return;
          }

          await uploadToDiscord(
            channelId,
            result,
            remainingText || "",
            TokenStore,
            profile.labelMB
          );

          hideSendingToast();
          showDoneToast("Sent", "success");
        } catch (err) {
          const msg = err?.message || String(err);
          const extra = errorsLog.length ? ` (${errorsLog.join(" | ")})` : "";
          await copyToClipboard(`[Video Shrink] ${msg}${extra}`);
          hideSendingToast();
          if (originalMessage) {
            sendNormally(channelId, originalMessage);
          }
          showDoneToast("Sent link", "critical");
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
              children: "Upload this video directly as a file, or send the link normally?",
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: "Upload Video",
                    variant: "primary",
                    onPress: () => {
                      AlertActionCreators.dismissAlert?.("video-shrink-prompt");
                      processAndSend(channelId, videoUrl, remainingText, originalMessage);
                    },
                  },
                  "upload-video"
                ),
                jsx(
                  AlertActionButton,
                  {
                    text: "Send Link Normally",
                    variant: "secondary",
                    onPress: () => {
                      AlertActionCreators.dismissAlert?.("video-shrink-prompt");
                      sendNormally(channelId, originalMessage);
                    },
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
            const channelId = args && args[0];
            const message = args && args[1];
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
    },
  });

  return exports;
})({}, valenced.react.ReactJSXRuntime);