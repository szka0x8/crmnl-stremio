#include <iostream>
#include "../core/globals.h"
#include "crashlog.h"
#include "discord_rpc.h"
#include "../ui/mainwindow.h"

static bool g_discordConnected = false;

static void SendDiscordStatus() {
    nlohmann::json j;
    j["connected"] = g_isRpcOn && g_discordConnected;
    SendToJS("discord-status", j);
}

void Discord_Ready(const DiscordUser* user) {
    std::cout << "[DISCORD]: Connected to Discord user: " + std::string(user->username);
    g_discordConnected = true;
    SendDiscordStatus();
}

void Discord_Disconnected(int errorCode, const char* message) {
    std::cout << "[DISCORD]: Disconnected (" + std::to_string(errorCode) + "): " + std::string(message);
    g_discordConnected = false;
    SendDiscordStatus();
}

void Discord_Error(int errorCode, const char* message) {
    std::cout << "[DISCORD]: Error (" + std::to_string(errorCode) + "): " + std::string(message);
    AppendToCrashLog("[DISCORD]: Error (" + std::to_string(errorCode) + "): " + std::string(message));
}

// swap for your own app id from discord.com/developers so the card says crmnl-stremio
static constexpr const char* kDiscordAppId = "1361448446862692492";
static constexpr const char* kCrmnlLogo = "https://raw.githubusercontent.com/szka0x8/crmnl-stremio/webview-windows/images/crmnl-discord.png";
static constexpr const char* kCrmnlName = "crmnl-stremio";
static constexpr const char* kCrmnlRepo = "https://github.com/szka0x8/crmnl-stremio";

void InitializeDiscord()
{
    DiscordEventHandlers handlers{};
    memset(&handlers, 0, sizeof(handlers));
    handlers.ready = Discord_Ready;
    handlers.disconnected = Discord_Disconnected;
    handlers.errored = Discord_Error;

    Discord_Initialize(kDiscordAppId, &handlers, 1, nullptr);
}

static int ToInt(const std::string& s) {
    try { return std::stoi(s); } catch (...) { return 0; }
}

// args from crmnl.js:
// 0 "watching", 1 type, 2 title, 3 season, 4 episode, 5 episode name, 6 episode thumb,
// 7 poster, 8 elapsed, 9 duration, 10 paused, 11 imdb link, 12 share link
static void SetDiscordWatchingPresence(const std::vector<std::string>& args) {
    DiscordRichPresence p{};
    memset(&p, 0, sizeof(p));
    std::string state;

    const bool series = args[1] == "series" && !args[3].empty() && !args[4].empty();
    const bool paused = args[10] == "yes";

    p.type = DISCORD_ACTIVITY_TYPE_WATCHING;
    p.statusDisplayType = 2;
    p.details = args[2].c_str();
    p.largeImageKey = args[7].empty() ? kCrmnlLogo : args[7].c_str();
    p.largeImageText = args[2].c_str();
    p.smallImageKey = kCrmnlLogo;
    p.smallImageText = kCrmnlName;

    if (series) {
        state = "S" + args[3] + " E" + args[4];
        if (!args[5].empty()) state += " \xC2\xB7 " + args[5];
    } else {
        state = "Movie";
    }
    if (paused) state = "Paused \xC2\xB7 " + state;
    p.state = state.c_str();

    if (!paused) {
        const std::time_t now = std::chrono::system_clock::to_time_t(std::chrono::system_clock::now());
        const int elapsed = ToInt(args[8]);
        const int duration = ToInt(args[9]);
        p.startTimestamp = now - elapsed;
        if (duration > elapsed) p.endTimestamp = now + (duration - elapsed);
    }

    if (!args[11].empty()) {
        p.button1Label = "IMDb";
        p.button1Url = args[11].c_str();
    }
    // share link is only sent when buttons are on in crmnl settings
    if (args.size() > 12 && !args[12].empty()) {
        p.button2Label = kCrmnlName;
        p.button2Url = kCrmnlRepo;
    }

    Discord_UpdatePresence(&p);
}

// 0 "meta-detail", 1 type, 2 title, 3 poster
static void SetDiscordMetaDetailPresence(const std::vector<std::string>& args) {
    DiscordRichPresence p{};
    memset(&p, 0, sizeof(p));

    p.type = DISCORD_ACTIVITY_TYPE_WATCHING;
    p.details = args[2].c_str();
    p.state = args[1] == "movie" ? "Checking out a movie" : "Checking out a series";
    p.largeImageKey = args[3].empty() ? kCrmnlLogo : args[3].c_str();
    p.largeImageText = args[2].c_str();
    p.smallImageKey = kCrmnlLogo;
    p.smallImageText = kCrmnlName;

    Discord_UpdatePresence(&p);
}

static void SetDiscordBrowsingPresence(const char* details) {
    DiscordRichPresence p{};
    memset(&p, 0, sizeof(p));

    p.type = DISCORD_ACTIVITY_TYPE_WATCHING;
    p.details = details;
    p.state = "Browsing";
    p.largeImageKey = kCrmnlLogo;
    p.largeImageText = kCrmnlName;

    Discord_UpdatePresence(&p);
}

void SetDiscordPresenceFromArgs(const std::vector<std::string>& args) {
    if (!g_isRpcOn || args.empty()) {
        return;
    }

    const std::string& embedType = args[0];
    if (embedType == "watching" && args.size() >= 12) {
        SetDiscordWatchingPresence(args);
    } else if (embedType == "meta-detail" && args.size() >= 4) {
        SetDiscordMetaDetailPresence(args);
    } else if (embedType == "board") {
        SetDiscordBrowsingPresence("On the board");
    } else if (embedType == "discover") {
        SetDiscordBrowsingPresence("Discovering something new");
    } else if (embedType == "library") {
        SetDiscordBrowsingPresence("In the library");
    } else if (embedType == "calendar") {
        SetDiscordBrowsingPresence("Checking the calendar");
    } else if (embedType == "addons") {
        SetDiscordBrowsingPresence("Looking at addons");
    } else if (embedType == "settings") {
        SetDiscordBrowsingPresence("In settings");
    } else if (embedType == "search") {
        SetDiscordBrowsingPresence("Searching");
    } else if (embedType == "clear") {
        Discord_ClearPresence();
    }
}

// upstream stremio-web discord events, we only answer the status
// crmnl.js drives the actual presence via "activity" so stremio's own one is ignored
void HandleDiscordShellEvent(const std::string& ev, const std::vector<std::string>& args) {
    (void)args;
    if (ev == "discord-connect") {
        SendDiscordStatus();
    }
}
