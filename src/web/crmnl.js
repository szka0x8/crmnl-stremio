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

    // settings, stored per device
    const SETTINGS_KEY = 'crmnl.settings';
    const defaults = { discord: true, discordBrowsing: true, discordButtons: true };
    const loadSettings = () => {
        try {
            return Object.assign({}, defaults, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
        } catch (_) {
            return Object.assign({}, defaults);
        }
    };
    let settings = loadSettings();
    const saveSettings = () => {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
    };

    // discord, same 'activity' format zaarrg's web used so discord.cpp does the formatting
    const mpv = { time: 0, duration: 0, paused: false };
    let lastActivity = '';

    const activity = (args) => {
        const key = JSON.stringify(args);
        if (key === lastActivity) return;
        lastActivity = key;
        send('activity', args);
    };

    const getState = async (model) => {
        try {
            return window.core && window.core.getState ? await window.core.getState(model) : null;
        } catch (_) {
            return null;
        }
    };

    const browsing = {
        '/': 'board', '/discover': 'discover', '/library': 'library', '/calendar': 'calendar',
        '/addons': 'addons', '/settings': 'settings', '/search': 'search',
    };

    let watchKey = '';
    const updateDiscord = async () => {
        if (!settings.discord) {
            activity(['clear']);
            return;
        }

        const path = route().split('?')[0];

        if (path.startsWith('/player/')) {
            const player = await getState('player');
            const meta = player && player.metaItem && player.metaItem.type === 'Ready' ? player.metaItem.content : null;
            if (!meta || !mpv.duration) return;

            const series = meta.type !== 'movie';
            const season = player.seriesInfo ? player.seriesInfo.season : null;
            const episode = player.seriesInfo ? player.seriesInfo.episode : null;
            const video = series && Array.isArray(meta.videos) ?
                meta.videos.find((v) => v.season === season && v.episode === episode) : null;
            const link = (cat) => {
                const l = Array.isArray(meta.links) ? meta.links.find((x) => x.category === cat) : null;
                return settings.discordButtons && l ? l.url : '';
            };

            // only resend when something real changed, time alone moves every second
            const pos = mpv.paused ? Math.floor(mpv.time) : Math.round((Date.now() / 1000 - mpv.time) / 5);
            const key = [meta.id, season, episode, mpv.paused, pos].join('|');
            if (key === watchKey) return;
            watchKey = key;

            activity([
                'watching',
                series ? 'series' : 'movie',
                meta.name || '',
                season != null ? String(season) : '',
                episode != null ? String(episode) : '',
                (video && video.title) || '',
                (video && video.thumbnail) || '',
                meta.poster || meta.background || '',
                String(Math.floor(mpv.time)),
                String(Math.floor(mpv.duration)),
                mpv.paused ? 'yes' : 'no',
                link('imdb'),
                link('share'),
            ]);
            return;
        }
        watchKey = '';

        if (!settings.discordBrowsing) {
            activity(['clear']);
            return;
        }

        if (path.startsWith('/metadetails/') || path.startsWith('/detail/')) {
            const details = await getState('meta_details');
            const content = details && details.metaItem && details.metaItem.content;
            const meta = content && content.type === 'Ready' ? content.content : null;
            if (meta) {
                activity(['meta-detail', meta.type, meta.name || '', meta.poster || meta.background || '']);
            }
            return;
        }

        const page = Object.keys(browsing).find((p) => p === '/' ? path === '/' : path === p || path.startsWith(p + '/'));
        activity([page ? browsing[page] : 'board']);
    };

    ipc.addEventListener('message', (e) => {
        let msg;
        try {
            msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        } catch (_) {
            return;
        }
        if (!msg || msg.type !== 1 || !Array.isArray(msg.args) || msg.args[0] !== 'mpv-prop-change') return;
        const prop = msg.args[1] || {};
        if (prop.name === 'time-pos' && typeof prop.data === 'number') mpv.time = prop.data;
        else if (prop.name === 'duration' && typeof prop.data === 'number') mpv.duration = prop.data;
        else if (prop.name === 'pause' && typeof prop.data === 'boolean') {
            mpv.paused = prop.data;
            updateDiscord();
        }
    });

    window.addEventListener('hashchange', () => {
        if (!inPlayer()) {
            mpv.time = 0;
            mpv.duration = 0;
            mpv.paused = false;
        }
        updateDiscord();
    });
    setInterval(updateDiscord, 3000);
    updateDiscord();

    // crmnl settings window, opened from an extra entry in stremio's settings menu
    const css = `
#crmnl-modal{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;
  background:var(--modal-backdrop-color,rgba(0,0,0,.6))}
#crmnl-modal .crmnl-panel{width:min(34rem,92vw);max-height:85vh;overflow-y:auto;padding:2rem;border-radius:var(--border-radius,.75rem);
  background:var(--modal-background-color,#0f0d20);color:var(--foreground-color-primary,#fff);box-shadow:0 1rem 3rem rgba(0,0,0,.5)}
#crmnl-modal h2{margin:0 0 .25rem;font-size:1.5rem}
#crmnl-modal .crmnl-sub{opacity:.6;font-size:.9rem;margin-bottom:1.5rem}
#crmnl-modal .crmnl-group{margin-top:1.25rem;font-size:.8125rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;opacity:.6}
#crmnl-modal .crmnl-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.9rem 0;
  border-bottom:1px solid var(--surface-background-color,rgba(255,255,255,.05))}
#crmnl-modal .crmnl-row .crmnl-desc{opacity:.6;font-size:.85rem;margin-top:.2rem}
#crmnl-modal .crmnl-row.crmnl-off{opacity:.4;pointer-events:none}
#crmnl-modal .crmnl-switch{flex:none;width:2.75rem;height:1.5rem;border-radius:1rem;position:relative;cursor:pointer;
  background:var(--surface-background-color,rgba(255,255,255,.1));transition:background .15s}
#crmnl-modal .crmnl-switch::after{content:'';position:absolute;top:.2rem;left:.2rem;width:1.1rem;height:1.1rem;border-radius:50%;
  background:var(--foreground-color-primary,#fff);transition:transform .15s}
#crmnl-modal .crmnl-switch.on{background:var(--accent-background-color,#7b5bf5)}
#crmnl-modal .crmnl-switch.on::after{transform:translateX(1.25rem)}
#crmnl-modal .crmnl-close{margin-top:1.5rem;padding:.7rem 1.5rem;border:none;border-radius:2rem;cursor:pointer;font:inherit;
  background:var(--accent-background-color,#7b5bf5);color:var(--accent-foreground-color,#fff)}
`;
    const injectCss = () => {
        if (document.getElementById('crmnl-css') || !document.head) return;
        const st = document.createElement('style');
        st.id = 'crmnl-css';
        st.textContent = css;
        document.head.appendChild(st);
    };

    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    };

    const shellVersion = () => {
        const m = navigator.userAgent.match(/StremioShell\/([^\s]+)/);
        return m ? m[1] : 'unknown';
    };

    const rows = [
        { group: 'Discord' },
        { key: 'discord', label: 'Discord Rich Presence', desc: 'Show what you watch on your Discord profile' },
        { key: 'discordBrowsing', label: 'Browsing status', desc: 'Also show when you are in library, discover, details etc.', needs: 'discord' },
        { key: 'discordButtons', label: 'Buttons', desc: 'More Details (IMDb) and Watch on Stremio buttons', needs: 'discord' },
    ];

    const openModal = () => {
        injectCss();
        if (document.getElementById('crmnl-modal')) return;
        const modal = el('div');
        modal.id = 'crmnl-modal';
        const panel = el('div', 'crmnl-panel');
        modal.appendChild(panel);

        const render = () => {
            panel.textContent = '';
            panel.appendChild(el('h2', null, 'crmnl'));
            panel.appendChild(el('div', 'crmnl-sub', 'crmnl-stremio shell ' + shellVersion()));
            for (const r of rows) {
                if (r.group) {
                    panel.appendChild(el('div', 'crmnl-group', r.group));
                    continue;
                }
                const row = el('div', 'crmnl-row' + (r.needs && !settings[r.needs] ? ' crmnl-off' : ''));
                const text = el('div');
                text.appendChild(el('div', null, r.label));
                if (r.desc) text.appendChild(el('div', 'crmnl-desc', r.desc));
                const sw = el('div', 'crmnl-switch' + (settings[r.key] ? ' on' : ''));
                sw.onclick = () => {
                    settings[r.key] = !settings[r.key];
                    saveSettings();
                    lastActivity = '';
                    watchKey = '';
                    updateDiscord();
                    render();
                };
                row.appendChild(text);
                row.appendChild(sw);
                panel.appendChild(row);
            }
            const close = el('button', 'crmnl-close', 'Done');
            close.onclick = closeModal;
            panel.appendChild(close);
        };

        const closeModal = () => {
            modal.remove();
            document.removeEventListener('keydown', onKey, true);
        };
        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.stopImmediatePropagation();
                closeModal();
            }
        };
        modal.addEventListener('mousedown', (e) => { if (e.target === modal) closeModal(); });
        document.addEventListener('keydown', onKey, true);
        render();
        document.body.appendChild(modal);
    };

    // clone a stremio menu group so it looks native
    const addMenuEntry = () => {
        if (!route().startsWith('/settings')) return;
        const nav = document.querySelector('nav[class*="menu"]');
        if (!nav || nav.querySelector('#crmnl-menu')) return;
        const groups = nav.querySelectorAll(':scope > div[class*="group"]');
        if (!groups.length) return;
        const group = groups[groups.length - 1].cloneNode(true);
        group.id = 'crmnl-menu';
        const items = group.querySelectorAll('a, [class*="item"]');
        const label = group.querySelector('[class*="label"]');
        if (label) label.textContent = 'crmnl';
        const item = group.querySelector('a[href]') || items[0];
        if (!item) return;
        Array.from(group.children).forEach((c) => { if (c !== label && c !== item) c.remove(); });
        item.removeAttribute('href');
        item.removeAttribute('aria-current');
        item.className = String(item.className).split(/\s+/).filter((c) => !/^selected/.test(c)).join(' ');
        item.title = 'crmnl';
        const itemLabel = item.querySelector('[class*="item-label"]');
        if (itemLabel) itemLabel.textContent = 'crmnl';
        item.style.cursor = 'pointer';
        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            openModal();
        }, true);
        nav.appendChild(group);
    };

    const startObserver = () => {
        let queued = false;
        new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                addMenuEntry();
            });
        }).observe(document.documentElement, { childList: true, subtree: true });
        addMenuEntry();
    };
    if (document.documentElement) startObserver();
    else document.addEventListener('DOMContentLoaded', startObserver);
})();
