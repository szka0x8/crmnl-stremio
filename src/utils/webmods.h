#ifndef WEBMODS_H
#define WEBMODS_H

#include <string>
#include <vector>
#include "nlohmann/json.hpp"

// portable_config/webmods
//   *.theme.css  -> themes, one active at a time, switchable live
//   other *.css  -> css mods, toggle live
//   *.js         -> js mods, toggle applies after restart
// choice is stored in stremio-settings.ini [WebMods]

// scripts to add with AddScriptToExecuteOnDocumentCreated
std::vector<std::wstring> BuildWebModScripts();

nlohmann::json WebModsState();
void SetWebModTheme(const std::string& id);
void SetWebModEnabled(const std::string& id, bool enabled);

// mpv scripts, disabled ones are not loaded (applies after restart)
std::vector<std::string> EnabledMpvScriptPaths();
nlohmann::json MpvScriptsState();
void SetMpvScriptEnabled(const std::string& id, bool enabled);

// library folders, stored in portable_config/crmnl-folders.json
nlohmann::json LoadLibraryFolders();
void SaveLibraryFolders(const std::string& jsonText);

#endif
