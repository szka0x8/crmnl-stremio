#!/usr/bin/env node
// crmnl-stremio deploy, builds dist/win-x64 and the installer
//
//   node deploy_windows.js --installer   (or double click build/build-installer.bat)
//
// build stremio.exe in visual studio first (x64 Release), this script only packages it
// needs: node, NSIS (+ nsProcess plugin from utils/windows/NsProcess), 7-Zip for thumbfast

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ARCH = 'x64';
const ROOT = path.resolve(__dirname, '..');
const BUILT_EXE = path.join(ROOT, 'out', 'build', 'x64-release', 'stremio.exe');
const DIST = path.join(ROOT, 'dist', `win-${ARCH}`);
const CONFIG = path.join(DIST, 'portable_config');

const MPV_DLL = path.join(ROOT, 'deps', 'libmpv', 'x86_64', 'libmpv-2.dll');
const RUNTIME = path.join(ROOT, 'utils', 'windows', 'stremio-runtime.exe');
const FFMPEG = path.join(ROOT, 'utils', 'windows', 'ffmpeg');
const SERVER_CACHE = path.join(ROOT, 'utils', 'windows', 'server.js');
const VERSION_DETAILS = path.join(ROOT, 'version', 'version-details.json');
const ANIME4K_DIR = path.join(ROOT, 'utils', 'mpv', 'anime4k');
const ANIME4K_ZIP = path.join(ANIME4K_DIR, 'anime4k-High-end.zip');
const THUMBFAST_7Z = path.join(ROOT, 'utils', 'mpv', 'thumbfast', 'thumbfast.7z');
const DEFAULT_SETTINGS = path.join(ROOT, 'utils', 'stremio');
const CRMNL_OVERLAY = path.join(ROOT, 'utils', 'crmnl');
const NSI = path.join(ROOT, 'utils', 'windows', 'installer', 'windows-installer.nsi');

const NSIS_PATHS = ['C:\\Program Files (x86)\\NSIS\\makensis.exe', 'C:\\Program Files\\NSIS\\makensis.exe'];
const SEVENZIP_PATHS = ['C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe'];

const step = (s) => console.log(`\n=== ${s} ===`);
const fail = (s) => {
    console.error(`\nERROR: ${s}`);
    process.exit(1);
};

function copyFile(src, dest) {
    if (!fs.existsSync(src)) fail(`missing file: ${src}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
}

// copies src into dest, keeps folders, later copies overwrite earlier ones
function copyTree(src, dest, skip = () => false) {
    if (!fs.existsSync(src)) fail(`missing folder: ${src}`);
    for (const item of fs.readdirSync(src)) {
        const s = path.join(src, item);
        const d = path.join(dest, item);
        if (skip(s, item)) continue;
        if (fs.statSync(s).isDirectory()) copyTree(s, d, skip);
        else copyFile(s, d);
    }
}

function sha256(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function download(url, dest, redirects = 5) {
    return new Promise((resolve, reject) => {
        https.get(url, { headers: { 'User-Agent': 'crmnl-stremio-deploy' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                res.resume();
                return resolve(download(res.headers.location, dest, redirects - 1));
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            }
            const out = fs.createWriteStream(dest);
            res.pipe(out);
            out.on('finish', () => out.close(resolve));
            out.on('error', reject);
        }).on('error', reject);
    });
}

// server.js comes from version-details.json so the installer matches what the updater serves
async function getServerJs() {
    const details = JSON.parse(fs.readFileSync(VERSION_DETAILS, 'utf8'));
    const entry = details.files && details.files['server.js'];
    if (!entry || !entry.url || !entry.checksum) fail('version-details.json has no server.js url/checksum');

    if (fs.existsSync(SERVER_CACHE) && sha256(SERVER_CACHE) === entry.checksum) {
        console.log('server.js cached and checksum ok');
        return SERVER_CACHE;
    }
    console.log('downloading server.js from', entry.url);
    const tmp = SERVER_CACHE + '.download';
    await download(entry.url, tmp);
    if (sha256(tmp) !== entry.checksum) {
        fs.rmSync(tmp, { force: true });
        fail('downloaded server.js checksum does not match version-details.json');
    }
    fs.renameSync(tmp, SERVER_CACHE);
    console.log('server.js downloaded, checksum ok');
    return SERVER_CACHE;
}

function tempDir(name) {
    const dir = path.join(os.tmpdir(), `crmnl-deploy-${name}-${Date.now()}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function extractZip(zip, dest) {
    // windows' own tar handles zips, powershell's Expand-Archive breaks on github runners
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    execFileSync(tar, ['-xf', zip, '-C', dest], { stdio: 'inherit' });
}

function findFirst(paths) {
    return paths.find((p) => fs.existsSync(p)) || null;
}

function setIni(file, section, key, value) {
    let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const lines = text.split(/\r?\n/);
    let sec = -1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === `[${section}]`) { sec = i; break; }
    }
    if (sec === -1) {
        lines.push(`[${section}]`, `${key}=${value}`);
    } else {
        let i = sec + 1;
        let found = false;
        for (; i < lines.length && !lines[i].trim().startsWith('['); i++) {
            if (lines[i].split('=')[0].trim() === key) {
                lines[i] = `${key}=${value}`;
                found = true;
                break;
            }
        }
        if (!found) lines.splice(sec + 1, 0, `${key}=${value}`);
    }
    fs.writeFileSync(file, lines.filter((l, i, a) => !(l === '' && i === a.length - 1)).join('\r\n') + '\r\n');
}

