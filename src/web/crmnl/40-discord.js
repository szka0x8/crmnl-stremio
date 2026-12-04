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
