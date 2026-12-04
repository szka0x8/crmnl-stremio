cmake_minimum_required(VERSION 3.16)

project(stremio VERSION "5.0.23")

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

option(DEBUG_LOG "Allow debug logs" ON)

# Locate MPV
if(CMAKE_SIZEOF_VOID_P EQUAL 8)
    # 64-bit architecture
    set(MPV_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/x86_64/include")
    set(MPV_LIBRARY "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/x86_64/mpv.lib")
    set(MPV_DLL "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/x86_64/libmpv-2.dll")

else()
    # 32-bit architecture
    set(MPV_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/i686/include")
    set(MPV_LIBRARY "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/i686/mpv.lib")
    set(MPV_DLL "${CMAKE_CURRENT_SOURCE_DIR}/deps/libmpv/i686/libmpv-2.dll")

endif()

include_directories(${MPV_INCLUDE_DIR})

include_directories(${MPV_INCLUDE_DIR})
include_directories(${CMAKE_CURRENT_SOURCE_DIR}/src/utils)

find_package(OpenSSL REQUIRED)
find_package(CURL REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)
find_package(unofficial-webview2 CONFIG REQUIRED)

set(SOURCES
        src/main.cpp
        stremio.rc
        src/core/globals.h
        src/core/globals.cpp
        src/utils/helpers.h
        src/utils/helpers.cpp
        src/utils/config.h
        src/utils/config.cpp
        src/utils/crashlog.h
        src/utils/crashlog.cpp
        src/mpv/player.h
        src/mpv/player.cpp
        src/node/server.cpp
        src/node/server.h
        src/tray/tray.h
        src/tray/tray.cpp
        src/ui/splash.h
        src/ui/splash.cpp
        src/updater/updater.cpp
        src/updater/updater.h
        src/webview/webview.h
        src/webview/webview.cpp
        src/ui/mainwindow.h
        src/ui/mainwindow.cpp
        src/resource.h
        src/utils/extensions.cpp
        src/utils/extensions.h
        src/utils/discord.cpp
        src/utils/discord.h
        src/utils/discord_rpc.h
        src/utils/discord_rpc.cpp
        src/utils/keybinds.h
        src/utils/keybinds.cpp
        src/utils/webmods.h
        src/utils/webmods.cpp
)

add_executable(${PROJECT_NAME} WIN32 ${SOURCES})

# crmnl.js gets joined from src/web/crmnl/*.js at build time and embedded as a resource
file(GLOB CRMNL_JS_PARTS CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/src/web/crmnl/*.js)
set(CRMNL_JS_OUT ${CMAKE_CURRENT_BINARY_DIR}/crmnl.js)
add_custom_command(
        OUTPUT ${CRMNL_JS_OUT}
        COMMAND ${CMAKE_COMMAND} -DDIR=${CMAKE_CURRENT_SOURCE_DIR}/src/web/crmnl -DOUT=${CRMNL_JS_OUT} -P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/concat_js.cmake
        DEPENDS ${CRMNL_JS_PARTS} ${CMAKE_CURRENT_SOURCE_DIR}/cmake/concat_js.cmake
        COMMENT "joining crmnl.js"
        VERBATIM)
configure_file(cmake/crmnl_js.rc.in ${CMAKE_CURRENT_BINARY_DIR}/crmnl_js.rc @ONLY)
target_sources(${PROJECT_NAME} PRIVATE ${CMAKE_CURRENT_BINARY_DIR}/crmnl_js.rc ${CRMNL_JS_OUT})
set_source_files_properties(${CMAKE_CURRENT_BINARY_DIR}/crmnl_js.rc PROPERTIES OBJECT_DEPENDS ${CRMNL_JS_OUT})


target_link_libraries(${PROJECT_NAME} PRIVATE
        gdiplus.lib
        dwmapi.lib
        Shcore.lib
        Msimg32.lib
        winhttp.lib
        shlwapi.lib
        nlohmann_json::nlohmann_json
        unofficial::webview2::webview2
        OpenSSL::SSL
        OpenSSL::Crypto
        CURL::libcurl
        ${MPV_LIBRARY}
)

target_compile_definitions(${PROJECT_NAME} PRIVATE DEBUG_LOG)

# version only lives in project() above, installer reads it too
target_compile_definitions(${PROJECT_NAME} PRIVATE APP_VERSION="${PROJECT_VERSION}")

# Copy MPV DLL
add_custom_command(TARGET ${PROJECT_NAME} POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E copy_if_different
        "${MPV_DLL}"
        $<TARGET_FILE_DIR:${PROJECT_NAME}>
)