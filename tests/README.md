# TankScript tests

Tests use Jest with Babel to transform the project's existing JavaScript modules
and JSX for Jest. The application stays ES modules. React tests use React Testing
Library. API tests launch the existing Express entrypoint in a separate process
and send real HTTP requests with Supertest; they do not import or restructure
`backend/index.js`.

## Organization

- `unit/engine/` covers movement, bullets, collisions, and battle outcomes.
- `unit/tanks/` covers the TankScript API, TypeScript checking and compilation, QuickJS execution, and five official tank scripts.
- `unit/frontend/` covers user-facing authentication, the Battle page, Tank Editor, and Debugger.
- `browser/` exercises real QuickJS/Pyodide workers, Python isolation, and browser benchmarks.
- `integration/authentication.test.js` checks registration, validation, unique
  accounts, login, tokens, and logout using the real service and MongoDB.
- `integration/tankApi.test.js` checks tank CRUD, language validation, original TypeScript source persistence, legacy JavaScript defaults, response shapes, and MongoDB `_id` handling.
- `integration/preferences.test.js` checks authenticated preference reads/writes, validation, account isolation, unrelated categories, database failures and persistence after restart.
- `unit/frontend/editorPreferences.test.jsx` checks saved-tank restoration, drafts, rapid selection writes, create/rename/delete, failures and stale account requests. Integration preference tests also check owned editor references and preservation of both categories.
- `integration/authorization.test.js` checks protected routes and tank ownership.
- `integration/websocket.test.js` checks real connection broadcasts, oversized-message rejection, and ping/pong removal of silent clients while healthy clients stay connected.
- `integration/mongodb.test.js` verifies user, token, and tank persistence across
  an Express backend restart.
- `helpers/` contains test-only adapters and Jest transforms.
- `runIntegration.js` creates and safely drops one uniquely named test database.

## Commands

Run from the repository root:

```sh
npm test
npm run test:unit
npm run test:engine
npm run test:frontend
npm run test:runner
npm run test:python
npm run test:integration
npm run test:coverage
```

`npm test`, `test:unit`, `test:engine`, `test:frontend`, and `test:coverage` do
not start the backend or connect to MongoDB. They exclude all of `tests/integration/`.

`npm run test:integration` requires the private `backend/dbConfig.json` Atlas
configuration. The runner generates and
sets `TANKSCRIPT_DB_NAME` before starting Jest or the backend, and refuses an
unsafe name. Tests also refuse to start the backend unless this environment
variable has the test-only prefix. Do not manually run integration suites without
the runner.

## MongoDB integration safety

Each run uses one 36-character `tankscript_test_<random-id>` database name,
within MongoDB's 38-byte limit. The only approved production-code change selects
`process.env.TANKSCRIPT_DB_NAME || 'tankscript'`; without the variable, normal
application behavior is unchanged. The runner drops only the exact name it
generated, in a `finally` cleanup path. It never searches for or removes older
test databases. If a run is forcibly interrupted or cleanup fails, the runner
reports the test database name; verify it manually before removing anything.
Credentials are read locally and never printed or written to test output.

The legacy executor uses `new Function()` for trusted fixtures and benchmarks.
`unit/frontend/authNavigation.test.jsx` uses real authentication forms and routing
to check that a completed sign-in cannot redirect later navigation.
`unit/deploymentRelease.test.js` uses command stubs with the actual Bash health
function to check old-release compatibility and rejection of unhealthy new releases;
it never deploys. It requires Bash (Git Bash on Windows).
The QuickJS suites cover Web Worker execution deadlines and resource limits.
The runner suite also executes mixed JavaScript/TypeScript battles and checks
compilation caching, cancellation, and timeouts. Compiler unit tests use the
installed TypeScript standard library and the real TankScript API definitions.
The legacy-data fixture only removes a language field from a specific tank in
the isolated test database so backward compatibility is tested against MongoDB.
The runner command includes the real Pyodide tests; `test:python` runs those
alone. During `npm run dev`, open `/tests/browser/python-runner.html` to check
Python execution, mixed-language battles, CSP isolation, hard timeouts, restart
recovery, and frame cleanup in a browser. Its sources are test-only and are not
included as pages in the production build.

## Public language release checks

```powershell
npm run build
node tests/browser/languageRelease.mjs
```

