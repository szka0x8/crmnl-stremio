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
