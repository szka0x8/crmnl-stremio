#include "webmods.h"

#include <windows.h>
#include <algorithm>
#include <filesystem>
#include <regex>
#include <set>
#include <fstream>
#include <sstream>

#include "helpers.h"

namespace fs = std::filesystem;

enum class ModKind { Theme, Css, Js };

struct WebMod {
    fs::path path;
    std::string id;   // path relative to webmods, forward slashes
    std::string name;
    ModKind kind;
};

static fs::path WebModsRoot() {
    return fs::path(GetExeDirectory()) / L"portable_config" / L"webmods";
}

static std::wstring IniPath() {
    return (fs::path(GetExeDirectory()) / L"portable_config" / L"stremio-settings.ini").wstring();
}

static std::string ReadIni(const wchar_t* key, const wchar_t* def, const wchar_t* section = L"WebMods") {
    wchar_t buf[4096];
    GetPrivateProfileStringW(section, key, def, buf, _countof(buf), IniPath().c_str());
    return WStringToUtf8(buf);
}

static void WriteIni(const wchar_t* key, const std::string& value, const wchar_t* section = L"WebMods") {
    WritePrivateProfileStringW(section, key, Utf8ToWstring(value).c_str(), IniPath().c_str());
}

static std::set<std::string> DisabledSet(const wchar_t* section = L"WebMods") {
    std::set<std::string> out;
    std::stringstream ss(ReadIni(L"Disabled", L"", section));
    std::string item;
    while (std::getline(ss, item, ',')) {
        if (!item.empty()) out.insert(item);
    }
    return out;
}

static void SaveDisabled(const std::set<std::string>& s, const wchar_t* section = L"WebMods") {
    std::string joined;
    for (const auto& i : s) {
        if (!joined.empty()) joined += ",";
        joined += i;
    }
    WriteIni(L"Disabled", joined, section);
}

static bool EndsWith(const std::wstring& s, const std::wstring& suffix) {
    if (s.size() < suffix.size()) return false;
    return _wcsicmp(s.c_str() + s.size() - suffix.size(), suffix.c_str()) == 0;
}

// "@name Amoled Theme" from the header comment, else the file name
static std::string ModName(const fs::path& p, const std::string& content, ModKind kind) {
    static const std::regex nameRe(R"(@name\s+([^\r\n*]+))");
    std::smatch m;
    std::string head = content.substr(0, 2000);
    if (std::regex_search(head, m, nameRe)) {
        std::string n = m[1].str();
        while (!n.empty() && (n.back() == ' ' || n.back() == '\t')) n.pop_back();
        if (!n.empty()) return n;
    }
    std::wstring stem = p.filename().wstring();
    for (const wchar_t* suf : {L".theme.css", L".plugin.js", L".webmod.css", L".webmod.js", L".css", L".js"}) {
        if (EndsWith(stem, suf)) {
            stem.resize(stem.size() - wcslen(suf));
            break;
        }
    }
    (void)kind;
    return WStringToUtf8(stem);
}

static std::vector<WebMod> ScanWebMods() {
    std::vector<WebMod> mods;
    const fs::path root = WebModsRoot();
    std::error_code ec;
    if (!fs::is_directory(root, ec)) return mods;

    for (const auto& e : fs::recursive_directory_iterator(root, ec)) {
        if (!e.is_regular_file()) continue;
        const std::wstring file = e.path().filename().wstring();
        ModKind kind;
        if (EndsWith(file, L".theme.css")) kind = ModKind::Theme;
        else if (EndsWith(file, L".css")) kind = ModKind::Css;
        else if (EndsWith(file, L".js")) kind = ModKind::Js;
        else continue;

        std::string content;
        if (!ReadFileUtf8(e.path().wstring(), content)) continue;

        std::wstring rel = fs::relative(e.path(), root, ec).wstring();
        std::replace(rel.begin(), rel.end(), L'\\', L'/');
        mods.push_back({e.path(), WStringToUtf8(rel), ModName(e.path(), content, kind), kind});
    }
    std::sort(mods.begin(), mods.end(), [](const WebMod& a, const WebMod& b) {
        return _stricmp(a.id.c_str(), b.id.c_str()) < 0;
    });
    return mods;
}

// selected theme id, first theme if the user never picked one, "" = none
static std::string SelectedTheme(const std::vector<WebMod>& mods) {
    const std::string sel = ReadIni(L"Theme", L"\x01");
    if (sel != "\x01") return sel;
    for (const auto& m : mods) {
        if (m.kind == ModKind::Theme) return m.id;
    }
    return "";
}

static std::wstring JsString(const std::string& s) {
    nlohmann::json j = s;
    return Utf8ToWstring(j.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace));
}

// style tag that can be switched on and off later through its media attribute
static std::wstring MakeToggleCssScript(const WebMod& m, const std::string& css, bool active) {
    std::wstringstream ss;
    ss <<
    L"(function(){try{"
        L"if(window.top!==window)return;"
        L"var id=" << JsString("crmnl-mod-" + m.id) << L";"
        L"var css=" << JsString(css) << L";"
        L"function inject(){"
            L"var root=document.head||document.documentElement;"
            L"if(!root){setTimeout(inject,25);return;}"
            L"if(document.getElementById(id))return;"
            L"var s=document.createElement('style');"
            L"s.id=id;"
            L"s.setAttribute('data-crmnl-kind'," << JsString(m.kind == ModKind::Theme ? "theme" : "css") << L");"
            L"s.setAttribute('data-crmnl-id'," << JsString(m.id) << L");"
            L"s.media=" << (active ? L"'all'" : L"'not all'") << L";"
            L"s.textContent=css;"
            L"root.appendChild(s);"
        L"}"
        L"inject();"
    L"}catch(e){console.error('crmnl webmod css failed',e);}})();";
    return ss.str();
}

