<div align="center">
  <img src="../../assets/icons/StickerIcon.png" alt="GIF &amp; Sticker Draft" width="72">
  <h1>GIF &amp; Sticker Draft</h1>
  <p>Holds GIFs in the input bar and stickers as draft attachments before sending.</p>
</div>

---

## Install

Add this plugin source in Valenced, then enable **GIF & Sticker Draft**:

```text
[https://zzz4.github.io/valenced-plugins/index.json](https://zzz4.github.io/valenced-plugins/index.json)
```

## How it works

### GIFs
* Instead of sending immediately, picking a GIF drops its link (with a trailing space) into the message input bar so you can add text or send it when ready.
* Applies when sending a single supported GIF link with no attachments:
  * **Tenor** (`tenor.com/view/...`, `media*.tenor.com`, `c.tenor.com`)
  * **Giphy** (`giphy.com`, `media*.giphy.com`)
  * **Klipy** (`klipy.com`, `static.klipy.com`)
  * **Discord CDN** (`media.discordapp.net` / `cdn.discordapp.com` ending in `.gif` or `.mp4`)
* Hitting send again sends the message normally.

### Stickers
* Picking a single sticker with an empty message box adds it to the draft attachment strip (after a short 300 ms delay so the picker's draft save finishes first).
* Remove it anytime with the `×` button like a regular attachment.
* **Previews:**
  * **PNG / APNG / GIF stickers** render directly from `cdn.discordapp.com`.
  * **Lottie stickers** download their `.json` animation from Discord (cached in memory) and play smoothly inside the draft thumbnail via the native `LottieAnimationView` component. If loading fails, it falls back to the placeholder thumbnail.
* **Sending:** Up to **3** held stickers are converted back into real Discord stickers when you send — either standalone with your text, or alongside other attached files.

## Settings

| Setting | Default | Description |
| :--- | :---: | :--- |
| **GIFs** | `On` | Put supported GIF links in the input bar instead of sending immediately |
| **Stickers** | `On` | Add picked stickers as draft attachments |

* Turning **both** toggles off prompts you to disable the plugin when you leave the settings screen.
* **Diagnostics:** Long-press the empty space below the switches in Settings to inspect the last 8 intercepted calls (call shapes only — message text is never logged).

## Notes

* Sending multiple stickers at once or picking a sticker while `sendStickers` already carries message content bypasses interception and sends normally.
* Animated Lottie previews rely on Discord's internal `ImageThumbnail` and `LottieAnimationView` components and may require an update if Discord changes them.

---

<div align="center">
  <a href="../../README.md">← Back to all plugins</a> · <a href="https://github.com/zzz4/valenced-plugins/issues">Report a bug</a>
</div>
