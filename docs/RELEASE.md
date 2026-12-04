# Releasing

## New app version

1. Bump the version in `CMakeLists.txt` (`project(stremio VERSION "x.y.z")`)
2. In VS, **Rebuild All** on **x64 Release**
3. Run `build/build-installer.bat`
4. Install the new setup over your current install and check it works
5. Commit and push
6. On GitHub: **Releases → Draft a new release**, tag `vX.Y.Z`, upload `dist/Stremio X.Y.Z-x64-setup.exe`

Shell auto-updates are off (`kShellUpdates = false` in `src/updater/updater.cpp`), so people update by downloading the new setup. Running it over an existing install keeps their settings unless they choose to reset them.

## New server.js

The streaming server updates itself from `version/version.json` in this repo, so no new release is needed for it.

1. Put the new `server.js` url in `version/version-details.json` and update its `checksum` (sha256 of the file)
2. Sign: `node build/sign_update.js sign` (or double-click `build/sign.bat`)
3. Commit and push `version/`

Every install picks it up on its next start.

Pin the url to a commit (like `.../stremio-shell-ng/<commit>/server.js`), not a branch, or the file can change under the checksum.

## Signing key

Updates are signed with an RSA key so nobody else can push a fake server.js.

- The private key is at `%USERPROFILE%\.crmnl\update-signing.pem`. **Never commit it, and keep a backup.** If you lose it, you have to make a new key, rebuild and ship a new installer, because old installs only trust the old key
- `node build/sign_update.js keygen` (or `build/keygen.bat`) creates a key pair once and writes the public half into `src/updater/public_key.h`
- `.gitattributes` keeps `version/*.json` byte-exact (`-text`), so git doesn't change line endings and break the signature
