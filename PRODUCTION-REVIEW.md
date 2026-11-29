# TankScript production review

Reviewed November 28, 2026, locally on Windows with Node 24.21.0, npm 12.2.0 and Chromium 158.0.8127.36.
The deployed website/server and production application collections were not accessed or modified.

## Recommendation

**CONDITIONAL GO for a controlled update of the existing hobby site, after the server preflight below.**
No unresolved blocking gameplay, persistence, isolation or release-packaging issue remains after
the focused corrections below.
The remaining security and resource limitations are explicit below. This review does not certify
the live Caddy/PM2 configuration or provide hard browser memory containment.

## Code and UI findings

- Keep the separate Arena arrays and engine-owned rules. At the current 8×8–20×20 arena sizes and
  12-participant limit, this review found no reason to introduce a grid or another execution architecture.
- React renders copied engine state. Pause/resume retains the pending command batch, resolves it once,
  and advances Lightning only through engine ticks. Reset/navigation invalidate old requests and effects.
- Living walls, uncollected pickups, health/status fields and each bullet's captured speed flow through
  the shared read-only scripting snapshot. JavaScript/TypeScript and Python agree on values, with
  snake_case names in Python. Local-name shadowing and saved legacy JavaScript remain supported.
- Simultaneous damage, shared kills, wall blocking/destruction and capped healing are preserved.
  Lightning collected on N boosts N+1 through N+30; missing pickups replenish at completed-tick
  counts 0, 75, 150, etc., before movement. Existing bullets retain their fired speed.
- The Debugger remains a static command tester, including placement, dragging, keyboard interaction,
  inspection, cancellation and accurate object snapshots. It does not run battle simulation.
- Worker cleanup, bounded compilation caches, snapshot size validation and first-action-wins remain
  in place. No engine or language-runner refactor was needed. No unused dependency removal was justified.
- Registration retains 7–128 characters with no required character categories. React requires matching
  confirmation; Express also checks it when provided by a client. Passwords use bcrypt cost 10.
  Authentication/ownership guards, unique account indexes, permanent saved languages and legacy
  JavaScript defaults passed real API tests. JSON account/tank responses exclude password hashes,
  session tokens and MongoDB IDs; the session token is sent in its protected cookie.
- Battle Setup now groups Walls and Power-Ups in two compact cards, stacked on mobile. Both settings
  remain independent and off by default. Detailed spawning rules remain in the API Reference.
- About describes the actual three-language editor, Debugger, community/official tanks, tick model,
  walls, pickups and settings, including the BYU CS 260 origin and ongoing hobby-project history.
- Oversized JSON now returns 413 with a safe message instead of 500. The counter's WebSocket endpoint
  now accepts at most 1 KiB per incoming message, retaining its ping/pong heartbeat and broadcasts.
- Environment files and private key files are ignored by Git. A tracked-file pattern scan found no
  concrete MongoDB credential URI, AWS access-key ID or private-key block. Git history was not audited.

## Focused corrections in this review

- Removed duplicate two-second redirects from Login/Register. App already redirects when auth state
  changes; the old timers could pull a player back from Battle/About. Both regression cases failed
  before the fix and pass afterward, including a real Chromium navigation check.
- Fixed deployment preflight/rollback compatibility with releases that return 404 for `/api/health`
  but support `/api/test`. Only existing releases permit that fallback. New activation still requires
  database readiness; 503 or invalid health JSON never falls back. Eight tests exercise the actual
  Bash health function with command stubs, including wrong process/page and failed-health cases.
- Updated the UI-only fixture for preferences. Its missing route caused artificial 404s in otherwise
  successful browser battles; real Express/MongoDB tests remain responsible for persistence.
- Made the Python browser lab use a fresh browser without worker inspection and a three-minute
  overall test deadline for many cold interpreter starts. Its original one-minute harness deadline
  expired while checks were still progressing. No application execution limit changed. A separate
  probe stopped a noncooperative loop in about 506 ms; healthy Python/JS peers and cleanup succeeded.
- Clarified historical README sections and current React Bootstrap usage. No game mechanics,
  programming APIs, runtime security policy, dependency versions or database schema changed.

## Architecture and maintainability

