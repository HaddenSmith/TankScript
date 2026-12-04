# Official opponent balance — December 3, 2026

The five JavaScript programs, their focused tests and strategy documentation were
updated. IDs, names, colors and difficulty labels are unchanged. BattleEngine,
Arena, shared tactics helpers, scripting APIs, workers, safety limits, user data
and `legacy/haddenTank.js` were not changed. Nothing was committed or deployed.

## Strategy progression

| Tank | Deliberate capability boundary |
| --- | --- |
| Firefly | First-target pursuit and leftward scanning. Watches its one shot instead of chasing or dodging while it flies. Ignores hostile projectiles and pickups. A blind legal step can release a traffic jam. |
| Bloodhound | Nearest-target pursuit, direct aiming, one approaching-projectile dodge and adjacent pickups. Tunnel vision favors a ready shot; no pathfinding, leading fire, distant pickup routes or simultaneous-threat search. |
| Sidewinder | Wall routes and weak-wall breaches, two-tick bullet safety, useful nearby pickups and occasional short-range leading fire. Avoids a recently contested approach. |
| Prism | Compares all seven actions, considers three-tick projectile threats and ready guns, favors accessible weakened targets and protects close finishing shots. |
| Checkmate | Probabilistic opponent replies, firing traps, two further escape decisions and health-aware trades. Adds visible firing-pressure priorities, reachable approaches around cover, pickup-race estimates, blocked-move recovery and crossfire avoidance. |

The old Medium contained leading fire, longer-range dodging and several flanking
rules. Those made its capability boundary unclear. Hard's occasional interception
is less frequent than before; Expert and Overkill assess firing opportunities more
deliberately. Safe variation remains useful for escaping positional stalemates.
An extra gun-position lookahead was rejected after it worsened reference results.

Blocked status always refers to the previous completed tick. Hard and above
penalize destinations an opponent can contest after a tank block. Current wall
and boundary checks remain authoritative; Checkmate also strengthens route
preference after a wall block and escape-space preference after a boundary impact.
This does not predict a pending command or bypass simultaneous resolution.

## Reproducible method

The frozen pre-change source is [official-balance-before.json](official-balance-before.json),
captured from revision `3de5806453b5d679ed7d391e0f663d6eae4870c0`.
The evaluator uses the actual engine and trusted fixture executor. Interpreter
timings and limits are checked separately in actual QuickJS, not inferred from
these host-executor battles.

Each full run contains **2,960 battles**: 960 official duels, 1,920 duels against
four fixed references, and 80 five-tank free-for-alls. The 48 duel cases cover
8/12/16/20-cell arenas, 1/3/5 starting HP, all four wall/pickup combinations,
diagonal, aligned, close, edge and seeded random placements, and varied rotations.
Pairs exchange instance IDs, positions, orientations and policy-random roles.
Free-for-alls rotate programs through all five instance/spawn roles.

World randomness and each tank's policy randomness have separate seeded streams.
Walls spawn around the actual tanks; pickups use unchanged engine spawning and
collection. Normal 125-tick no-damage and 1,000-total-tick limits end every game.
Script errors and invalid actions fail the evaluator.

The fixed references are a stationary shooting turret, a simple greedy pursuer,
the unchanged legacy Hadden tank, and the frozen previous Checkmate. Training
seed: **7193**. Final independent seed: **20261203**. A further free-for-all-only
seed, **57199**, checked the final crowd policy. No strategies were changed after
these final runs. Exploratory tuning runs are excluded from the tables below.

Final recorded comparison: **8,960 battles / 573,259 ticks**. See
[baseline](official-balance-baseline.json), [updated](official-balance-updated.json),
[validation](official-balance-validation.json) and
[extra free-for-all sample](official-balance-ffa-holdout.json). Each report records
source hashes and configuration. These are bounded samples, not a full factorial
experiment or a guarantee against arbitrary player strategies.

