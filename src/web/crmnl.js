// crmnl shell glue for the official stremio web
(function () {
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

    // key forwarding to mpv so input.conf binds work (anime4k etc)
    const reserved = new Set(['F5', 'F11', 'F12']);
    // tab = skip-intro.lua
    const plainKeys = new Set(['TAB']);
    const named = {
        Escape: 'ESC', Enter: 'ENTER', Tab: 'TAB', Backspace: 'BS', Space: 'SPACE',
        ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
        PageUp: 'PGUP', PageDown: 'PGDWN', Home: 'HOME', End: 'END', Insert: 'INS', Delete: 'DEL',
        Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
        Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/',
    };

    const isEditable = (t) => t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));

    const toMpvKey = (e) => {
        const code = e.code;
        if (/^(Shift|Control|Alt|Meta)/.test(code)) return null;

        let key;
        let shiftInKey = false;
        if (/^Key[A-Z]$/.test(code)) {
            key = e.shiftKey ? code.slice(3) : code.slice(3).toLowerCase();
            shiftInKey = true;
        } else if (/^Digit\d$/.test(code)) {
            key = code.slice(5);
        } else if (/^Numpad\d$/.test(code)) {
            key = 'KP' + code.slice(6);
        } else if (/^F\d{1,2}$/.test(code)) {
            key = code;
        } else if (named[code]) {
            key = named[code];
        } else {
            return null;
        }

        const mods = [];
        if (e.ctrlKey) mods.push('CTRL');
        if (e.altKey) mods.push('ALT');
        if (e.shiftKey && !shiftInKey) mods.push('SHIFT');
        if (e.metaKey) mods.push('META');
        return { key: mods.length ? mods.join('+') + '+' + key : key, mods: mods.length, fkey: /^F\d/.test(key) };
    };

    window.addEventListener('keydown', (e) => {
        if (!inPlayer() || isEditable(e.target) || reserved.has(e.code)) return;
        const k = toMpvKey(e);
        if (!k) return;
        // only stuff stremio itself doesnt use: ctrl/alt combos, f keys and some plain keys mpv scripts like
        if (!e.ctrlKey && !e.altKey && !k.fkey && !plainKeys.has(k.key)) return;
        if (e.ctrlKey && !e.altKey && /^Key[CVXA]$/.test(e.code)) return;

        e.preventDefault();
        e.stopImmediatePropagation();
        send('mpv-command', ['keypress', k.key]);
    }, true);

    // shell events stremio web doesnt know (local files)
    const playLocal = async (path) => {
        const file = decodeURIComponent(path);
        const stream = { url: file, behaviorHints: { filename: file.split(/[\\/]/).pop() } };
        let encoded = null;
        try {
            if (window.core && window.core.encodeStream) encoded = await window.core.encodeStream(stream);
        } catch (e) {
            console.warn('[crmnl] core encodeStream failed, using fallback', e);
        }
        if (!encoded) {
            const bytes = new TextEncoder().encode(JSON.stringify(stream));
            const zipped = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
            let bin = '';
            new Uint8Array(zipped).forEach((b) => { bin += String.fromCharCode(b); });
            encoded = btoa(bin);
        }
        location.hash = '#/player/' + encodeURIComponent(encoded);
    };

    ipc.addEventListener('message', (e) => {
        let msg;
        try {
            msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        } catch (_) {
            return;
        }
        if (!msg || msg.type !== 1 || !Array.isArray(msg.args)) return;
        const [name, data] = msg.args;
        if ((name === 'OpenFile' || name === 'FileDropped') && data && typeof data.path === 'string') {
            playLocal(data.path);
        }
    });
})();
