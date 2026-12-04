#include "keybinds.h"

#include <filesystem>
#include <fstream>
#include <regex>
#include <sstream>
#include <string>

#include "helpers.h"

namespace fs = std::filesystem;

static std::string Trim(const std::string& s) {
    size_t a = s.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) return {};
    size_t b = s.find_last_not_of(" \t\r\n");
    return s.substr(a, b - a + 1);
}

// "Audio Normalization is now: ${af}" -> "Audio Normalization is now"
static std::string CleanLabel(std::string s) {
    s = std::regex_replace(s, std::regex(R"(\$\{[^}]*\})"), "");
    s = Trim(s);
    while (!s.empty() && (s.back() == ':' || s.back() == '=' || s.back() == '-')) s.pop_back();
    return Trim(s);
}

static void ParseInputConf(const fs::path& file, nlohmann::json& out) {
    std::ifstream in(file);
    if (!in) return;

    static const std::regex showText(R"(show-text\s+["']([^"']*)["'])");
    std::string line, lastComment;
    while (std::getline(in, line)) {
        std::string t = Trim(line);
        if (t.empty()) {
            lastComment.clear();
            continue;
        }
        if (t[0] == '#') {
            lastComment = Trim(t.substr(1));
            continue;
        }

        size_t sp = t.find_first_of(" \t");
        if (sp == std::string::npos) continue;
        std::string key = t.substr(0, sp);
        std::string cmd = Trim(t.substr(sp));

        // drop trailing inline comment
        size_t hash = cmd.find(" #");
        if (hash != std::string::npos) cmd = Trim(cmd.substr(0, hash));
        if (cmd == "ignore") continue;

        std::string label;
        std::smatch m;
        if (std::regex_search(cmd, m, showText)) {
            // dynamic text like "now: ${af}" reads worse than the comment above it
            bool dynamic = m[1].str().find("${") != std::string::npos;
            label = (dynamic && !lastComment.empty()) ? lastComment : CleanLabel(m[1].str());
        }
        if (label.empty()) label = lastComment;
        if (label.empty()) label = cmd;

        out.push_back({{"key", key}, {"label", label}, {"source", "input.conf"}});
    }
}

static void ParseScript(const fs::path& file, nlohmann::json& out) {
    std::ifstream in(file, std::ios::binary);
    if (!in) return;
    std::stringstream ss;
    ss << in.rdbuf();
    std::string src = ss.str();

    // mp.add_key_binding('Tab', 'skip-key', fn) / mp.add_forced_key_binding(...)
    static const std::regex binding(R"(add_(?:forced_)?key_binding\s*\(\s*["']([^"']+)["']\s*,\s*["']([^"']+)["'])");
    const std::string name = WStringToUtf8(file.stem().wstring());
    for (auto it = std::sregex_iterator(src.begin(), src.end(), binding); it != std::sregex_iterator(); ++it) {
        out.push_back({
            {"key", (*it)[1].str()},
            {"label", name + " (" + (*it)[2].str() + ")"},
            {"source", WStringToUtf8(file.filename().wstring())},
        });
    }
}

nlohmann::json CollectMpvKeybinds() {
    nlohmann::json out = nlohmann::json::array();
    try {
        const fs::path cfg = fs::path(GetExeDirectory()) / L"portable_config";
        ParseInputConf(cfg / L"input.conf", out);

        const fs::path scripts = cfg / L"scripts";
        if (fs::is_directory(scripts)) {
            for (const auto& e : fs::directory_iterator(scripts)) {
                if (!e.is_regular_file()) continue;
                auto ext = e.path().extension().wstring();
                if (ext == L".lua" || ext == L".js") ParseScript(e.path(), out);
            }
        }
    } catch (...) {
    }
    return out;
}
