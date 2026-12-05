// stremio pushes subs above the control bar (offset minimum = bar height in %), so anything
// below ~11% did nothing and the menu value jumped around. report the bar as 0 high so the
// vertical position is always exactly what you set. the bar's size is only read for that check
const crmnlRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function () {
    const r = crmnlRect.call(this);
    const cls = this.className;
    if (typeof cls === 'string' && cls.indexOf('control-bar-layer') !== -1) {
        return new DOMRect(r.x, r.y + r.height, r.width, 0);
    }
    return r;
};
