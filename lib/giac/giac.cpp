/*
 * giac.cpp -- the native half of lib/giac: giac-flow for Bintana.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Built as `giac.so` (`giac.dll`, `giac.dylib`) beside `Giac.js`.  The
 * engine is giac-flow (vendor/giac-flow): Giac and FlowCE's step engine
 * behind a C API that takes a JSON request and answers JSON.  This plugin
 * installs one global, `GiacNative`:
 *
 *   GiacNative.Call(request)  -> the answer, as JSON text
 *   GiacNative.Version()      -> "giac-flow 0.1.0, Giac 1176b28"
 *
 * and Giac.js builds the requests and reads the answers.  One giac-flow
 * session serves the process: gf_call serializes its calls, so the window
 * and a Task share it, and the plugin declares BTA_PLUGIN_WORKER_SAFE.
 */
#include "bta_plugin.h"

#include "giac-flow.h"

#include <mutex>

namespace {

std::mutex session_lock;
gf_session *session = nullptr;
int contexts = 0; // the JavaScript contexts that loaded the plugin

gf_session *the_session()
{
    std::lock_guard<std::mutex> lock(session_lock);
    if (!session)
        session = gf_open(nullptr);
    return session;
}

BtaValue version_fn(const BtaHost *h, void *, int, const BtaValue *)
{
    return h->string(h, gf_version());
}

BtaValue call_fn(const BtaHost *h, void *, int argc, const BtaValue *argv)
{
    if (argc < 1 || h->kind(h, argv[0]) != BTA_KIND_STRING) {
        h->fail(h, "GiacNative.Call(request): expected a JSON string");
        return h->undefined(h);
    }
    const char *request = h->text(h, argv[0]);
    gf_session *s = the_session();
    if (!s) {
        h->fail(h, "GiacNative.Call: the engine did not start");
        return h->undefined(h);
    }
    char *answer = gf_call(s, request ? request : "");
    BtaValue out = h->string(h, answer ? answer : "");
    gf_free(answer);
    return out;
}

int giac_init(const BtaHost *h, BtaValue global)
{
    {
        std::lock_guard<std::mutex> lock(session_lock);
        ++contexts;
    }
    BtaValue api = h->object(h);
    h->set(h, api, "Version", h->function(h, "Version", 0, version_fn, 0));
    h->set(h, api, "Call", h->function(h, "Call", 1, call_fn, 0));
    h->set(h, global, "GiacNative", api);
    return 0;
}

void giac_cleanup(void)
{
    std::lock_guard<std::mutex> lock(session_lock);
    if (--contexts <= 0 && session) {
        gf_close(session);
        session = nullptr;
        contexts = 0;
    }
}

} // namespace

extern "C" {
BTA_PLUGIN_EXPORT BtaPlugin BTA_PLUGIN_ENTRY = {
    BTA_PLUGIN_ABI, giac_init, giac_cleanup,
};
}

#ifdef BTA_PLUGIN_WORKER_SAFE
BTA_PLUGIN_WORKER_SAFE;
#endif