This tests the built production application with a real production Express service
and a uniquely named temporary MongoDB database, using the same private DB setup
as the integration suite. It covers the three public languages' Monaco modes,
starters, drafts, API suggestions, saving/reopening, Debugger errors, Python's
notice/lazy loading, CSP, cancellation and mixed-language Battle page cleanup.
It also checks intentional language selection, permanent saved languages, direct
API conversion rejection, matching list/battle logos and registration's seven-character
minimum and matching confirmation. Unit/API tests cover legacy clients and tanks too.
The default run also checks real login/logout/session restoration, navigation,
multi-tab WebSocket broadcasts/reconnection, JavaScript runtime failure/cancellation
and controls during a delayed delete response. Delays affect only the test server;
application runtime deadlines and security policies are unchanged.
Full-page and back/forward-cache navigation also check that old pages release
their WebSocket and that returning reconnects without inflating the online count.
Production Java UI/API/runner gates are checked with opt-in variables and attempted
URL/local-storage/request overrides. No guest permissions or deadlines change.
The one held Python download is a test-server delay used to observe cancellation.

The browser edits exact multiline fixtures through the built Monaco public API
and uses real widgets for suggestions. This avoids simulated typing's automatic
indentation. Screenshots check 1280 px, 768 px and 390 px viewports, including the settings cards and About page; these are not
physical-phone tests. Results/screenshots go to ignored `coverage/language-release/`;
remove that generated directory after review. The script drops only its exact
temporary database and closes its browser/service in `finally`.

Without database access, `node tests/browser/languageRelease.mjs --ui-only` uses
local HTTP API fixtures with the real production UI, Monaco and guest runtimes.
Its report explicitly skips Express validation, MongoDB persistence and backend
Java gates; those still require the integration suite and the default browser run.

## Arena scripting API browser checks

After `npm run build`, run `node tests/browser/arenaApi.mjs` and
`node tests/browser/powerups.mjs` serially. They use local account/tank fixtures,
real Monaco, and real QuickJS/Pyodide workers; they do not connect to MongoDB.
The API checks cover the three public languages' completions, TypeScript
diagnostics, static Debugger snapshots, and reference/navigation widths at
1440, 1280, 768 and 390 pixels. The existing Python runner page also verifies
opaque-origin isolation, CSP, timeouts, cancellation and cleanup in development.
The Python lab uses a fresh browser without worker inspection and an overall
three-minute test deadline for its many cold interpreter starts. Individual
100 ms execution budgets and 500 ms watchdogs are unchanged. Its report names
the current check so a slow start can be distinguished from a failed timeout.
Battle checks cover walls, periodic replenishment, 30-tick Lightning expiration, mixed-language
snapshots and a saved legacy JavaScript tank. Reports/screenshots go into
ignored `coverage/arena-api-browser/` and `coverage/periodic-powerups-browser/`;
remove those generated directories after review.

## Experimental Java browser checks

Java development is paused indefinitely. These suites are preserved for deliberate
future work; see the [handoff](../frontend/src/game/tank-script/java/DEVELOPMENT-STATUS.md).
Routine public-language changes do not require running Java allocation experiments.

With the reviewed TeaVM assets available, run `node tests/browser/javaDebugger.mjs`
and `node tests/browser/javaBattle.mjs`. They start their own opted-in Vite server,
dummy local authentication/API endpoints and disposable Chromium profiles; no real
backend or database is used. Battle checks exercise genuine mixed-language
execution, lifecycle/failure isolation, and fresh/warm 1/4-tank resource samples.
Raw measurements are written under `experiments/java-teavm/results/`.
`node tests/browser/javaEditor.mjs` additionally uses the real backend and a new
isolated `tankscript_test_<random-id>` MongoDB database, deleted in cleanup. It
checks Java create/reopen/update/delete, saved-source execution, compiler markers,
actual Monaco completions, four-tank roster limits and desktop/mobile layouts.
It requires the private database configuration, like `npm run test:integration`.
The integration suite also checks Java ownership and production/disabled direct
API rejection. These tests never use the application database.
Run browser suites serially. Editor/Battle workflows opt out of the helper's
intentional pause of newly inspected workers; test-tool delays must not consume
the Java-call watchdog. A bounded trusted startup handshake now precedes the
unchanged 500 ms runtime requests. `--trace-startup` on the Battle script records request
milestones without changing application deadlines or guest permissions.
Ordinary execution checks require success; saturated resource probes also record
correctly contained deadline misses. The retained `battle-stress-deadline.json`
documents an earlier benign-code timeout and must not be read as a passing soak.

