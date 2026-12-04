if (window.top !== window || window.__crmnl) return;
window.__crmnl = true;

// zaarrg's web has all of this built in already
if (/zarg\.me$|zaarrg\.github\.io$/.test(location.hostname)) return;

const ipc = window.chrome && window.chrome.webview;
if (!ipc) return;

const send = (ev, ...args) => {
    try {
        ipc.postMessage(JSON.stringify({ id: 0, type: 6, args: [ev, ...args] }));
    } catch (e) {
        console.error('[crmnl] send failed', e);
    }
};

const route = () => location.hash.replace(/^#/, '') || '/';
const inPlayer = () => route().startsWith('/player/');