```sh
node tests/benchmarks/officialTankBalance.mjs --cases 48 --codes benchmarks/official-balance-before.json --reference-codes benchmarks/official-balance-before.json --out coverage/balance-before.json
node tests/benchmarks/officialTankBalance.mjs --cases 48 --reference-codes benchmarks/official-balance-before.json --out coverage/balance-after.json
node tests/benchmarks/officialTankBalance.mjs --cases 48 --seed 20261203 --reference-codes benchmarks/official-balance-before.json --out coverage/balance-validation.json
node tests/benchmarks/officialTankBalance.mjs --cases 48 --seed 57199 --ffa-only --out coverage/balance-ffa.json
```

## Paired duel results

Each cell is **higher tier wins / lower tier wins / draws**, out of 96 games.

| Matchup | Before, 7193 | Updated, 7193 | Updated, 20261203 |
| --- | --- | --- | --- |
| Bloodhound vs Firefly | 78 / 8 / 10 | 51 / 11 / 34 | 61 / 6 / 29 |
| Sidewinder vs Bloodhound | 84 / 1 / 11 | 51 / 2 / 43 | 45 / 2 / 49 |
| Prism vs Sidewinder | 20 / 10 / 66 | 20 / 10 / 66 | 18 / 9 / 69 |
| Checkmate vs Prism | 12 / 8 / 76 | 35 / 8 / 53 | 34 / 6 / 56 |

The overall duel progression is supported across both final seeds. Draws remain
substantial, especially Hard/Expert: winning most *decisive* games is not the same
as winning most games. The simplified lower tiers intentionally win less often.
The basic pursuer beat updated Firefly **176 times in 192 games**, losing seven
and drawing nine, versus 37 wins and 59 draws in the original 96-game sample.
Firefly is easier to finish, rather than merely easier to stalemate.

Checkmate against fixed references, **Checkmate wins / reference wins / draws**:

| Reference | Before, 7193 | Updated, 7193 | Updated, 20261203 |
| --- | --- | --- | --- |
| Stationary turret | 82 / 0 / 14 | 83 / 0 / 13 | 81 / 0 / 15 |
| Greedy pursuer | 37 / 0 / 59 | 38 / 0 / 58 | 46 / 1 / 49 |
| Legacy Hadden | 75 / 0 / 21 | 86 / 0 / 10 | 91 / 0 / 5 |
| Previous Checkmate | 2 / 2 / 92 | 1 / 1 / 94 | 1 / 1 / 94 |

Prism also improved against Hadden: **32/96 wins before**, versus **70/96** and
**68/96** after, with losses 2, 3 and 4 respectively. Hard did not improve against
every reference; its deliberately reduced leading fire leaves some matchups more
defensive. This is not a claim of universal strength gains for every tier.

## Five-tank battles and remaining balance limits

| Tank | Before (80) | Updated (80) | Validation (80) | Extra seed (80) |
| --- | --- | --- | --- | --- |
| Firefly | 0 | 2 | 3 | 3 |
| Bloodhound | 1 | 0 | 0 | 0 |
| Sidewinder | 21 | 17 | 14 | 11 |
| Prism | 21 | 15 | 22 | 13 |
| Checkmate | 28 | 30 | 30 | 36 |
| Draws | 9 | 16 | 11 | 17 |

Checkmate won **96/240 final free-for-alls**, compared with Prism's 50 and
Sidewinder's 42. Expert/Hard can trade places in individual configurations.
Firefly's occasional survival upsets do not make it stronger than Medium:
Bloodhound's aggression exposes it in this five-way format and it won none of
these final free-for-alls. There is no universal ordering for every format.

Maximum consecutive blocks in official duels fell from **125 to 2**. This does
not eliminate damage-free dancing: the two final official round robins still
contain many draws. Checkmate is the strongest current roster entry in these
samples, but **it did not establish a decisive advantage over old Checkmate**.
Mostly even, defensive mirror matches remain a limitation rather than evidence
of an unbeatable bot.

## Runtime, tests and integration

