import { geometryCode } from './tacticalCode.js';

export default {
  id: 'overkill',
  name: 'Checkmate (Overkill)',
  color: '#b84579',
  difficulty: 'overkill',
  description: 'A threat-aware tactician that predicts replies, sets firing traps, and plans safe escapes.',
  code: geometryCode + `
// Finish accessible wounded opponents instead of spreading damage across the whole arena.
// Active fire and Lightning signal danger; names and difficulty labels reveal nothing.
const pressure = new Map(opponents.map(enemy => [enemy.id,
  Math.min(4, allBullets.filter(bullet => bullet.ownerId === enemy.id).length) +
    ((enemy.bulletSpeed ?? 0.5) > 0.5 ? 2 : 0)]));
const paths = walls.length || pickups.length ? routeDistances(me) : null;
let target = opponents[0];
let bestCost = Infinity;
for (const enemy of opponents) {
  let cost = targetCost(me, enemy) + enemy.health * 1.5;
  cost -= pressure.get(enemy.id) * 0.5 / (1 + distance(me, enemy) * 0.2);
  if (walls.length) {
    let approach = Infinity;
    for (const move of moves) {
      const p = { x: enemy.x + move.x, y: enemy.y + move.y };
      if (inside(p)) approach = Math.min(approach, paths[p.y * arenaWidth + p.x]);
    }
    // A wounded tank behind sealed cover is not automatically an easy elimination.
    cost += Number.isFinite(approach) ? Math.max(0, approach + 1 - distance(me, enemy)) : arenaWidth + arenaHeight;
  }
  if (aimAt(me, enemy) === me.rotation && clearShot(me, enemy)) cost -= 2;
  if (cost < bestCost) { bestCost = cost; target = enemy; }
}
let route = null;
if (walls.length || pickups.length) {
  const heart = nearestPickup('heart', paths);
  const lightning = nearestPickup('lightning', paths);
  const finishingShot = target.health === 1 && distance(me, target) <= 1 &&
    aimAt(me, target) === me.rotation && clearShot(me, target);
  let pickup = null;
  const heartRace = heart && opponents.some(enemy => enemy.health < (enemy.maxHealth ?? maximumHealth) && distance(enemy, heart) + 1 < heart.steps);
  const lightningRace = lightning && opponents.some(enemy => (enemy.lightningTicksRemaining ?? 0) < 5 && distance(enemy, lightning) + 1 < lightning.steps);
  if (!finishingShot && tankHealth < maximumHealth && heart && heart.steps <= (tankHealth <= 1 ? 10 : 4) &&
      (!heartRace || tankHealth === 1 || heart.steps <= 2)) pickup = heart;
  else if (!finishingShot && lightning && lightning.steps <= (lightningRace ? 2 : 6) && lightningRemaining <= lightning.steps + 10) pickup = lightning;
  route = pickup ? { goal: pickup, pickup, breach: null, distances: routeDistances(pickup) } : combatRoute(target, true, paths);
}
const candidates = [
  { position: me, act: shoot, kind: 'shoot' },
  { position: { ...me, rotation: (me.rotation + 90) % 360 }, act: rotateLeft, kind: 'turn' },
  { position: { ...me, rotation: (me.rotation + 270) % 360 }, act: rotateRight, kind: 'turn' },
  ...moves.map(move => ({ position: { x: me.x + move.x, y: me.y + move.y, rotation: me.rotation },
    act: move.act, kind: 'move' })).filter(choice => free(choice.position)),
];

// A small opponent model: weigh pursuit, a ready turret, bullet safety and
// likely suppressing fire. It never inspects another tank's code or command.
function forecast(enemy) {
  let recentShot = null;
  for (const bullet of allBullets) {
    if (bullet.ownerId === enemy.id && (!recentShot || bullet.id > recentShot.id)) recentShot = bullet;
  }
  // A nearby shot's lane hints at lateral movement since firing, not measured velocity.
  let driftX = 0, driftY = 0;
  if (recentShot && distance(enemy, recentShot) <= 5) {
    if (recentShot.rotation === 0 || recentShot.rotation === 180) driftY = Math.sign(enemy.y - recentShot.y);
    else driftX = Math.sign(enemy.x - recentShot.x);
  }
  const options = [
    { ...enemy, kind: 'shoot' },
    { ...enemy, rotation: (enemy.rotation + 90) % 360, kind: 'turn' },
    { ...enemy, rotation: (enemy.rotation + 270) % 360, kind: 'turn' },
    ...moves.map(move => ({ x: enemy.x + move.x, y: enemy.y + move.y,
      rotation: enemy.rotation, kind: 'move' })).filter(p => inside(p) && !wallAt(p) &&
      !allTanks.some(tank => tank.id !== enemy.id && tank.x === p.x && tank.y === p.y)),
  ];
  for (const p of options) {
    const d = distance(p, me);
    const alignment = Math.min(Math.abs(p.x - me.x), Math.abs(p.y - me.y));
    p.score = -d * 1.5 - alignment * 2 - approachTurns(p, me) -
      bulletPathDanger(enemy, p, 1) * 1000 - bulletDanger(p, 2) * 30;
    if (p.kind === 'move') p.score += ((p.x - enemy.x) * driftX + (p.y - enemy.y) * driftY) * 0.8;
    if (aimAt(me, p) === me.rotation && d === 1) p.score -= 4;
    if (p.kind === 'shoot') {
      if (aimAt(p, me) === p.rotation && clearShot(p, me)) p.score += 7 / d - 2;
      else if (d === 2 && alignment === 1 && approachTurns(p, me) === 0) p.score += 6;
      else p.score -= 8;
    }
    // A wounded opponent should escape our ready gun rather than trade health.
    if (enemy.health < tankHealth && aimAt(me, p) === me.rotation && distance(me, p) === 1) p.score -= 3;
    for (const pickup of pickups) {
      if (pickup.type === 'heart' && enemy.health < (enemy.maxHealth ?? 3)) {
        p.score += Math.max(0, 4 - distance(p, pickup)) * (enemy.health === 1 ? 2 : 1);
      } else if (pickup.type === 'lightning' && (enemy.lightningTicksRemaining ?? 0) < 5) {
        p.score += Math.max(0, 3 - distance(p, pickup));
      }
    }
  }
  const best = Math.max(...options.map(p => p.score));
  const sum = options.reduce((total, p) => total + Math.exp((p.score - best) / 1.5), 0);
  return options.map(p => ({ ...p, probability: Math.exp((p.score - best) / 1.5) / sum }));
}
const predictions = opponents.map(enemy => ({ enemy, options: forecast(enemy) }));

function gunRisk(position) {
  return opponents.reduce((risk, enemy) => {
    if (aimAt(enemy, position) !== enemy.rotation || !clearShot(enemy, position)) return risk;
    const d = distance(enemy, position);
    // Accept a favorable trade, but avoid gambling the last health point.
    const contact = tankHealth === 1 ? 70 : tankHealth > enemy.health ? 10 :
      tankHealth < enemy.health || tankHealth === 2 ? 32 : 16;
    const speed = enemy.bulletSpeed ?? 0.5;
    const flightTicks = Math.max(1, Math.ceil((d - 0.5) / speed));
    return risk + (flightTicks === 1 ? contact : flightTicks === 2 ? 4 : flightTicks === 3 ? 2 : 0.1);
  }, 0);
}

// Search reachable escape cells two decisions ahead. Unlike a stationary
// forecast, each edge checks the entire move against the engine's bullet phase.
const escapeScores = new Map();
function escapePositions(position) {
  return [position, ...moves.map(move => ({ x: position.x + move.x, y: position.y + move.y })).filter(free)];
}
function escapeCost(start) {
  const key = start.x + ',' + start.y;
  if (escapeScores.has(key)) return escapeScores.get(key);
  let best = Infinity;
  for (const next of escapePositions(start)) {
    const firstCost = bulletPathDanger(start, next, 2) * 250;
    for (const last of escapePositions(next)) {
      const cost = firstCost + bulletPathDanger(next, last, 3) * 500 / 3;
      best = Math.min(best, cost);
    }
  }
  escapeScores.set(key, best);
  return best;
}

function attackValue() {
  let reward = -10;
  for (const enemy of opponents) {
    const d = distance(me, enemy);
    if (aimAt(me, enemy) === me.rotation && clearShot(me, enemy) && !shotScreened(enemy)) {
      const sideways = moves.filter(move => {
        if (me.x === enemy.x ? move.x === 0 : move.y === 0) return false;
        const p = { x: enemy.x + move.x, y: enemy.y + move.y };
        return inside(p) && !wallAt(p) && !allTanks.some(tank => tank.id !== enemy.id && tank.x === p.x && tank.y === p.y);
      }).length;
      // Cover can pin an enemy in a lane: a ranged shot is useful there, too.
      const pinned = sideways === 0 ? 9 / d : 0;
      reward = Math.max(reward, (d === 1 ? 18 : d === 2 ? (shotSpeed > 0.5 ? 10 : 4) : -3) + pinned);
    }
  }
  const direction = vector(me.rotation);
  const impact = { x: me.x + direction.x, y: me.y + direction.y };
  // A new shot reaches this cell next tick, so an opponent stepping here now
  // cannot wait until the following decision to dodge it.
  for (const { enemy, options } of predictions) {
    if (!clearShot(me, impact)) continue;
    // Existing fire already denies this cell; advance or change angle instead of spamming it.
    if (bulletDanger(impact, 2) || bulletDanger(impact, 3)) continue;
    const probability = options.filter(p => p.x === impact.x && p.y === impact.y)
      .reduce((total, p) => total + p.probability, 0);
    reward = Math.max(reward, probability * (enemy.health === 1 ? 45 : 30) - 2);
  }
  return reward;
}

for (const choice of candidates) {
  const p = choice.position;
  choice.score = positionValue(p, target, true) - approachTurns(p, target) * (route && route.pickup ? 0 : 3) - gunRisk(p) -
    bulletPathDanger(me, p, 1) * 1000 - bulletDanger(p, 2) * 180 - escapeCost(p) +
    (route ? routeValue(p, route) * (lastMoveBlockedReason === 'wall' ? 6 : 5) : 0);
  const prediction = predictions.find(entry => entry.enemy.id === target.id);
  choice.score += prediction.options.reduce((value, next) => value + next.probability *
    (positionValue(p, next, true) - (distance(p, next) === 0 ? 12 : 0)), 0) * 0.8;
  if (opponents.length > 2) {
    // Engage one opponent without walking into the other tanks' close crossfire.
    for (const enemy of opponents) {
      if (enemy.id !== target.id) choice.score -= Math.max(0, 3 - distance(p, enemy)) *
        (tankHealth === 1 ? 4 : 2) * ((enemy.bulletSpeed ?? 0.5) > 0.5 ? 1.5 : 1);
    }
  }
  // A diagonal chase can send both tanks into the same cell every tick.
  // Prefer preparing the turret when an enemy can contest our destination.
  if (choice.kind === 'move') {
    choice.score -= opponents.filter(enemy => distance(enemy, p) === 1 && distance(enemy, me) > 1).length *
      (lastMoveBlocked && lastMoveBlockedReason === 'tank' ? 18 : 5);
    if (lastMoveBlockedReason === 'out-of-bounds') choice.score += exits(p) * 2;
  }
  if (choice.kind === 'shoot') choice.score += attackValue();
  if (choice.kind === 'shoot' && route && route.breach && distance(me, route.goal) === 0 &&
      aimAt(me, route.breach) === me.rotation) choice.score += 24;
  if (choice.kind === 'move') choice.score += Math.random() * 0.5;
}
candidates.sort((a, b) => b.score - a.score);
// Safe exploration breaks score plateaus, but never abandon a close finishing shot.
const finishing = opponents.some(enemy => enemy.health === 1 && distance(me, enemy) === 1 &&
  aimAt(me, enemy) === me.rotation && clearShot(me, enemy));
const flanks = candidates.filter(choice => choice.kind === 'move' &&
  bulletPathDanger(me, choice.position, 1) === 0 && bulletDanger(choice.position, 2) === 0 &&
  gunRisk(choice.position) < 3);
if (!finishing && flanks.length && Math.random() < 0.12) flanks[Math.floor(Math.random() * flanks.length)].act();
else candidates[0].act();
`,
};
