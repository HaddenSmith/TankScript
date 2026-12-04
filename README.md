# TankScript

[My Notes](notes.md)

Created by Hadden Smith. [GitHub repository](https://github.com/HaddenSmith/TankScript)

TankScript is a web-based programming game where users create JavaScript, TypeScript, or Python algorithms to control tanks and compete against tanks programmed by other users.

### Run locally

From the repository root, run `npm ci`. With the private MongoDB configuration in `backend/dbConfig.json`, run `npm run dev:backend` in one terminal and `npm run dev` in another. Vite proxies `/api` to Express on port 4000 and forwards `/ws` WebSocket connections with `ws: true`.

- `frontend/src/` contains the React app, Monaco editor, Battle page, and Debugger. Its `game/` directory contains BattleEngine, the official tanks, the TankScript API, and QuickJS/Pyodide worker adapters. Vite copies `frontend/public/` to the site root.
- `backend/` contains Express and MongoDB access for accounts, authentication, and saved and community tanks, plus the WebSocket server for online counts.
- `tests/` contains the [test suites and browser tools](tests/README.md).

`npm run build` produces `dist/`. All battles run in the browser.

### Remembered battle setup and editor selection

Battle Setup loads your account's last saved size, starting health, speed, walls,
power-ups and tank selections. Settings are saved when you click **Start Battle**,
including duplicate tanks in their original order. Deleted or unavailable tanks
are skipped. A failed save does not stop the battle; a notice explains the failure.
Reset keeps the current setup, and older accounts retain the existing defaults.

**Ultra Fast** requests a `0.01`-second (10 ms) tick interval. The existing speeds
remain available and the default is still `0.5`. Execution and rendering finish
before the next tick starts, so demanding battles slow down instead of overlapping
ticks or queuing catch-up work. This is not a guarantee of 100 ticks or frames per
second; use a slower setting on devices that struggle. See the
[speed and participant-limit review](benchmarks/ULTRA-FAST-AND-PARTICIPANTS.md).

Edit speed names and intervals in `BATTLE_SPEED_PRESETS` in
`shared/battlePreferences.js`, using `{ speedValue, label }` entries. `speedValue`
is seconds per tick. The numeric `BATTLE_SPEED_OPTIONS` list is derived from these
entries, and saved preferences still store a number. The default remains configured
separately below the presets and must match one of their speed values.

The Tank Editor reopens your last selected saved tank when it is still available
and belongs to your account. Selecting another tank or creating one remembers its
stable ID; renaming it keeps that ID. **Start New Tank** and successful deletion
clear the selection. A delayed restore never replaces a draft you have started.
This remembers the saved tank, not unsaved source edits or drafts between visits.

The authenticated `GET` and `PUT /api/auth/preferences` endpoints read/write the
user document's optional preferences. PUT accepts one category at a time:
`{ battle: { ... } }` with all six supported fields, or
`{ editor: { lastOpenedTankId: "tank-id" } }` (also accepts `null`). Editor IDs
are validated against available tanks owned by the authenticated account. Updates
preserve other preference categories. Battle tank
references look like `builtin:easy` or `saved:["Owner","tank-id"]`; source code is
never stored in preferences. Restoring references only uses the current accessible
tank catalog. Temporary local Java uploads must be imported again after a reload.

`shared/battlePreferences.js` keeps the existing setup defaults and limits shared
between the UI and backend validation. The deployment script includes this file
in the release. No new collection, dependency or database migration is required.
Concurrent tabs use the last completed save; settings are not synchronized live.

Battle participant limits come from `maxBattleParticipants(arenaSize)` in
`shared/battlePreferences.js`. Battle Setup, preference validation/restoration and
battle initialization follow this policy. The runner ceiling uses the largest
configured arena, and its batch watchdog allows one execution budget per tank
plus messaging/cleanup overhead. Individual execution limits stay unchanged.
The inner spawn grid must still have distinct positions, and larger rosters use
more browser resources, especially with Python. Experimental Java keeps its
separate four-tank restriction.
After changing the shared policy, restart Express and start a fresh battle.
Production pages also need a new frontend build to receive source changes.

The Battle page's **Tick Inspector** shows submitted actions in expandable objects,
newest tick first. Tank numbers distinguish duplicate instances; `null` means no
action, and errors show the runner's code and message. Blocked moves still show
the attempted action. The full battle history stays in browser memory (up to the
engine's 1,000-tick limit), clears on reset or navigation, and is never saved or sent.
`MAX_BATTLE_TICKS` and `MAX_TICKS_WITHOUT_DAMAGE` in `shared/battlePreferences.js`
configure the total limit and the 125-tick no-damage stop. Only tank damage resets
the latter; moving, firing, wall damage and collecting pickups do not.

`LIGHTNING_DURATION_TICKS` and `POWERUP_SPAWN_INTERVAL_TICKS` in the same file
configure power-up timing. Battle Setup, pickup tooltips, About and the API Reference
read these values too. These are global settings, not saved user preferences.

### Official tanks

The five [official tanks](frontend/src/game/builtInTanks/README.md) range from
Firefly (Easy) to Checkmate (Overkill). Advanced strategies use walls, visible
pickups and actual bullet speeds, including temporary Lightning. Their source
ships with the frontend; updating it does not require a database migration.
See the [current strategy evaluation](benchmarks/OFFICIAL-TANKS.md) for results
and limitations.

### Tank languages

The public Tank Editor supports **JavaScript, TypeScript, and Python**. Choose a language when starting a new tank to load its starter code and Monaco mode. Unsaved language drafts stay separate. Saving stores one original source program and makes its language permanent: source, name and color remain editable, but using another language requires **Start New Tank**. Express also rejects language changes through direct API updates; older tanks without a language field remain JavaScript. Updates that omit `language` retain the saved value for older clients.

Java appears as **Java — in development**, with its logo and a disabled option. Java development is paused indefinitely; no release date is planned.

Java's existing implementation and research are preserved for possible future work. Its [development handoff](frontend/src/game/tank-script/java/DEVELOPMENT-STATUS.md) explains what works, the local opt-in flags, architecture, tests and unresolved requirements. Java editing, source persistence, Debugger and mixed-language execution remain available only to deliberately opted-in development environments.

Saved Java tanks work in the Debugger and mixed-language battles, with at most **four Java tanks per battle**. Local `.java` files can also be loaded without uploading them. Java compiles in the browser and runs in isolated Wasm workers using the same BattleEngine, retaining fields between ticks. Production builds ignore the flag and exclude Java runtime assets; the production API rejects Java writes and hides existing Java records. Public Java support remains disabled. See the [Java setup, isolation and remaining production requirements](frontend/src/game/tank-script/java/README.md).

The [Java public-release review](frontend/src/game/tank-script/java/PUBLIC-READINESS.md) recommends keeping Java experimental. Per-tab compiler, runner and cache guards reduce resource use, but a hard Java heap limit and the complete compiler source/license release package remain unresolved.

Execution files live in `frontend/src/game/tank-script/`: `javascript/` contains QuickJS and the trusted fixture executor, `typescript/` contains compilation, `python/` contains Pyodide, isolated workers and runtime assets, `java/` contains the experimental TeaVM adapter, and `shared/` contains the API definitions, protocol and runner orchestration. TypeScript compiles to JavaScript and reuses QuickJS. Editor starter source modules live in `frontend/src/tank-editor/editor/starter-code/`.

The language selector uses the original SVG logos from [Devicon v2.18.0](https://github.com/devicons/devicon/tree/v2.18.0/icons), stored locally in `frontend/public/language-logos/`. Each SVG includes its source and the [MIT license](https://github.com/devicons/devicon/blob/v2.18.0/LICENSE). Artwork and brand colors are unchanged; the logos identify languages, whose trademarks belong to their respective owners. The yellow JS mark is the [JavaScript community logo](https://github.com/voodootikigod/logo.js).

The same compact, labeled logos identify languages in the saved-tank picker, editor, battle roster, live tank information and winning result. Legacy tanks use the JavaScript logo.

Before a TypeScript tank runs, the official TypeScript compiler checks its syntax and types against the same API definitions used by Monaco, then emits JavaScript. Compilation happens in a separate worker with a timeout, and successful results are cached. The compiler loads only when needed; Vite prebundles it for development to prevent a first-use page reload. Standalone scripts are supported; imports, exports, modules, and external packages are not.

JavaScript and TypeScript execute through the existing QuickJS Web Worker. Python uses pinned [Pyodide](https://pyodide.org/en/stable/usage/webworker.html) 314.0.8, running real Python in a dedicated worker per Python tank. Its runtime assets load only when Python executes, are bundled locally, and are reused across starts. The first Python run may take longer to start while its runtime loads; later runs in the same tab typically start faster. An inline editor notice explains this; selecting, editing or saving Python does not initialize its runtime. Each interpreter compiles its tank once and stays initialized between battle ticks. All languages use the same BattleEngine snapshots and commands in the Debugger and battles.

Python uses snake_case API names:

```python
for enemy in all_tanks:
    if enemy.id != tank_id and enemy.health > 0:
        if enemy.x > tank_position.x:
            move_right()
        else:
            shoot()
        break
```

Actions are `move_up()`, `move_down()`, `move_left()`, `move_right()`, `rotate_left()`, `rotate_right()`, and `shoot()`; the first action wins. State is `tank_id`, `tank_position`, `tank_rotation`, `tank_health`, `all_tanks`, `all_bullets`, `arena_width`, and `arena_height`. Tank/bullet collections are read-only tuples of records with dot-access fields; bullet owners use `owner_id`. Python variables persist for that tank during a battle. Syntax and runtime errors are checked in the Debugger/Battle; saving keeps drafts without loading Python.

Python workers run behind opaque-origin frames with a restrictive content policy that blocks networking and dynamic JavaScript. Import restrictions and empty JavaScript globals add defense in depth; they are not a Python security boundary by themselves. Supported imports are `math`, `random`, `statistics`, `collections`, `itertools`, `functools`, and `operator`. Scripts are synchronous; external packages and printed output are not supported.

Python checks a 100 ms execution budget. A 500 ms worker watchdog handles code that cannot be interrupted, disables that tank until restart, and lets healthy tanks continue. Python has a larger startup/download and memory cost than QuickJS, and browser execution cannot provide QuickJS's per-tank heap limit. Large allocations can still put pressure on the tab. Frames, workers, and ports are cleaned up on cancellation/reset. Experimental Java uses another adapter behind the same snapshot/command interface, with its existing restrictive CSP and external deadlines; it also lacks a hard garbage-collected heap quota.

Runtime/editor license texts and source links are shipped at [third-party-notices.html](frontend/public/third-party-notices.html), served as `/third-party-notices.html`. Logo SVGs retain their own attribution and license comments. Refresh these notices when updating the corresponding packages.

The November 27 review patched Vite from 8.3.1 to **8.3.8** and `source-map-js` from 1.2.1 to **1.2.4**, including Vite's required bundler updates. The audit now reports **20 affected packages: 18 moderate development/test packages and 2 low production packages**, with no high or critical findings. The standalone backend audit reports zero findings. The remaining Jest/coverage findings require a separately reviewed toolchain update; no forced audit fixes or major upgrades were applied. See [Vite's advisories](https://github.com/vitejs/vite/security/advisories) and the [source-map-js advisory](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).

The production-only audit (`npm audit --omit=dev`) reports **two low-severity affected packages**, DOMPurify and its Monaco parent. Monaco 0.57.0 embeds DOMPurify 3.4.15; changing only the installed DOMPurify dependency would not replace that copy. Monaco 0.57.1 is not published on npm. Stable 0.58.0 includes DOMPurify 3.4.17 and documented editor changes, so it remains a separate upgrade to review. See the [Monaco changelog](https://github.com/microsoft/monaco-editor/blob/main/CHANGELOG.md) and [DOMPurify advisories](https://github.com/cure53/DOMPurify/security/advisories). Public Java remains disabled.

The November 28 review also checked newer upstream `SAFE_FOR_TEMPLATES` advisories
that are not included in that audit count. They affect versions below 3.4.18/3.5.0,
so Monaco 0.58.0 would not resolve every current advisory. The inspected editor
does not enable that mode or compile sanitized HTML as templates. See the
[current risk assessment](PRODUCTION-REVIEW.md#security-and-remaining-limitations).

The [production review and deployment checklist](PRODUCTION-REVIEW.md) records local verification, remaining risks, and the server checks required before running the deployment script. Its offline `-o` mode builds a release archive without contacting the production server. The standalone `backend/package-lock.json` is copied into the release and installed independently; keep it synchronized with `backend/package.json`.

### Live online-user counter

The navigation bar shows a live count such as `3 online`, with a green connection indicator and a disconnected state. It counts connected browser tabs, so opening two tabs adds two connections. The reusable `OnlineUserCount` component retries a lost connection up to three times after 1, 2, and 4 seconds, and closes its socket and clears pending retries when it unmounts. It also closes on `pagehide` and reconnects when restored from the browser's history cache, so cached pages do not inflate the count. The server limits incoming WebSocket messages to 1 KiB; clients only need automatic heartbeat responses.

### Arena scripting information

JavaScript, TypeScript and Python tanks receive read-only snapshots before simultaneous actions resolve.
The seven existing actions and first-action-wins rule are unchanged.

| JavaScript / TypeScript | Python | Information |
| --- | --- | --- |
| `allWalls` | `all_walls` | Living walls: `x`, `y`, `health`, `maxHealth` (`max_health` in Python). Destroyed walls are excluded. |
| `allPowerups` | `all_powerups` | Uncollected pickups: `type` (`"heart"` or `"lightning"`), `x`, `y`. |
| `tankMaxHealth` | `tank_max_health` | Starting maximum health; a heart restores 1 HP up to this cap. |
| `tankBulletSpeed` | `tank_bullet_speed` | Speed of the next shot: 0.5 cells per tick normally, 1 with Lightning. |
| `tankLightningTicksRemaining` | `tank_lightning_ticks_remaining` | Remaining boosted ticks, or 0 when inactive. |
| `lastMoveBlocked` | `last_move_blocked` | Whether your movement command was blocked on the previous completed tick. |
| `lastMoveBlockedReason` | `last_move_blocked_reason` | `"out-of-bounds"`, `"tank"`, or `"wall"` when blocked; otherwise `null` (`None` in Python). |

Movement history starts as `false` and `null`/`None` in each new battle. It describes your own tank's
previous completed tick, not the pending action. Successful movement, shooting, rotating or taking
no action clears it after that tick. For example, JavaScript/TypeScript can use
`if (lastMoveBlocked) rotateRight();`; Python can use `if last_move_blocked: rotate_right()`.
The static Debugger always starts with no blocked movement; Generate Command does not predict collisions.

Tank records also include `maxHealth`, `bulletSpeed`, and `lightningTicksRemaining` (snake_case in Python).
Bullet records include their own `speed`, captured when fired. Lightning collected on tick N boosts
ticks `N + 1` through `N + LIGHTNING_DURATION_TICKS`; recollection resets the configured
duration and pausing consumes no ticks. Existing bullets retain their speed after expiration.
Walls and pickups appear when enabled in Battle Setup.
Missing hearts and lightning are replenished at completed-tick count 0 and each
multiple of `POWERUP_SPAWN_INTERVAL_TICKS`, before movement. Existing pickups stay in
place, with at most one of each type spawned automatically. A full arena skips missing pickups until the
next scheduled attempt. Pausing stops the schedule; a reset starts it over.
Spawning and collection do not reset the 125-tick no-damage stalemate limit.
The counter shows completed ticks: the first spawn is visible after `TICK 1`,
and an attempt at count `I` is visible after `TICK I+1`. Scripts see new pickups
in their next snapshot. The Debugger remains static and never replenishes them.

These examples take one step toward a heart when the next square has no living wall; they do not provide pathfinding.

```javascript
const heart = allPowerups.find(p => p.type === 'heart');
const blocked = allWalls.some(w => w.x === tankPosition.x + 1 && w.y === tankPosition.y);
if (heart && tankHealth < tankMaxHealth && heart.x > tankPosition.x && !blocked) moveRight();
```

```typescript
const heart: TankScriptPowerup | undefined = allPowerups.find(p => p.type === 'heart');
const blocked = allWalls.some(w => w.x === tankPosition.x + 1 && w.y === tankPosition.y);
if (heart && tankHealth < tankMaxHealth && heart.x > tankPosition.x && !blocked) moveRight();
```

```python
heart = next((p for p in all_powerups if p.type == "heart"), None)
blocked = any(w.x == tank_position.x + 1 and w.y == tank_position.y for w in all_walls)
if heart and tank_health < tank_max_health and heart.x > tank_position.x and not blocked:
    move_right()
```

Generate Command supplies the Debugger's placed objects through the same API without simulating
movement, collection, damage or Lightning duration. Experimental Java keeps its older snapshot API;
these additions do not enable public Java or extend its runtime.

### Registration passwords

The current development policy accepts **7–128 characters**, with matching confirmation in the registration form and no required character categories. Express enforces the same length bounds and checks confirmation if a client supplies it; confirmation is never stored. Existing bcrypt hashing, login and session handling are unchanged. Review a stronger password policy before a major public launch.

### Elevator pitch

You do not steer your tank—you program it. Write a strategy, save it as a community tank, then watch it compete in a 2D arena against other saved tanks or five official tanks spanning Easy through Overkill.

### Design

The design and course-deliverable sections below preserve the original CS 260
project history. The current implementation is described above; leaderboards,
ranked play and persistent battle statistics remain future ideas.

![TankScript application design](frontend/public/rough_draft.png)

The application will have several main views, including a home/login page, a tank programming page, a battle arena, and a leaderboard.

The tank editor allows users to create a tank, give it a name, and write the JavaScript, TypeScript, or Python algorithm that controls its behavior.

The battle arena will display a 2D grid containing the competing tanks. As the simulation runs, users will be able to watch tanks move, rotate, and fire in real time.

### Key features

- Register, log in, and log out of an account.
- Create and name programmable tanks.
- Write JavaScript, TypeScript, or Python algorithms that control a tank's decisions.
- Save and edit tank programs.
- Select tanks and run battles between them.
- Watch tank battles play out on a 2D grid.
- Allow tanks to move, rotate, and shoot based on their programmed algorithms.
- Track wins and losses for tanks (future work).
- View a leaderboard of tanks created by different users (future work).
- Watch battles update in real time.
- See the live number of connected browser tabs in the navigation bar.

### Technologies

I am going to use the required technologies in the following ways.

- **HTML** - Provides the basic structure of the application, including the login interface, navigation, tank editor, battle arena, tank information, and leaderboard.
- **CSS** - Styles the application and makes it responsive to different screen sizes. CSS will also be used to visually represent the battle grid, tanks, bullets, directions, and animations such as tanks moving and firing.
- **React** - Provides reusable components for parts of the application such as the tank editor, battle arena, tank cards, login interface, and leaderboard. React routing will switch between the application's different views, and React will update the interface as users edit tanks and watch battles.
- **Service** - The backend service provides endpoints for authentication and tank CRUD. The Tank Editor uses the [CueName Fantasy Name Generator API](https://cuename.com/developers) for optional, user-triggered suggestions of five tank names; suggestions remain editable before saving.
- **DB/Login** - MongoDB persists user accounts, bcrypt password hashes, session tokens, and saved tank programs. Battle history and statistics are future work.
- **WebSocket** - The backend pushes online connection counts to the React navigation bar through `/ws`.
- **Future work** - Move battle execution to an authoritative backend using isolated, resource-limited containers, and support multiplayer battles and live spectating.

## 🚀 Specification Deliverable

> [!NOTE]
> Fill in this sections as the submission artifact for this deliverable. You can refer to this [example](https://github.com/webprogramming260/startup-example/blob/main/README.md) for inspiration.

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] **I completed the prerequisites for this deliverable** - I completed the required prerequisite work and committed my startup specification to Git.
- [x] **Proper use of Markdown** - I used headings, lists, links, images, and other Markdown formatting throughout my README.
- [x] **A concise and compelling elevator pitch** - I created an elevator pitch describing TankScript and its competitive programming concept.
- [x] **Description of key features** - I documented user accounts, programmable tanks, battles, saved tanks, leaderboards, and realtime battle updates.
- [x] **Description of how I will use each technology** - I described my planned use of HTML, CSS, React, backend services, authentication, the CueName third-party API, database storage, and WebSocket.
- [x] **Rough sketches of the application** - I created and embedded a design showing the planned home/login page, tank editor, and battle arena.

## 🚀 AWS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] **Rented EC2 server** - I created and rented my own EC2 server from AWS.
- [x] **Leased domain name** - I used Route 53 to rent a domain name.
- [x] **Server accessible** from my domain: [https://HaddenSmith.com](https://HaddenSmith.com) - The webpage is published and secure.

## 🚀 HTML deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits).
- [x] **HTML pages** - I created separate HTML pages for the major components of TankScript, including Home, Login, Tank Editor, Battle, and About.
- [x] **Proper HTML element usage** - I used semantic HTML elements including `body`, `header`, `nav`, `main`, `section`, and `footer` to organize the application.
- [x] **Links** - I added consistent navigation links between all of the application pages, along with a prominent link to my GitHub repository.
- [x] **Text** - I added application content explaining TankScript, how the game works, and the basic workflow for creating and battling programmed tanks.
- [x] **Third-party API** - The Tank Editor's Suggest Names control optionally requests five tank names from the [CueName Fantasy Name Generator API](https://cuename.com/developers).
- [x] **Images** - I included my TankScript application image on the Home and About pages.
- [x] **Login placeholder** - I created a Login page with username/email and password inputs, a login button, account registration placeholder, and a placeholder for displaying the authenticated user's name.
- [x] **DB data placeholder** - I added placeholders for database-backed tank information on the Tank Editor page and battle history on the Battle page.
- [x] **WebSocket placeholder** - I added a live battle event area on the Battle page to represent future realtime WebSocket communication for tank movements, shots, hits, and battle events.

## 🚀 CSS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits).
- [x] **Visually appealing colors and layout. No overflowing elements.** - I created a consistent Blueprint Programmer color scheme with blue, teal, light gray, and dark console colors, and tested the layout at different screen sizes.
- [x] **Use of a CSS framework** - I added Bootstrap 5.3.3 and used Bootstrap classes for form controls and buttons while keeping my custom TankScript styling.
- [x] **All visual elements styled using CSS** - I styled the navigation, footer, typography, links, page spacing, buttons, forms, and other visual elements with shared and page-specific CSS.
- [x] **Responsive to window resizing using flexbox and/or grid display** - I used Flexbox, Grid, and media queries to make the navigation, footer, and page layouts adapt to smaller screens.
- [x] **Use of a imported font** - I imported Chakra Petch and JetBrains Mono from Google Fonts and used them throughout the TankScript interface.
- [x] **Use of different types of selectors including element, class, ID, and pseudo selectors** - I used element, class, ID, child, and pseudo selectors such as `:hover` and `:focus-visible` throughout the stylesheet.

## 🚀 React part 1: Routing deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits).
- [x] **Bundled using Vite** - I configured Vite and added `dev`, `build`, and `preview` npm scripts. The production build outputs the app to `dist/`.
- [x] **Converted the application to React** - The existing TankScript page content is rendered by React instead of separate page documents.
- [x] **Components** - I created separate Home, Login, Register, Tank Editor, Battle, and About view components.
- [x] **Router and navigation** - I added React Router routes for each view and use `NavLink` for internal application navigation, including a not-found route.
- [x] **Shared application layout** - The top-level `App` component provides the shared header, navigation, and footer around the routed views. Unknown routes show a not-found message and return to the home route after three seconds.
- [x] **Existing HTML and CSS** - I converted the previous page markup into React JSX components and preserved the TankScript content and page styling. The shared stylesheet is imported by the React app.
- [x] **Static assets** - I moved images used by the app into `frontend/public/` and reference them from the site root.
- [x] **Bootstrap** - I installed Bootstrap and React Bootstrap, and import Bootstrap CSS once in the app. Forms, buttons and the battle table use Bootstrap classes; the editor's language and saved-tank selectors use React Bootstrap dropdowns.
- [x] **Deployment setup** - `deployWebsite.sh` packages the Vite bundle and Express server for the `startup` service.

## 🚀 React part 2: Reactivity deliverable

For this deliverable I made TankScript interactive with React state and lifecycle behavior.

- [x] **React components and hooks** - The startup is built from multiple React components. `useState` manages interactive UI state, and `useEffect` handles lifecycle work such as loading saved tanks and managing the battle timer.
- [x] **Tank editing** - The Tank Editor creates, selects, edits, saves, and deletes tanks through the backend service API. MongoDB persists saved tanks, and authentication uses an HTTP-only cookie.
- [x] **Reactive battles** - Players select saved or built-in tanks and configure arena size, starting health, tick speed, and tank colors. Battles execute saved TankScript source through the documented action/state API and render changing tank and bullet snapshots.
- [x] **Automatic updates** - The browser advances battles at the selected speed, updates the display after each tick, and stops when a result is returned.
- [x] **Results and safe execution** - Completed battles display a winner or tie. Battle and Debugger scripts run in QuickJS Web Workers with execution time, memory, and stack limits.

## 🚀 Service deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits).
- [x] **Node.js/Express HTTP service** - I added the Express service, which serves the frontend on port 4000.
- [x] **Static middleware for frontend** - Express serves the built frontend, and Vite proxies local API requests to port 4000.
- [x] **Backend service endpoints** - I added registration, login, logout, current-user, and protected tank CRUD endpoints.
- [x] **Registration, login, logout, and restricted endpoint** - Users can register, log in by username or email, log out, and restore their current-user session.
- [x] **BCrypt password hashing** - I hash account passwords with bcrypt and authenticate sessions with an HTTP-only cookie.
- [x] **Tank ownership** - Protected tank endpoints restrict access to each user's own tanks.
- [x] **Frontend calls service endpoints** - Authentication and tank persistence use centralized helpers in `frontend/src/services/api.js` instead of `localStorage`.
- [x] **Third-party API** - The Tank Editor offers responsive five-name suggestions from the [CueName Fantasy Name Generator API](https://cuename.com/developers), with attribution on the About page.
- [x] **Build and service flows** - I built the frontend and tested registration, login, sessions, and tank ownership and CRUD flows.

## 🚀 DB deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits)
- [x] **Stores data in MongoDB** - MongoDB persists users and community tanks; tank CRUD and persistence across a service restart were verified using an isolated test database.
- [x] **Stores credentials in MongoDB** - User records, bcrypt password hashes, and session tokens are stored in MongoDB. Raw passwords are not stored.

## 🚀 WebSocket deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits)
- [x] **Backend listens for WebSocket connection** - I use the `ws` package and `WebSocketServer` attached to Express's HTTP server at `/ws`. A ping/pong heartbeat checks connections every 10 seconds and removes unresponsive clients.
- [x] **Frontend makes WebSocket connection** - `OnlineUserCount` connects with the browser's WebSocket API, using `ws` for HTTP and `wss` for HTTPS. It automatically retries lost connections with bounded delays. Vite's `/ws` proxy forwards local connections to port 4000.
- [x] **Data sent over WebSocket connection** - The server broadcasts JSON such as `{"type":"online-count","count":3}` to all open connections when a tab connects or disconnects.
- [x] **WebSocket data displayed** - The component's `onmessage` handler validates the message and updates React state. The navigation bar immediately renders the new count and connection status.
- [x] **Application is fully functional** - Local tests and the production build passed. Browser checks verified live counts across two tabs, reconnection after a server restart, and desktop and mobile navigation layouts.
