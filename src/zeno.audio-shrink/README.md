[← All plugins](https://github.com/zzz4/valenced-plugins#readme)

# <img src="../../assets/icons/MusicIcon.png" width="20" alt=""> Audio Shrink

Converts songs that are over your upload limit to Opus, without another app.

<p align="center">
  <img src="../../assets/cards/audio-shrink.svg" alt="Audio Shrink preview" width="440">
</p>

## How to use

Attach a song from the **+** button. If it's too big, choose **Convert and attach** or **Attach the original**. You can follow the conversion and cancel it.

## Settings

| Setting | What it does | Default |
| --- | --- | --- |
| **Ask before converting** | When off, songs are converted right away | On |
| **Include smaller lossless files** | Also offers it for FLAC and WAV that fit your limit | Off |

## Good to know

- Your limit is detected from your plan and the server's boosts.
- Needs Android 10 or newer. The conversion happens on your phone, by `plugin.jar`, built from [`native`](native) with `native/build.sh`.
- Songs are sent at 160 kbps, or less when a long one needs it to fit.
- The title, artist and album are kept, the cover isn't. Your original file doesn't change.

---

Found a bug or have an idea? [Open an issue](https://github.com/zzz4/valenced-plugins/issues).
