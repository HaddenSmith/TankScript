const haddenTank = {
  id: 'hadden-hard',
  name: "Hadden's Tank (Hard)",
  color: '#c94a4a',
  code: `
const opponents = allTanks.filter((tank) => tank.id !== tankId && tank.health > 0);

function findTarget() {
  let closest = null;
  let closestDistance = Infinity;
  for (const tank of opponents) {
    const distance = Math.hypot(tank.x - tankPosition.x, tank.y - tankPosition.y);
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = tank;
    }
  }
  return closest;
}

const target = findTarget();

function isFacingMe(bullet, position = tankPosition) {
  if (bullet.rotation === 0) return bullet.y === position.y && bullet.x <= position.x;
  if (bullet.rotation === 90) return bullet.x === position.x && bullet.y >= position.y;
  if (bullet.rotation === 180) return bullet.y === position.y && bullet.x >= position.x;
  if (bullet.rotation === 270) return bullet.x === position.x && bullet.y <= position.y;
  return false;
}

function moveAction(direction) {
  let action = direction;
  let nextX = tankPosition.x;
  let nextY = tankPosition.y;

  if (direction === 'moveLeft') nextX -= 1;
  if (direction === 'moveRight') nextX += 1;
  if (direction === 'moveUp') nextY -= 1;
  if (direction === 'moveDown') nextY += 1;

  if (nextX < 0 || nextX >= arenaWidth || nextY < 0 || nextY >= arenaHeight) {
    if (direction === 'moveLeft') action = 'moveRight';
    else if (direction === 'moveRight') action = 'moveLeft';
    else if (direction === 'moveUp') action = 'moveDown';
    else action = 'moveUp';

    nextX = tankPosition.x;
    nextY = tankPosition.y;
    if (action === 'moveLeft') nextX -= 1;
    if (action === 'moveRight') nextX += 1;
    if (action === 'moveUp') nextY -= 1;
    if (action === 'moveDown') nextY += 1;
  }

  // Original bomb-square check. Leave disabled until a bomb API exists:
  // for (const bomb of allBombs) {
  //   if (bomb.x === tankPosition.x && bomb.y === tankPosition.y) return null;
  // }

  const occupied = allTanks.some((tank) =>
    tank.id !== tankId && tank.health > 0 && tank.x === nextX && tank.y === nextY
  );
  const threatened = allBullets.some((bullet) => {
    return bullet.ownerId !== tankId &&
      Math.hypot(bullet.x - nextX, bullet.y - nextY) <= 3 &&
      isFacingMe(bullet, { x: nextX, y: nextY });
  });

  if (occupied || threatened || (nextX === tankPosition.x && nextY === tankPosition.y)) return null;
  return action;
}

function submitMove(direction) {
  const action = moveAction(direction);
  if (action === 'moveLeft') moveLeft();
  else if (action === 'moveRight') moveRight();
  else if (action === 'moveUp') moveUp();
  else if (action === 'moveDown') moveDown();
  return action !== null;
}

function turnToward(desiredRotation) {
  const turn = (desiredRotation - tankRotation + 360) % 360;
  if (turn === 0) return false;
  if (turn === 90) rotateLeft();
  else rotateRight();
  return true;
}

function dodge() {
  for (const bullet of allBullets) {
    const isThreatening = bullet.ownerId !== tankId &&
      (bullet.x === tankPosition.x || bullet.y === tankPosition.y) &&
      isFacingMe(bullet) &&
      Math.hypot(bullet.x - tankPosition.x, bullet.y - tankPosition.y) <= 3.5;
    if (!isThreatening) continue;

    const dodgeDirections = bullet.y === tankPosition.y
      ? (target && target.y > tankPosition.y ? ['moveDown', 'moveUp'] : ['moveUp', 'moveDown'])
      : (target && target.x > tankPosition.x ? ['moveRight', 'moveLeft'] : ['moveLeft', 'moveRight']);
    if (submitMove(dodgeDirections[0])) return true;
    if (submitMove(dodgeDirections[1])) return true;
  }
  return false;
}

function noOneTouchesMe() {
  for (const tank of opponents) {
    let escapeDirection = null;
    if (tank.x === tankPosition.x - 1 && tank.y === tankPosition.y && tank.rotation === 0) {
      escapeDirection = tankPosition.x === arenaWidth - 1 ? 'moveUp' : 'moveRight';
    } else if (tank.x === tankPosition.x + 1 && tank.y === tankPosition.y && tank.rotation === 180) {
      escapeDirection = tankPosition.x === 0 ? 'moveLeft' : 'moveUp';
    } else if (tank.y === tankPosition.y - 1 && tank.x === tankPosition.x && tank.rotation === 270) {
      escapeDirection = tankPosition.y === arenaHeight - 1 ? 'moveRight' : 'moveDown';
    } else if (tank.y === tankPosition.y + 1 && tank.x === tankPosition.x && tank.rotation === 90) {
      escapeDirection = tankPosition.y === 0 ? 'moveLeft' : 'moveUp';
    }

    if (escapeDirection && submitMove(escapeDirection)) return true;
  }
  return false;
}

/*
Bomb behavior from NewHaddenTank, preserved for future use.
TankScript does not currently provide allBombs or setBomb; this stays disabled.

function bombs() {
  for (const bomb of allBombs) {
    const distance = Math.hypot(bomb.x - tankPosition.x, bomb.y - tankPosition.y);
    if (distance <= 2.5 && tankPosition.x !== bomb.x && tankPosition.y !== bomb.y) {
      if (bomb.x >= tankPosition.x && submitMove('moveLeft')) return true;
      if (bomb.x <= tankPosition.x && submitMove('moveRight')) return true;
      if (bomb.y >= tankPosition.y && submitMove('moveUp')) return true;
      if (bomb.y <= tankPosition.y && submitMove('moveDown')) return true;
    }
  }
  return false;
}

function placeBombs() {
  if (tankHealth <= 2 || tankMaxHealth < 2) return false;
  for (const tank of opponents) {
    const dx = Math.abs(tank.x - tankPosition.x);
    const dy = Math.abs(tank.y - tankPosition.y);
    if (dx <= 1 && dy <= 1 && (dx !== 0 || dy !== 0)) {
      setBomb();
      return true;
    }
  }
  return false;
}
*/

function moveTowardsPosition(position) {
  // Keep the original horizontal-first choice, with a vertical fallback if blocked.
  if (position.x > tankPosition.x && submitMove('moveRight')) return true;
  if (position.x < tankPosition.x && submitMove('moveLeft')) return true;
  if (position.y > tankPosition.y && submitMove('moveDown')) return true;
  if (position.y < tankPosition.y && submitMove('moveUp')) return true;
  return false;
}

function hearts() {
  // The old 1/3 and 2/4 health thresholds also cover TankScript's 5-HP option.
  const needHeart = tankHealth < tankMaxHealth && tankHealth <= Math.floor(tankMaxHealth / 2);
  if (!needHeart) return false;

  let targetHeart = null;
  let closestDistance = Infinity;
  for (const pickup of allPowerups) {
    if (pickup.type !== 'heart') continue;
    const distance = Math.hypot(pickup.x - tankPosition.x, pickup.y - tankPosition.y);
    if (distance < closestDistance) {
      closestDistance = distance;
      targetHeart = pickup;
    }
  }
  return targetHeart !== null && moveTowardsPosition(targetHeart);
}

function lightning() {
  if (tankLightningTicksRemaining > 0) return false;
  for (const pickup of allPowerups) {
    if (pickup.type !== 'lightning') continue;
    const distance = Math.hypot(pickup.x - tankPosition.x, pickup.y - tankPosition.y);
    if (distance <= 4.4 && moveTowardsPosition(pickup)) return true;
  }
  return false;
}

function lineUpWithTarget() {
  const dx = tankPosition.x - target.x;
  const dy = tankPosition.y - target.y;
  if (Math.abs(dx) > Math.abs(dy) && dy !== 0) {
    return submitMove(target.y > tankPosition.y ? 'moveDown' : 'moveUp');
  }
  if (Math.abs(dx) <= Math.abs(dy) && dx !== 0) {
    return submitMove(target.x > tankPosition.x ? 'moveRight' : 'moveLeft');
  }
  return false;
}

function moveTowardsTarget() {
  const linedUp = tankPosition.x === target.x || tankPosition.y === target.y;
  const distance = Math.hypot(target.x - tankPosition.x, target.y - tankPosition.y);
  if (!linedUp || distance < 3.5) return false;
  return moveTowardsPosition(target);
}

function faceTheTank() {
  if (target.x !== tankPosition.x) {
    return turnToward(target.x > tankPosition.x ? 0 : 180);
  }
  if (target.y !== tankPosition.y) {
    return turnToward(target.y > tankPosition.y ? 270 : 90);
  }
  return false;
}

// Preserve NewHaddenTank's first-action-wins priority; bombs are not in TankScript.
if (dodge()) return;
if (noOneTouchesMe()) return;
// if (bombs()) return;
if (hearts()) return;
// if (placeBombs()) return;
if (lightning()) return;
if (!target) return;
if (lineUpWithTarget()) return;
if (moveTowardsTarget()) return;
if (faceTheTank()) return;
shoot();
`,
};

export default haddenTank;
