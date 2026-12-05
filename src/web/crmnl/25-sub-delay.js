// delay for built-in subs, stremio greys the stepper out and only does it for addon subs
// we drive mpv's sub-delay ourselves while an embedded track is on
const subDelay = { sid: null, delay: 0, path: null };
const SUB_DELAY_STEP = 0.1;

const subDelayCss = `
[data-crmnl-delay] [class*="content"]{opacity:1 !important}
[data-crmnl-delay] [class*="button"]{pointer-events:auto !important;opacity:1 !important;cursor:pointer}
`;

const injectSubDelayCss = () => {
    if (document.getElementById('crmnl-sub-delay-css') || !document.head) return;
    const st = document.createElement('style');
    st.id = 'crmnl-sub-delay-css';
    st.textContent = subDelayCss;
    document.head.appendChild(st);
};

const builtinSubOn = () => typeof subDelay.sid === 'number' && subDelay.sid > 0;

const fmtDelay = (s) => {
    const v = Math.round(s * 10) / 10;
    return (Object.is(v, -0) ? 0 : v) + 's';
};

// delay stepper is the first of three in the settings list, it's gone when live sync is ready
const findDelayStepper = () => {
    const list = document.querySelector('[class*="subtitles-settings-container"] [class*="settings-list"]');
    if (!list) return null;
    const steppers = Array.from(list.children).filter((el) => /(^|\s)stepper/.test(el.className));
    return steppers.length === 3 ? steppers[0] : null;
};

const syncDelayStepper = () => {
    if (!inPlayer()) return;
    const st = findDelayStepper();
    if (!st) return;
    const value = st.querySelector('[class*="value"]');
    if (!value) return;

    if (!builtinSubOn()) {
        if (st.dataset.crmnlDelay) {
            delete st.dataset.crmnlDelay;
            value.textContent = '--';
        }
        return;
    }
    // addon subs have their own working delay, leave those alone
    if (!st.dataset.crmnlDelay && value.textContent.trim() !== '--') return;

    injectSubDelayCss();
    st.dataset.crmnlDelay = '1';
    const label = fmtDelay(subDelay.delay);
    if (value.textContent !== label) value.textContent = label;
};

const setSubDelay = (s) => {
    subDelay.delay = Math.round(s * 10) / 10;
    send('mpv-set-prop', ['sub-delay', subDelay.delay]);
    syncDelayStepper();
};

// keep stremio's own hold-to-repeat timers from starting on our stepper
document.addEventListener('mousedown', (e) => {
    if (e.target.closest && e.target.closest('[data-crmnl-delay]') && builtinSubOn()) e.stopPropagation();
}, true);

document.addEventListener('mouseup', (e) => {
    const st = e.target.closest && e.target.closest('[data-crmnl-delay]');
    if (!st || !builtinSubOn()) return;
    const buttons = st.querySelectorAll('[class*="button"]');
    if (buttons.length < 2) return;
    if (buttons[0].contains(e.target)) setSubDelay(subDelay.delay - SUB_DELAY_STEP);
    else if (buttons[buttons.length - 1].contains(e.target)) setSubDelay(subDelay.delay + SUB_DELAY_STEP);
    else return;
    e.stopPropagation();
}, true);

ipc.addEventListener('message', (e) => {
    let msg;
    try {
        msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch (_) {
        return;
    }
    if (!msg || msg.type !== 1 || !Array.isArray(msg.args) || msg.args[0] !== 'mpv-prop-change') return;
    const prop = msg.args[1] || {};
    if (prop.name === 'sid') {
        subDelay.sid = prop.data;
        syncDelayStepper();
    } else if (prop.name === 'sub-delay' && typeof prop.data === 'number') {
        subDelay.delay = prop.data;
        syncDelayStepper();
    } else if (prop.name === 'path') {
        // new video starts without the old delay
        if (prop.data && subDelay.path && prop.data !== subDelay.path && subDelay.delay !== 0) setSubDelay(0);
        subDelay.path = prop.data || subDelay.path;
    }
});

{
    let queued = false;
    const start = () => {
        new MutationObserver(() => {
            if (queued || !inPlayer()) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                syncDelayStepper();
            });
        }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start);
}
