<div align="center">

# Zeno's Plugins

Custom plugins for **Valenced**.

</div>

## Install

Add this plugin source in Valenced:

```
https://zzz4.github.io/valenced-plugins/index.json
```

## Overview

| Plugin | What it does |
|---|---|
| **Always Ping Replies** | Every reply to you counts as a ping |
| **QuickMessages** | Saved shortcuts in the input bar |
| **Raw Markdown** | Show chosen formatting as raw text |
| **Video Shrink** | Social links sent as real files |
| **Join Soundboard** | Plays a sound when you join voice |
| **Scrollbar** | Draggable scrollbar on chats and lists |
| **Game Activity Toggle** | One-tap toggle in the YouBar |
| **Update Guard** | Disables unofficial plugins after updates |

## Details

### Chat

<details>
<summary><b>Always Ping Replies</b></summary>

- Works even if the sender turned the reply mention off.
- Highlight, red badge, and an inbox entry with jump to message (kept 7 days).
- Skipped in DMs, muted channels/servers and Do Not Disturb.
- Does not change push notifications.

</details>

<details>
<summary><b>QuickMessages</b></summary>

- Adds a `✦` button in the chat input bar to create, edit, and send saved shortcuts (text, emojis, GIF URLs, and stickers).
- Create shortcuts manually (with multi-part editing) or import them from a Discord message link (edit or delete anytime).
- Instant send enabled by default (`autoSend`) with an optional confirmation prompt, native sticker sending (up to 3 per message; required to attach stickers), and toast feedback when finished.
- Settings with a live preview: hold and drag to reorder the button (including after the Voice button), adjust spacing (`0–24 px`, `10 px` native default) with reset, and toggle **Send immediately**, **Confirm auto-send**, **Attach stickers**, and **Send parts separately**.
- Auto-translates the UI to match your Discord language (13 languages, English fallback).

</details>

<details>
<summary><b>Raw Markdown</b></summary>

- Pick which formatting rules to show as raw text. All toggles are enabled by default; turn one off to keep Discord's normal formatting.
- **Text Formatting**: Italic (`*text*` / `_text_`), Bold (`**text**`), Underline (`__text__`), Strikethrough (`~~text~~`), and Spoiler (`||text||`). Combined styles (like `***bold italic***` or `__**underline bold**__`) follow the individual toggles.
- **Organizational**: Headers (`#`, `##`, `###`), Subtext (`-#`), Masked Links (`[label](https://...)`), Unordered Lists (`-` / `*`), and Ordered Lists (`1.`).
- **Code & Quotes**: Inline Code (`` `code` ``), Code Blocks (```` ```code``` ````), single-line Block Quotes (`>`), and multi-line Block Quotes (`>>>`).
- Settings show a raw-to-formatted preview under each toggle.
- Applies to Discord's Markdown rule sets (messages, topics, guild events, and previews) with automatic retry if modules load late. Reopening a channel refreshes already cached messages.

</details>

### Media & Voice

<details>
<summary><b>Video Shrink</b></summary>

- Prompt on each link: upload as file or send the link.
- Picks the best quality under your limit (20 MB Free, 50 MB Basic, 1 GB Nitro). No re-encode.
- Too big: choose a lower quality or send the link.
- TikTok: codec probing to avoid HEVC playback freezes, plus SD/HD fallback.
- YouTube: up to 1080p, original audio, merged on device.
- Pixiv: SFW, R-18, multi-page posts (up to 10 per message), and ugoira animations (GIF or MP4, with Original/600px choice when **Ask for quality** is enabled).
- Replies are kept. Cancel from the toast or by sending the link again.
- Settings: per-platform toggles, **Pixiv animations as video**, and **Ask for quality**.
- Uses tikwm, lovetik, eeinstagram, fxtwitter, vxtwitter, vxreddit, redditez, and Pixiv endpoints to fetch media.

</details>

<details>
<summary><b>Join Soundboard</b></summary>

- Requires Valenced 1.4.0 or newer.
- Discord-style picker: favorites, recent, default, Nitro and server sounds, with swipe between pages and search.
- Tap a sound to select it, hold to preview it locally.
- Adjustable delay before playing (0, 0.3, 0.5, 0.8, 1.2 or 2 s).
- Without Nitro, only default Discord sounds can be selected. If you lose Nitro, a server or Nitro sound is paused.
- Follows your Discord language (13 languages, English fallback).

</details>

### Interface & Tools

<details>
<summary><b>Scrollbar</b></summary>

- Works in chats, the server list and most scrollable lists (not the DM list).
- Drag the thumb to move fast. The touch stays on the bar until you let go.
- Shows the message date and time while dragging in a chat.
- **Smooth scroll** setting: glides on slow drags in chats. Off by default for instant scrolling.

</details>

<details>
<summary><b>Game Activity Toggle</b></summary>

- Adds a controller button in the YouBar to turn Game Activity on or off in one tap.
- Shows your current status at a glance (red crossed-out icon when hidden) and syncs live across Discord.
- Automatically detects the other buttons in your YouBar.
- Settings with a live YouBar preview to adjust button position and spacing (`0–24 px`, `12 px` native default), plus reset.

</details>

<details>
<summary><b>Update Guard</b></summary>

- Detects a new Valenced version at startup and asks once: **Disable & reload** or **Keep**.
- Disables only unofficial plugins. Default, essential and API plugins are left alone.
- After the reload, a single notice tells you how many plugins were disabled, with **OK** or **Restore**.
- **Restore** asks for confirmation first: if even one plugin isn't updated, Valenced may crash. Then it re-enables everything and reloads.
- Settings: Valenced version, the list of disabled plugins, and a restore button.
- Hides Valenced's own reload prompt while it works, since it reloads the app itself.
- Follows your Discord language (30 languages, English fallback).

</details>

---

<div align="center">
<sub>Found a bug or have an idea? Open an issue.</sub>
</div>