# Ultra Fast speed and participant-limit review

Local Chromium review, December 2, 2026. No deployment or production participant-policy change.

## Decision

Support **Ultra Fast (`0.01` seconds)** as an optional requested interval. Retain
all previous speeds and the `0.5` default. Keep the current participant formula
for this deployment: `Math.min(12, Math.floor(arenaSize / 2) + 2)`.

The proposed `Math.min(14, Math.floor(arenaSize / 2) + 4)` works mechanically in
the tested builds, including a real 14-tank mixed-language battle. It is not a
uniform performance promise: Python interpreter startup and memory, advanced
strategies and small-screen usability matter more than spawn capacity. Avoid a
blanket increase across all arena sizes before testing actual lower-memory devices.

## Timing and safety

Speed values are seconds between requested tick starts, not simulation time steps
or execution budgets. `0.01` requests 10 ms. The existing React scheduler awaits
one runner batch, resolves one simultaneous engine tick and commits its snapshot
before scheduling again. A slow batch delays the next tick; there is no catch-up
queue. The implementation changes the shared speed list and its label/help text,
not the scheduler, BattleEngine, worker policies or language execution limits.

Pause retains the pending batch without resolving it; resume consumes it once.
Reset and navigation abort execution and ignore stale replies. Completed battles
dispose their runners. Gameplay remains measured in game ticks, including
Lightning duration, pickup replenishment and stalemate termination.

JS/TS use separate QuickJS contexts in one battle worker; guest calls are serial.
TypeScript compiles before execution. Python retains a separate isolated Pyodide
worker per tank, initializes interpreters sequentially and executes tick requests
concurrently. No CSP, isolation, watchdog or experimental Java gates were changed.

## Measured results

Windows; Intel Core Ultra 7 155H; 22 reported logical processors; 15.5 GiB RAM;
headless Chrome **158.0.8127.38**. Desktop: 1280 px. Mobile emulation: 390 px;
the throttled sample additionally uses Chromium's 4x CPU slowdown. This is not
a physical phone or low-memory-device test. Each row is one bounded run, not
a statistical comparison of throughput across different battles.

| Scenario | Speed | Completed ticks | Runner initialization | Completed ticks/s | Tick interval p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 2 simple JS | 0.01 | 125 | 0.74 s | 85.3 | 16.9 ms |
| JS + TS + Python, walls/pickups | 0.125 | 125 | 9.05 s | 7.9 | 140.1 ms |
| Same three-language scenario | 0.01 | 125 | 8.37 s | 79.3 | 19.9 ms |
| 12: ten official JS + TS + Python | 0.01 | 635 | 7.14 s | 20.0 | 89.8 ms |
| 12: endurance JS + seven JS + two TS + two Python | 0.01 | 1,000 | 12.72 s | 49.2 | 38.0 ms |
| Three languages, mobile/4x slowdown | 0.01 | 125 | 7.66 s | 21.9 | 88.5 ms |
| Proposed 8 on 8x8: six JS + TS + Python | 0.01 | 125 | 7.42 s | 79.7 | 18.5 ms |
| Proposed 14: ten official JS + two TS + two Python | 0.01 | 127 | 14.58 s | 17.8 | 85.4 ms |
| 4 Python, mobile viewport | 0.01 | 125 | 23.28 s | 83.1 | 17.5 ms |
| 8 Python, mobile viewport | 0.01 | 125 | 45.15 s | 68.9 | 33.4 ms |
| 14 Python, mobile viewport | 0.01 | Stopped at memory cutoff | Not retained | Not reported | Not reported |

The initial eight-Python attempt exceeded the harness's 45-second startup window;
it passed with a bounded 90-second allowance. No application execution deadline
was raised. Fourteen Python interpreters initialized and reached execution, but
the subsequent completion wait sampled **1,552 MiB** of private memory, crossing
the 1,536 MiB review cutoff. The browser was closed; no completed-battle timing
or timeout-free claim is made for that case. Its V8 worker heaps were about
11–12 MiB each, illustrating why JS heap readings alone understate memory costs.

Rates use committed tick-counter observations, exclude startup and intentional
pauses, and do not claim 100 rendered frames per second. Animation callbacks
remained around 60/s in unthrottled samples; the throttled sample was around 45/s.
These callback rates are not proof of paint rate. The UI still processes each
completed tick, all tank cards and the retained inspector history; slower settings
are useful when that work is too expensive. No rendering optimization was introduced.

Each policy run starts a fresh browser profile. Later scenarios reuse HTTP caches
but navigate to fresh documents and create fresh workers/interpreters. The first
three-language sample fetches/initializes Python and TypeScript; its repeat has
warm asset caches but still pays compilation/interpreter setup. Startup here is
runner creation, not an isolated download measurement. First committed ticks were
approximately 0.80 s for two JS and 9.21/8.43 s for the three-language samples.
Normal/Ultra Fast versions produced identical complete command streams and final
card state under fixed randomness. Different participant counts have different
spawn positions, interactions and lifetimes, so their rates are not a controlled
measurement of the cost of adding exactly two tanks.

## Memory and capacity

