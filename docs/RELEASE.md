# Releasing

## New app version (automatic)

1. Bump the version in `CMakeLists.txt` (`project(stremio VERSION "x.y.z")`), commit and push
2. Tag it and push the tag:
   ```
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
3. GitHub Actions (`.github/workflows/release.yml`) builds the exe and the installer, then makes a **draft** release with `Stremio X.Y.Z-x64-setup.exe` attached. The first run takes about 20–30 min, later ones are faster thanks to the vcpkg cache
4. Open the draft under Releases, write the notes, **Publish**

The tag has to match the version in `CMakeLists.txt`, or the workflow stops.

To test the build without making a release: **Actions → release → Run workflow**. The setup is then attached to the run as `setup`.

## New app version (by hand)

1. Bump the version in `CMakeLists.txt`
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

The installer also bundles server.js from that same url, so new setups ship the updated one too.

## Signing key

Updates are signed with an RSA key so nobody else can push a fake server.js.

- The private key is at `%USERPROFILE%\.crmnl\update-signing.pem`. **Never commit it, and keep a backup.** If you lose it, you have to make a new key, rebuild and ship a new installer, because old installs only trust the old key
- `node build/sign_update.js keygen` (or `build/keygen.bat`) creates a key pair once and writes the public half into `src/updater/public_key.h`
- `.gitattributes` keeps `version/*.json` byte-exact (`-text`), so git doesn't change line endings and break the signature
- The release workflow doesn't need the key, only server.js updates do, and you sign those locally
