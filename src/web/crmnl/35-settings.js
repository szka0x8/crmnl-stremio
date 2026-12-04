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
