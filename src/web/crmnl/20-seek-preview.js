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
