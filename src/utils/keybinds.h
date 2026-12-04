#ifndef KEYBINDS_H
#define KEYBINDS_H

#include "nlohmann/json.hpp"

// collects mpv keybinds from portable_config/input.conf and portable_config/scripts/*
nlohmann::json CollectMpvKeybinds();

#endif
