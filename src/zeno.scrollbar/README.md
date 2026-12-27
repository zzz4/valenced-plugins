[← All plugins](https://github.com/zzz4/valenced-plugins#readme)

# <img src="../../assets/icons/ArrowsUpDownIcon.png" width="20" alt=""> Scrollbar

Adds a draggable scrollbar to chats, the server list, the DM list and most other lists.

<p align="center">
  <img src="../../assets/cards/scrollbar.svg" alt="Scrollbar preview" width="440">
</p>

## How to use

Drag the bar on the right. In chats, a bubble shows the date of the messages you pass.

## Settings

| Setting | What it does | Default |
| --- | --- | --- |
| **Smooth scroll** | The chat glides to where you drag, instead of sticking to your finger | Off |
| **Motion blur** | Slightly blurs fast smooth scrolls (Android 12 or newer) | On |
| **Always visible** | Keeps the bar on screen, dimmed when you don't scroll | On |
| **Touch area** | Makes the bar easier or harder to grab, from Tiny to Large | Normal |

## Good to know

- On Android, chats move pixel by pixel thanks to `plugin.jar`, built from [`native`](native) with `native/build.sh`. Restart Valenced after installing or updating.

---

Found a bug or have an idea? [Open an issue](https://github.com/zzz4/valenced-plugins/issues).
