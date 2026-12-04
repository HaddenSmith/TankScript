import { geometryCode } from './tacticalCode.js';

export default {
  id: 'expert',
  name: 'Prism (Expert)',
  color: '#7952a3',
  difficulty: 'expert',
  description: 'A survival tactician that weighs cover, escape routes, enemy guns, and healing.',
  code: geometryCode + `
// Prefer an accessible elimination over repeatedly spreading damage across enemies.
const target = opponents.reduce((best, enemy) => targetCost(me, enemy) + enemy.health * 0.65 <
  targetCost(me, best) + best.health * 0.65 ? enemy : best);
let route = null;
if (walls.length || pickups.length) {
  const paths = routeDistances(me);
  const heart = nearestPickup('heart', paths);
  const lightning = nearestPickup('lightning', paths);
  const finishingShot = target.health === 1 && distance(me, target) <= 1 &&
    aimAt(me, target) === me.rotation && clearShot(me, target);
  let pickup = null;
  if (!finishingShot && tankHealth < maximumHealth && heart && heart.steps <= (tankHealth <= 1 ? 9 : 5)) pickup = heart;
  else if (!finishingShot && lightning && lightning.steps <= 5 && lightningRemaining <= lightning.steps + 8) pickup = lightning;
  route = pickup ? { goal: pickup, pickup, breach: null, distances: routeDistances(pickup) } : combatRoute(target, false, paths);
}
const choices = [
  { position: me, act: shoot, kind: 'shoot' },
  { position: { ...me, rotation: (me.rotation + 90) % 360 }, act: rotateLeft, kind: 'turn' },
  { position: { ...me, rotation: (me.rotation + 270) % 360 }, act: rotateRight, kind: 'turn' },
  ...moves.map(move => ({ position: { x: me.x + move.x, y: me.y + move.y, rotation: me.rotation },
    act: move.act, kind: 'move' })).filter(choice => free(choice.position)),
];
for (const choice of choices) {
  const p = choice.position;
  // An arrival at our old cell is unavoidable for every action. Charge it
  // equally so moving out of a stream is not penalized more than staying.
  choice.score = positionValue(p, target, false) - approachTurns(p, target) * (route && route.pickup ? 0 : 1.5) -
    bulletPathDanger(me, p, 1) * 1000 -
    bulletDanger(p, 2) * 30 - bulletDanger(p, 3) * 8 -
    muzzleDanger(p) * (tankHealth < maximumHealth ? 10 : 4) + (route ? routeValue(p, route) * 3 : 0);
  if (choice.kind === 'shoot') {
    const victim = opponents.find(enemy => aimAt(me, enemy) === me.rotation && clearShot(me, enemy));
    choice.score += victim && !shotScreened(victim) ? 10 / distance(me, victim) - 2 : -8;
    if (!victim && canSuppress(target)) choice.score += 10;
    if (route && route.breach && distance(me, route.goal) === 0 && aimAt(me, route.breach) === me.rotation) choice.score += 12;
  }
  if (choice.kind === 'move') {
    choice.score += Math.random() * 0.7;
    if (lastMoveBlocked && lastMoveBlockedReason === 'tank' && opponents.some(enemy => distance(enemy, p) === 1)) choice.score -= 14;
    if (lastMoveBlockedReason === 'out-of-bounds') choice.score += exits(p);
  }
}
choices.sort((a, b) => b.score - a.score);
// Small, safe variation prevents permanent repeated positioning patterns.
const alternatives = choices.filter(choice => choice.kind === 'move' &&
  bulletDanger(choice.position, 1) === 0 && bulletDanger(choice.position, 2) === 0 &&
  bulletPathDanger(me, choice.position, 1) === 0 && muzzleDanger(choice.position) < 0.3);
const finishing = opponents.some(enemy => enemy.health === 1 && distance(me, enemy) === 1 &&
  aimAt(me, enemy) === me.rotation && clearShot(me, enemy));
if (!finishing && alternatives.length && Math.random() < (lastMoveBlocked ? 0.1 : 0.035)) {
  alternatives[Math.floor(Math.random() * alternatives.length)].act();
} else choices[0].act();
`,
};