function versionFromCMake() {
    const text = fs.readFileSync(path.join(ROOT, 'CMakeLists.txt'), 'utf8');
    const m = text.match(/project\s*\(\s*stremio\s+VERSION\s+"?([\d.]+)"?\)/i);
    return m ? m[1] : '0.0.0';
}

(async function main() {
    const buildInstaller = process.argv.includes('--installer');

    step('checking build');
    if (!fs.existsSync(BUILT_EXE)) fail(`no stremio.exe at ${BUILT_EXE}\nbuild x64 Release in visual studio first`);
    const age = (Date.now() - fs.statSync(BUILT_EXE).mtimeMs) / 60000;
    console.log(`using ${BUILT_EXE} (built ${Math.round(age)} min ago)`);
    if (age > 60) console.log('  heads up: that build is older than an hour, rebuild if you changed something');

    step(`preparing ${DIST}`);
    fs.rmSync(DIST, { recursive: true, force: true });
    fs.mkdirSync(CONFIG, { recursive: true });

    copyFile(BUILT_EXE, path.join(DIST, 'stremio.exe'));
    copyFile(MPV_DLL, path.join(DIST, 'libmpv-2.dll'));
    copyFile(RUNTIME, path.join(DIST, 'stremio-runtime.exe'));
    copyTree(FFMPEG, DIST);

    step('server.js');
    copyFile(await getServerJs(), path.join(DIST, 'server.js'));

    step('mpv config + anime4k');
    copyTree(path.join(ANIME4K_DIR, 'portable_config'), CONFIG);
    if (fs.existsSync(ANIME4K_ZIP)) {
        const tmp = tempDir('anime4k');
        extractZip(ANIME4K_ZIP, tmp);
        copyTree(path.join(tmp, 'shaders'), path.join(CONFIG, 'shaders'), (s, name) => name.startsWith('._'));
        fs.rmSync(tmp, { recursive: true, force: true });
        console.log('anime4k shaders added');
    } else {
        console.log('no anime4k zip, shaders skipped');
    }

    step('default settings');
    copyTree(DEFAULT_SETTINGS, CONFIG);

    step('thumbfast');
    const sevenZip = findFirst(SEVENZIP_PATHS);
    let thumbfast = false;
    if (sevenZip && fs.existsSync(THUMBFAST_7Z)) {
        const tmp = tempDir('thumbfast');
        execFileSync(sevenZip, ['x', '-y', `-o${tmp}`, THUMBFAST_7Z], { stdio: 'ignore' });
        // their archive also has a stremio-settings.ini, we keep ours
        copyTree(path.join(tmp, 'portable_config'), CONFIG, (s, name) => name === 'stremio-settings.ini');
        fs.rmSync(tmp, { recursive: true, force: true });
        thumbfast = true;
        console.log('thumbfast added (mpv.exe, thumbfast.lua, thumbfast.conf)');
    } else {
        console.log(sevenZip ? 'thumbfast.7z missing, skipped' : '7-Zip not found, thumbfast skipped');
    }
    setIni(path.join(CONFIG, 'stremio-settings.ini'), 'General', 'ThumbFastHeight', thumbfast ? '110' : '0');

    step('crmnl defaults (themes, scripts)');
    // last so our versions win over zaarrg's defaults
    copyTree(path.join(CRMNL_OVERLAY, 'portable_config'), CONFIG);

    console.log(`\ndist ready: ${DIST}`);

    if (!buildInstaller) return;

    step('installer');
    const nsis = findFirst(NSIS_PATHS);
    if (!nsis) fail('NSIS not found, install it from nsis.sourceforge.io');
    const version = versionFromCMake();
    process.env.package_version = version;
    process.env.arch = ARCH;
    execFileSync(nsis, [NSI], { stdio: 'inherit' });
    console.log(`\ninstaller: ${path.join(ROOT, 'dist', `Stremio ${version}-${ARCH}-setup.exe`)}`);
})().catch((e) => fail(e.stack || String(e)));
