# Official tanks

The five official tanks are JavaScript source programs using the same read-only
snapshots, seven actions and execution limits as player tanks. **Checkmate is the
Overkill entry**, not a sixth tank. Names, IDs and colors remain unchanged.

| Tank | Intended difficulty and personality |
| --- | --- |
| Firefly (Easy) | Predictable pursuit and a scanning, single-shot turret. Avoids known obstacles but ignores bullets and pickups. No pathfinding. |
| Bloodhound (Medium) | Nearest-enemy aiming, direct pursuit, local wall avoidance and short-range bullet dodges. Still makes noisy movement and aiming decisions. |
| Sidewinder (Hard) | Reactive duelist. Finds reachable firing lanes, compares walking around cover with breaking weak walls, and pursues nearby useful pickups. |
| Prism (Expert) | Survival tactician. Scores all seven actions against bullet paths, enemy guns, turret preparation, cover, escape space and healing. |
| Checkmate (Overkill) | Predictive attacker. Weighs likely opponent actions, sets close-range traps, prioritizes accessible wounded enemies and searches two further escape decisions. |

Hard, Expert and Checkmate share ordinary editable functions from `tacticalCode.js`;
their decision policies remain separate. Navigation visits at most the arena's
cells. Bullet forecasts cover three ticks, including swept fast-bullet paths,
walls and the engine's original-occupant priority. They are conservative estimates:
they do not reproduce every future bullet cancellation, wall destruction or enemy
move. Expert and Checkmate also account for an opponent's current bullet speed
when judging a ready gun. Existing bullets always use their own captured `speed`,
even after their owner gains or loses Lightning.

Advanced tanks consider hearts only below `tankMaxHealth`. They pursue Lightning
when inactive or nearing expiration, allowing a useful refresh without treating
it as a stacking bonus. They reconsider `allPowerups` on every tick: no first-tick
assumption, remembered spawn location or hardcoded respawn interval is needed.
Their strategies work with the power-up timing configured in
`shared/battlePreferences.js`, without depending on a particular spawning interval.

## Legacy Hadden tank

[legacy/haddenTank.js](legacy/haddenTank.js) ports the original Tank Wars
`NewHaddenTank.java` into a normal TankScript JavaScript program. It preserves
the decision order: dodge, avoid adjacent guns, seek a heart, seek Lightning,
line up, approach, aim and fire. Pickup movement remains horizontal-first with
a vertical fallback, and nearby Lightning retains the original 4.4-cell cutoff.

Hearts are sought at half health or below, preserving the old 1/3 and 2/4 triggers
and extending them to 2/5. Full-health tanks skip hearts. The current snapshot's
`tankMaxHealth` replaces the original remembered starting lives. Lightning is
skipped while active and reconsidered after expiration; current `allPowerups`
is read every tick, so later spawns work too. TankScript's vertical angles and
actual arena dimensions replace the original 21-by-13 coordinate assumptions.
The original six-move target counter is unnecessary: its code already selected
the nearest opponent on every action, before checking the counter.

There is no wall strategy or team logic in this port. Original bomb-square checks,
bomb avoidance and placement are kept as commented JavaScript, with disabled calls
in the original priority order. They require a future bomb API and do not run now.
Its ID, name and color are unchanged. The legacy folder is outside the official
catalog's source glob; updating this file does not add a sixth official tank or
update a previously saved database copy. To use a saved copy, paste the updated
`code` string into that JavaScript tank in the editor and save it yourself.

## Updating the website

Each `*Tank.js` file is canonical. `builtInTanks.js` imports them through Vite's
source glob; the Battle page adds this catalog separately from community tanks.
A normal reviewed production build and deployment delivers the updated programs
on the next page load. There is no official-tank MongoDB seeding or migration to
run, and no database records were updated. Player-saved copies keep their source.

See the [evaluation report](../../../../benchmarks/OFFICIAL-TANKS.md) for results,
runtime checks, reproducible commands and the remaining difficulty limitations.
