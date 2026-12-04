#ifndef STREMIO_DISCORD_H
#define STREMIO_DISCORD_H

void InitializeDiscord();
void SetDiscordPresenceFromArgs(const std::vector<std::string>& args);
void HandleDiscordShellEvent(const std::string& ev, const std::vector<std::string>& args);

#endif
