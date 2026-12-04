# Building on Windows

## What you need

- [Visual Studio 2026](https://visualstudio.microsoft.com/) (Community is fine) with:
  - **Desktop development with C++**
  - **C++ CMake tools for Windows**
  - **vcpkg package manager** (individual component)
- [Git](https://git-scm.com/download/win)
- [Node.js](https://nodejs.org/) (LTS), for the deploy and signing scripts
- [7-Zip](https://www.7-zip.org/), to unpack libmpv and to bundle thumbfast
- [NSIS](https://nsis.sourceforge.io/), only if you want to build the installer

vcpkg runs in manifest mode (`vcpkg.json`), so you don't install packages by hand. The first configure pulls `webview2-sdk`, `openssl`, `curl` and `nlohmann-json` for `x64-windows-static`. That takes a while the first time.

## 1. Clone

```cmd
git clone --recursive https://github.com/szka0x8/crmnl-stremio.git
```

`--recursive` pulls `deps/libmpv`. If you already cloned without it, run `git submodule update --init`.

## 2. Unpack libmpv

`libmpv-2.dll` is too big for git (GitHub's limit is 100 MB), so it's shipped as a rar:

- Unpack `deps/libmpv/x86_64/libmpv-2.dll.rar` with 7-Zip into the same folder
- You should end up with `deps/libmpv/x86_64/libmpv-2.dll`

## 3. Build in Visual Studio

1. **File → Open → Folder…** and pick the repo folder
2. VS picks up `CMakePresets.json`. In the configuration dropdown at the top, choose **x64 Release**
3. Wait for "CMake generation finished" in the Output window (the first time includes vcpkg)
4. **Build → Rebuild All**

The exe ends up in `out/build/x64-release/stremio.exe`.

If CMake can't find the vcpkg toolchain, make sure the vcpkg component is installed in the Visual Studio Installer. The presets use `VCPKG_ROOT`, which VS sets for its own vcpkg.

The web side lives in `src/web/crmnl/*.js`. On build they get joined (sorted by name, all sharing one scope) into one `crmnl.js` that's compiled into the exe, so JS changes also need a rebuild. New files are picked up automatically, the number prefix sets the order.

## 4. Testing a build

The exe alone won't run properly: it needs libmpv, `server.js` and `portable_config` next to it. The easy way:

- Install a release once
- After each build, close Stremio and copy `out/build/x64-release/stremio.exe` over the one in `%LOCALAPPDATA%\Programs\LNV\Stremio-5`

Themes, Lua scripts and the ini can be edited directly in the install's `portable_config`, no rebuild needed.

## 5. Building the installer

One-time NSIS setup: copy the nsProcess plugin into your NSIS folder (`C:\Program Files (x86)\NSIS`):

- `utils/windows/NsProcess/Include/nsProcess.nsh` → `NSIS\Include\`
- `utils/windows/NsProcess/Plugin/x86-unicode/nsProcess.dll` → `NSIS\Plugins\x86-unicode\`

Then build **x64 Release** in VS and double-click `build/build-installer.bat`. It runs `node deploy_windows.js --installer`, which:

1. Takes `out/build/x64-release/stremio.exe`
2. Copies `libmpv-2.dll`, `stremio-runtime.exe` and ffmpeg from `utils/windows`
3. Downloads `server.js` from the url in `version/version-details.json` and checks it against the checksum there (cached in `utils/windows/server.js`)
4. Adds the mpv config, Anime4K shaders and default `stremio-settings.ini`
5. Adds thumbfast from `utils/mpv/thumbfast/thumbfast.7z` (skipped without 7-Zip)
6. Adds the crmnl defaults from `utils/crmnl/portable_config` (themes, scripts)
7. Runs NSIS

Output:
- `dist/win-x64/`, the unpacked app (you can run it from there too)
- `dist/Stremio <version>-x64-setup.exe`, the installer

Running `node build/deploy_windows.js` without `--installer` only builds `dist/win-x64`.

## Project layout

| Path | What's there |
|---|---|
| `src/` | The shell: window, WebView2, mpv, IPC, tray, updater |
| `src/web/crmnl/` | Everything injected into the web UI, one file per feature: keys, seek previews, Discord, settings page, folders |
| `cmake/` | The script that joins the web parts and the resource file for it |
| `src/utils/` | Discord IPC client, webmods/scripts handling, keybind parser, config |
| `utils/crmnl/portable_config/` | Default themes and scripts that ship with the app |
| `utils/windows/installer/` | NSIS script and installer images |
| `version/` | Signed update info for the auto updater |
| `build/` | Deploy, installer and signing scripts |
