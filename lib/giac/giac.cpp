/*
 * giac.cpp -- the native half of lib/giac: FlowCE's step engine on Giac.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Built as `giac.so` beside `Giac.js`.  The plugin installs one global,
 * `GiacNative`:
 *
 *   GiacNative.Version()        -> "flowce-steps"
 *   GiacNative.Steps(expr)      -> { ok, steps: [{title, formula, math, depth}],
 *                                    answer, method, methods }
 *   GiacNative.Eval(expr)       -> the answer as Giac prints it
 *
 * The engine is FlowCE's `src/steps.cc` (a rule table and a chain of rules per
 * problem, checked before it is shown) built on the pinned Giac of
 * `tommyb3ll/ti-ce-giac`.  It is not the runtime's Giac and not Xcas's
 * `step_infolevel` trace.
 *
 * The plugin is not worker-safe: Giac's context is one object and the step
 * engine writes globals; a Task would call it on its own thread while the
 * window calls it on the main one.  The window asks for steps on demand (a
 * button), so one thread is enough until a lock is added.
 */
#include "bta_plugin.h"

#include <pthread.h>

#include <cctype>
#include <climits>
#include <string>

#include <giac/giacPCH.h>
#include "steps.h"
#include "analyze.h"

#include <string>
#include <vector>

using namespace giac;

/* steps.cc reads the context through this global; the host driver defines it
 * the same way. */
giac::context *contextptr = 0;

/* One Giac context and steps.cc's/analyze.cc's globals are shared by every
 * caller.  A Bintana Task calls from its own thread while the window calls
 * from the main one, so every call to the engine takes this mutex; the plugin
 * promises BTA_PLUGIN_WORKER_SAFE and the lock is how it keeps the promise. */
static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;

struct Guard {
    Guard() { pthread_mutex_lock(&g_lock); }
    ~Guard() { pthread_mutex_unlock(&g_lock); }
};
/* steps.cc's sequence names (tiinput_glue.cc sets them on the calculator);
 * empty disables the recurrence-sequence recognition, which this prototype
 * does not use yet. */
char ti_seq_names[4] = {0, 0, 0, 0};
/* analyze.cc's timing probe, the host's driver.cc. */
double hg_now_ms()
{
    return 0;
}

/* The pinned host build dies on a decimal literal in its input -- "2.5+2.5"
 * is a segfault, and the corpus is integers and fractions, so nothing had
 * shown it.  A decimal is written as the exact fraction it names before the
 * engine parses it: 0.5 is (1/2), 1.25 is (5/4), 1e-3 is (1/1000).  An
 * integer without a point or an exponent is left alone, and a literal too
 * long for the arithmetic here is handed over unchanged. */
static std::string decimal_digits(unsigned long long value)
{
    if (!value)
        return std::string("0");
    char buffer[32];
    int n = 0;
    while (value) {
        buffer[n++] = (char)('0' + (char)(value % 10));
        value /= 10;
    }
    std::string text;
    for (int i = n - 1; i >= 0; i--)
        text += buffer[i];
    return text;
}

