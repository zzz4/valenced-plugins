# valenced-plugins

Custom plugins for Valenced.

## Install

Add this repository URL as a plugin source in Valenced:

```
https://zzz4.github.io/valenced-plugins/index.json
```

## Plugins

### Video Shrink (`zeno.video-shrink`)

Turns media links into real uploads. When you send a link, a prompt lets you choose between uploading the video/photo as a file or sending the link normally.

- **Supported:** TikTok (videos and photo slideshows), Instagram, Twitter/X, Reddit and YouTube (Shorts, watch links, youtu.be).
- **Upload limit detected from your Nitro tier:** 20MB (Free), 50MB (Nitro Basic / Classic), 1GB (Nitro).
- **Best quality that fits:** it picks the highest quality available that stays under your limit. It does not re-encode, so long videos may not fit.
- **YouTube:** downloads an H.264 video stream (up to 1080p) and the original audio track (not the auto-dub), then merges them into a single MP4 on your device before uploading.
- **Progress:** the toast shows the current step (Downloading, Merging, Uploading) with a percentage.
- **Multiple photos:** slideshows, carousels and multi-photo tweets are sent in one message (up to 10 files).
- **Cancel:** tap Cancel on the progress toast, or send the same link again.
- **Replies kept:** if you were replying to a message, the uploaded file is sent as a reply too.
- **Too large or failed:** you are offered to send the link instead. Errors are copied to the clipboard.

### Always Ping Replies (`zeno.reply-ping-highlight`)

Treats every reply to your messages as a ping, even when the sender turned the reply mention off: mention highlight, red badge on the channel and server, and a lightweight persistent inbox entry with jump-to-message. No inbox entry in DMs, in muted channels or servers, or while in Do Not Disturb. Push notifications are decided by Discord's servers and are not affected.

## Repository layout

- `src/<plugin>/` : plugin source (`manifest.json`, `index.js`)
- `pool/` : zipped releases (`<id>@<version>.zip`)
- `build-index.py` : regenerates `index.json` from the zips in `pool/`