Memory samples sum private bytes for this test Chromium process tree using Windows
process counters. They include more than JavaScript heaps; they are not peak
measurements or enforced Java/Python heap limits. Early live-worker samples were
449 MiB (two JS), 722 MiB (three languages), 779 MiB (12-tank endurance),
802 MiB (14 mixed), 925 MiB (four Python) and 1,128 MiB (eight Python).
For comparison, the three-language main-page V8 heap was only about 8 MiB.

After reset, live worker counts were zero in completed scenarios. Whole-browser
private memory did not return immediately to its initial baseline: for example,
the eight-Python run measured 393 MiB initially, 1,128 MiB live, 567 MiB after
completion and 564 MiB after reset. Browser caches and allocator retention make
private memory different from live interpreter memory; these short runs neither
prove a leak nor establish a safe memory ceiling. The test supervisor samples
memory and stops above 1,536 MiB; that is a test cutoff, not a production guarantee.

Spawn tests cover every supported arena size with walls/pickups, duplicate source
tanks and unique runtime IDs/coordinates. At 8x8, the proposal allows eight tanks
instead of six; the inner grid has 36 cells, so no capacity refactor is needed.
Walls generate after placement and exclude tank cells. More crowded small arenas
still change gameplay pressure. Raising 12 to 14 also raises possible tank pairs
from 66 to 91; this is a work-count observation, not a measured 38% runtime slowdown.

UI selection, preference validation/restoration, initialization and displayed
limits already use the shared function. The worker ceiling derives from the
largest arena; its aggregate watchdog would change from 1,500 to 1,700 ms, while
the individual 100 ms budget remains fixed. No other public-language cap of 12
was found. Experimental Java retains its separate four-tank restriction.

For a future increase, consider allowing 14 only on the largest arenas first,
with measurements on lower-memory devices and Python-heavy rosters. Combining
14 and Ultra Fast is functional on this laptop for the measured mixed roster;
it does not achieve 100 ticks/s and is not a blanket mobile recommendation.

## Verification and reproduction

- Frontend/shared/engine Jest selection: **614 tests, 40 suites passed**.
- QuickJS runtime/battle, TypeScript compiler, Python runtime and participant-policy
  Node suites: **86 passed**, run serially to avoid competing execution-budget tests.
- Real Express/MongoDB preference checks: **2 passed** (33 unrelated tests filtered
  out). Both `0.01` and `0.125` round-trip through authenticated save/load. The
  temporary test database was removed. **702 automated tests passed in total.**
- Real browser runs check one in-flight batch, zero script errors/timeouts, complete
  tick history, pause/resume, independent card/inspector expansion, reset cleanup,
  remembered numeric speed and no horizontal overflow. Actual compiler/worker and
  production asset paths are used; account/preferences data are local fixtures.
- All six speed choices have restore/save/reset React coverage. Shared validation
  tests preserve the default and original options. A test-only changed policy
  exercises admission/spawning above 12 without editing production limits.
- Ten browser scenarios completed without runner errors/timeouts or overlapping
  batches. A separate real-browser infinite-loop fixture verified reset during
  execution and navigation cancellation, with no stale tick/history or live worker
  left behind. Browser console/network error collections were empty. Desktop and
  mobile screenshots were inspected; no horizontal overflow was found.
- Production build and `git diff --check` succeeded. Java remains excluded from
  ordinary delivery. Generated builds, screenshots and logs were removed afterward.

From the repository root, with dependencies installed:

```sh
node tests/browser/ultraFast.mjs
node tests/browser/ultraFast.mjs --proposed-14
node tests/browser/ultraFast.mjs --python-heavy
node tests/browser/ultraFast.mjs --lifecycle-only
```

The browser helper uses installed Chromium on Windows and temporary local test
accounts; ignored `coverage/ultra-fast-*/` folders contain builds, measurements
and screenshots. Proposed limits and timing instrumentation exist only in those
test builds. Browser checks do not certify other browsers, physical phones,
background-tab timing, pathological saved programs or sustained memory pressure.
The Python-heavy/proposed matrix can deliberately exit with `STOPPED` at its
memory cutoff; read the report rather than treating an incomplete case as a pass.

## Files changed

- `shared/battlePreferences.js`: speed option and units comment; participant formula unchanged.
- `frontend/src/battle/battle.jsx`: Ultra Fast label, accessible value text and timing explanation.
- `README.md`, `notes.md`, this report: behavior, measurements and limitations.
- `tests/unit/battlePreferences.test.js`: shared validation/defaults/options coverage.
- `tests/unit/frontend/battlePreferences.test.jsx`: every speed's restore/save/reset behavior.
- `tests/unit/frontend/battleSetup.test.jsx`: slow batches, pause/resume and stale reset replies at 0.01.
- `tests/unit/tanks/battleParticipantLimits.test.mjs`: proposed policy in isolated consumers and spawn checks.
- `tests/integration/preferences.test.js`: real authenticated persistence of 0.01 and 0.125.
- `tests/browser/battlePreferences.mjs`: derive the slider index from shared options.
- `tests/browser/ultraFast.mjs`: reproducible bounded real-runtime performance/lifecycle checks.
