[← All plugins](https://github.com/zzz4/valenced-plugins#readme)

# <img src="../../assets/icons/ScreenIcon.png" width="20" alt=""> Stream Preview

Shows what you're streaming, instead of the black "You're sharing your screen!" tile. Also keeps the previews of other people's streams fresh, without joining.

<p align="center">
  <img src="../../assets/cards/stream-preview.svg" alt="Stream Preview preview" width="440">
</p>

## How to use

Share your screen in a voice channel: the preview shows up in your stream's tile. Tap the eye at the top of the tile to hide it. Your choice is remembered.

For other people's streams, open their voice channel without joining. The picture refreshes every minute, and the eye in its corner opens it full screen.

## Good to know

- To watch an app live, share only that app and open it in split screen with Discord. Otherwise Discord covers it, and the preview says **Paused**.
- When you share the whole screen, the tile shows Discord itself while you're on it, like a mirror.
- The preview is as sharp as the stream, up to 1440 pixels on the long side.
- Before you join, Discord only gives a picture of a stream, which the streamer's app sends from time to time. Live video needs you to join. Some streams have no picture.
- The preview of your own stream is Android only. The images come from the stream itself and stay on your phone, read by `plugin.jar`, built from [`native`](native) with `native/build.sh`.

---

Found a bug or have an idea? [Open an issue](https://github.com/zzz4/valenced-plugins/issues).