static std::string exact_decimals(const std::string &s)
{
    std::string out;
    for (size_t i = 0; i < s.size();) {
        char c = s[i];
        if (c == '"') {
            size_t j = i + 1;
            while (j < s.size() && s[j] != '"')
                j++;
            out.append(s, i, j < s.size() ? j - i + 1 : j - i);
            i = j < s.size() ? j + 1 : j;
            continue;
        }
        if (::isdigit((unsigned char)c) ||
            (c == '.' && i + 1 < s.size() && ::isdigit((unsigned char)s[i + 1]))) {
            size_t start = i;
            while (i < s.size() && ::isdigit((unsigned char)s[i]))
                i++;
            bool dot = false;
            if (i < s.size() && s[i] == '.') {
                dot = true;
                i++;
                while (i < s.size() && ::isdigit((unsigned char)s[i]))
                    i++;
            }
            bool exponent = false;
            long power = 0;
            if (i < s.size() && (s[i] == 'e' || s[i] == 'E')) {
                size_t j = i + 1;
                long sign = 1;
                if (j < s.size() && (s[j] == '+' || s[j] == '-')) {
                    sign = s[j] == '-' ? -1 : 1;
                    j++;
                }
                if (j < s.size() && ::isdigit((unsigned char)s[j])) {
                    exponent = true;
                    while (j < s.size() && ::isdigit((unsigned char)s[j])) {
                        if (power < 100000)
                            power = power * 10 + (s[j] - '0');
                        j++;
                    }
                    power *= sign;
                    i = j;
                }
            }
            std::string literal = s.substr(start, i - start);
            if (!dot && !exponent) {
                out += literal;
                continue;
            }
            std::string digits;
            long fraction = 0;
            bool after = false;
            for (size_t k = 0; k < literal.size(); k++) {
                char d = literal[k];
                if (d == '.') { after = true; continue; }
                if (d == 'e' || d == 'E')
                    break;
                if (::isdigit((unsigned char)d)) {
                    digits += d;
                    if (after)
                        fraction++;
                }
            }
            long scale = power - fraction;
            unsigned long long numerator = 0, denominator = 1;
            bool overflow = digits.empty() || digits.size() > 18;
            for (size_t k = 0; !overflow && k < digits.size(); k++) {
                if (numerator > (ULLONG_MAX - (unsigned long long)(digits[k] - '0')) / 10)
                    overflow = true;
                else
                    numerator = numerator * 10 + (unsigned long long)(digits[k] - '0');
            }
            long steps = scale < 0 ? -scale : scale;
            for (long k = 0; !overflow && k < steps; k++) {
                if (scale > 0) {
                    if (numerator > ULLONG_MAX / 10)
                        overflow = true;
                    else
                        numerator *= 10;
                } else {
                    if (denominator > ULLONG_MAX / 10)
                        overflow = true;
                    else
                        denominator *= 10;
                }
            }
            if (overflow) {
                out += literal;
                continue;
            }
            unsigned long long a = numerator, b = denominator;
            while (b) {
                unsigned long long t = a % b;
                a = b;
                b = t;
            }
            if (a > 1) {
                numerator /= a;
                denominator /= a;
            }
            out += "(" + decimal_digits(numerator) + "/" +
                   decimal_digits(denominator) + ")";
            continue;
        }
        out += c;
        i++;
    }
    return out;
}

/* steps.cc's STEPS_TT probe (tools/hostgiac/khicas_post.cc on the host). */
double host_ms()
{
    return 0; /* the STEPS_TT probe's clock; nobody reads its stderr trace */
}
#ifdef TICE
/* steps.cc's timing probe; the calculator has one, the plugin does not. */
extern "C" {
volatile unsigned char focus_phase = 0;
/* answer.cc's TI pre-pass; the paper's sources are not TI input. */
bool khicas_implicit_mult(char *, int) { return false; }
}
#endif

static giac::context *the_context()
{
    if (!contextptr) {
        contextptr = new giac::context;
        giac::epsilon(contextptr) = 1e-5;
        angle_radian(1, contextptr);
    }
    return contextptr;
}

static BtaValue version_fn(const BtaHost *h, void *, int, const BtaValue *)
{
    return h->string(h, "flowce-steps");
}

static BtaValue eval_fn(const BtaHost *h, void *, int argc, const BtaValue *argv)
{
    Guard guard;
    if (argc < 1 || h->kind(h, argv[0]) != BTA_KIND_STRING) {
        h->fail(h, "Giac.Eval(expression): expected a string");
        return h->undefined(h);
    }
    const char *text = h->text(h, argv[0]);
    std::string source = exact_decimals(text ? text : "");
    giac::context *ctx = the_context();
    giac::gen g(source.c_str(), ctx);
    return h->string(h, giac::eval(g, 1, ctx).print(ctx).c_str());
}

