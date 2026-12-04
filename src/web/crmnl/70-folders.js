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