React owns forms, navigation, selections and display state. Express authenticates the session cookie,
validates requests and stores accounts, original tank source and optional preferences in MongoDB.
The backend does not execute player code or resolve battles. Preferences update one category through
an atomic dotted-field write; stable IDs survive renames, and older documents need no migration.

The browser collects immutable pre-tick snapshots through the shared scripting layer. JavaScript
runs in QuickJS; TypeScript compiles once in a bounded worker/cache and then uses QuickJS. Python
compiles in its isolated Pyodide worker and retains its namespace between battle ticks. Validated
seven-action commands feed one BattleEngine, which resolves simultaneous actions and owns damage,
pickups, timers and results. React receives copied rendering state. The Debugger reuses snapshots
and runners but tests one command without simulating gameplay.

Keep the separate Arena arrays. No measured arena-size bottleneck or substantial duplication justified
a grid, new framework or broad refactor. Battle/Debugger are large because they coordinate UI and
async work; splitting them for line count alone would not improve this release. The trusted synchronous
executor remains useful for seeded simulations; public UI execution uses the isolated runners.

Study these areas first: (1) the Battle page's pending-batch/pause/reset lifecycle; (2) snapshot creation,
command validation, QuickJS limits and Python frame ownership/watchdogs; (3) authenticated ownership,
preference category updates, and the deployment symlink/health/rollback sequence. These are the main
interfaces where future changes could introduce regressions.

## Verification

| Check | Result |
| --- | --- |
| Complete Jest suites | 709 tests, 46 suites passed |
| Authentication/database/API/WebSocket integration | 83 tests, 7 suites passed |
| Real QuickJS/Pyodide, TypeScript compiler, official runtime and Java production gates | 81 Node tests passed |
| Seeded official simulations | 84 battles across 8/12/16/20 cells, with defaults or walls/pickups; no script failures |
| Production build | Passed with Vite 8.3.8 |
| Offline deployment package and standalone backend install | Passed |
| Packaged production server | Health, frontend, private-path rejection, tank API, Java rejection and WebSocket broadcast passed |
| Whitespace checks | `git diff --check` passed |

Integration and full account-browser tests used uniquely named `tankscript_test_...` databases on
the configured MongoDB service, removed in cleanup. This was not a local MongoDB installation;
no production user/tank collections were selected. The standalone manifest/lockfile matched and installed
82 production packages without the root workspace. No database migration is introduced.
The package/service smoke test was local on Windows. Full Linux PM2/Caddy activation and automatic
rollback were not executed; the Bash health contract was tested with stubs, not a real PM2 service.

Offline packaging ran successfully from a clean temporary source copy, leaving working-directory
dependencies alone. Stop local Vite/preview processes before clean-installing in that same directory
on Windows. The backend installs independently with its deployed manifest/lockfile.

Chromium exercised registration, login/logout/session restoration, all three languages' tank CRUD,
drafts/starters/autocomplete, compiler diagnostics, static Debugger scenarios, legacy tanks, Java gates,
mixed battles, pause/reset/completion, multi-tab WebSocket broadcasts and reconnection. Additional
browser checks cover wall/pickup combinations, healing, faster bullets, Lightning expiration, repeated
cleanup and read-only arena data. The worker lab checks opaque origin, restrictive CSP, cooperative
and external timeouts, healthy peers and cancellation. Expected deliberately triggered script errors
are distinguished from React errors and unexpected resource failures.

Layouts were checked at 1280, 768 and 390 pixels; the API Reference also at 1440 pixels, with a very
long editor line. No page-wide horizontal overflow was observed. These are desktop Chromium viewport
checks, not physical-device, Firefox or Safari verification. Generated reports, archives, installed
test packages, screenshots and `dist/` are removed after review.

## Security and remaining limitations