Measured on Windows x64, Node **24.21.0**, Intel Core Ultra 7 155H, about 15.5 GiB
usable RAM. A fixed seeded 20-cell snapshot with 12 tanks and 200 bullets was
executed 80 times by one actual QuickJS Checkmate runtime. Both versions use the
same snapshot and fixed guest RNG for this microbenchmark.

| Crowded-snapshot measurement | Before | Updated |
| --- | --- | --- |
| Per-call p95 elapsed time | 9.92 ms | 12.62 ms |
| Maximum elapsed time | 13.01 ms | 14.38 ms |
| Reported live guest heap | 169,496 bytes | 181,444 bytes |

The extra heuristics cost time but remain well below the unchanged **100 ms**
program-call budget in the tested cases. This is interpreter heap, not total
browser/Wasm memory. Results are specific to this machine and sample, and do not
promise no timeout for every possible oversized/adversarial arena state.

- **441 Jest tests passed in 19 suites**, covering the engine, existing official
  tests, 21 new difficulty/tactical cases and unchanged legacy Hadden tests.
  Existing strategy assertions, including the seven-Easy survival check, remain.
- **103 actual-runtime tests passed**, including QuickJS official battles with
  all wall/pickup combinations, blocked-status recovery, captured bullet speeds,
  crowded stress, TypeScript/Python regressions, timeout/cancellation and cleanup.
  No official-strategy execution timeouts occurred.
- Chromium **158.0.8127.107** passed eight production-build Battle page checks:
  8/20-cell arenas, every wall/pickup combination, 6/12 mixed-language participants,
  25 completed ticks or normal completion, reset/worker cleanup and desktop/mobile overflow.
  Browser error and worker-error reports were empty. The local Vite proxy logged
  connection resets during navigation; these did not produce browser failures.
- Production build and `git diff --check` passed. Generated output was removed.

```sh
npm test -- --runInBand tests/unit/engine tests/unit/tanks/officialTanks.test.js tests/unit/tanks/officialDifficulty.test.js tests/unit/tanks/officialWorldStrategies.test.js tests/unit/tanks/tacticalCode.test.js tests/unit/tanks/haddenTank.test.js
node --test --test-concurrency=1 tests/unit/tanks/officialTankRuntime.test.mjs tests/unit/tanks/quickjsTankRuntime.test.mjs tests/unit/tanks/quickjsBattleRunner.test.mjs tests/unit/tanks/pythonTankRuntime.test.mjs tests/unit/tanks/tankScriptCompiler.test.mjs tests/unit/tanks/battleParticipantLimits.test.mjs
npm run build
node tests/browser/officialTanks.mjs
git diff --check
```

To measure the old runtime source, set `TANKSCRIPT_OFFICIAL_CODES` to
`benchmarks/official-balance-before.json` and run the official runtime file with
`--test-name-pattern="real QuickJS official battle|Checkmate stays"`. Unset the
variable for the normal updated tests; the new blocked-reaction tests apply to
the updated strategies, not to the frozen old programs.

## Prediction limits

There is no retained opponent history, learned sophistication rating, exact
velocity or knowledge of another tank's next command. Checkmate adapts to current
shot pressure, gun direction, health, speed, mobility and reachable resources.
Its nearby-shot lane hint is deliberately weak and may be stale. Bullet forecasts
assume currently visible cover and cannot perfectly predict later wall damage,
bullet cancellations or unexpected movements. Similar skilled defensive programs
can still draw; players retain exactly the same tools to challenge these bots.

## Files

- The five `frontend/src/game/builtInTanks/*Tank.js` strategies and their `README.md`.
- `tests/unit/tanks/officialDifficulty.test.js` and `officialTankRuntime.test.mjs`.
- `tests/benchmarks/officialTankBalance.mjs` and the five linked benchmark JSON fixtures/reports.
- `tests/browser/officialTanks.mjs`: shared speed lookup and explicit setup/selection readiness checks.
- This report. Existing strategy assertions were retained; no engine or legacy source was edited.