std::vector<std::wstring> BuildWebModScripts() {
    std::vector<std::wstring> scripts;
    const auto mods = ScanWebMods();
    const auto disabled = DisabledSet();
    const std::string theme = SelectedTheme(mods);

    for (const auto& m : mods) {
        if (m.kind == ModKind::Js) continue;
        std::string css;
        if (!ReadFileUtf8(m.path.wstring(), css)) continue;
        bool active = m.kind == ModKind::Theme ? m.id == theme : !disabled.count(m.id);
        scripts.push_back(MakeToggleCssScript(m, css, active));
    }
    // js after css, disabled ones are not injected at all
    for (const auto& m : mods) {
        if (m.kind != ModKind::Js || disabled.count(m.id)) continue;
        std::string js;
        if (!ReadFileUtf8(m.path.wstring(), js)) continue;
        scripts.push_back(MakeInjectJsScript(Utf8ToWstring(m.id), js));
    }
    return scripts;
}

nlohmann::json MpvScriptsState();

nlohmann::json WebModsState() {
    const auto mods = ScanWebMods();
    const auto disabled = DisabledSet();
    nlohmann::json j;
    j["theme"] = SelectedTheme(mods);
    j["items"] = nlohmann::json::array();
    for (const auto& m : mods) {
        const char* kind = m.kind == ModKind::Theme ? "theme" : m.kind == ModKind::Css ? "css" : "js";
        j["items"].push_back({{"id", m.id}, {"name", m.name}, {"kind", kind}, {"enabled", !disabled.count(m.id)}});
    }
    j["scripts"] = MpvScriptsState();
    return j;
}

void SetWebModTheme(const std::string& id) {
    WriteIni(L"Theme", id);
}

void SetWebModEnabled(const std::string& id, bool enabled) {
    auto s = DisabledSet();
    if (enabled) s.erase(id);
    else s.insert(id);
    SaveDisabled(s);
}

// mpv scripts in portable_config/scripts, files (.lua/.js) or folders with a main.lua/main.js
struct MpvScript {
    std::string id;
    fs::path path;
};

static std::vector<MpvScript> ScanMpvScripts() {
    std::vector<MpvScript> out;
    const fs::path dir = fs::path(GetExeDirectory()) / L"portable_config" / L"scripts";
    std::error_code ec;
    if (!fs::is_directory(dir, ec)) return out;
    for (const auto& e : fs::directory_iterator(dir, ec)) {
        const std::wstring file = e.path().filename().wstring();
        bool ok = false;
        if (e.is_regular_file()) {
            ok = EndsWith(file, L".lua") || EndsWith(file, L".js");
        } else if (e.is_directory()) {
            ok = fs::exists(e.path() / L"main.lua", ec) || fs::exists(e.path() / L"main.js", ec);
        }
        if (ok) out.push_back({WStringToUtf8(file), e.path()});
    }
    std::sort(out.begin(), out.end(), [](const MpvScript& a, const MpvScript& b) {
        return _stricmp(a.id.c_str(), b.id.c_str()) < 0;
    });
    return out;
}

std::vector<std::string> EnabledMpvScriptPaths() {
    std::vector<std::string> out;
    const auto disabled = DisabledSet(L"MpvScripts");
    for (const auto& s : ScanMpvScripts()) {
        if (!disabled.count(s.id)) out.push_back(WStringToUtf8(s.path.wstring()));
    }
    return out;
}

nlohmann::json MpvScriptsState() {
    nlohmann::json j = nlohmann::json::array();
    const auto disabled = DisabledSet(L"MpvScripts");
    for (const auto& s : ScanMpvScripts()) {
        j.push_back({{"id", s.id}, {"enabled", !disabled.count(s.id)}});
    }
    return j;
}

void SetMpvScriptEnabled(const std::string& id, bool enabled) {
    auto s = DisabledSet(L"MpvScripts");
    if (enabled) s.erase(id);
    else s.insert(id);
    SaveDisabled(s, L"MpvScripts");
}

// library folders, portable_config/crmnl-folders.json, the page owns the format
static fs::path FoldersFile() {
    return fs::path(GetExeDirectory()) / L"portable_config" / L"crmnl-folders.json";
}

nlohmann::json LoadLibraryFolders() {
    std::string text;
    if (ReadFileUtf8(FoldersFile().wstring(), text)) {
        auto j = nlohmann::json::parse(text, nullptr, false);
        if (j.is_object() && j.contains("folders") && j["folders"].is_array()) return j;
    }
    return {{"folders", nlohmann::json::array()}};
}

void SaveLibraryFolders(const std::string& jsonText) {
    auto j = nlohmann::json::parse(jsonText, nullptr, false);
    if (!j.is_object() || !j.contains("folders") || !j["folders"].is_array()) return;
    // write to a temp file first so a crash cant leave half a file
    const fs::path file = FoldersFile();
    fs::path tmp = file;
    tmp += L".tmp";
    {
        std::ofstream out(tmp, std::ios::binary | std::ios::trunc);
        if (!out) return;
        out << j.dump(2, ' ', false, nlohmann::json::error_handler_t::replace);
    }
    std::error_code ec;
    fs::rename(tmp, file, ec);
    if (ec) {
        fs::remove(file, ec);
        fs::rename(tmp, file, ec);
    }
}