| Priority | Finding | Required follow-up |
| --- | --- | --- |
| Server preflight | Live Node/PM2/Caddy, TLS, proxy/security headers and backups were not accessed. | Verify the actual server configuration before deploying. Local tests cannot establish its state. |
| Medium | Express has no login/registration rate limiting or explicit server-side session expiration; the secure, HttpOnly, SameSite=Strict cookie lasts one year. | Verify edge abuse protection and plan application/session hardening before wider exposure. Existing accounts and authentication rules were preserved. |
| Medium | Python has no enforced per-tank heap quota; allocations can exhaust a tab despite origin isolation and external termination. | Retain the documented limitation and consider conservative Python concurrency/resource controls before broader use. Java stays disabled publicly. |
| Medium | The current 7–128-character password policy permits inputs beyond bcrypt's 72-byte UTF-8 limit. Hash verification ignores bytes beyond that limit. | Review a compatible password-storage/validation migration separately; do not invalidate existing hashes by silently changing login hashing. |
| Moderate, tooling | 18 affected Jest/coverage packages remain in the full audit, rooted in glob/minimatch advisories. | Review an upstream toolchain update separately. Do not force unsupported dependency overrides or the audit's proposed major downgrade. These packages are absent from the deployed backend package. |
| Low audit / additional upstream advisories, frontend | Monaco 0.57.0 embeds DOMPurify 3.4.15. npm audit lists two low affected packages, but newer upstream template-mode advisories are also relevant to version review. | Review Monaco separately: 0.58.0 has breaking changes and embeds 3.4.17, which does not resolve every newer advisory. 0.57.1 is not published. Updating the separate DOMPurify package cannot replace the embedded file. |

Vite was patched from 8.3.1 to 8.3.8, its Rolldown dependency from 1.2.11 to 1.2.19, and
source-map-js from 1.2.1 to 1.2.4, with the compatible dependencies required by those patches.
The full audit changed from 22 affected packages (2 high, 18 moderate, 2 low) to 20 (0 high/critical,
18 moderate, 2 low). The standalone backend production audit reports zero findings.
No top-level major or prerelease upgrade was applied. Existing Babel peer warnings remain;
clean installation, compilation and tests succeeded.

