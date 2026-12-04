<p align="center">
  <img src="images/crmnl-discord.png" alt="crmnl" width="140" />
</p>

<h1 align="center">crmnl-stremio</h1>

<p align="center">A Windows desktop build of Stremio that runs the official web UI and adds features on top: themes, mods, library folders, mpv scripts and a better Discord presence.</p>

<p align="center">
  <a href="https://github.com/szka0x8/crmnl-stremio/releases/latest"><img src="https://img.shields.io/github/v/release/szka0x8/crmnl-stremio?style=for-the-badge&color=181818&label=download" alt="Download" /></a>
  <img src="https://img.shields.io/badge/C++-00599C?style=for-the-badge&logo=c%2B%2B&logoColor=white" alt="C++" />
  <img src="https://img.shields.io/badge/WebView2-0078D6?style=for-the-badge&logo=microsoftedge&logoColor=white" alt="WebView2" />
  <img src="https://img.shields.io/badge/mpv-663399?style=for-the-badge&logo=mpv&logoColor=white" alt="mpv" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-181818?style=for-the-badge" alt="GPL-3.0" />
</p>

---

## What it is

crmnl-stremio is a native Windows shell (C++, WebView2, libmpv) around the **official** [Stremio web UI](https://web.stremio.com). You always get the newest Stremio interface straight from Stremio, and the shell adds its own features through an injected script (`crmnl.js`) and the native side.

It started as a fork of [Zaarrg's Stremio Community v5](https://github.com/Zaarrg/stremio-community-v5) and has since been reworked: official web UI instead of a patched one, a new Discord client, its own settings page, its own updater signing and a new build setup.

## Features

**Playback**
- Native mpv player: 4K, HDR, hardware decoding, any mpv option through `mpv.conf`
- Anime4K upscaling included (`Ctrl+1` to `Ctrl+0`)
- Thumbfast seek previews when hovering the seek bar
- Lua scripts for mpv, toggleable from the settings (skip intro on `Tab` included)
- Ctrl/Alt combos, F-keys and `Tab` are forwarded to mpv so your keybinds work in the player
- Local files: drag and drop or "Open with", plus `.torrent` files and `magnet:` links

**Look and feel**
- Themes: drop a `*.theme.css` into `portable_config/webmods`, pick it from a dropdown, it switches live. AMOLED and crmnl themes are included
- Mods: any other `*.css` or `*.js` in `webmods` can be switched on or off
- Windows dark mode title bar

**Library folders**
- Sort your library into your own folders
- Add from the poster menu (right click or the three dots) or from the save button on a movie or show page
- Folder view built from Stremio's own poster cards, so it looks native
- Stored locally in `portable_config/crmnl-folders.json`

**Discord**
- Shows the movie or show you're watching as your status ("Watching Breaking Bad")
- Poster, episode, progress bar, paused state
- Browsing and detail page presence, all toggleable

**crmnl settings page**
- Lives in Stremio's settings menu
- Theme, mods, Discord options, mpv scripts and a list of all player keybinds in one place

**Shell**
- Built-in streaming server (`server.js`), kept up to date by a signed updater
- Close to tray or quit on close, pause on minimize, window state remembered

## Install

1. Download `Stremio x.x.x-x64-setup.exe` from [Releases](https://github.com/szka0x8/crmnl-stremio/releases/latest)
2. Run it. If Windows SmartScreen shows up, click **More info → Run anyway** (the installer isn't code-signed)
3. Start **Stremio** from the Start menu or the desktop

The app installs to `%LOCALAPPDATA%\Programs\LNV\Stremio-5`. It's named "Stremio" in Windows so it's easy to find. The window itself says crmnl-stremio.

Don't install **Stremio Service** next to it. The app already runs its own streaming server, and two servers fight over the same port.

## Folders

Everything you can customize is in `portable_config` inside the install folder:

| Path | What it's for |
|---|---|
| `stremio-settings.ini` | App settings (close on exit, dark mode, thumbfast height, web UI url, …) |
| `mpv.conf`, `input.conf` | mpv options and keybinds |
| `scripts/` | mpv Lua scripts, toggle them in the crmnl settings |
| `script-opts/` | Options for the scripts (for example `thumbfast.conf`) |
| `shaders/` | Anime4K and other shaders |
| `webmods/` | Themes (`*.theme.css`) and mods (`*.css`, `*.js`) |
| `crmnl-folders.json` | Your library folders |

`.js` mods apply after a restart. Themes and `.css` mods switch live.

## Start arguments

| Argument | Description |
|---|---|
| `--webui-url=<url>` | Load a different web UI |
| `--streaming-server-disabled` | Don't start the built-in streaming server |
| `--autoupdater-force-full` | Force a full update check |
| `--autoupdater-endpoint=<url>` | Use a different update endpoint |

The web UI url can also be set as `WebUIUrl=` under `[General]` in `stremio-settings.ini`.

## Building

See [docs/WINDOWS.md](docs/WINDOWS.md). Short version: Visual Studio 2026 with vcpkg, open the folder, pick **x64 Release**, build, then run `build/build-installer.bat`.

## Credits

- [Zaarrg](https://github.com/Zaarrg): [Stremio Community v5](https://github.com/Zaarrg/stremio-community-v5), the WebView2 + mpv shell this project is based on
- [Stremio](https://github.com/Stremio): the web UI, stremio-core and the streaming server
- [mpv](https://mpv.io) / libmpv: the player
- [po5/thumbfast](https://github.com/po5/thumbfast): seek previews
- [bloc97/Anime4K](https://github.com/bloc97/Anime4K): upscaling shaders

## License

[GPL-3.0](LICENSE.md), same as the project it's based on. Changes and new code in this repo are under the same license.

## Disclaimer

This project is not affiliated with Stremio or Smart Code Ltd. It's an unofficial client for personal use. It doesn't host or provide any content, and it doesn't support piracy. You're responsible for what you watch and where it comes from.
