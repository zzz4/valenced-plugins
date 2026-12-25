[← All plugins](https://github.com/zzz4/valenced-plugins#readme)

# <img src="../../assets/icons/ShieldIcon.png" width="20" alt=""> Update Guard

Protects you from plugins that crash after a Valenced update.

<p align="center">
  <img src="../../assets/cards/update-guard.svg" alt="Update Guard preview" width="440">
</p>

## How to use

1. After an update, choose **Disable & reload**, **Keep and watch** or **Keep enabled**.
2. If plugins were disabled, tap **Restore** at the top of **Settings > Plugins** once they're updated.

## Settings

| Setting | What it does | Default |
| --- | --- | --- |
| **After a Valenced update** | **Ask** you what to do, **Watch** to only disable plugins that crash, or **Disable all** | Ask |
| **When a disabled plugin gets a new version** | **Nothing**, **Notify** you, or **Restore** it automatically, with its update installed | Nothing |
| **Never disable** | Keeps the plugins or whole repositories you pick enabled after an update | None |

## Good to know

- **Watch** stops after 5 launches without a crash.
- If a crash doesn't say which plugin caused it, your plugins come back in groups over the next launches to find it. Discord may crash a few more times meanwhile. Android only.
- Restoring a plugin that isn't updated yet may crash Valenced. A new version may too, if it wasn't made for the latest Valenced.
- Keeping a plugin enabled also keeps the ones it needs.
- Plugins installed from a ZIP don't get new versions, restore them yourself.

---

Found a bug or have an idea? [Open an issue](https://github.com/zzz4/valenced-plugins/issues).
