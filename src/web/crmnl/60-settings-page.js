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
            { info: 'crmnlStremio version', value: () => shellVersion() },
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
