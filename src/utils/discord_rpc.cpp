#include "discord_rpc.h"

#include <windows.h>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <vector>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

namespace {

enum Op : int32_t { OP_HANDSHAKE = 0, OP_FRAME = 1, OP_CLOSE = 2, OP_PING = 3, OP_PONG = 4 };

std::string g_appId;
DiscordEventHandlers g_handlers{};
std::thread g_worker;
std::atomic<bool> g_running{false};
std::mutex g_mtx;
std::condition_variable g_cv;

// latest presence wins, nullopt json = clear
std::optional<json> g_pending;
bool g_hasPending = false;
std::optional<json> g_current;

std::mutex g_cbMtx;
std::vector<std::function<void()>> g_callbacks;

HANDLE g_pipe = INVALID_HANDLE_VALUE;
int g_nonce = 0;

std::string str(const json& j, const char* key) {
    if (!j.is_object()) return {};
    auto it = j.find(key);
    return it != j.end() && it->is_string() ? it->get<std::string>() : std::string();
}

int num(const json& j, const char* key) {
    if (!j.is_object()) return 0;
    auto it = j.find(key);
    return it != j.end() && it->is_number_integer() ? it->get<int>() : 0;
}

const json& obj(const json& j, const char* key) {
    static const json empty = json::object();
    if (!j.is_object()) return empty;
    auto it = j.find(key);
    return it != j.end() && it->is_object() ? *it : empty;
}

void queueCallback(std::function<void()> fn) {
    std::lock_guard<std::mutex> lk(g_cbMtx);
    g_callbacks.push_back(std::move(fn));
}

void closePipe() {
    if (g_pipe != INVALID_HANDLE_VALUE) {
        CloseHandle(g_pipe);
        g_pipe = INVALID_HANDLE_VALUE;
    }
}

bool writeFrame(int32_t op, const json& j) {
    if (g_pipe == INVALID_HANDLE_VALUE) return false;
    const std::string payload = j.dump(-1, ' ', false, json::error_handler_t::replace);
    std::vector<char> buf(8 + payload.size());
    int32_t len = (int32_t)payload.size();
    memcpy(buf.data(), &op, 4);
    memcpy(buf.data() + 4, &len, 4);
    memcpy(buf.data() + 8, payload.data(), payload.size());
    DWORD written = 0;
    return WriteFile(g_pipe, buf.data(), (DWORD)buf.size(), &written, nullptr) && written == buf.size();
}

bool readExact(void* dst, DWORD n) {
    DWORD got = 0;
    while (got < n) {
        DWORD r = 0;
        if (!ReadFile(g_pipe, (char*)dst + got, n - got, &r, nullptr) || r == 0) return false;
        got += r;
    }
    return true;
}

// returns false if the pipe broke
bool readFrame(int32_t& op, json& out, bool block) {
    if (!block) {
        DWORD avail = 0;
        if (!PeekNamedPipe(g_pipe, nullptr, 0, nullptr, &avail, nullptr)) return false;
        if (avail < 8) { op = -1; return true; }
    }
    int32_t len = 0;
    if (!readExact(&op, 4) || !readExact(&len, 4)) return false;
    if (len < 0 || len > 64 * 1024) return false;
    std::string payload(len, '\0');
    if (len && !readExact(payload.data(), len)) return false;
    out = json::parse(payload, nullptr, false);
    return true;
}

bool connectPipe() {
    for (int i = 0; i < 10; i++) {
        std::wstring name = L"\\\\.\\pipe\\discord-ipc-" + std::to_wstring(i);
        HANDLE h = CreateFileW(name.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
        if (h != INVALID_HANDLE_VALUE) {
            g_pipe = h;
            return true;
        }
    }
    return false;
}

bool handshake() {
    if (!writeFrame(OP_HANDSHAKE, {{"v", 1}, {"client_id", g_appId}})) return false;
    int32_t op = 0;
    json res;
    if (!readFrame(op, res, true)) return false;
    if (op == OP_CLOSE || !res.is_object()) {
        int code = num(res, "code");
        std::string msg = str(res, "message");
        if (msg.empty()) msg = "handshake refused";
        queueCallback([code, msg] { if (g_handlers.errored) g_handlers.errored(code, msg.c_str()); });
        return false;
    }
    if (str(res, "evt") == "READY") {
        const json& user = obj(obj(res, "data"), "user");
        std::string id = str(user, "id"), name = str(user, "username"), global = str(user, "global_name");
        queueCallback([id, name, global] {
            DiscordUser u{id.c_str(), name.c_str(), global.c_str()};
            if (g_handlers.ready) g_handlers.ready(&u);
        });
    }
    return true;
}

bool sendActivity(const std::optional<json>& activity) {
    json args = {{"pid", (int)GetCurrentProcessId()}};
    args["activity"] = activity ? *activity : json(nullptr);
    return writeFrame(OP_FRAME, {{"cmd", "SET_ACTIVITY"}, {"args", args}, {"nonce", std::to_string(++g_nonce)}});
}

void disconnected(const char* why) {
    closePipe();
    std::string msg = why;
    queueCallback([msg] { if (g_handlers.disconnected) g_handlers.disconnected(0, msg.c_str()); });
}

void workerLoopImpl() {
    bool connected = false;
    auto nextTry = std::chrono::steady_clock::now();

    while (g_running) {
        if (!connected && std::chrono::steady_clock::now() >= nextTry) {
            if (connectPipe() && handshake()) {
                connected = true;
                std::lock_guard<std::mutex> lk(g_mtx);
                if (g_current || g_hasPending) {
                    if (g_hasPending) { g_current = g_pending; g_hasPending = false; }
                    if (!sendActivity(g_current)) { connected = false; }
                }
            } else {
                closePipe();
                nextTry = std::chrono::steady_clock::now() + std::chrono::seconds(5);
            }
        }

        if (connected) {
            std::optional<json> toSend;
            bool send = false;
            {
                std::lock_guard<std::mutex> lk(g_mtx);
                if (g_hasPending) {
                    toSend = g_pending;
                    g_current = g_pending;
                    g_hasPending = false;
                    send = true;
                }
            }
            if (send && !sendActivity(toSend)) {
                connected = false;
                disconnected("write failed");
                continue;
            }

            for (;;) {
                int32_t op = -1;
                json msg;
                if (!readFrame(op, msg, false)) { connected = false; disconnected("pipe closed"); break; }
                if (op == -1) break;
                if (op == OP_PING) writeFrame(OP_PONG, msg);
                else if (op == OP_CLOSE) { connected = false; disconnected("closed by discord"); break; }
                else if (op == OP_FRAME && str(msg, "evt") == "ERROR") {
                    int code = num(obj(msg, "data"), "code");
                    std::string m = str(obj(msg, "data"), "message");
                    queueCallback([code, m] { if (g_handlers.errored) g_handlers.errored(code, m.c_str()); });
                }
            }
            if (!connected) nextTry = std::chrono::steady_clock::now() + std::chrono::seconds(5);
        }

        std::unique_lock<std::mutex> lk(g_mtx);
        g_cv.wait_for(lk, std::chrono::milliseconds(250), [] { return g_hasPending || !g_running; });
    }

    if (connected) {
        sendActivity(std::nullopt);
        writeFrame(OP_CLOSE, json::object());
    }
    closePipe();
}

void workerLoop() {
    // never let the rpc thread take the app down
    while (g_running) {
        try {
            workerLoopImpl();
            return;
        } catch (const std::exception& e) {
            closePipe();
            std::string m = std::string("rpc thread error: ") + e.what();
            queueCallback([m] { if (g_handlers.errored) g_handlers.errored(-1, m.c_str()); });
        } catch (...) {
            closePipe();
        }
        std::this_thread::sleep_for(std::chrono::seconds(5));
    }
}

void put(json& j, const char* key, const char* val) {
    if (val && *val) j[key] = val;
}

}

void Discord_Initialize(const char* applicationId, DiscordEventHandlers* handlers, int, const char*) {
    if (g_running) return;
    g_appId = applicationId ? applicationId : "";
    g_handlers = handlers ? *handlers : DiscordEventHandlers{};
    g_running = true;
    g_worker = std::thread(workerLoop);
}

void Discord_Shutdown() {
    if (!g_running) return;
    g_running = false;
    g_cv.notify_all();
    if (g_worker.joinable()) g_worker.join();
}

void Discord_RunCallbacks() {
    std::vector<std::function<void()>> cbs;
    {
        std::lock_guard<std::mutex> lk(g_cbMtx);
        cbs.swap(g_callbacks);
    }
    for (auto& cb : cbs) cb();
}

void Discord_UpdatePresence(const DiscordRichPresence* p) {
    if (!p) { Discord_ClearPresence(); return; }

    json a = json::object();
    a["type"] = p->type;
    if (p->statusDisplayType) a["status_display_type"] = p->statusDisplayType;
    put(a, "state", p->state);
    put(a, "details", p->details);

    json ts = json::object();
    if (p->startTimestamp) ts["start"] = p->startTimestamp;
    if (p->endTimestamp) ts["end"] = p->endTimestamp;
    if (!ts.empty()) a["timestamps"] = ts;

    json assets = json::object();
    put(assets, "large_image", p->largeImageKey);
    put(assets, "large_text", p->largeImageText);
    put(assets, "small_image", p->smallImageKey);
    put(assets, "small_text", p->smallImageText);
    if (!assets.empty()) a["assets"] = assets;

    json buttons = json::array();
    if (p->button1Label && *p->button1Label && p->button1Url && *p->button1Url)
        buttons.push_back({{"label", p->button1Label}, {"url", p->button1Url}});
    if (p->button2Label && *p->button2Label && p->button2Url && *p->button2Url)
        buttons.push_back({{"label", p->button2Label}, {"url", p->button2Url}});
    if (!buttons.empty()) a["buttons"] = buttons;

    {
        std::lock_guard<std::mutex> lk(g_mtx);
        g_pending = a;
        g_hasPending = true;
    }
    g_cv.notify_all();
}

void Discord_ClearPresence() {
    {
        std::lock_guard<std::mutex> lk(g_mtx);
        g_pending = std::nullopt;
        g_hasPending = true;
    }
    g_cv.notify_all();
}
