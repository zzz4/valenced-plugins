(function (exports, jsxRuntime) {
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

  const { jsx, jsxs, Fragment } = jsxRuntime;
  const MB = 1024 * 1024;

  const VIDEO_URL_REGEX =
    /https?:\/\/(?:www\.|m\.)?(?:tiktok\.com\/|vm\.tiktok\.com\/|vt\.tiktok\.com\/|instagram\.com\/(?:reel|p|tv)\/|instagr\.am\/(?:reel|p|tv)\/|(?:twitter|x)\.com\/[^/]+\/status\/|reddit\.com\/(?:r\/[^/]+\/(?:comments|s)\/|user\/[^/]+\/comments\/)|redd\.it\/|v\.redd\.it\/|youtube\.com\/(?:shorts\/|watch\?|live\/)|youtu\.be\/)[^\s<>]+/i;

  const TIKTOK_REGEX = /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/[^\s<>]+/i;
  const INSTAGRAM_REGEX = /https?:\/\/(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/(?:reel|p|tv)\/[^\s<>]+/i;
  const TWITTER_REGEX = /https?:\/\/(?:www\.|m\.)?(?:twitter|x)\.com\/([^/]+)\/status\/(\d+)/i;
  const YOUTUBE_REGEX = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:shorts\/|live\/|watch\?(?:[^\s<>]*&)?v=)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;
  const REDDIT_REGEX = /https?:\/\/(?:www\.|m\.|old\.)?(?:reddit\.com\/[^\s<>]+|redd\.it\/[^\s<>]+|v\.redd\.it\/[^\s<>]+)/i;

  const BOT_UA = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
  const activeJobs = new Map(); // channelId:url -> job
  const MAX_FILES = 10;
  const CANCELLED = "video-shrink-cancelled";
  const TEMP_SLOTS = 10;
  const tempName = (i) => `video-shrink-temp-${i}.mp4`;
  const busySlots = new Set();

  function createJob() {
    let abort;
    const job = { cancelled: false, xhrs: new Set() };
    job.whenCancelled = new Promise((_, reject) => (abort = reject));
    job.whenCancelled.catch(() => {});
    job.cancel = () => {
      if (job.cancelled) return;
      job.cancelled = true;
      for (const xhr of Array.from(job.xhrs)) {
        try {
          xhr.abort();
        } catch (_) {}
      }
      abort(new Error(CANCELLED));
    };
    job.check = () => {
      if (job.cancelled) throw new Error(CANCELLED);
    };
    return job;
  }

  // Texte de progression affiche dans le toast d'envoi (Preparing / Downloading N% / Merging / Sending N%).
  let progressText = "Preparing...";
  const progressSubs = new Set();
  function setProgress(text) {
    if (text === progressText) return;
    progressText = text;
    for (const fn of progressSubs) {
      try {
        fn(text);
      } catch (_) {}
    }
  }
  const nextTick = () => new Promise((resolve) => setTimeout(resolve, 30));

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

  function inferMimeAndExt(url, contentType, isImageHint = false) {
    const ct = String(contentType || "").toLowerCase();
    const clean = String(url || "").split("?")[0].toLowerCase();

    if (ct.includes("image/png") || clean.endsWith(".png")) {
      return { mimeType: "image/png", ext: "png", isImage: true };
    }
    if (ct.includes("image/webp") || clean.endsWith(".webp")) {
      return { mimeType: "image/webp", ext: "webp", isImage: true };
    }
    if (ct.includes("image/gif") || clean.endsWith(".gif")) {
      return { mimeType: "image/gif", ext: "gif", isImage: true };
    }
    if (ct.includes("image/jpeg") || ct.includes("image/jpg") || clean.endsWith(".jpg") || clean.endsWith(".jpeg") || isImageHint) {
      return { mimeType: "image/jpeg", ext: "jpg", isImage: true };
    }
    return { mimeType: "video/mp4", ext: "mp4", isImage: false };
  }

  function extractOgTags(html) {
    const tags = {};
    const metaRegex = /<meta\s+([^>]+)>/gi;
    let m;
    while ((m = metaRegex.exec(html)) !== null) {
      const attrs = m[1];
      const prop = attrs.match(/(?:property|name)=["']([^"']+)["']/i);
      const cont = attrs.match(/content=["']([^"']+)["']/i);
      if (prop && cont) {
        const key = prop[1].toLowerCase();
        const val = cont[1].replace(/&amp;/g, "&");
        if (!tags[key]) tags[key] = [];
        tags[key].push(val);
      }
    }
    return tags;
  }

  async function checkMediaStream(streamUrl, qualityLabel, baseName, maxBytes, isImageHint = false) {
    if (typeof streamUrl !== "string" || !/^https?:\/\//i.test(streamUrl)) {
      return null;
    }

    try {
      const head = await fetch(streamUrl, { method: "HEAD" });
      if (head.ok) {
        const len = Number(head.headers.get("content-length") || 0);
        if (len > 0 && len > maxBytes) return { tooLarge: true };
        const info = inferMimeAndExt(head.url || streamUrl, head.headers.get("content-type"), isImageHint);
        return {
          streamUrl: head.url || streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          mimeType: info.mimeType,
          isImage: info.isImage,
          filename: `${baseName}.${info.ext}`,
        };
      }
    } catch (_) {}

    try {
      const probe = await fetch(streamUrl, {
        method: "GET",
        headers: { Range: "bytes=0-1" },
      });
      if (probe.ok || probe.status === 206) {
        const cr = probe.headers.get("content-range") || "";
        const totalMatch = cr.match(/\/(\d+)$/);
        const len = totalMatch
          ? Number(totalMatch[1])
          : Number(probe.headers.get("content-length") || 0);
        if (len > 0 && len > maxBytes) return { tooLarge: true };
        const info = inferMimeAndExt(probe.url || streamUrl, probe.headers.get("content-type"), isImageHint);
        return {
          streamUrl: probe.url || streamUrl,
          sizeBytes: len,
          quality: qualityLabel,
          mimeType: info.mimeType,
          isImage: info.isImage,
          filename: `${baseName}.${info.ext}`,
        };
      }
    } catch (_) {}

    const fallbackInfo = inferMimeAndExt(streamUrl, "", isImageHint);
    return {
      streamUrl,
      sizeBytes: 0,
      quality: qualityLabel,
      mimeType: fallbackInfo.mimeType,
      isImage: fallbackInfo.isImage,
      filename: `${baseName}.${fallbackInfo.ext}`,
    };
  }

  // Verifie jusqu'a MAX_FILES medias. Renvoie un tableau (avec .skipped / .truncated) ou null.
  async function collectMedia(entries, baseName, maxBytes, errorsLog, label) {
    const out = [];
    let skipped = 0;
    for (const e of entries.slice(0, MAX_FILES)) {
      const name = entries.length > 1 ? `${baseName}_${out.length + 1}` : baseName;
      const checked = await checkMediaStream(e.url, e.quality, name, maxBytes, e.isImage);
      if (checked && !checked.tooLarge) out.push(checked);
      else if (checked?.tooLarge) skipped++;
    }
    if (!out.length) {
      if (skipped) errorsLog?.push(`${label}: media exceeds size limit`);
      return null;
    }
    out.skipped = skipped;
    out.truncated = entries.length > MAX_FILES;
    return out;
  }

  // --- 1. TIKTOK (video + diaporama photo complet) ---
  async function resolveTikTok(videoUrl, maxBytes, errorsLog) {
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
          if (Array.isArray(d.images) && d.images.length > 0) {
            const entries = d.images
              .map((img) => ({ url: normalizeUrl(img), quality: "IMG", isImage: true }))
              .filter((e) => e.url);
            // Diaporama : on n'envoie jamais la piste "play" (audio seul) a la place des photos.
            return await collectMedia(entries, `tiktok_${d.id || Date.now()}`, maxBytes, errorsLog, "TikTok");
          }

          const candidates = [
            { url: normalizeUrl(d.hdplay), size: Number(d.hdsize || 0), q: "HD" },
            { url: normalizeUrl(d.play), size: Number(d.size || 0), q: "SD" },
          ].filter((c) => Boolean(c.url));

          for (const c of candidates) {
            if (c.size > 0 && c.size > maxBytes) continue;
            const checked = await checkMediaStream(
              c.url,
              c.q,
              `tiktok_${d.id || Date.now()}`,
              maxBytes,
              false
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
          const checked = await checkMediaStream(
            item.a,
            item.t?.includes("HD") ? "HD" : "SD",
            `tiktok_${Date.now()}`,
            maxBytes,
            false
          );
          if (checked && !checked.tooLarge) return checked;
        }
      }
    } catch (_) {}

    return null;
  }

  // --- 2. INSTAGRAM (eeinstagram, puis page embed officielle en repli) ---
  const IG_ID_REGEX = /(?:instagram\.com|instagr\.am)\/(reel|p|tv)\/([A-Za-z0-9_-]+)/i;

  // Sonde stricte : ne renvoie un resultat que si le serveur repond vraiment avec une image ou une video.
  async function probeMedia(url) {
    try {
      const res = await fetch(url, { method: "GET", headers: { Range: "bytes=0-1", "User-Agent": BOT_UA } });
      const type = String(res.headers.get("content-type") || "").toLowerCase();
      if (!res.ok && res.status !== 206) return null;
      if (!/^(image|video)\//.test(type)) return null;
      return { url: res.url || url, isImage: type.startsWith("image/") };
    } catch (_) {
      return null;
    }
  }

  async function resolveInstagramCarousel(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(IG_ID_REGEX);
    if (!m || m[1].toLowerCase() === "reel") return null;
    const entries = [];
    const seen = new Set();
    for (let n = 1; n <= MAX_FILES; n++) {
      const media =
        (await probeMedia(`https://www.eeinstagram.com/videos/${m[2]}/${n}`)) ||
        (await probeMedia(`https://www.eeinstagram.com/images/${m[2]}/${n}`));
      if (!media) break;
      const key = media.url.split("?")[0];
      if (seen.has(key)) break;
      seen.add(key);
      entries.push({ url: media.url, quality: "IG", isImage: media.isImage });
    }
    if (entries.length < 2) return null;
    return await collectMedia(entries, `instagram_${Date.now()}`, maxBytes, errorsLog, "Instagram");
  }

  async function resolveInstagramEmbed(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(IG_ID_REGEX);
    if (!m) return null;
    try {
      const res = await fetch(`https://www.instagram.com/p/${m[2]}/embed/captioned/`, {
        headers: { Accept: "text/html" },
      });
      if (!res.ok) {
        errorsLog?.push(`Instagram (embed): HTTP ${res.status}`);
        return null;
      }
      const text = (await res.text())
        .replace(/\\+u0026/gi, "&")
        .replace(/\\+\//g, "/")
        .replace(/\\+"/g, '"')
        .replace(/&amp;/g, "&");
      const find = (regex) => {
        const byPath = new Map();
        for (const x of text.matchAll(regex)) byPath.set(x[1].split("?")[0], x[1]);
        return Array.from(byPath.values());
      };
      let isImage = false;
      let urls = find(/"video_url":"(https:[^"]+)"/g);
      if (!urls.length) {
        isImage = true;
        urls = find(/"display_url":"(https:[^"]+)"/g);
      }
      if (!urls.length) urls = find(/class="EmbeddedMediaImage"[^>]*?\ssrc="(https:[^"]+)"/g);
      if (!urls.length) {
        errorsLog?.push("Instagram (embed): no media found");
        return null;
      }
      const entries = urls.map((url) => ({ url, quality: "IG", isImage }));
      return await collectMedia(entries, `instagram_${Date.now()}`, maxBytes, errorsLog, "Instagram");
    } catch (e) {
      errorsLog?.push(`Instagram (embed): ${e?.message || String(e)}`);
      return null;
    }
  }

  async function resolveInstagram(videoUrl, maxBytes, errorsLog) {
    return (
      (await resolveInstagramCarousel(videoUrl, maxBytes, errorsLog)) ||
      (await resolveInstagramOg(videoUrl, maxBytes, errorsLog)) ||
      (await resolveInstagramEmbed(videoUrl, maxBytes, errorsLog))
    );
  }

  async function resolveInstagramOg(videoUrl, maxBytes, errorsLog) {
    try {
      const cleanUrl = videoUrl.split("?")[0].replace(/\/?$/, "/");
      const altUrl = cleanUrl.replace(/^https?:\/\/(?:www\.|m\.)?(?:instagram\.com|instagr\.am)/i, "https://www.eeinstagram.com");
      const res = await fetch(altUrl, {
        headers: {
          "User-Agent": BOT_UA,
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (!res.ok) {
        errorsLog?.push(`Instagram (eeinstagram): HTTP ${res.status}`);
        return null;
      }

      const html = await res.text();
      const tags = extractOgTags(html);

      const videoCandidates = [
        ...(tags["og:video:secure_url"] || []),
        ...(tags["og:video"] || []),
        ...(tags["twitter:player:stream"] || []),
      ];

      for (const raw of videoCandidates) {
        const fullUrl = normalizeUrl(raw, "https://www.eeinstagram.com");
        if (!fullUrl) continue;
        const checked = await checkMediaStream(
          fullUrl,
          "IG",
          `instagram_${Date.now()}`,
          maxBytes,
          false
        );
        if (checked && !checked.tooLarge) return checked;
        if (checked?.tooLarge) errorsLog?.push("Instagram: video exceeds size limit");
      }

      const imageCandidates = tags["og:image"] || [];
      for (const raw of imageCandidates) {
        const fullUrl = normalizeUrl(raw, "https://www.eeinstagram.com");
        if (!fullUrl) continue;
        const checked = await checkMediaStream(
          fullUrl,
          "IMG",
          `instagram_${Date.now()}`,
          maxBytes,
          true
        );
        if (checked && !checked.tooLarge) return checked;
      }

      errorsLog?.push("Instagram: no video or image tag found");
    } catch (e) {
      errorsLog?.push(`Instagram: ${e?.message || String(e)}`);
    }
    return null;
  }

  // --- 3. TWITTER / X (fxtwitter + fallback vxtwitter video & photo) ---
  async function resolveTwitter(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(TWITTER_REGEX);
    if (!m) return null;
    const user = m[1];
    const statusId = m[2];

    try {
      const res = await fetch(`https://api.fxtwitter.com/${user}/status/${statusId}`, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const data = await res.json();
        const media = data?.tweet?.media || {};

        const all = Array.isArray(media.all)
          ? media.all
          : [...(media.videos || []), ...(media.photos || []).map((p) => ({ ...p, type: "photo" }))];
        const entries = all
          .filter((x) => x?.url)
          .map((x) => ({ url: x.url, quality: x.type === "photo" ? "IMG" : "TW", isImage: x.type === "photo" }));
        const found = await collectMedia(entries, `twitter_${statusId}`, maxBytes, errorsLog, "Twitter");
        if (found) return found;
      } else {
        errorsLog?.push(`FxTwitter: HTTP ${res.status}`);
      }
    } catch (e) {
      errorsLog?.push(`FxTwitter: ${e?.message || String(e)}`);
    }

    try {
      const res2 = await fetch(`https://api.vxtwitter.com/${user}/status/${statusId}`, {
        headers: { Accept: "application/json" },
      });
      if (res2.ok) {
        const data2 = await res2.json();
        const list = Array.isArray(data2?.media_extended) ? data2.media_extended : [];
        const entries = list
          .filter((x) => x?.url)
          .map((x) => ({ url: x.url, quality: x.type === "image" ? "IMG" : "TW", isImage: x.type === "image" }));
        const found = await collectMedia(entries, `twitter_${statusId}`, maxBytes, errorsLog, "Twitter");
        if (found) return found;
      }
    } catch (e) {
      errorsLog?.push(`VxTwitter: ${e?.message || String(e)}`);
    }

    return null;
  }

  // --- 4. REDDIT (vxreddit + fallback redditez OpenGraph video & photo) ---
  async function resolveReddit(videoUrl, maxBytes, errorsLog) {
    const hosts = ["www.vxreddit.com", "www.redditez.com"];
    const cleanUrl = videoUrl.split("?")[0];

    for (const host of hosts) {
      try {
        const altUrl = cleanUrl.replace(/^https?:\/\/(?:www\.|m\.|old\.)?reddit\.com/i, `https://${host}`);
        const res = await fetch(altUrl, {
          headers: {
            "User-Agent": BOT_UA,
            Accept: "text/html,application/xhtml+xml",
          },
        });
        if (!res.ok) {
          errorsLog?.push(`${host}: HTTP ${res.status}`);
          continue;
        }

        const html = await res.text();
        const tags = extractOgTags(html);

        const videoCandidates = [
          ...(tags["og:video:secure_url"] || []),
          ...(tags["og:video"] || []),
          ...(tags["twitter:player:stream"] || []),
        ];

        for (const raw of videoCandidates) {
          const fullUrl = normalizeUrl(raw, `https://${host}`);
          if (!fullUrl) continue;
          const checked = await checkMediaStream(
            fullUrl,
            "RD",
            `reddit_${Date.now()}`,
            maxBytes,
            false
          );
          if (checked && !checked.tooLarge) return checked;
          if (checked?.tooLarge) errorsLog?.push(`${host}: video exceeds size limit`);
        }

        const imageCandidates = tags["og:image"] || [];
        for (const raw of imageCandidates) {
          const fullUrl = normalizeUrl(raw, `https://${host}`);
          if (!fullUrl) continue;
          const checked = await checkMediaStream(
            fullUrl,
            "IMG",
            `reddit_${Date.now()}`,
            maxBytes,
            true
          );
          if (checked && !checked.tooLarge) return checked;
        }
      } catch (e) {
        errorsLog?.push(`${host}: ${e?.message || String(e)}`);
      }
    }

    return null;
  }

  async function resolveBestMedia(videoUrl, profile, errorsLog) {
    if (YOUTUBE_REGEX.test(videoUrl)) {
      return await resolveYouTube(videoUrl, profile.maxBytes, errorsLog);
    }

    if (TIKTOK_REGEX.test(videoUrl)) {
      const tt = await resolveTikTok(videoUrl, profile.maxBytes, errorsLog);
      if (tt) return tt;
      errorsLog?.push("TikTok: no playable media under size limit");
      return null;
    }

    if (INSTAGRAM_REGEX.test(videoUrl)) {
      return await resolveInstagram(videoUrl, profile.maxBytes, errorsLog);
    }

    if (TWITTER_REGEX.test(videoUrl)) {
      return await resolveTwitter(videoUrl, profile.maxBytes, errorsLog);
    }

    if (REDDIT_REGEX.test(videoUrl)) {
      return await resolveReddit(videoUrl, profile.maxBytes, errorsLog);
    }

    errorsLog?.push(`Unsupported URL: ${videoUrl}`);
    return null;
  }

  // ===================== YOUTUBE : fusion MP4 fragmentes (video + audio) en JS pur =====================
  // <MUX-BEGIN>
  const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("");

  function base64FromBytes(bytes) {
    const parts = [];
    let chunk = "";
    const len = bytes.length;
    let i = 0;
    for (; i + 2 < len; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      chunk += B64_CHARS[n >> 18] + B64_CHARS[(n >> 12) & 63] + B64_CHARS[(n >> 6) & 63] + B64_CHARS[n & 63];
      if (chunk.length >= 65536) {
        parts.push(chunk);
        chunk = "";
      }
    }
    const rem = len - i;
    if (rem === 1) {
      const n = bytes[i] << 16;
      chunk += B64_CHARS[n >> 18] + B64_CHARS[(n >> 12) & 63] + "==";
    } else if (rem === 2) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
      chunk += B64_CHARS[n >> 18] + B64_CHARS[(n >> 12) & 63] + B64_CHARS[(n >> 6) & 63] + "=";
    }
    parts.push(chunk);
    return parts.join("");
  }

  function rd32(b, o) {
    return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  }

  function wr32(b, o, v) {
    b[o] = (v >>> 24) & 255;
    b[o + 1] = (v >>> 16) & 255;
    b[o + 2] = (v >>> 8) & 255;
    b[o + 3] = v & 255;
  }

  function fourcc(b, o) {
    return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  }

  function parseBoxes(b, start, end) {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = rd32(b, p);
      const type = fourcc(b, p + 4);
      let hdr = 8;
      if (size === 1) {
        if (p + 16 > end) break;
        size = rd32(b, p + 8) * 4294967296 + rd32(b, p + 12);
        hdr = 16;
      } else if (size === 0) {
        size = end - p;
      }
      if (size < hdr || p + size > end) break;
      out.push({ type, start: p, hdr, end: p + size });
      p += size;
    }
    if (p !== end) throw new Error("MP4 truncated or corrupt");
    return out;
  }

  function findBoxes(b, parent, type) {
    return parseBoxes(b, parent.start + parent.hdr, parent.end).filter((x) => x.type === type);
  }

  function findBox(b, parent, type) {
    return findBoxes(b, parent, type)[0] || null;
  }

  function makeBox(type, parts) {
    let len = 8;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    wr32(out, 0, len);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    let o = 8;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  function asciiBytes(s) {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function tkhdIdOffset(b, trak) {
    const tkhd = findBox(b, trak, "tkhd");
    if (!tkhd) throw new Error("MP4: tkhd missing");
    const p = tkhd.start + tkhd.hdr;
    return b[p] === 1 ? p + 20 : p + 12;
  }

  function readMdhdTimescale(b, trak) {
    const mdia = findBox(b, trak, "mdia");
    const mdhd = mdia && findBox(b, mdia, "mdhd");
    if (!mdhd) throw new Error("MP4: mdhd missing");
    const p = mdhd.start + mdhd.hdr;
    return rd32(b, b[p] === 1 ? p + 20 : p + 12);
  }

  function readInit(b) {
    const top = parseBoxes(b, 0, b.length);
    const moov = top.find((x) => x.type === "moov");
    if (!moov) throw new Error("MP4: moov missing");
    const mvhd = findBox(b, moov, "mvhd");
    const trak = findBox(b, moov, "trak");
    const mvex = findBox(b, moov, "mvex");
    if (!mvhd || !trak || !mvex) throw new Error("MP4: file is not fragmented");
    const trackId = rd32(b, tkhdIdOffset(b, trak));
    const trex = findBoxes(b, mvex, "trex").find((t) => rd32(b, t.start + t.hdr + 4) === trackId);
    if (!trex) throw new Error("MP4: trex missing");
    return { top, mvhd, trak, trex, trackId, timescale: readMdhdTimescale(b, trak) };
  }

  function readFragments(b, top, timescale) {
    const frags = [];
    for (let i = 0; i < top.length; i++) {
      if (top[i].type !== "moof") continue;
      let j = i + 1;
      while (j < top.length && top[j].type !== "mdat") j++;
      if (j >= top.length) throw new Error("MP4: mdat missing");
      const moof = top[i];
      const traf = findBox(b, moof, "traf");
      const tfhd = traf && findBox(b, traf, "tfhd");
      if (!tfhd) throw new Error("MP4: tfhd missing");
      // base_data_offset explicite (ancien style, sans default-base-is-moof) : a reecrire apres deplacement.
      const bases = [];
      for (const tf of findBoxes(b, moof, "traf")) {
        const th = findBox(b, tf, "tfhd");
        const q = th.start + th.hdr;
        if (rd32(b, q) & 1) bases.push({ off: q + 8, value: rd32(b, q + 8) * 4294967296 + rd32(b, q + 12) });
      }
      const tfdt = findBox(b, traf, "tfdt");
      let base = 0;
      if (tfdt) {
        const p = tfdt.start + tfdt.hdr;
        base = b[p] === 1 ? rd32(b, p + 4) * 4294967296 + rd32(b, p + 8) : rd32(b, p + 4);
      }
      // moof .. mdat restent contigus : les data_offset des trun (relatifs au moof) restent valides.
      frags.push({ moof, bases, start: moof.start, end: top[j].end, time: base / timescale });
      i = j;
    }
    return frags;
  }

  // Fusionne un MP4 fragmente video-seule et un MP4 fragmente audio-seul en un seul MP4 fragmente.
  function muxFragmentedMp4(videoBytes, audioBytes) {
    const v = readInit(videoBytes);
    const a = readInit(audioBytes);

    let audioId = a.trackId;
    if (audioId === v.trackId) audioId = v.trackId + 1;
    const nextId = Math.max(v.trackId, audioId) + 1;

    const vFrags = readFragments(videoBytes, v.top, v.timescale);
    const aFrags = readFragments(audioBytes, a.top, a.timescale);
    if (!vFrags.length || !aFrags.length) throw new Error("MP4: no fragments");

    // Renumerotation de la piste audio (en place dans le buffer audio, qu'on possede).
    wr32(audioBytes, tkhdIdOffset(audioBytes, a.trak), audioId);
    wr32(audioBytes, a.trex.start + a.trex.hdr + 4, audioId);
    for (const f of aFrags) {
      for (const traf of findBoxes(audioBytes, f.moof, "traf")) {
        const tfhd = findBox(audioBytes, traf, "tfhd");
        wr32(audioBytes, tfhd.start + tfhd.hdr + 4, audioId);
      }
    }

    const mvhd = videoBytes.slice(v.mvhd.start, v.mvhd.end);
    const mvhdPayload = v.mvhd.hdr;
    wr32(mvhd, mvhdPayload + (mvhd[mvhdPayload] === 1 ? 108 : 96), nextId);

    const moov = makeBox("moov", [
      mvhd,
      videoBytes.subarray(v.trak.start, v.trak.end),
      audioBytes.subarray(a.trak.start, a.trak.end),
      makeBox("mvex", [
        videoBytes.subarray(v.trex.start, v.trex.end),
        audioBytes.subarray(a.trex.start, a.trex.end),
      ]),
    ]);

    const u32 = (n) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
    const ftyp = makeBox("ftyp", [
      asciiBytes("isom"),
      u32(512),
      asciiBytes("isom"),
      asciiBytes("iso5"),
      asciiBytes("iso6"),
      asciiBytes("avc1"),
      asciiBytes("mp41"),
    ]);

    const pieces = [ftyp, moov];
    let pos = ftyp.length + moov.length;
    const addFragment = (buf, f) => {
      if (f.bases.length) {
        const delta = pos - f.start;
        for (const x of f.bases) {
          const nv = x.value + delta;
          wr32(buf, x.off, Math.floor(nv / 4294967296));
          wr32(buf, x.off + 4, nv >>> 0);
        }
      }
      pieces.push(buf.subarray(f.start, f.end));
      pos += f.end - f.start;
    };
    let i = 0;
    let j = 0;
    while (i < vFrags.length || j < aFrags.length) {
      const takeAudio = j < aFrags.length && (i >= vFrags.length || aFrags[j].time <= vFrags[i].time);
      if (takeAudio) {
        addFragment(audioBytes, aFrags[j]);
        j++;
      } else {
        addFragment(videoBytes, vFrags[i]);
        i++;
      }
    }

    let total = 0;
    for (const p of pieces) total += p.length;
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of pieces) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
  // <MUX-END>

  function xhrGetBytes(url, headers, job) {
    return new Promise((resolve, reject) => {
      job?.check();
      const xhr = new XMLHttpRequest();
      job?.xhrs.add(xhr);
      xhr.onloadend = () => job?.xhrs.delete(xhr);
      xhr.onabort = () => reject(new Error(CANCELLED));
      xhr.open("GET", url);
      xhr.responseType = "arraybuffer";
      for (const k of Object.keys(headers || {})) {
        try {
          xhr.setRequestHeader(k, headers[k]);
        } catch (_) {}
      }
      xhr.onload = () => {
        if (xhr.status === 200 || xhr.status === 206) {
          resolve({ bytes: new Uint8Array(xhr.response), status: xhr.status });
        } else {
          reject(new Error(`Download HTTP ${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during download"));
      xhr.ontimeout = () => reject(new Error("Download timed out"));
      xhr.send();
    });
  }

  async function downloadRanged(url, totalSize, ua, onBytes, job) {
    const CHUNK = 4 * MB;
    const out = new Uint8Array(totalSize);
    let pos = 0;
    while (pos < totalSize) {
      const end = Math.min(pos + CHUNK, totalSize) - 1;
      const r = await xhrGetBytes(url, { Range: `bytes=${pos}-${end}`, "User-Agent": ua }, job);
      if (r.status === 200 && pos === 0 && r.bytes.length === totalSize) {
        onBytes?.(r.bytes.length);
        return r.bytes;
      }
      if (!r.bytes.length) throw new Error("Empty download chunk");
      out.set(r.bytes.subarray(0, totalSize - pos), pos);
      pos += r.bytes.length;
      onBytes?.(r.bytes.length);
    }
    return out;
  }

  const YT_CLIENTS = [
    {
      name: "ANDROID",
      ua: "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip",
      id: "3",
      client: {
        clientName: "ANDROID",
        clientVersion: "20.10.38",
        androidSdkVersion: 30,
        osName: "Android",
        osVersion: "11",
        hl: "en",
        gl: "US",
      },
    },
    {
      name: "IOS",
      ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
      id: "5",
      client: {
        clientName: "IOS",
        clientVersion: "20.10.4",
        deviceMake: "Apple",
        deviceModel: "iPhone16,2",
        osName: "iPhone",
        osVersion: "18.3.2.22D82",
        hl: "en",
        gl: "US",
      },
    },
  ];

  // YouTube ne donne plus de MP4 video+audio direct : on prend un flux H.264 + un flux AAC separes,
  // qu'on fusionne ensuite localement (buildYouTubeFile).
  async function resolveYouTube(videoUrl, maxBytes, errorsLog) {
    const m = videoUrl.match(YOUTUBE_REGEX);
    if (!m) return null;
    const videoId = m[1];

    for (const c of YT_CLIENTS) {
      try {
        const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
          method: "POST",
          headers: {
            "User-Agent": c.ua,
            "Content-Type": "application/json",
            Origin: "https://www.youtube.com",
            "X-YouTube-Client-Name": c.id,
            "X-YouTube-Client-Version": c.client.clientVersion,
          },
          body: JSON.stringify({
            context: { client: c.client },
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        });
        if (!res.ok) {
          errorsLog?.push(`YouTube ${c.name}: HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        const status = data?.playabilityStatus?.status;
        if (status !== "OK") {
          errorsLog?.push(`YouTube ${c.name}: ${status} ${data?.playabilityStatus?.reason || ""}`.trim());
          continue;
        }

        const adaptive = (data?.streamingData?.adaptiveFormats || []).filter(
          (f) => f?.url && Number(f.contentLength) > 0
        );
        const audios = adaptive.filter((f) => /^audio\/mp4/i.test(f.mimeType || ""));
        const videos = adaptive
          .filter((f) => /^video\/mp4/i.test(f.mimeType || "") && /avc1/i.test(f.mimeType || ""))
          .filter((f) => Number(f.height || 0) <= 1080)
          .sort((x, y) => Number(y.height || 0) - Number(x.height || 0) || Number(y.bitrate || 0) - Number(x.bitrate || 0));

        if (!audios.length || !videos.length) {
          errorsLog?.push(`YouTube ${c.name}: no H.264/AAC mp4 streams`);
          continue;
        }

        // Doublage auto YouTube : plusieurs pistes audio par video. On prend toujours la bande originale
        // (displayName contient "original"), sinon la piste par defaut, en ignorant l'audiodescription.
        let audioPool = audios.filter((f) => !/descriptive/i.test(f.audioTrack?.displayName || ""));
        if (!audioPool.length) audioPool = audios;
        if (audioPool.some((f) => f.audioTrack)) {
          const original = audioPool.filter((f) => /original/i.test(f.audioTrack?.displayName || ""));
          const defaults = audioPool.filter((f) => f.audioTrack?.audioIsDefault);
          audioPool = original.length ? original : defaults.length ? defaults : audioPool;
        }
        const audio =
          audioPool.find((f) => Number(f.itag) === 140) ||
          audioPool.slice().sort((x, y) => Number(y.bitrate || 0) - Number(x.bitrate || 0))[0];
        const audioSize = Number(audio.contentLength);
        const budget = (maxBytes - audioSize) * 0.99;
        const video = videos.find((f) => Number(f.contentLength) <= budget);
        if (!video) {
          errorsLog?.push("YouTube: video exceeds size limit");
          return null;
        }

        return {
          youtube: true,
          ua: c.ua,
          maxBytes,
          video: { url: video.url, size: Number(video.contentLength), itag: video.itag },
          audio: { url: audio.url, size: audioSize, itag: audio.itag },
          quality: video.qualityLabel || `${video.height}p`,
          filename: `youtube_${videoId}.mp4`,
          mimeType: "video/mp4",
          isImage: false,
        };
      } catch (e) {
        errorsLog?.push(`YouTube ${c.name}: ${e?.message || String(e)}`);
      }
    }
    return null;
  }

  // <FILE-BEGIN>
  // Discord (nouvelle architecture RN) n'expose pas ses modules natifs dans NativeModules :
  // on essaie plusieurs voies d'acces (nativeModuleProxy, TurboModule, NativeModules).
  function getNativeModuleByName(RN, name) {
    const tries = [
      () => globalThis.nativeModuleProxy?.[name],
      () => globalThis.__turboModuleProxy?.(name),
      () => RN?.TurboModuleRegistry?.get?.(name),
      () => RN?.NativeModules?.[name],
    ];
    for (const t of tries) {
      try {
        const m = t();
        if (m) return m;
      } catch (_) {}
    }
    return null;
  }

  // Ecrit un fichier temporaire via le module natif de fichiers (le nom varie selon la version de l'app).
  async function writeTempFile(RN, relName, base64, diag) {
    const names = ["NativeFileModule", "DCDFileManager", "RTNFileManager", "RNFSManager"];

    for (const name of names) {
      const mod = getNativeModuleByName(RN, name);
      if (!mod) {
        diag.push(`${name}: absent`);
        continue;
      }
      if (typeof mod.writeFile !== "function") {
        diag.push(`${name}: present but no writeFile`);
        continue;
      }

      // Style RNFS : writeFile(cheminAbsolu, base64, options)
      if (name === "RNFSManager") {
        const base = mod.RNFSCachesDirectoryPath || mod.CachesDirectoryPath || mod.RNFSDocumentDirectoryPath;
        if (base) {
          try {
            await mod.writeFile(`${base}/${relName}`, base64, {});
            return {
              uri: `file://${base}/${relName}`,
              remove: async () => {
                try {
                  await mod.unlink?.(`${base}/${relName}`);
                } catch (_) {}
              },
            };
          } catch (e) {
            diag.push(`${name}.writeFile: ${e?.message || e}`);
          }
        }
        continue;
      }

      // Style Discord : writeFile(dossier, chemin, donnees, encodage)
      let consts = {};
      try {
        if (typeof mod.getConstants === "function") consts = mod.getConstants() || {};
      } catch (e) {
        diag.push(`${name}.getConstants: ${e?.message || e}`);
      }
      const constKeys = Object.keys(consts).join(",");

      for (const dir of ["cache", "documents"]) {
        try {
          const ret = await mod.writeFile(dir, relName, base64, "base64");
          const base =
            dir === "documents"
              ? consts.DocumentsDirPath || consts.DocumentDirectoryPath
              : consts.CacheDirPath || consts.CachesDirPath || consts.CachesDirectoryPath || consts.CacheDirectoryPath;
          const path =
            typeof ret === "string" && ret.includes("/") ? ret : base ? `${base}/${relName}` : null;
          if (!path) {
            diag.push(`${name}.writeFile(${dir}) ok but no base path (constants: ${constKeys || "none"})`);
            try {
              await mod.removeFile?.(dir, relName);
            } catch (_) {}
            continue;
          }
          return {
            uri: path.startsWith("file://") ? path : `file://${path}`,
            remove: async () => {
              try {
                await mod.removeFile?.(dir, relName);
              } catch (_) {}
            },
          };
        } catch (e) {
          diag.push(`${name}.writeFile(${dir}): ${e?.message || e}`);
        }
      }
    }

    throw new Error(`No usable file module (${diag.join(" / ")})`);
  }
  // Supprime les fichiers temporaires laisses par une fermeture de l'app pendant un envoi.
  async function cleanupTempFiles(RN) {
    for (const name of ["NativeFileModule", "DCDFileManager", "RTNFileManager", "RNFSManager"]) {
      const mod = getNativeModuleByName(RN, name);
      if (!mod) continue;
      for (let i = 0; i < TEMP_SLOTS; i++) {
        if (name === "RNFSManager") {
          const base = mod.RNFSCachesDirectoryPath || mod.CachesDirectoryPath || mod.RNFSDocumentDirectoryPath;
          try {
            if (base) await mod.unlink?.(`${base}/${tempName(i)}`);
          } catch (_) {}
          continue;
        }
        for (const dir of ["cache", "documents"]) {
          try {
            await mod.removeFile?.(dir, tempName(i));
          } catch (_) {}
        }
      }
    }
  }
  // <FILE-END>

  async function buildYouTubeFile(info, RN, errorsLog, job) {
    const total = info.video.size + info.audio.size;
    let done = 0;
    const onBytes = (n) => {
      done += n;
      setProgress(`Downloading ${Math.min(100, Math.floor((done * 100) / total))}%`);
    };
    setProgress("Downloading 0%");
    const [video, audio] = await Promise.all([
      downloadRanged(info.video.url, info.video.size, info.ua, onBytes, job),
      downloadRanged(info.audio.url, info.audio.size, info.ua, onBytes, job),
    ]);
    setProgress("Merging...");
    await nextTick();
    job.check();
    const merged = muxFragmentedMp4(video, audio);
    if (merged.length > info.maxBytes) {
      throw new Error(`Merged file too large (${(merged.length / MB).toFixed(1)}MB)`);
    }
    setProgress("Preparing file...");
    await nextTick();
    job.check();
    const b64 = base64FromBytes(merged);
    const diag = [];
    let slot = 0;
    while (slot < TEMP_SLOTS && busySlots.has(slot)) slot++;
    if (slot === TEMP_SLOTS) throw new Error("Too many uploads at once");
    busySlots.add(slot);
    let file;
    try {
      file = await writeTempFile(RN, tempName(slot), b64, diag);
    } catch (e) {
      busySlots.delete(slot);
      errorsLog?.push(`YouTube write: ${e?.message || e}`);
      throw e;
    }
    const remove = async () => {
      await file.remove();
      busySlots.delete(slot);
    };
    if (job.cancelled) {
      await remove();
      job.check();
    }
    return {
      streamUrl: file.uri,
      mimeType: "video/mp4",
      filename: info.filename,
      sizeBytes: merged.length,
      quality: info.quality,
      isImage: false,
      remove,
    };
  }

  // Recupere le "reply" (message_reference) et allowed_mentions du message d'origine,
  // fournis par Discord dans les arguments de sendMessage (params), pour les rejouer dans l'upload.
  function buildReplyPayload(channelId, message, extraArgs) {
    const out = {};
    try {
      const sources = [...(extraArgs || []), message].filter((o) => o && typeof o === "object");
      for (const o of sources) {
        const ref = o.messageReference || o.message_reference;
        if (ref && typeof ref === "object" && !out.message_reference) {
          const mid = ref.message_id ?? ref.messageId;
          if (mid) {
            const ref2 = {
              message_id: String(mid),
              channel_id: String(ref.channel_id ?? ref.channelId ?? channelId),
              fail_if_not_exists: false,
            };
            const gid = ref.guild_id ?? ref.guildId;
            if (gid) ref2.guild_id = String(gid);
            out.message_reference = ref2;
          }
        }
        const am = o.allowedMentions || o.allowed_mentions;
        if (am && typeof am === "object" && !out.allowed_mentions) {
          const am2 = {};
          if (Array.isArray(am.parse)) am2.parse = am.parse;
          if (Array.isArray(am.users)) am2.users = am.users;
          if (Array.isArray(am.roles)) am2.roles = am.roles;
          const ru = am.replied_user ?? am.repliedUser;
          if (typeof ru === "boolean") am2.replied_user = ru;
          if (Object.keys(am2).length) out.allowed_mentions = am2;
        }
      }
    } catch (_) {}
    return out;
  }

  function uploadToDiscord(channelId, files, extraText, TokenStore, labelMB, replyPayload, job) {
    return new Promise((resolve, reject) => {
      const token = TokenStore?.getToken?.();
      if (!token) {
        reject(new Error("Missing Discord auth token"));
        return;
      }

      if (job.cancelled) {
        reject(new Error(CANCELLED));
        return;
      }

      const form = new FormData();
      files.forEach((f, i) => {
        form.append(`files[${i}]`, {
          uri: f.streamUrl,
          type: f.mimeType || "video/mp4",
          name: f.filename,
        });
      });

      const payload = {
        content: extraText || "",
        attachments: files.map((f, i) => ({ id: String(i), filename: f.filename })),
        ...(replyPayload || {}),
      };
      form.append("payload_json", JSON.stringify(payload));

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `https://discord.com/api/v9/channels/${channelId}/messages`);
      xhr.setRequestHeader("Authorization", token);
      job.xhrs.add(xhr);
      xhr.onloadend = () => job.xhrs.delete(xhr);
      xhr.onabort = () => reject(new Error(CANCELLED));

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

      try {
        if (xhr.upload) {
          xhr.upload.onprogress = (e) => {
            if (e && e.lengthComputable && e.total > 0) {
              setProgress(`Uploading ${Math.min(100, Math.floor((e.loaded * 100) / e.total))}%`);
            }
          };
        }
      } catch (_) {}
      setProgress("Uploading...");

      xhr.onerror = () => reject(new Error("Network error during upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out"));
      xhr.send(form);
    });
  }

  exports.default = plugin({
    start({ cleanup, plugin: self }) {
      const React = valenced.react.React;
      const RN = valenced.react.ReactNative;
      const { View, Text, Pressable, Animated, Easing, StyleSheet, NativeModules } = RN;
      const finders = valenced.modules.finders;
      const patcher = valenced.patcher;
      const Design = valenced.discord.design.Design;

      let TokenStore = null;
      let UserStore = null;
      let MessageActions = null;
      let origSendMessage = null;
      const clipCandidates = [];

      function registerClip(mod) {
        if (mod && !clipCandidates.includes(mod)) {
          clipCandidates.push(mod);
        }
      }

      registerClip(RN?.Clipboard);
      registerClip(NativeModules?.Clipboard);
      registerClip(NativeModules?.RNCClipboard);
      registerClip(NativeModules?.RNClipboard);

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

      const unsubClip1 = finders.getModules(
        finders.filters.withProps("setString"),
        registerClip
      );
      cleanup(unsubClip1);

      const unsubClip2 = finders.getModules(
        finders.filters.withProps("setClipboard"),
        registerClip
      );
      cleanup(unsubClip2);

      async function copyToClipboard(text) {
        const str = String(text || "");
        if (!str) return false;

        for (const mod of clipCandidates) {
          for (const fnName of ["setString", "setClipboard", "copy", "writeText"]) {
            try {
              if (typeof mod?.[fnName] === "function") {
                const ret = mod[fnName](str);
                if (ret && typeof ret.then === "function") await ret;
                return true;
              }
            } catch (_) {}
          }
        }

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
        cancel: {
          color: "#FA777C",
          fontSize: 13,
          fontWeight: "700",
          marginLeft: 12,
        },
      });

      function SendingBadge({ job }) {
        const spin = React.useRef(new Animated.Value(0)).current;
        const [label, setLabel] = React.useState(progressText);

        React.useEffect(() => {
          progressSubs.add(setLabel);
          setLabel(progressText);
          return () => {
            progressSubs.delete(setLabel);
          };
        }, []);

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
              children: label,
            }),
            jsx(Pressable, {
              onPress: () => job.cancel(),
              hitSlop: 12,
              children: jsx(Text, { style: styles.cancel, children: "Cancel" }),
            }),
          ],
        });
      }

      const ToastActionCreators = valenced.discord?.actions?.ToastActionCreators;
      const icon = valenced.utils?.discord?.lookupGeneratedIconComponent?.("DownloadIcon");

      function showSendingToast(job) {
        try {
          ToastActionCreators?.open?.("video-shrink-sending", {
            text: jsx(SendingBadge, { job }),
            variant: "default",
            duration: 120000,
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

      // Renvoie le message tel quel : appel direct de la fonction d'origine avec TOUS ses arguments
      // (waitForChannel, params de reponse, etc.), sans repasser par notre interception.
      async function sendNormally(channelId, originalMessage, extraArgs = []) {
        try {
          if (origSendMessage) {
            await Reflect.apply(origSendMessage, MessageActions, [channelId, originalMessage, ...extraArgs]);
            return true;
          }
          if (MessageActions?.sendMessage) {
            await MessageActions.sendMessage(
              channelId,
              { ...originalMessage, __videoShrinkBypass: true },
              ...extraArgs
            );
            return true;
          }
        } catch (err) {
          const copied = await copyToClipboard(`[Video Shrink] send link failed: ${err?.message || String(err)}`);
          showDoneToast(copied ? "Send failed (error copied)" : "Send failed", "critical");
          return false;
        }
        return false;
      }

      async function processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs = []) {
        const jobKey = `${channelId}:${videoUrl}`;
        if (activeJobs.has(jobKey)) return;
        const job = createJob();
        activeJobs.set(jobKey, job);

        const profile = getNitroUploadProfile(UserStore);
        const errorsLog = [];
        let tempFile = null;
        setProgress("Preparing...");
        showSendingToast(job);

        try {
          let result = await Promise.race([resolveBestMedia(videoUrl, profile, errorsLog), job.whenCancelled]);
          job.check();
          if (!result) {
            // Trop gros pour la limite d'upload : ce n'est pas une erreur, on propose d'envoyer le lien.
            if (errorsLog.some((e) => /size limit/i.test(e))) {
              hideSendingToast();
              promptTooLarge(channelId, originalMessage, extraArgs, profile);
              return;
            }
            const detail = errorsLog.length
              ? errorsLog.join(" | ")
              : `No media found for ${videoUrl}`;
            const copied = await copyToClipboard(`[Video Shrink] ${detail}`);
            hideSendingToast();
            if (originalMessage) {
              sendNormally(channelId, originalMessage, extraArgs);
            }
            showDoneToast(copied ? "Sent link (error copied)" : "Sent link", "default");
            return;
          }

          if (result.youtube) {
            await tempCleanup;
            tempFile = await buildYouTubeFile(result, RN, errorsLog, job);
            result = tempFile;
          }
          const files = Array.isArray(result) ? result : [result];

          await uploadToDiscord(
            channelId,
            files,
            remainingText || "",
            TokenStore,
            profile.labelMB,
            buildReplyPayload(channelId, originalMessage, extraArgs),
            job
          );

          hideSendingToast();
          const notes = [];
          if (result.skipped) notes.push(`${result.skipped} too large`);
          if (result.truncated) notes.push(`first ${MAX_FILES} only`);
          showDoneToast(notes.length ? `Sent (${notes.join(", ")})` : "Sent", "success");
        } catch (err) {
          const msg = err?.message || String(err);
          if (job.cancelled) {
            hideSendingToast();
            showDoneToast("Cancelled", "default");
            return;
          }
          if (/HTTP 413/i.test(msg)) {
            hideSendingToast();
            promptTooLarge(channelId, originalMessage, extraArgs, profile);
            return;
          }
          const extra = errorsLog.length ? ` (${errorsLog.join(" | ")})` : "";
          const copied = await copyToClipboard(`[Video Shrink] ${msg}${extra}`);
          hideSendingToast();
          if (originalMessage) {
            sendNormally(channelId, originalMessage, extraArgs);
          }
          showDoneToast(copied ? "Sent link (error copied)" : "Sent link", "critical");
          self.reportError?.(err);
        } finally {
          activeJobs.delete(jobKey);
          try {
            await tempFile?.remove?.();
          } catch (_) {}
        }
      }

      // Le meme lien est renvoye pendant que son upload tourne encore.
      function promptRunning(channelId, originalMessage, job, extraArgs) {
        const { AlertModal, AlertActionButton, Text: DText } = Design;
        const actions = valenced.discord?.actions?.AlertActionCreators;
        const key = "video-shrink-running";
        if (!AlertModal || !AlertActionButton || !actions?.openAlert) {
          sendNormally(channelId, originalMessage, extraArgs);
          return;
        }
        const button = (text, variant, run) =>
          jsx(
            AlertActionButton,
            {
              text,
              variant,
              onPress: () => {
                try {
                  (actions.dismissAlert || actions.closeAlert)?.call(actions, key);
                } catch (_) {}
                run?.();
              },
            },
            text
          );
        actions.openAlert(
          key,
          jsx(AlertModal, {
            title: "Already uploading",
            extraContent: jsx(DText, {
              variant: "text-sm/normal",
              children: "This link is still being uploaded in this channel.",
            }),
            actions: jsx(Fragment, {
              children: [
                button("Cancel Upload", "primary", () => job.cancel()),
                button("Send Link", "secondary", () => sendNormally(channelId, originalMessage, extraArgs)),
                button("Keep Uploading", "secondary"),
              ],
            }),
          })
        );
      }

      function promptTooLarge(channelId, originalMessage, extraArgs, profile) {
        const AlertModal = Design.AlertModal;
        const AlertActionButton = Design.AlertActionButton;
        const DText = Design.Text;
        const AlertActionCreators = valenced.discord?.actions?.AlertActionCreators;
        const closeTooLarge = () => {
          try {
            const fn = AlertActionCreators?.dismissAlert || AlertActionCreators?.closeAlert;
            fn?.call(AlertActionCreators, "video-shrink-toolarge");
          } catch (_) {}
        };

        if (!AlertModal || !AlertActionButton || !AlertActionCreators?.openAlert) {
          sendNormally(channelId, originalMessage, extraArgs);
          showDoneToast("Too large - sent link instead", "default");
          return;
        }

        AlertActionCreators.openAlert(
          "video-shrink-toolarge",
          jsx(AlertModal, {
            title: "Media too large",
            extraContent: jsx(DText, {
              variant: "text-sm/normal",
              children: `This media is bigger than your upload limit (${profile.labelMB}, ${profile.tierName}), so it can't be uploaded as a file. Send the link instead?`,
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: "Send Link",
                    variant: "primary",
                    onPress: () => {
                      closeTooLarge();
                      sendNormally(channelId, originalMessage, extraArgs);
                    },
                  },
                  "too-large-send-link"
                ),
                jsx(
                  AlertActionButton,
                  {
                    text: "Cancel",
                    variant: "secondary",
                    onPress: closeTooLarge,
                  },
                  "too-large-cancel"
                ),
              ],
            }),
          })
        );
      }

      function promptUploadChoice(channelId, originalMessage, videoUrl, remainingText, extraArgs = []) {
        const AlertModal = Design.AlertModal;
        const AlertActionButton = Design.AlertActionButton;
        const Text = Design.Text;
        const AlertActionCreators = valenced.discord?.actions?.AlertActionCreators;
        const closePrompt = () => {
          try {
            const fn = AlertActionCreators?.dismissAlert || AlertActionCreators?.closeAlert;
            fn?.call(AlertActionCreators, "video-shrink-prompt");
          } catch (_) {}
        };

        if (!AlertModal || !AlertActionButton || !AlertActionCreators?.openAlert) {
          processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs);
          return;
        }

        AlertActionCreators.openAlert(
          "video-shrink-prompt",
          jsx(AlertModal, {
            title: "Media Link Detected",
            extraContent: jsx(Text, {
              variant: "text-sm/normal",
              children: "Upload this video/photo directly as a file, or send the link normally?",
            }),
            actions: jsx(Fragment, {
              children: [
                jsx(
                  AlertActionButton,
                  {
                    text: "Upload Media",
                    variant: "primary",
                    onPress: () => {
                      closePrompt();
                      processAndSend(channelId, videoUrl, remainingText, originalMessage, extraArgs);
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
                      closePrompt();
                      sendNormally(channelId, originalMessage, extraArgs);
                    },
                  },
                  "send-normal"
                ),
              ],
            }),
          })
        );
      }

      const tempCleanup = cleanupTempFiles(RN).catch(() => {});
      cleanup(() => {
        for (const job of activeJobs.values()) job.cancel();
      });

      const unsubMessages = finders.getModules(
        finders.filters.withProps("sendMessage", "editMessage"),
        (mod) => {
          MessageActions = mod;
          const unpatch = patcher.instead(mod, "sendMessage", function (args, orig) {
            origSendMessage = orig;
            const channelId = args && args[0];
            const message = args && args[1];
            const content = message?.content;

            if (typeof content === "string" && !message?.__videoShrinkBypass) {
              const match = content.match(VIDEO_URL_REGEX);
              if (match) {
                const videoUrl = match[0];
                const remainingText = content.replace(videoUrl, "").trim();
                const running = activeJobs.get(`${channelId}:${videoUrl}`);
                if (running) promptRunning(channelId, message, running, args.slice(2));
                else promptUploadChoice(channelId, message, videoUrl, remainingText, args.slice(2));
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