static BtaValue analyze_fn(const BtaHost *h, void *, int argc, const BtaValue *argv)
{
    Guard guard;
    if (argc < 1 || h->kind(h, argv[0]) != BTA_KIND_STRING) {
        h->fail(h, "Giac.Analyze(expression): expected a string");
        return h->undefined(h);
    }
    const char *text = h->text(h, argv[0]);
    std::string source = exact_decimals(text ? text : "");
    giac::context *ctx = the_context();
    std::vector<an_line> lines;
    const char *error = 0;
    giac::gen g(source.c_str(), ctx);
    error = analyze_of(g, lines, ctx);

    BtaValue out = h->object(h);
    h->set(h, out, "ok", h->boolean(h, error ? 0 : 1));
    h->set(h, out, "error", h->string(h, error ? error : ""));
    BtaValue list = h->array(h);
    for (size_t i = 0; i < lines.size(); ++i) {
        const an_line &line = lines[i];
        BtaValue item = h->object(h);
        h->set(h, item, "kind", h->number(h, line.kind));
        h->set(h, item, "sep", h->number(h, line.sep));
        h->set(h, item, "text", h->string(h, line.text ? line.text : ""));
        h->set(h, item, "math", h->string(h, line.math.c_str()));
        h->push(h, list, item);
    }
    h->set(h, out, "lines", list);
    return out;
}

static BtaValue steps_fn(const BtaHost *h, void *, int argc, const BtaValue *argv)
{
    Guard guard;
    if (argc < 1 || h->kind(h, argv[0]) != BTA_KIND_STRING) {
        h->fail(h, "Giac.Steps(expression): expected a string");
        return h->undefined(h);
    }
    const char *text = h->text(h, argv[0]);
    std::string source = exact_decimals(text ? text : "");
    giac::context *ctx = the_context();
    std::vector<step_t> steps;
    bool ok = false;
    std::string answer;
    giac::gen g(source.c_str(), ctx);
    ok = steps_of(g, steps, ctx);
    answer = giac::eval(g, 1, ctx).print(ctx);

    BtaValue out = h->object(h);
    h->set(h, out, "ok", h->boolean(h, ok ? 1 : 0));
    h->set(h, out, "answer", h->string(h, answer.c_str()));
    h->set(h, out, "methods", h->number(h, steps_methods));
    h->set(h, out, "method", h->string(h, steps_method_name ? steps_method_name : ""));

    BtaValue list = h->array(h);
    for (size_t i = 0; i < steps.size(); ++i) {
        const step_t &s = steps[i];
        const char *title = steps_title(s);
        const char *formula = steps_formula(s);
        std::string math = steps_math(s, ctx).print(ctx);
        BtaValue item = h->object(h);
        h->set(h, item, "title", h->string(h, title ? title : ""));
        h->set(h, item, "formula", h->string(h, formula ? formula : ""));
        h->set(h, item, "math", h->string(h, math.c_str()));
        h->set(h, item, "depth", h->number(h, s.depth));
        h->push(h, list, item);
    }
    h->set(h, out, "steps", list);
    return out;
}

static int giac_init(const BtaHost *h, BtaValue global)
{
    Guard guard;
    the_context();
    BtaValue api = h->object(h);
    h->set(h, api, "Version", h->function(h, "Version", 0, version_fn, 0));
    h->set(h, api, "Steps", h->function(h, "Steps", 1, steps_fn, 0));
    h->set(h, api, "Eval", h->function(h, "Eval", 1, eval_fn, 0));
    h->set(h, api, "Analyze", h->function(h, "Analyze", 1, analyze_fn, 0));
    h->set(h, global, "GiacNative", api);
    return 0;
}

static void giac_cleanup(void)
{
    Guard guard;
    delete contextptr;
    contextptr = 0;
}

extern "C" {
BTA_PLUGIN_EXPORT BtaPlugin BTA_PLUGIN_ENTRY = {
    BTA_PLUGIN_ABI, giac_init, giac_cleanup,
};
}

#ifdef BTA_PLUGIN_WORKER_SAFE
BTA_PLUGIN_WORKER_SAFE;
#endif
