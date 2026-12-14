(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs, Fragment } = jsxRuntime;
  const MB = 1024 * 1024;

  const COBALT_ENDPOINTS = [
    "https://api.cobalt.tools/",
    "https://cobalt-api.kwiatekmiki.com/",
    "https://cobalt.api.timelessnesses.me/"
  ];

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/|tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|(?:twitter|x)\.com\/[^/]+\/status\/|instagram\.com\/(?:reel|p|tv)\/|reddit\.com\/r\/[^/]+\/comments\/|v\.redd\.it\/|clips\.twitch\.tv\/|vimeo\.com\/)[^\s<>]+/i;

  const TIKTOK_REGEX = /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s<>]+/i;

  const activeJobs = new Set();

  // --- Etat global de la pilule moderne ---
  let progressState = null; // { phase, title, badge, subtitle, percent, done, error }
  const progressListeners = new Set();
  let hideTimer = null;

  function setProgress(next, autoHideMs = 0) {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    progressState = next;
    progressListeners.forEach((fn) => {
      try {
        fn(progressState);
      } catch (_) {}
    });
    if (autoHideMs > 0) {
      hideTimer = setTimeout(() => {
        setProgress(null);
      }, autoHideMs);
    }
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

  async function checkStreamSize(streamUrl, qualityLabel, fallbackName, maxBytes) {
    try {
      const head = await fetch(streamUrl, { method: "HEAD" });
      if (head.ok) {
        const len = Number(head.headers.get("content-length") || 0);
        if (len > maxBytes) return { tooLarge: true };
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

  async function resolveBestStream(videoUrl, profile) {
    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl, profile.maxBytes);
      if (tt) return tt;
    }

    for (const quality of profile.qualities) {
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
            data.filename || `video_${quality}p.mp4`,
            profile.maxBytes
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

  function uploadToDiscordWithProgress(channelId, fileData, extraText, TokenStore, labelMB, onProgress) {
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

      let realProgressSeen = false;
      let simulatedPct = 28;

      const ticker = setInterval(() => {
        if (!realProgressSeen && simulatedPct < 92) {
          simulatedPct += Math.max(3, Math.round((94 - simulatedPct) * 0.25));
          onProgress(simulatedPct);
        }
      }, 300);

      if (xhr.upload) {
        xhr.upload.onprogress = (evt) => {
          if (evt && evt.lengthComputable && evt.total > 0) {
            realProgressSeen = true;
            const pct = Math.min(99, Math.max(25, Math.round((evt.loaded / evt.total) * 100)));
            onProgress(pct);
          }
        };
      }

      xhr.onload = () => {
        clearInterval(ticker);
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve();
        } else if (xhr.status === 413) {
          reject(new Error(`File > ${labelMB} limit (HTTP 413)`));
        } else {
          const snippet = typeof xhr.responseText === "string" ? xhr.responseText.slice(0, 60) : "";
          reject(new Error(`HTTP ${xhr.status}${snippet ? `: ${snippet}` : ""}`));
        }
      };

      xhr.onerror = () => {
        clearInterval(ticker);
        reject(new Error("Network error during upload"));
      };
      xhr.ontimeout = () => {
        clearInterval(ticker);
        reject(new Error("Upload timed out"));
      };

      onProgress(28);
      xhr.send(form);
    });
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { View, Text, StyleSheet, Animated, Easing, Modal } = RN;
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;
      const Design = valenced.discord.design.Design;

      let TokenStore = null;
      let UserStore = null;
      let MessageActions = null;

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

      // --- Pilule flottante moderne animée ---
      const styles = StyleSheet.create({
        overlay: {
          flex: 1,
          alignItems: "center",
          paddingTop: 46,
          paddingHorizontal: 16,
        },
        pill: {
          width: "100%",
          maxWidth: 380,
          backgroundColor: "#111214",
          borderRadius: 16,
          paddingVertical: 11,
          paddingHorizontal: 14,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.10)",
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.45,
          shadowRadius: 14,
          elevation: 12,
        },
        topRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 4,
        },
        leftGroup: {
          flexDirection: "row",
          alignItems: "center",
          flex: 1,
          marginRight: 8,
        },
        dot: {
          width: 8,
          height: 8,
          borderRadius: 4,
          marginRight: 8,
        },
        title: {
          color: "#F2F3F5",
          fontSize: 13,
          fontWeight: "700",
          letterSpacing: 0.1,
        },
        badge: {
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: "rgba(88, 101, 242, 0.22)",
          marginLeft: 7,
        },
        badgeText: {
          color: "#949CF7",
          fontSize: 10,
          fontWeight: "800",
        },
        percent: {
          color: "#F2F3F5",
          fontSize: 12,
          fontWeight: "800",
        },
        subtitle: {
          color: "#949BA4",
          fontSize: 11,
          marginBottom: 8,
          marginLeft: 16,
        },
        track: {
          width: "100%",
          height: 5,
          borderRadius: 999,
          backgroundColor: "#26282C",
          overflow: "hidden",
        },
        fill: {
          height: "100%",
          borderRadius: 999,
        },
      });

      function ModernProgressPill() {
        const [state, setState] = React.useState(progressState);
        const animWidth = React.useRef(new Animated.Value(0)).current;

        React.useEffect(() => {
          progressListeners.add(setState);
          return () => progressListeners.delete(setState);
        }, []);

        React.useEffect(() => {
          if (!state) {
            animWidth.setValue(0);
            return;
          }
          Animated.timing(animWidth, {
            toValue: Math.max(0, Math.min(100, state.percent || 0)),
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }).start();
        }, [state?.percent, Boolean(state)]);

        if (!state) return null;

        const accentColor = state.error
          ? "#F23F43"
          : state.done
          ? "#23A55A"
          : "#5865F2";

        const widthInterpolated = animWidth.interpolate({
          inputRange: [0, 100],
          outputRange: ["0%", "100%"],
        });

        return jsx(Modal, {
          visible: true,
          transparent: true,
          animationType: "fade",
          statusBarTranslucent: true,
          children: jsx(View, {
            pointerEvents: "none",
            style: styles.overlay,
            children: jsxs(View, {
              style: styles.pill,
              children: [
                jsxs(View, {
                  style: styles.topRow,
                  children: [
                    jsxs(View, {
                      style: styles.leftGroup,
                      children: [
                        jsx(View, {
                          style: [styles.dot, { backgroundColor: accentColor }],
                        }),
                        jsx(Text, {
                          style: styles.title,
                          numberOfLines: 1,
                          children: state.title,
                        }),
                        state.badge
                          ? jsx(View, {
                              style: styles.badge,
                              children: jsx(Text, {
                                style: styles.badgeText,
                                children: state.badge,
                              }),
                            })
                          : null,
                      ],
                    }),
                    jsx(Text, {
                      style: [styles.percent, { color: accentColor }],
                      children: `${Math.round(state.percent || 0)}%`,
                    }),
                  ],
                }),
                state.subtitle
                  ? jsx(Text, {
                      style: styles.subtitle,
                      numberOfLines: 1,
                      children: state.subtitle,
                    })
                  : null,
                jsx(View, {
                  style: styles.track,
                  children: jsx(Animated.View, {
                    style: [
                      styles.fill,
                      {
                        width: widthInterpolated,
                        backgroundColor: accentColor,
                      },
                    ],
                  }),
                }),
              ],
            }),
          }),
        });
      }

      // Monte la pilule au niveau racine de l'app (AppContainer / App)
      const unsubRoot = finders.getModules(
        finders.filters.withName("AppContainer"),
        (mod) => {
          const unpatch = patcher.after(mod, "default", (_args, res) => {
            return jsxs(Fragment, {
              children: [res, jsx(ModernProgressPill, {})],
            });
          });
          cleanup(unpatch);
        },
        { returnNamespace: true }
      );
      cleanup(unsubRoot);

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
        setProgress({
          title: "Fetching video...",
          badge: `${profile.tierName} <= ${profile.labelMB}`,
          subtitle: "Extracting best available quality",
          percent: 14,
          done: false,
          error: false,
        });

        try {
          const result = await resolveBestStream(videoUrl, profile);
          if (!result) {
            setProgress(
              {
                title: "Unavailable or too large",
                badge: `>${profile.labelMB}`,
                subtitle: "Sending link normally instead",
                percent: 100,
                done: false,
                error: true,
              },
              1800
            );
            if (originalMessage) {
              sendNormally(channelId, originalMessage);
            }
            return;
          }

          const sizeSuffix =
            result.sizeBytes > 0 ? `${(result.sizeBytes / MB).toFixed(1)} MB` : "Direct stream";

          await uploadToDiscordWithProgress(
            channelId,
            result,
            remainingText || "",
            TokenStore,
            profile.labelMB,
            (pct) => {
              setProgress({
                title: "Uploading video...",
                badge: result.quality,
                subtitle: `${sizeSuffix} - Sending to channel`,
                percent: pct,
                done: false,
                error: false,
              });
            }
          );

          setProgress(
            {
              title: "Uploaded",
              badge: result.quality,
              subtitle: `${sizeSuffix} sent`,
              percent: 100,
              done: true,
              error: false,
            },
            1100
          );
        } catch (err) {
          setProgress(
            {
              title: "Upload failed",
              badge: "Error",
              subtitle: err?.message || "Sending link instead",
              percent: 100,
              done: false,
              error: true,
            },
            2200
          );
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
        const profile = getNitroUploadProfile(UserStore);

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
              children: `Upload this video directly as a file (up to ${profile.labelMB} for your ${profile.tierName} plan), or send the link normally?`,
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: `Upload Video (<=${profile.labelMB})`,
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