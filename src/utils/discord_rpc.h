#ifndef STREMIO_DISCORD_RPC_H
#define STREMIO_DISCORD_RPC_H

#include <cstdint>
#include <cstring>

enum DiscordActivityType {
    DISCORD_ACTIVITY_TYPE_PLAYING = 0,
    DISCORD_ACTIVITY_TYPE_LISTENING = 2,
    DISCORD_ACTIVITY_TYPE_WATCHING = 3,
    DISCORD_ACTIVITY_TYPE_COMPETING = 5
};

typedef struct DiscordRichPresence {
    int type;
    const char* state;
    const char* details;
    int64_t startTimestamp;
    int64_t endTimestamp;
    const char* largeImageKey;
    const char* largeImageText;
    const char* smallImageKey;
    const char* smallImageText;
    const char* button1Label;
    const char* button1Url;
    const char* button2Label;
    const char* button2Url;
    int statusDisplayType; // 0 app name, 1 state, 2 details
} DiscordRichPresence;

typedef struct DiscordUser {
    const char* userId;
    const char* username;
    const char* globalName;
} DiscordUser;

typedef struct DiscordEventHandlers {
    void (*ready)(const DiscordUser* request);
    void (*disconnected)(int errorCode, const char* message);
    void (*errored)(int errorCode, const char* message);
} DiscordEventHandlers;

void Discord_Initialize(const char* applicationId, DiscordEventHandlers* handlers, int autoRegister, const char* optionalSteamId);
void Discord_Shutdown();
void Discord_RunCallbacks();
void Discord_UpdatePresence(const DiscordRichPresence* presence);
void Discord_ClearPresence();

#endif