After `npm run build`, run each script with `--production` to verify Java stays
unavailable, even with the flag set. `--disabled` checks ordinary development.
`node --test tests/unit/tanks/javaGating.test.mjs` checks runner-level rejection.
See the [Java guide](../frontend/src/game/tank-script/java/README.md) for asset pins,
memory limitations, licensing and the remaining gates before public use.

The focused [Java reliability report](../frontend/src/game/tank-script/java/RELIABILITY.md)
documents the corrected tick/watchdog budgets, before/after samples, memory
controls and reproduction commands. `node tests/browser/javaReliability.mjs --phase=after`
checks 1/4 real Java tanks; the retained 12-tank results predate the current
per-document four-runner cap. `--behaviour` checks finite and infinite programs,
initialization, cancellation and healthy peers; `--diagnostics` samples compiler
memory and no-Wasm controls. `--edge` selects the installed Edge browser.
`--startup-delay` deliberately delays the trusted handshake 650 ms and repeats
the finite/hang/cancellation/state checks using actual Java.
`node tests/browser/javaBattle.mjs --functional-only` skips its separate resource
benchmark while retaining the actual Battle page and mixed-language checks.

The [public-release review](../frontend/src/game/tank-script/java/PUBLIC-READINESS.md)
documents bounded allocation/source/compiler/cache probes in
`node tests/browser/javaResources.mjs`. `javaEditor.mjs --security` tests native
policy enforcement in the actual compiler/runtime workers. Optional
`--browser=firefox` and `--browser=webkit --https` use pinned, ignored experiment
tooling; these are real desktop engines, not physical mobile-device tests.
The complete Debugger suite waits one quota window between independent cold
compilation groups rather than bypassing the compiler-start limit.

## Adding tests

`npm run test:runner` includes `battleParticipantLimits.test.mjs`, which loads the
real shared policy and consumers with a test-only 16-tank formula. It covers
validation, admission, batch deadlines, duplicates and valid spawns at every
supported arena size. `unit/frontend/battleParticipantLimits.test.jsx` checks
selection controls, initialization and smaller-arena limits.

Run `node tests/browser/participantLimits.mjs` for a real 16-tank mixed-language
battle and 15 timed-out JavaScript tanks with one healthy peer. It builds a
temporary policy under `coverage/participant-limits-browser/`, leaving the normal
formula untouched. Local API fixtures use the changed shared validator; this is
not a MongoDB persistence test. It also checks toolbar/result spacing on desktop
and mobile. Remove that generated directory afterward.

After building, `node tests/browser/battlePreferences.mjs` checks real Express,
MongoDB and Chromium preference saving/restoration, duplicate references, deleted
tanks, failed requests and account switching, with desktop/mobile layout checks.
It requires the private database configuration and safely deletes its uniquely
named test database afterward. Output goes to `coverage/preferences-browser/`.

After building, `node tests/browser/editorPreferences.mjs` checks the real editor
with saved JavaScript, TypeScript and Python tanks: restoration, selection,
refresh, navigation, create/rename/delete, account switching, request failures,
draft protection, and desktop/mobile layouts. It uses and deletes a disposable
MongoDB test database. Output goes to `coverage/editor-preferences-browser/`.

After building, `node tests/browser/homePolish.mjs` checks the homepage at four
viewport widths and the real editor's API colors, comments/strings, completions,
TypeScript diagnostics, language drafts and Debugger commands. It uses local
account fixtures; reports/screenshots go to `coverage/home-polish-browser/`.

Official strategy checks: `node --test tests/unit/tanks/officialTankRuntime.test.mjs`
runs real QuickJS battles and a crowded Checkmate budget probe. After building,
`node tests/browser/officialTanks.mjs` runs the real Battle page at 8/20 cells
with all four wall/pickup configurations, public mixed languages and reset cleanup.
Only its account/storage service is a local fixture. See the
[strategy report](../benchmarks/OFFICIAL-TANKS.md) for repeatable seeded matchups.

Put a test beside its category under `tests/`, name it `*.test.js` or
`*.test.jsx`, and test externally observable behavior. Keep examples and setup
small; use deterministic engine states and mock only network services or
dependencies that are not the subject of the test.

## Coverage

Jest failures include the failing assertion and source location; integration
startup failures indicate the service did not become ready or the local
configuration is unavailable. `npm run test:coverage` writes a text summary and
HTML report under `coverage/`; open `coverage/index.html` to inspect uncovered
game-engine and executor lines. The Express service runs in a separate process,
so its line coverage is not collected by Jest; HTTP integration tests verify its
observable behavior instead. Coverage is a diagnostic, not a target percentage.
