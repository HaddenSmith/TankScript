export default {
  id: 'medium',
  name: 'Bloodhound (Medium)',
  color: '#31834a',
  difficulty: 'medium',
  description: 'A straightforward hunter with direct aiming, immediate dodges, and adjacent pickups.',
  code: `
const opponents = allTanks.filter(tank => tank.id !== tankId && tank.health > 0);
const distance = point => Math.abs(point.x - tankPosition.x) + Math.abs(point.y - tankPosition.y);
const target = opponents.reduce((best, tank) => !best || distance(tank) < distance(best) ? tank : best, null);
if (!target) return;
const walls = typeof allWalls === 'undefined' ? [] : allWalls.filter(wall => wall.health > 0);
const moves = [
  { x: 0, y: -1, act: moveUp }, { x: 1, y: 0, act: moveRight },
  { x: 0, y: 1, act: moveDown }, { x: -1, y: 0, act: moveLeft },
];
const legal = moves.filter(move => {
  const x = tankPosition.x + move.x, y = tankPosition.y + move.y;
  return x >= 0 && x < arenaWidth && y >= 0 && y < arenaHeight &&
    !walls.some(wall => wall.x === x && wall.y === y) &&
    !allTanks.some(tank => tank.id !== tankId && tank.x === x && tank.y === y);
});
function wallBetween(from, to) {
  return walls.some(wall => wall.x + 0.5 >= Math.min(from.x, to.x) && wall.x - 0.5 <= Math.max(from.x, to.x) &&
    wall.y + 0.5 >= Math.min(from.y, to.y) && wall.y - 0.5 <= Math.max(from.y, to.y));
}
function unsafe(move) {
  const x = tankPosition.x + move.x, y = tankPosition.y + move.y;
  // Only the imminent bullet step is considered, not future shots or escape routes.
  return allBullets.some(bullet => {
    const speed = bullet.speed ?? 0.5;
    const end = { x: bullet.x + (bullet.rotation === 0 ? speed : bullet.rotation === 180 ? -speed : 0),
      y: bullet.y + (bullet.rotation === 270 ? speed : bullet.rotation === 90 ? -speed : 0) };
    if (wallBetween(bullet, end)) return false;
    const start = speed > 0.5 ? bullet : end;
    return Math.max(Math.min(start.x, end.x), Math.min(tankPosition.x, x)) <= Math.min(Math.max(start.x, end.x), Math.max(tankPosition.x, x)) &&
      Math.max(Math.min(start.y, end.y), Math.min(tankPosition.y, y)) <= Math.min(Math.max(start.y, end.y), Math.max(tankPosition.y, y));
  });
}
function aimAt(point) {
  return point.y === tankPosition.y ? (point.x > tankPosition.x ? 0 : 180) : (point.y < tankPosition.y ? 90 : 270);
}
function fireAt(point) {
  const turn = (aimAt(point) - tankRotation + 360) % 360;
  if (turn === 0) shoot();
  else if (turn === 270) rotateRight();
  else rotateLeft();
}
const safe = legal.filter(move => !unsafe(move));
const linedUp = target.x === tankPosition.x || target.y === tankPosition.y;
const readyToFire = linedUp && aimAt(target) === tankRotation && distance(target) <= 4 && !wallBetween(tankPosition, target);
const incoming = allBullets.find(bullet => {
  const speed = bullet.speed ?? 0.5;
  const end = { x: bullet.x + (bullet.rotation === 0 ? speed * 2 : bullet.rotation === 180 ? -speed * 2 : 0),
    y: bullet.y + (bullet.rotation === 270 ? speed * 2 : bullet.rotation === 90 ? -speed * 2 : 0) };
  return !wallBetween(bullet, tankPosition) && tankPosition.x >= Math.min(bullet.x, end.x) && tankPosition.x <= Math.max(bullet.x, end.x) &&
    tankPosition.y >= Math.min(bullet.y, end.y) && tankPosition.y <= Math.max(bullet.y, end.y);
});
// Tunnel vision is deliberate: Bloodhound prefers a ready shot to a defensive detour.
if (!readyToFire && incoming) {
  const dodge = safe.find(move => incoming.rotation === 0 || incoming.rotation === 180 ? move.y !== 0 : move.x !== 0);
  if (dodge) { dodge.act(); return; }
}
const pickups = typeof allPowerups === 'undefined' ? [] : allPowerups;
const pickup = pickups.find(p => distance(p) === 1 && (p.type === 'heart'
  ? tankHealth < tankMaxHealth : tankLightningTicksRemaining === 0));
if (pickup) {
  const step = safe.find(move => tankPosition.x + move.x === pickup.x && tankPosition.y + move.y === pickup.y);
  if (step) { step.act(); return; }
}
const dx = target.x - tankPosition.x, dy = target.y - tankPosition.y;
const choices = legal;
const preferred = choices.find(move => Math.abs(dx - move.x) + Math.abs(dy - move.y) < Math.abs(dx) + Math.abs(dy));
if (lastMoveBlocked && lastMoveBlockedReason === 'tank' && choices.length > 1) {
  // Change approach after a contested square instead of retrying it indefinitely.
  const alternatives = choices.filter(move => move !== preferred);
  alternatives[Math.floor(Math.random() * alternatives.length)].act();
} else if ((dx === 0 || dy === 0) && !wallBetween(tankPosition, target) && distance(target) <= 4) {
  fireAt(target);
} else if (preferred) preferred.act();
else if (choices.length) choices[Math.floor(Math.random() * choices.length)].act();
else {
  const wall = walls.find(wall => distance(wall) === 1);
  if (wall) fireAt(wall);
  else rotateLeft();
}
`,
};
