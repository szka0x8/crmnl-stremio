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

    // seek preview thumbnails, the shell passes this to thumbfast
    // shell side: "seek-hover" [seconds, x, y] and "seek-leave", only active with ThumbFastHeight set
    let hoverQueued = null;
    let hoverScheduled = false;
    let hovering = false;
    const seekBar = (t) => t && t.closest && t.closest('[class*="seek-bar-container"] [class*="slider-wrapper"]');
    document.addEventListener('mousemove', (e) => {
        if (!inPlayer()) return;
        const wrap = seekBar(e.target);
        if (!wrap) {
            if (hovering) {
                hovering = false;
                send('seek-leave', {});
            }
            return;
        }
        const slider = wrap.querySelector('[class*="slider-container"]') || wrap;
        const r = slider.getBoundingClientRect();
        if (!r.width || !mpv.duration) return;
        const frac = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1);
        const dpr = window.devicePixelRatio || 1;
        hovering = true;
        // thumbfast wants device pixels, the shell centers it and lifts it above the bar
        hoverQueued = [
            (frac * mpv.duration).toFixed(2),
            String(Math.round(e.clientX * dpr)),
            String(Math.round(r.top * dpr)),
        ];
        if (hoverScheduled) return;
        hoverScheduled = true;
        requestAnimationFrame(() => {
            hoverScheduled = false;
            const args = hoverQueued;
            hoverQueued = null;
            if (args && hovering) send('seek-hover', args);
        });
    }, true);
    window.addEventListener('hashchange', () => {
        if (hovering) {
            hovering = false;
            send('seek-leave', {});
        }
    });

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

    // crmnl logo, used as a mask so it takes the text color like stremio's icons
    const LOGO = 'data:image/png;base64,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';
    const logoCss = `
.crmnl-logo{display:block;flex:none;aspect-ratio:298/96;background-color:currentColor;
  -webkit-mask:url(${LOGO}) center/contain no-repeat;mask:url(${LOGO}) center/contain no-repeat}
.crmnl-logo-nav{height:1.15rem;margin-left:2px;color:var(--foreground-color-primary,#fff);opacity:.9}
.crmnl-logo-menu{height:1.35rem}
[class^="brand-"]:has(> .crmnl-logo),[class*=" brand-"]:has(> .crmnl-logo){width:auto !important;padding:0 1.25rem}
[class^="brand-"] > .crmnl-logo-nav,[class*=" brand-"] > .crmnl-logo-nav{height:1rem}
`;
    const injectLogoCss = () => {
        if (document.getElementById('crmnl-logo-css') || !document.head) return;
        const st = document.createElement('style');
        st.id = 'crmnl-logo-css';
        st.textContent = logoCss;
        document.head.appendChild(st);
    };

    const makeLogo = (cls) => {
        const span = document.createElement('span');
        span.className = 'crmnl-logo ' + cls;
        span.setAttribute('aria-label', 'crmnl');
        return span;
    };

    // swap the stremio symbol in the nav bars for the crmnl wordmark
    const syncNavLogo = () => {
        injectLogoCss();
        document.querySelectorAll('nav [class*="logo-container"] > img, [class^="brand-"] > img[class*="symbol"], [class*=" brand-"] > img[class*="symbol"]').forEach((img) => {
            if (img.hasAttribute('data-crmnl-logo')) return;
            img.setAttribute('data-crmnl-logo', '');
            img.style.display = 'none';
            img.after(makeLogo('crmnl-logo-nav'));
        });
    };

    // crmnl settings page, lives inside stremio's settings as its own menu entry
    // stremio has no route for it, so it borrows the device page (#/settings/device?crmnl)
    // and swaps the content with our own rows built from copies of stremio's elements
    const PAGE_HOST = 'device';
    const PAGE_HREF = '#/settings/' + PAGE_HOST + '?crmnl';
    const onCrmnlPage = () => /^\/settings\/[^?]*\?(.*&)?crmnl/.test(route());

    const shellVersion = () => {
        const m = navigator.userAgent.match(/StremioShell\/([^\s]+)/);
        return m ? m[1] : 'unknown';
    };

    const pageDef = [
        {
            title: 'Appearance',
            desc: 'Themes from portable_config\\webmods (*.theme.css), switches live',
            webmods: 'theme',
            rows: [],
        },
        {
            title: 'Mods',
            desc: 'CSS mods switch live, JS mods apply after a restart',
            webmods: 'mods',
            rows: [],
        },
        {
            title: 'Discord',
            rows: [
                { key: 'discord', label: 'Discord Rich Presence', desc: 'Show what you watch on your Discord profile' },
                { key: 'discordBrowsing', label: 'Browsing status', desc: 'Also show library, discover, details and so on', needs: 'discord' },
                { key: 'discordButtons', label: 'Buttons', desc: 'More Details (IMDb) and Watch on Stremio, only others can see them', needs: 'discord' },
            ],
        },
        {
            title: 'Player keybinds',
            desc: 'From input.conf and your mpv scripts, works in the player',
            keybinds: true,
            rows: [],
        },
        {
            title: 'mpv scripts',
            desc: 'Scripts from portable_config\\scripts, applies after a restart',
            webmods: 'scripts',
            rows: [],
        },
        {
            title: 'About',
            rows: [
                { info: 'Shell version', value: () => shellVersion() },
            ],
        },
    ];

    let keybinds = null;
    let webmods = null;

    const applyTheme = (id) => {
        document.querySelectorAll('style[data-crmnl-kind="theme"]').forEach((st) => {
            st.media = st.getAttribute('data-crmnl-id') === id ? 'all' : 'not all';
        });
    };
    const applyCssMod = (id, on) => {
        document.querySelectorAll('style[data-crmnl-kind="css"]').forEach((st) => {
            if (st.getAttribute('data-crmnl-id') === id) st.media = on ? 'all' : 'not all';
        });
    };
    const keyLabel = (k) => k.split('+').filter(Boolean).map((p) => {
        const u = p.toUpperCase();
        const names = { CTRL: 'Ctrl', ALT: 'Alt', SHIFT: 'Shift', META: 'Win', TAB: 'Tab', SPACE: 'Space', ENTER: 'Enter', ESC: 'Esc', BS: 'Backspace' };
        return names[u] || (p.length === 1 ? p.toUpperCase() : p);
    });

    ipc.addEventListener('message', (e) => {
        let msg;
        try {
            msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        } catch (_) {
            return;
        }
        if (!msg || msg.type !== 1 || !Array.isArray(msg.args)) return;
        if (msg.args[0] === 'crmnl-keybinds') keybinds = Array.isArray(msg.args[1]) ? msg.args[1] : [];
        else if (msg.args[0] === 'crmnl-webmods') webmods = msg.args[1] && Array.isArray(msg.args[1].items) ? msg.args[1] : { theme: '', items: [] };
        else return;
        const ours = document.getElementById('crmnl-page');
        if (ours) ours.remove();
        syncPage();
    });

    const setText = (node, text) => {
        if (node) node.textContent = text;
    };

    const buildPage = (host) => {
        const page = host.cloneNode(true);
        page.id = 'crmnl-page';
        page.removeAttribute('data-row');
        page.removeAttribute('data-crmnl-hidden');
        page.style.display = '';

        const head = page.querySelector('[class*="head"]');
        setText(head && head.querySelector('h1'), 'crmnl');
        if (head) Array.from(head.children).forEach((c) => { if (c.tagName !== 'H1') c.remove(); });

        const groupTpl = host.querySelector('section[class*="group"]');
        const toggleRowTpl = host.querySelector('[data-row] [role="switch"]') && host.querySelector('[data-row] [role="switch"]').closest('[data-row]');
        Array.from(page.children).forEach((c) => {
            if (c !== head && !(c.matches && c.matches('[class*="back"]'))) c.remove();
        });
        if (!groupTpl || !toggleRowTpl) return page;

        for (const g of pageDef) {
            const group = groupTpl.cloneNode(true);
            group.setAttribute('aria-label', g.title);
            group.removeAttribute('data-row');
            setText(group.querySelector('h2'), g.title);
            group.querySelectorAll('[class*="supporters"], p[class*="description"]').forEach((n) => n.remove());
            if (g.desc) {
                const d = document.createElement('p');
                d.textContent = g.desc;
                d.style.cssText = 'margin:.25rem 0 .75rem;opacity:.6;font-size:.875rem';
                const heading = group.querySelector('[class*="heading"]');
                if (heading) heading.after(d);
            }
            const card = group.querySelector('[class*="card"]');
            if (!card) continue;
            card.textContent = '';

            if (g.webmods) {
                if (webmods === null && g.webmods === 'theme') send('crmnl-get-webmods');
                const baseRow = (label, desc) => {
                    const row = toggleRowTpl.cloneNode(true);
                    row.removeAttribute('tabindex');
                    row.querySelectorAll('[class*="supporters"], svg[class*="icon"]').forEach((n) => n.remove());
                    const labelEl = row.querySelector('[class*="label"]');
                    setText(labelEl, label);
                    if (desc && labelEl && labelEl.parentElement) {
                        const d = document.createElement('p');
                        d.textContent = desc;
                        d.style.cssText = 'margin:.25rem 0 0;opacity:.6;font-size:.875rem';
                        labelEl.parentElement.appendChild(d);
                    }
                    return row;
                };

                if (webmods === null) {
                    const row = baseRow('Loading…');
                    const c = row.querySelector('[class*="control"]');
                    if (c) c.textContent = '';
                    card.appendChild(row);
                } else if (g.webmods === 'theme') {
                    const themes = webmods.items.filter((m) => m.kind === 'theme');
                    const row = baseRow('Theme', themes.length ? null : 'No *.theme.css files found');
                    row.setAttribute('data-row', 'crmnl-theme');
                    const control = row.querySelector('[class*="control"]');
                    if (control) {
                        control.textContent = '';
                        const select = document.createElement('select');
                        select.style.cssText = 'font:inherit;font-size:.95rem;padding:.5rem 2rem .5rem .85rem;border:none;border-radius:.6rem;cursor:pointer;outline:none;' +
                            'background:var(--surface-background-color,rgba(255,255,255,.08));color:var(--foreground-color-primary,#fff)';
                        [{ id: '', name: 'None (stock)' }].concat(themes).forEach((t) => {
                            const o = document.createElement('option');
                            o.value = t.id;
                            o.textContent = t.name;
                            o.style.cssText = 'background:var(--modal-background-color,#111);color:var(--foreground-color-primary,#fff)';
                            if (t.id === webmods.theme) o.selected = true;
                            select.appendChild(o);
                        });
                        select.addEventListener('change', () => {
                            webmods.theme = select.value;
                            applyTheme(select.value);
                            send('crmnl-set-theme', select.value);
                        });
                        control.appendChild(select);
                    }
                    card.appendChild(row);
                } else if (g.webmods === 'scripts') {
                    const scripts = Array.isArray(webmods.scripts) ? webmods.scripts : [];
                    if (!scripts.length) {
                        const row = baseRow('No scripts installed', 'Put .lua or .js files into portable_config\\scripts');
                        const c = row.querySelector('[class*="control"]');
                        if (c) c.textContent = '';
                        card.appendChild(row);
                    }
                    for (const sc of scripts) {
                        const row = baseRow(sc.id.replace(/\.(lua|js)$/i, ''), sc.id);
                        row.setAttribute('data-row', 'crmnl-script-' + sc.id);
                        const sw = row.querySelector('[role="switch"]');
                        if (sw) {
                            sw.removeAttribute('aria-label');
                            const syncSw = () => {
                                sw.setAttribute('aria-checked', String(!!sc.enabled));
                                sw.classList.toggle('checked', !!sc.enabled);
                            };
                            sw.addEventListener('click', (e) => {
                                e.preventDefault();
                                e.stopImmediatePropagation();
                                sc.enabled = !sc.enabled;
                                send('crmnl-set-script', [sc.id, sc.enabled ? '1' : '0']);
                                syncSw();
                            }, true);
                            syncSw();
                        }
                        card.appendChild(row);
                    }
                } else {
                    const mods = webmods.items.filter((m) => m.kind !== 'theme');
                    if (!mods.length) {
                        const row = baseRow('No mods installed', 'Put .css or .js files into portable_config\\webmods');
                        const c = row.querySelector('[class*="control"]');
                        if (c) c.textContent = '';
                        card.appendChild(row);
                    }
                    for (const m of mods) {
                        const row = baseRow(m.name, (m.kind === 'js' ? 'JS, applies after restart · ' : 'CSS · ') + m.id);
                        row.setAttribute('data-row', 'crmnl-mod-' + m.id);
                        const sw = row.querySelector('[role="switch"]');
                        if (sw) {
                            sw.removeAttribute('aria-label');
                            const syncSw = () => {
                                sw.setAttribute('aria-checked', String(!!m.enabled));
                                sw.classList.toggle('checked', !!m.enabled);
                            };
                            sw.addEventListener('click', (e) => {
                                e.preventDefault();
                                e.stopImmediatePropagation();
                                m.enabled = !m.enabled;
                                if (m.kind === 'css') applyCssMod(m.id, m.enabled);
                                send('crmnl-set-mod', [m.id, m.enabled ? '1' : '0']);
                                syncSw();
                            }, true);
                            syncSw();
                        }
                        card.appendChild(row);
                    }
                }
                page.appendChild(group);
                continue;
            }

            if (g.keybinds) {
                if (keybinds === null) send('crmnl-get-keybinds');
                const list = keybinds || [];
                if (!list.length) {
                    const row = toggleRowTpl.cloneNode(true);
                    row.querySelectorAll('[class*="supporters"], svg[class*="icon"]').forEach((n) => n.remove());
                    setText(row.querySelector('[class*="label"]'), keybinds === null ? 'Loading…' : 'No keybinds found');
                    const c = row.querySelector('[class*="control"]');
                    if (c) c.textContent = '';
                    card.appendChild(row);
                }
                for (const kb of list) {
                    const row = toggleRowTpl.cloneNode(true);
                    row.setAttribute('data-row', 'crmnl-kb-' + kb.key);
                    row.removeAttribute('tabindex');
                    row.querySelectorAll('[class*="supporters"], svg[class*="icon"]').forEach((n) => n.remove());
                    const labelEl = row.querySelector('[class*="label"]');
                    setText(labelEl, kb.label);
                    if (labelEl && labelEl.parentElement && kb.source) {
                        const d = document.createElement('p');
                        d.textContent = kb.source;
                        d.style.cssText = 'margin:.25rem 0 0;opacity:.5;font-size:.8rem';
                        labelEl.parentElement.appendChild(d);
                    }
                    const control = row.querySelector('[class*="control"]');
                    if (control) {
                        control.textContent = '';
                        control.style.cssText = 'display:flex;gap:.35rem;align-items:center';
                        keyLabel(kb.key).forEach((k) => {
                            const chip = document.createElement('kbd');
                            chip.textContent = k;
                            chip.style.cssText = 'font:inherit;font-size:.85rem;padding:.25rem .6rem;border-radius:.4rem;' +
                                'background:var(--surface-background-color,rgba(255,255,255,.08));color:var(--foreground-color-primary,#fff)';
                            control.appendChild(chip);
                        });
                    }
                    card.appendChild(row);
                }
                page.appendChild(group);
                continue;
            }

            for (const r of g.rows) {
                const row = toggleRowTpl.cloneNode(true);
                row.setAttribute('data-row', 'crmnl-' + (r.key || r.info));
                row.removeAttribute('tabindex');
                row.querySelectorAll('[class*="supporters"], svg[class*="icon"]').forEach((n) => n.remove());
                const labelEl = row.querySelector('[class*="label"]');
                setText(labelEl, r.label || r.info);
                const text = labelEl && labelEl.parentElement;
                if (text && r.desc) {
                    const d = document.createElement('p');
                    d.textContent = r.desc;
                    d.style.cssText = 'margin:.25rem 0 0;opacity:.6;font-size:.875rem';
                    text.appendChild(d);
                }
                const control = row.querySelector('[class*="control"]');
                const sw = row.querySelector('[role="switch"]');

                if (r.info) {
                    if (control) {
                        control.textContent = r.value();
                        control.style.opacity = '.6';
                    }
                } else if (sw) {
                    const sync = () => {
                        sw.setAttribute('aria-checked', String(!!settings[r.key]));
                        sw.classList.toggle('checked', !!settings[r.key]);
                        const off = r.needs && !settings[r.needs];
                        row.style.opacity = off ? '.4' : '';
                        row.style.pointerEvents = off ? 'none' : '';
                    };
                    sw.removeAttribute('aria-label');
                    sw.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        settings[r.key] = !settings[r.key];
                        saveSettings();
                        lastActivity = '';
                        watchKey = '';
                        updateDiscord();
                        page.querySelectorAll('[data-row^="crmnl-"]').forEach((n) => n.__crmnlSync && n.__crmnlSync());
                    }, true);
                    row.__crmnlSync = sync;
                    sync();
                }
                card.appendChild(row);
            }
            page.appendChild(group);
        }
        return page;
    };

    const syncPage = () => {
        const container = document.querySelector('[class*="page-container"]');
        const ours = document.getElementById('crmnl-page');
        if (!onCrmnlPage() || !container) {
            keybinds = null;
            webmods = null;
            if (ours) ours.remove();
            document.querySelectorAll('[data-crmnl-hidden]').forEach((n) => {
                n.style.display = '';
                n.removeAttribute('data-crmnl-hidden');
            });
            return;
        }
        const host = Array.from(container.children).find((c) => c.id !== 'crmnl-page');
        if (!host) return;
        if (!host.hasAttribute('data-crmnl-hidden')) {
            host.setAttribute('data-crmnl-hidden', '');
            host.style.display = 'none';
        }
        if (!ours || ours.parentElement !== container) {
            if (ours) ours.remove();
            container.appendChild(buildPage(host));
        }
    };

    // clone a stremio menu group/item so it looks native
    const syncMenu = () => {
        const nav = document.querySelector('nav[class*="menu"]');
        if (!nav) return;
        let group = nav.querySelector('#crmnl-menu');
        if (!group) {
            const groups = nav.querySelectorAll(':scope > div[class*="group"]');
            if (!groups.length) return;
            const tpl = groups[groups.length - 1];
            const tplItem = tpl.querySelector('a[href]');
            const tplLabel = tpl.querySelector(':scope > [class*="label"]');
            if (!tplItem) return;
            group = tpl.cloneNode(false);
            group.id = 'crmnl-menu';
            if (tplLabel) {
                const l = tplLabel.cloneNode(true);
                l.textContent = 'crmnl';
                group.appendChild(l);
            }
            const item = tplItem.cloneNode(true);
            item.id = 'crmnl-menu-item';
            item.setAttribute('href', PAGE_HREF);
            item.title = 'crmnl';
            setText(item.querySelector('[class*="item-label"]'), 'crmnl');
            const icon = item.querySelector('svg');
            if (icon) icon.remove();
            const itemLabel = item.querySelector('[class*="item-label"]');
            if (itemLabel) itemLabel.replaceWith(makeLogo('crmnl-logo-menu'));
            injectLogoCss();
            group.appendChild(item);
            nav.appendChild(group);
        } else if (group !== nav.lastElementChild) {
            nav.appendChild(group);
        }

        // move the selected look from the host page item to ours
        const item = group.querySelector('#crmnl-menu-item');
        const anySelected = nav.querySelector('a[aria-current="page"]');
        const selectedCls = anySelected ? String(anySelected.className).split(/\s+/).find((c) => /^selected/.test(c)) : null;
        const hostItem = nav.querySelector('a[href="#/settings/' + PAGE_HOST + '"]');
        if (onCrmnlPage()) {
            if (selectedCls) {
                item.classList.add(selectedCls);
                if (hostItem) hostItem.classList.remove(selectedCls);
            }
            if (item.getAttribute('aria-current') !== 'page') item.setAttribute('aria-current', 'page');
        } else {
            Array.from(item.classList).filter((c) => /^selected/.test(c)).forEach((c) => item.classList.remove(c));
            if (item.hasAttribute('aria-current')) item.removeAttribute('aria-current');
        }
    };

    const sync = () => {
        syncNavLogo();
        if (!route().startsWith('/settings')) {
            const ours = document.getElementById('crmnl-page');
            if (ours) ours.remove();
            return;
        }
        syncMenu();
        syncPage();
    };

    const startObserver = () => {
        let queued = false;
        new MutationObserver((muts) => {
            if (queued) return;
            if (muts.every((m) => m.target.closest && m.target.closest('#crmnl-page'))) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                sync();
            });
        }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-current'] });
        window.addEventListener('hashchange', sync);
        sync();
    };
    if (document.documentElement) startObserver();
    else document.addEventListener('DOMContentLoaded', startObserver);
    // library folders
    // storage lives in the shell (portable_config/crmnl-folders.json)
    // stremio's library redirects unknown types, so the folders view is state, not a route
    const foldersMode = { active: false, folder: null };
    let folderData = null;
    const folderListeners = [];
    const onFolders = (fn) => folderListeners.push(fn);

    const saveFolders = () => send('crmnl-folders-save', JSON.stringify(folderData));
    const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const getFolder = (id) => folderData && folderData.folders.find((f) => f.id === id);
    const inFolder = (f, key) => f.items.some((i) => i.key === key);

    const parseMetaHref = (href) => {
        const m = String(href || '').match(/#?\/(?:metadetails|detail)\/([^/?]+)\/([^/?]+)/);
        if (!m) return null;
        const type = decodeURIComponent(m[1]);
        const id = decodeURIComponent(m[2]);
        return { type, id, key: type + ':' + id };
    };

    const toggleInFolder = (folder, item) => {
        if (inFolder(folder, item.key)) folder.items = folder.items.filter((i) => i.key !== item.key);
        else folder.items.unshift({ key: item.key, id: item.id, type: item.type, name: item.name || '', poster: item.poster || '' });
        saveFolders();
        folderListeners.forEach((fn) => fn());
    };

    const createFolder = (name) => {
        const f = { id: newId(), name, items: [] };
        folderData.folders.push(f);
        saveFolders();
        folderListeners.forEach((fn) => fn());
        return f;
    };

    ipc.addEventListener('message', (e) => {
        let msg;
        try {
            msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        } catch (_) {
            return;
        }
        if (!msg || msg.type !== 1 || !Array.isArray(msg.args) || msg.args[0] !== 'crmnl-folders') return;
        const d = msg.args[1];
        folderData = d && Array.isArray(d.folders) ? d : { folders: [] };
        folderListeners.forEach((fn) => fn());
    });
    send('crmnl-folders-get');

    const folderCss = `
#crmnl-picker{position:fixed;z-index:10001;min-width:15rem;max-width:20rem;max-height:70vh;overflow-y:auto;padding:.4rem;
  border-radius:var(--border-radius,.75rem);background:var(--modal-background-color,#111);color:var(--foreground-color-primary,#fff);
  box-shadow:0 .75rem 2.5rem rgba(0,0,0,.6)}
#crmnl-picker .cp-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.65rem .85rem;border-radius:.5rem;cursor:pointer;font-size:.95rem}
#crmnl-picker .cp-row:hover{background:var(--surface-background-color,rgba(255,255,255,.08))}
#crmnl-picker .cp-check{opacity:.9;color:var(--accent-background-color,#7b5bf5);font-weight:700}
#crmnl-picker .cp-label{padding:.6rem .85rem .3rem;font-size:.75rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;opacity:.55}
#crmnl-picker .cp-sep{height:1px;margin:.3rem .4rem;background:var(--surface-background-color,rgba(255,255,255,.08))}
#crmnl-picker .cp-empty{padding:.4rem .85rem .6rem;opacity:.5;font-size:.85rem}
#crmnl-picker input{width:100%;box-sizing:border-box;margin:.2rem 0;padding:.6rem .85rem;border:none;border-radius:.5rem;outline:none;font:inherit;font-size:.95rem;
  background:var(--surface-background-color,rgba(255,255,255,.08));color:var(--foreground-color-primary,#fff)}
#crmnl-folders-view{padding:0 0 2rem}
#crmnl-folders-view .cf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(11rem,1fr));gap:1.5rem}
#crmnl-folders-view .cf-card{cursor:pointer;border-radius:var(--border-radius,.75rem);outline:none}
#crmnl-folders-view .cf-cover{position:relative;aspect-ratio:1/1;border-radius:var(--border-radius,.75rem);overflow:hidden;
  display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:2px;background:var(--surface-background-color,rgba(255,255,255,.06));
  transition:transform .15s ease}
#crmnl-folders-view .cf-card:hover .cf-cover{transform:scale(1.03)}
#crmnl-folders-view .cf-cover img{width:100%;height:100%;object-fit:cover;display:block}
#crmnl-folders-view .cf-cover.cf-n1{grid-template-columns:1fr;grid-template-rows:1fr}
#crmnl-folders-view .cf-cover.cf-n2{grid-template-rows:1fr}
#crmnl-folders-view .cf-cover.cf-n3 img:first-child{grid-row:1/3}
#crmnl-folders-view .cf-cover .cf-plus{grid-column:1/-1;grid-row:1/-1;display:flex;align-items:center;justify-content:center;font-size:2.5rem;opacity:.5}
#crmnl-folders-view .cf-name{margin-top:.6rem;font-weight:600;line-height:1.35;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#crmnl-folders-view .cf-count{font-size:.85rem;line-height:1.35;text-align:center;opacity:.55}
#crmnl-folders-view .cf-head{display:flex;align-items:center;gap:.75rem;margin:0 0 1.5rem}
#crmnl-folders-view .cf-title{font-size:1.5rem;font-weight:600;margin-right:auto}
#crmnl-folders-view .cf-btn{padding:.55rem 1.1rem;border:none;border-radius:2rem;cursor:pointer;font:inherit;font-size:.9rem;
  background:var(--surface-background-color,rgba(255,255,255,.08));color:var(--foreground-color-primary,#fff)}
#crmnl-folders-view .cf-btn:hover{background:var(--overlay-background-color,rgba(255,255,255,.14))}
#crmnl-folders-view .cf-btn.cf-danger:hover{background:var(--danger-color,#dc2626)}
#crmnl-folders-view .cf-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:1.25rem}
#crmnl-folders-view .cf-item{position:relative;cursor:pointer}
#crmnl-folders-view .cf-poster{aspect-ratio:1/1.464;border-radius:var(--border-radius,.75rem);overflow:hidden;background:var(--surface-background-color,rgba(255,255,255,.06));transition:transform .15s ease}
#crmnl-folders-view .cf-item:hover .cf-poster{transform:scale(1.03)}
#crmnl-folders-view .cf-poster img{width:100%;height:100%;object-fit:cover;display:block}
#crmnl-folders-view .cf-item-name{margin-top:.5rem;font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#crmnl-folders-view .cf-remove{position:absolute;top:.4rem;right:.4rem;width:1.8rem;height:1.8rem;border-radius:50%;border:none;cursor:pointer;display:none;
  align-items:center;justify-content:center;font-size:1rem;background:rgba(0,0,0,.7);color:#fff}
#crmnl-folders-view .cf-item:hover .cf-remove{display:flex}
#crmnl-folders-view .cf-msg{opacity:.55;padding:2rem 0}
#crmnl-folders-view input.cf-rename{font:inherit;font-size:1.5rem;font-weight:600;margin-right:auto;padding:.2rem .5rem;border:none;border-radius:.5rem;outline:none;
  background:var(--surface-background-color,rgba(255,255,255,.08));color:var(--foreground-color-primary,#fff)}
[data-crmnl-folders-active] [role="option"]:not(#crmnl-folders-option) [class*="icon"]{display:none !important}
#crmnl-folders-option [data-crmnl-dot]{display:none}
[data-crmnl-folders-active] #crmnl-folders-option [data-crmnl-dot]{display:block}
[data-crmnl-label]{font-size:0 !important}
[data-crmnl-label]::after{content:attr(data-crmnl-label);font-size:1rem}
`;
    const injectFolderCss = () => {
        if (document.getElementById('crmnl-folder-css') || !document.head) return;
        const st = document.createElement('style');
        st.id = 'crmnl-folder-css';
        st.textContent = folderCss;
        document.head.appendChild(st);
    };

    const h = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    };

    // folder picker, used from the poster menu and the details page
    let picker = null;
    const closePicker = () => {
        if (!picker) return;
        picker.remove();
        picker = null;
        document.removeEventListener('mousedown', pickerOutside, true);
        document.removeEventListener('keydown', pickerKey, true);
    };
    const pickerOutside = (e) => { if (picker && !picker.contains(e.target)) closePicker(); };
    const pickerKey = (e) => {
        if (e.key === 'Escape') {
            e.stopImmediatePropagation();
            closePicker();
        }
    };

    const openPicker = (item, anchorRect, opts = {}) => {
        injectFolderCss();
        closePicker();
        if (!folderData) return;
        picker = h('div');
        picker.id = 'crmnl-picker';

        const render = () => {
            picker.textContent = '';
            if (opts.library) {
                const lib = h('div', 'cp-row', opts.library.inLibrary() ? 'Remove from library' : 'Save to library');
                lib.onclick = () => {
                    opts.library.toggle();
                    closePicker();
                };
                picker.appendChild(lib);
                picker.appendChild(h('div', 'cp-sep'));
            }
            picker.appendChild(h('div', 'cp-label', 'Folders'));
            if (!folderData.folders.length) picker.appendChild(h('div', 'cp-empty', 'No folders yet'));
            for (const f of folderData.folders) {
                const row = h('div', 'cp-row');
                row.appendChild(h('span', null, f.name));
                row.appendChild(h('span', 'cp-check', inFolder(f, item.key) ? '✓' : ''));
                row.onclick = () => {
                    const adding = !inFolder(f, item.key);
                    toggleInFolder(f, item);
                    if (adding && opts.library && !opts.library.inLibrary()) opts.library.toggle();
                    render();
                };
                picker.appendChild(row);
            }
            const add = h('div', 'cp-row', '+ New folder');
            add.onclick = () => {
                const input = h('input');
                input.placeholder = 'Folder name';
                input.addEventListener('keydown', (e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' && input.value.trim()) {
                        const f = createFolder(input.value.trim());
                        toggleInFolder(f, item);
                        if (opts.library && !opts.library.inLibrary()) opts.library.toggle();
                        render();
                    } else if (e.key === 'Escape') {
                        render();
                    }
                });
                add.replaceWith(input);
                input.focus();
            };
            picker.appendChild(add);
        };
        render();
        document.body.appendChild(picker);

        // place it next to the anchor, keep it on screen
        const pr = picker.getBoundingClientRect();
        const r = anchorRect || { left: innerWidth / 2 - pr.width / 2, top: innerHeight / 2 - pr.height / 2, bottom: innerHeight / 2, width: 0 };
        let left = Math.min(Math.max(8, r.left), innerWidth - pr.width - 8);
        let top = opts.overlay ? r.top : r.bottom + 8;
        if (top + pr.height > innerHeight - 8) top = opts.overlay ? Math.max(8, innerHeight - pr.height - 8) : Math.max(8, r.top - pr.height - 8);
        picker.style.left = left + 'px';
        picker.style.top = top + 'px';
        setTimeout(() => {
            document.addEventListener('mousedown', pickerOutside, true);
            document.addEventListener('keydown', pickerKey, true);
        }, 0);
    };

    // "add to folder" in stremio's poster menu
    let lastMetaItem = null;
    let lastMetaItemAt = 0;
    const rememberItem = (e) => {
        const c = e.target && e.target.closest && e.target.closest('[class*="meta-item-container"]');
        if (c) {
            lastMetaItem = c;
            lastMetaItemAt = Date.now();
        }
    };
    document.addEventListener('mousedown', rememberItem, true);
    document.addEventListener('contextmenu', rememberItem, true);

    const itemFromCard = (card) => {
        const link = card.querySelector('a[href]');
        const parsed = link && parseMetaHref(link.getAttribute('href'));
        if (!parsed) return null;
        const img = card.querySelector('img');
        return Object.assign(parsed, { name: link.getAttribute('title') || '', poster: img ? img.getAttribute('src') : '' });
    };

    // stremio uses two menus for posters: ActionMenu (role=menu) and Multiselect (library items)
    const syncPosterMenu = () => {
        if (!folderData || !lastMetaItem || Date.now() - lastMetaItemAt > 5000) return;
        const menus = [];
        document.querySelectorAll('[role="menu"]').forEach((m) => menus.push({ menu: m, kind: 'action' }));
        const scope = Date.now() - lastMetaItemAt < 1500 ? document : lastMetaItem;
        scope.querySelectorAll('[class*="menu-container"]').forEach((m) => {
            // only the element that directly holds the options, not wrappers around it
            if (m.querySelector(':scope > [data-value]') && !menus.some((x) => x.menu === m)) menus.push({ menu: m, kind: 'multi' });
        });

        for (const { menu, kind } of menus) {
            if (menu.hasAttribute('data-crmnl-folders')) continue;
            const tpl = kind === 'action' ? menu.querySelector('[role="menuitem"]') : menu.querySelector('[data-value]');
            const item = itemFromCard(lastMetaItem);
            if (!tpl || !item) continue;
            menu.setAttribute('data-crmnl-folders', '');
            const opt = tpl.cloneNode(true);
            opt.removeAttribute('data-value');
            opt.classList.remove('selected');
            opt.removeAttribute('title');
            const label = opt.querySelector('[class*="label"]') || opt;
            label.textContent = 'Add to folder…';
            opt.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopImmediatePropagation();
                const rect = menu.getBoundingClientRect();
                if (kind === 'action') {
                    // stremio closes its menu when the backdrop layer is clicked
                    const layer = menu.parentElement;
                    if (layer) layer.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                } else {
                    // multiselect closes when its label is clicked again
                    const lbl = lastMetaItem.querySelector('[class*="menu-label-container"][class*="label-container-"], [class*="menu-label-container"] [class*="label-container"]') ||
                        lastMetaItem.querySelector('[class*="menu-label-container"]');
                    if (lbl) lbl.click();
                    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
                }
                openPicker(item, rect, { overlay: true });
            }, true);
            menu.appendChild(opt);
        }
    };

    // details page: the library button opens save + folders
    let bypassLibraryClick = false;
    const libraryButton = () => document.querySelector('[class*="secondary"] [role="group"] button[aria-pressed], [class*="secondary"] [role="group"] [aria-pressed]');
    document.addEventListener('click', async (e) => {
        if (bypassLibraryClick) return;
        const path = route().split('?')[0];
        if (!path.startsWith('/metadetails/') && !path.startsWith('/detail/')) return;
        const btn = libraryButton();
        if (!btn || !(e.target === btn || btn.contains(e.target))) return;
        if (!folderData) return;
        e.preventDefault();
        e.stopImmediatePropagation();

        const details = await getState('meta_details');
        const content = details && details.metaItem && details.metaItem.content;
        const meta = content && content.type === 'Ready' ? content.content : null;
        const parsed = parseMetaHref(location.hash);
        if (!parsed) return;
        const item = Object.assign(parsed, {
            name: meta ? meta.name : '',
            poster: meta ? (meta.poster || meta.background || '') : '',
        });
        openPicker(item, btn.getBoundingClientRect(), {
            library: {
                inLibrary: () => btn.getAttribute('aria-pressed') === 'true',
                toggle: () => {
                    bypassLibraryClick = true;
                    btn.click();
                    bypassLibraryClick = false;
                },
            },
        });
    }, true);

    // "Folders" in the library type dropdown
    const onFoldersRoute = () => foldersMode.active && route().split('?')[0].startsWith('/library');
    const openFolders = (folderId) => {
        foldersMode.active = true;
        foldersMode.folder = folderId || null;
        renameMode = false;
        viewKey = '';
        syncFolders();
    };

    // push a route the way react-router does, with an origin so stremio's back button comes back
    const navigateApp = (path) => {
        const cur = history.state || {};
        const r = route();
        const from = {
            pathname: r.split('?')[0],
            search: r.includes('?') ? '?' + r.split('?')[1] : '',
            hash: '',
            state: null,
            key: cur.key || 'default',
        };
        const state = { usr: { from }, key: Math.random().toString(36).slice(2, 10), idx: typeof cur.idx === 'number' ? cur.idx + 1 : 1 };
        history.pushState(state, '', '#' + path);
        window.dispatchEvent(new PopStateEvent('popstate', { state }));
    };

    const syncLibraryDropdown = () => {
        if (!route().startsWith('/library')) return;
        const inputs = document.querySelector('[class*="selectable-inputs-container"]');
        if (!inputs) return;

        const labelText = inputs.querySelector('[class*="multiselect-menu"] [class*="text"]');
        if (labelText) {
            if (onFoldersRoute()) {
                if (labelText.getAttribute('data-crmnl-label') !== 'Folders') labelText.setAttribute('data-crmnl-label', 'Folders');
            } else if (labelText.hasAttribute('data-crmnl-label')) {
                labelText.removeAttribute('data-crmnl-label');
            }
        }

        const list = inputs.querySelector('[role="listbox"]');
        if (!list) return;
        if (onFoldersRoute()) {
            if (!list.hasAttribute('data-crmnl-folders-active')) list.setAttribute('data-crmnl-folders-active', '');
        } else if (list.hasAttribute('data-crmnl-folders-active')) {
            list.removeAttribute('data-crmnl-folders-active');
        }
        if (list.querySelector('#crmnl-folders-option')) return;

        const options = Array.from(list.querySelectorAll('[role="option"]'));
        const isSelected = (o) => String(o.className).split(/\s+/).some((c) => /^selected/.test(c));
        const tpl = options.find((o) => !isSelected(o)) || options[0];
        const sel = options.find(isSelected);
        if (!tpl) return;
        const opt = tpl.cloneNode(true);
        opt.id = 'crmnl-folders-option';
        opt.removeAttribute('href');
        String(opt.className).split(/\s+/).filter((c) => /^selected/.test(c)).forEach((c) => opt.classList.remove(c));
        opt.querySelectorAll('[class*="icon"], svg').forEach((n) => n.remove());
        const lbl = opt.querySelector('[class*="label"]') || opt;
        lbl.textContent = 'Folders';
        // selected dot copied from stremio's selected option, shown via css when folders is active
        const dot = sel && sel.querySelector('[class*="icon"]:not(svg)');
        if (dot) {
            const d = dot.cloneNode(true);
            d.setAttribute('data-crmnl-dot', '');
            opt.appendChild(d);
        }
        opt.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            const label = inputs.querySelector('[class*="multiselect-menu"] [class*="button"]');
            if (label) label.click();
            openFolders(null);
        }, true);
        list.appendChild(opt);
    };

    // picking a real type in the dropdown leaves the folders view
    document.addEventListener('click', (e) => {
        if (!foldersMode.active) return;
        const o = e.target && e.target.closest && e.target.closest('[class*="selectable-inputs-container"] [role="option"]');
        if (o && o.id !== 'crmnl-folders-option') {
            foldersMode.active = false;
            foldersMode.folder = null;
            setTimeout(syncFolders, 0);
        }
    }, true);

    // the folders view, rendered into the library page
    let renameMode = false;
    let posterTpl = null;
    let posterGridCls = '';
    const folderParam = () => foldersMode.folder;

    const renderFoldersView = (view) => {
        view.textContent = '';
        if (!folderData) {
            view.appendChild(h('div', 'cf-msg', 'Loading…'));
            return;
        }
        const fid = folderParam();
        const folder = fid ? getFolder(fid) : null;

        if (!folder) {
            const grid = h('div', 'cf-grid');
            for (const f of folderData.folders) {
                const card = h('div', 'cf-card');
                card.tabIndex = 0;
                const posters = f.items.filter((i) => i.poster).slice(0, 4);
                const cover = h('div', 'cf-cover cf-n' + posters.length);
                posters.forEach((i) => {
                    const img = h('img');
                    img.src = i.poster;
                    img.loading = 'lazy';
                    cover.appendChild(img);
                });
                card.appendChild(cover);
                card.appendChild(h('div', 'cf-name', f.name));
                card.appendChild(h('div', 'cf-count', f.items.length + (f.items.length === 1 ? ' item' : ' items')));
                card.onclick = () => openFolders(f.id);
                grid.appendChild(card);
            }
            const add = h('div', 'cf-card');
            const cover = h('div', 'cf-cover');
            cover.appendChild(h('div', 'cf-plus', '+'));
            add.appendChild(cover);
            const name = h('div', 'cf-name', 'New folder');
            add.appendChild(name);
            add.onclick = () => {
                if (add.querySelector('input')) return;
                const input = h('input', 'cf-rename');
                input.style.cssText = 'font-size:1rem;width:100%;margin-top:.6rem;box-sizing:border-box';
                input.placeholder = 'Folder name';
                input.addEventListener('keydown', (e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' && input.value.trim()) createFolder(input.value.trim());
                    if (e.key === 'Escape') renderFoldersView(view);
                });
                name.replaceWith(input);
                input.focus();
            };
            grid.appendChild(add);
            view.appendChild(grid);
            return;
        }

        const head = h('div', 'cf-head');
        const back = h('button', 'cf-btn', '← Folders');
        back.onclick = () => openFolders(null);
        head.appendChild(back);
        if (renameMode) {
            const input = h('input', 'cf-rename');
            input.value = folder.name;
            const done = () => {
                renameMode = false;
                if (input.value.trim() && input.value.trim() !== folder.name) {
                    folder.name = input.value.trim();
                    saveFolders();
                }
                renderFoldersView(view);
            };
            input.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') done();
                if (e.key === 'Escape') { renameMode = false; renderFoldersView(view); }
            });
            input.addEventListener('blur', done);
            head.appendChild(input);
            setTimeout(() => input.focus(), 0);
        } else {
            head.appendChild(h('div', 'cf-title', folder.name));
        }
        const rename = h('button', 'cf-btn', 'Rename');
        rename.onclick = () => { renameMode = true; renderFoldersView(view); };
        head.appendChild(rename);
        const del = h('button', 'cf-btn cf-danger', 'Delete');
        let armed = 0;
        del.onclick = () => {
            if (Date.now() - armed < 3000) {
                folderData.folders = folderData.folders.filter((f) => f !== folder);
                saveFolders();
                openFolders(null);
                return;
            }
            armed = Date.now();
            del.textContent = 'Click again to delete';
            setTimeout(() => { if (del.isConnected) del.textContent = 'Delete'; }, 3000);
        };
        head.appendChild(del);
        view.appendChild(head);

        if (!folder.items.length) {
            view.appendChild(h('div', 'cf-msg', 'Empty. Add things with the ⋮ menu on a poster or the save button on a details page.'));
            return;
        }
        // use stremio's own poster cards from the hidden library grid as template so hover, titles etc match
        const libGrid = document.querySelector('[class*="library-content"] [class*="meta-items-container"]');
        const liveTpl = libGrid && libGrid.querySelector('[class*="meta-item-container"]');
        if (liveTpl) {
            posterTpl = liveTpl.cloneNode(true);
            posterGridCls = String(libGrid.className).split(/\s+/).filter((c) => c && c !== 'animation-fade-in').join(' ');
        }

        const items = h('div', posterTpl ? posterGridCls : 'cf-items');
        if (posterTpl) items.style.cssText = 'overflow:visible;height:auto;padding:0';

        for (const it of folder.items) {
            const openIt = () => navigateApp('/metadetails/' + encodeURIComponent(it.type) + '/' + encodeURIComponent(it.id));

            if (!posterTpl) {
                const el = h('div', 'cf-item');
                const poster = h('div', 'cf-poster');
                if (it.poster) {
                    const img = h('img');
                    img.src = it.poster;
                    img.loading = 'lazy';
                    poster.appendChild(img);
                }
                el.appendChild(poster);
                el.appendChild(h('div', 'cf-item-name', it.name || it.id));
                el.onclick = openIt;
                el.oncontextmenu = (e) => {
                    e.preventDefault();
                    openItemMenu(it, folder, el.getBoundingClientRect(), view);
                };
                items.appendChild(el);
                continue;
            }

            const card = posterTpl.cloneNode(true);
            card.classList.remove('hovered', 'active', 'selected');
            card.querySelectorAll('[class*="progress-bar-layer"], [class*="watched-icon-layer"], [class*="new-videos"], [class*="dismiss-icon-layer"], [class*="play-icon-layer"]')
                .forEach((n) => n.remove());

            const link = card.querySelector('a') || card.firstElementChild;
            if (link) {
                link.setAttribute('href', '#/metadetails/' + encodeURIComponent(it.type) + '/' + encodeURIComponent(it.id));
                link.setAttribute('title', it.name || it.id);
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    openIt();
                }, true);
            }

            const layer = card.querySelector('[class*="poster-image-layer"]');
            let img = card.querySelector('[class*="poster-image-layer"] img') || card.querySelector('img');
            if (!img && layer) {
                // template had the fallback icon instead of an image
                layer.textContent = '';
                img = document.createElement('img');
                img.style.cssText = 'width:100%;height:100%;object-fit:cover';
                layer.appendChild(img);
            }
            if (img) {
                img.removeAttribute('srcset');
                img.src = it.poster || '';
                img.alt = ' ';
                img.loading = 'lazy';
            }
            setText(card.querySelector('[class*="title-label"]'), it.name || it.id);

            // hover look is driven by the 'hovered' class in stremio's css
            card.addEventListener('mouseenter', () => card.classList.add('hovered'));
            card.addEventListener('mouseleave', () => card.classList.remove('hovered'));

            const menuBtn = card.querySelector('[class*="menu-label-container"]');
            const onMenu = (e) => {
                e.preventDefault();
                e.stopImmediatePropagation();
                card.classList.add('active');
                openItemMenu(it, folder, (menuBtn || card).getBoundingClientRect(), view, () => card.classList.remove('active'));
            };
            if (menuBtn) {
                menuBtn.querySelectorAll('[class*="menu-container"]').forEach((n) => n.remove());
                menuBtn.addEventListener('click', onMenu, true);
            }
            card.addEventListener('contextmenu', onMenu, true);
            items.appendChild(card);
        }
        view.appendChild(items);
    };

    // small menu for posters inside a folder
    const openItemMenu = (it, folder, rect, view, onClose) => {
        injectFolderCss();
        closePicker();
        picker = h('div');
        picker.id = 'crmnl-picker';
        const row = (label, fn) => {
            const r = h('div', 'cp-row', label);
            r.onclick = fn;
            picker.appendChild(r);
        };
        row('Details', () => {
            closePicker();
            navigateApp('/metadetails/' + encodeURIComponent(it.type) + '/' + encodeURIComponent(it.id));
        });
        row('Add to folder…', () => {
            closePicker();
            openPicker(it, rect, { overlay: true });
        });
        row('Remove from folder', () => {
            closePicker();
            folder.items = folder.items.filter((i) => i !== it);
            saveFolders();
            renderFoldersView(view);
        });
        document.body.appendChild(picker);
        const pr = picker.getBoundingClientRect();
        picker.style.left = Math.min(Math.max(8, rect.left), innerWidth - pr.width - 8) + 'px';
        picker.style.top = Math.min(Math.max(8, rect.top), innerHeight - pr.height - 8) + 'px';
        if (onClose) {
            const obs = new MutationObserver(() => {
                if (!picker || !picker.isConnected) {
                    obs.disconnect();
                    onClose();
                }
            });
            obs.observe(document.body, { childList: true });
        }
        setTimeout(() => {
            document.addEventListener('mousedown', pickerOutside, true);
            document.addEventListener('keydown', pickerKey, true);
        }, 0);
    };

    let viewKey = '';
    const syncFoldersView = () => {
        const content = document.querySelector('[class*="library-content"]');
        let view = document.getElementById('crmnl-folders-view');
        if (!onFoldersRoute() || !content) {
            if (view) view.remove();
            document.querySelectorAll('[data-crmnl-lib-hidden]').forEach((n) => {
                n.style.display = '';
                n.removeAttribute('data-crmnl-lib-hidden');
            });
            viewKey = '';
            return;
        }
        injectFolderCss();
        Array.from(content.children).forEach((c) => {
            if (c.id === 'crmnl-folders-view') return;
            if (/selectable-inputs-container/.test(c.className)) {
                // keep the type dropdown, hide the sort chips
                Array.from(c.children).forEach((cc) => {
                    if (/multiselect-menu/.test(cc.className) || cc.querySelector('[class*="multiselect-menu"]')) return;
                    if (!cc.hasAttribute('data-crmnl-lib-hidden')) {
                        cc.setAttribute('data-crmnl-lib-hidden', '');
                        cc.style.display = 'none';
                    }
                });
                return;
            }
            if (!c.hasAttribute('data-crmnl-lib-hidden')) {
                c.setAttribute('data-crmnl-lib-hidden', '');
                c.style.display = 'none';
            }
        });
        if (!view) {
            view = h('div');
            view.id = 'crmnl-folders-view';
            view.style.cssText = 'flex:1 1 auto;min-height:0;overflow-y:auto;padding:.5rem 1.5rem 4rem;box-sizing:border-box';
            content.appendChild(view);
            viewKey = '';
        }
        const key = route() + '|' + foldersMode.folder + '|' + (folderData ? JSON.stringify(folderData).length : 'x') + '|' + renameMode;
        if (key !== viewKey) {
            viewKey = key;
            renderFoldersView(view);
        }
    };
    onFolders(() => {
        viewKey = '';
        syncFoldersView();
    });

    const syncFolders = () => {
        syncPosterMenu();
        syncLibraryDropdown();
        syncFoldersView();
    };
    {
        let queued = false;
        const start = () => {
            new MutationObserver((muts) => {
                if (queued) return;
                if (muts.every((m) => m.target.closest && m.target.closest('#crmnl-folders-view, #crmnl-picker'))) return;
                queued = true;
                requestAnimationFrame(() => {
                    queued = false;
                    syncFolders();
                });
            }).observe(document.documentElement, { childList: true, subtree: true });
            window.addEventListener('hashchange', () => {
                closePicker();
                renameMode = false;
                viewKey = '';
                syncFolders();
            });
            syncFolders();
        };
        if (document.documentElement) start();
        else document.addEventListener('DOMContentLoaded', start);
    }
})();