Monaco 0.58.0 upgrades the embedded sanitizer to 3.4.17 and changes remote-image behavior.
The November 14 and 23 upstream `SAFE_FOR_TEMPLATES` advisories affect versions below 3.4.18
and 3.5.0 respectively; they are not reflected in this npm audit count. The inspected renderer does
not enable IN_PLACE, XML parsing or SAFE_FOR_TEMPLATES, and TankScript does not compile sanitized
HTML into Vue/Angular templates. No applicable exploit was reproduced; this limited source review
does not prove non-exploitability. No major/prerelease upgrade or custom sanitizer patch was forced.
Express defines no application-wide CSP here; effective site headers depend on Caddy. The Python
frame has its own restrictive policy. The packaged-worker probe verified opaque origin, blocked
authenticated HTTP fetch, unavailable document/localStorage, denied IndexedDB, and JS EvalError,
with Wasm execution working. This does not claim complete browser memory isolation.
Python introspection can reach beyond the documented import allowlist; that allowlist is not the
security boundary. The opaque origin, native CSP and externally owned worker lifetime are essential.
Sources: [Monaco changelog](https://github.com/microsoft/monaco-editor/blob/main/CHANGELOG.md),
[DOMPurify advisories](https://github.com/cure53/DOMPurify/security/advisories),
[November 14 template advisory](https://github.com/cure53/DOMPurify/security/advisories/GHSA-qm7q-q8h9-jg8q),
[November 23 template advisory](https://github.com/cure53/DOMPurify/security/advisories/GHSA-hrxw-jjj6-2g2j),
[Vite advisories](https://github.com/vitejs/vite/security/advisories),
[source-map-js advisory](https://github.com/advisories/GHSA-68fv-2mgg-jv7q),
[glob advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
[minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[bcrypt byte limit](https://github.com/dcodeIO/bcrypt.js#security-considerations).

## Deployment preflight

1. Review and commit the intended changes yourself. This review did not commit, push or deploy.
2. Use the locked packages (`npm ci`), run the tests and build, and optionally inspect a local archive:
   `bash deployWebsite.sh -o /path/to/new-release.tar.gz`. Offline mode does not use SSH.
3. Keep `backend/package.json` and its standalone `backend/package-lock.json` together. The deployment
   copies them to the release root and installs with `npm ci --omit=dev --ignore-scripts`.
   The backend files live under `backend/`; the stable root `index.js` forces production mode.
4. On the server, verify a supported Node version, PM2 fork mode with one `startup` process and the
   stable service directory/entry point, plus a valid private MongoDB configuration owned by the service
   user with mode 400 or 600. Verify the intended database, its backups and available EC2 disk/RAM.
5. Validate the actual Caddy configuration, HTTPS and forwarding of frontend routes, `/api` and `/ws`
   to the loopback Express port. Inspect effective security/cache headers and verify compatibility with
   the existing Python frame policy. Keep the development server private; preserve existing isolation.
6. Confirm the public archive contains only generated frontend, notices/logos and selected backend
   files/manifests. The inspected package had 128 files (40.0 MB uncompressed), including the shared
   preferences validator. No credentials, tests, coverage, experiments, node_modules or TeaVM/compiler
   assets shipped. The 258-byte Java runner chunk only rejects execution; Monaco's Java grammar/logo
   is not an enabled Java runtime.
7. After a deliberate deployment, check `/api/health`, login and existing saved tanks, cold Python
   loading, a mixed battle, and WebSocket reconnect/online count through HTTPS. Verify Java remains
   disabled even if the development flag is present. These live checks remain the deployer's work.
8. Keep the previous release available for the existing `-r` rollback. Rollback restores files, not
   database contents. Normal updates do not need the historical first-migration `-m` option.

### Read-only EC2 checks before deployment

Run these yourself on EC2; none were run against the deployed server during this review.
Adjust the service/port/domain if your actual configuration differs. Do not print the private DB file.

```sh
node --version
npm --version
pm2 --version
pid=$(pm2 pid startup)
readlink -f "$HOME/services/startup"
readlink "/proc/$pid/cwd"
"/proc/$pid/exe" --version
stat -c '%a %U %n' "$HOME/services/.startup-config/dbConfig.json"
df -h "$HOME/services"
free -h
systemctl is-active caddy
sudo caddy validate --config /etc/caddy/Caddyfile
curl -fsS --max-time 3 http://127.0.0.1:4000/api/test
curl -sS --max-time 3 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4000/api/health
curl -sSI --max-time 10 https://startup.haddensmith.com/
```

Use the tested Node 24.x where practical; the backend's MongoDB driver requires at least 20.19.0.
Check the interpreter PM2 actually uses, not only the interactive shell's Node. The process cwd must
match the active release. Before updating, `/api/health` may return 404 on an older release; the fixed
script allows its existing `/api/test` check. After updating, `/api/health` must report Express and DB
ready. A 503 is never accepted. Inspect PM2 locally to confirm one fork-mode `startup` instance with
stable `~/services/startup/index.js` and cwd, as the script requires. Confirm the intended database
name/configuration, current backup and successful unique-index initialization; old duplicate account
records could prevent startup. No production documents were queried to establish their state.

Validate the actual Caddy routes/firewall: HTTPS must reach loopback Express for SPA routes, `/api`,
`/ws` and all `/assets/` files. Do not cache authenticated APIs or keep stale `index.html`; inspect the
effective CSP/security headers and test cold Python under them. No server-side Python, TypeScript
compiler or JVM install is needed. The release supplies browser runtimes and the new root `shared/`
validator automatically; copying only the backend folder is insufficient.

Immediately after a deliberate deployment, use a test account to verify sign-in/session restoration,
existing legacy tanks, preferences, create/edit/delete, all three Debugger languages, a mixed battle
with walls/pickups and reset, About/reference/mobile layout, and `/ws` status 101 plus live counts in
two tabs. Check Caddy/PM2 logs for errors without sharing credentials. Keep the previous release for
rollback; do not run the historical `-m` migration on an already migrated server.

### Optional later work

Consider pagination/quotas if the public tank catalog grows, separating UI coordination only when a
concrete feature requires it, and broader Firefox/Safari/device testing. The small seeded sample is
an execution/regression check, not proof of perfect difficulty ordering. These do not require a new
engine, database migration or architecture for this release.

A failed server preflight is a **NO-GO** until resolved. The listed low/tooling findings and optional
future UI/architecture changes are not evidence of a current deployment failure. A larger public
launch should separately resolve the medium-risk abuse, session and browser-resource decisions.
