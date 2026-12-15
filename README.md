# Valenced Plugins

**A collection of custom plugins for Valenced by [zeno](https://github.com/zzz4).**

## Installation

Add this repository in Valenced via **Settings → General → Plugins → Add Repository**:

```text
[https://zzz4.github.io/valenced-plugins/](https://zzz4.github.io/valenced-plugins/)

```

*(Direct index URL: `https://zzz4.github.io/valenced-plugins/index.json`)*

---

## What's Inside

| Plugin | Version | About |
| --- | --- | --- |
| **[Video Shrink](https://www.google.com/search?q=./src/video-shrink)** (`zeno.video-shrink`) | `1.8.5` | Turns TikTok, Instagram, Twitter/X, Reddit, and YouTube links into direct file uploads tailored to your Discord Nitro limit. |

### Video Shrink Details

* **Supported platforms:**
* **TikTok:** Videos (no watermark) and photo slideshows
* **Instagram:** Reels, videos, and photos
* **Twitter / X:** Videos, GIFs, and photos
* **Reddit:** Videos (with audio) and images
* **YouTube:** Shorts, `watch?v=`, `live/`, and `youtu.be` links (downloads H.264 video up to 1080p + original audio track, then muxes them into an MP4 directly on your device)


* **Smart Nitro detection:** Automatically scales the max file size to **20 MB** (Free), **50 MB** (Nitro Basic / Classic), or **1 GB** (Nitro) and picks the highest quality that fits without re-encoding.
* **Fallback & diagnostics:** Prompts you to send the link normally if the media is too large, and automatically copies error details to your clipboard if anything fails.
