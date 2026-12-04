# Official tanks

The five official tanks are JavaScript source programs using the same read-only
snapshots, seven actions and execution limits as player tanks. **Checkmate is the
Overkill entry**, not a sixth tank. Names, IDs and colors remain unchanged.

| Tank | Intended difficulty and personality |
| --- | --- |
| Firefly (Easy) | Predictable first-target pursuit. Pauses to watch its one shot in flight, scans left to aim, and ignores hostile bullets and pickups. A blind step can escape a blocked move. |
| Bloodhound (Medium) | Nearest-enemy aiming and direct pursuit. Can dodge an approaching projectile while aiming, but prefers a ready shot. Only collects adjacent useful pickups; no pathfinding or leading fire. |
| Sidewinder (Hard) | Reactive duelist. Routes around cover, breaks weak walls, avoids two-tick bullet threats and seeks nearby pickups. Changes approach after a contested move and occasionally fires ahead of a likely approach. |
| Prism (Expert) | Scores all seven actions against three-tick bullet paths, enemy guns, turret preparation, escape space and healing. Prioritizes accessible weakened enemies and protects close finishing shots. |
| Checkmate (Overkill) | Predicts possible replies and close-range firing traps, searches future escapes, and weighs health trades. Uses reachable approaches, pickup races, visible firing pressure and crossfire exposure to select a fight. |

All movement remains legal against the current visible arena. The new
`lastMoveBlocked` / `lastMoveBlockedReason` values describe the previous completed
tick. Hard and above penalize a recently contested approach instead of repeatedly
entering the same empty square as an enemy. They continue rebuilding routes from
current walls; Checkmate also strengthens its route preference after a wall block
and favors escape space after a boundary impact. No tank receives extra health,
damage, movement speed, commands or hidden information.

Checkmate's adaptation is **stateless**, not opponent identification or learning.
It uses current health, gun orientation, captured bullet speeds, visible shot
counts and legal escape cells. A nearby opponent's newest visible shot gives a
weak hint about lateral movement since firing; it is not a measured velocity.
Names, difficulty labels, opponent source and pending actions are never inspected.
Its models can be wrong, and similarly defensive opponents can still draw.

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

See the [current balance report](../../../../benchmarks/OFFICIAL-BALANCE.md) for
paired before/after results, independent seeds, runtime checks and limitations.
The [earlier wall/pickup review](../../../../benchmarks/OFFICIAL-TANKS.md) remains
available as historical context.
