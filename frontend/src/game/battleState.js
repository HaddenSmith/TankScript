export function createBattleStateSnapshot(engine, startingHealth) {
  return {
    startingHealth,
    arena: {
      width: engine.arena.width,
      height: engine.arena.height,
      hearts: engine.arena.hearts.map((heart) => ({ x: heart.x, y: heart.y })),
      lightnings: engine.arena.lightnings.map((lightning) => ({ x: lightning.x, y: lightning.y })),
      walls: engine.arena.walls
        .filter((wall) => !wall.isDestroyed())
        .map((wall) => ({
          x: wall.x,
          y: wall.y,
          health: wall.health,
          maxHealth: wall.maxHealth,
        })),
      tanks: engine.arena.tanks.map((tank) => ({
        id: tank.id,
        sourceTankId: tank.sourceTankId,
        name: tank.name,
        x: tank.x,
        y: tank.y,
        rotation: tank.rotation,
        health: tank.health,
        maxHealth: tank.maxHealth,
        hasLightningPowerup: tank.hasLightningPowerup,
        lightningTicksRemaining: tank.lightningTicksRemaining,
        bulletSpeed: tank.bulletSpeed,
        killCount: tank.killCount,
        damageDealt: tank.damageDealt,
        color: tank.color,
      })),
      bullets: engine.arena.bullets.map((bullet) => ({
        id: bullet.id,
        ownerId: bullet.ownerId,
        x: bullet.x,
        y: bullet.y,
        rotation: bullet.rotation,
      })),
    },
  };
}

export function createBattleEventsFromSnapshots(previousSnapshot, currentSnapshot, result) {
  if (!previousSnapshot) return [];

  const previousTanks = previousSnapshot.arena.tanks;
  const currentTanks = currentSnapshot.arena.tanks;
  const events = [];

  currentTanks.forEach((tank) => {
    const previousTank = previousTanks.find((item) => item.id === tank.id);
    if (!previousTank) return;

    const name = tank.name ?? `Tank ${tank.id}`;
    if (previousTank.x !== tank.x || previousTank.y !== tank.y) {
      events.push(`${name} moved to [${tank.x}, ${tank.y}].`);
    }
    if (previousTank.rotation !== tank.rotation) {
      events.push(`${name} rotated to ${tank.rotation} degrees.`);
    }
    if (tank.health < previousTank.health) {
      events.push(`${name} took damage (${previousTank.health} -> ${tank.health} health).`);
    }
    if (tank.health > previousTank.health) {
      events.push(`${name} healed (${previousTank.health} -> ${tank.health} health).`);
    }
    if (tank.hasLightningPowerup && !previousTank.hasLightningPowerup) {
      events.push(`${name} collected lightning. Future bullets travel twice as fast for the next ${tank.lightningTicksRemaining} ticks.`);
    }
    if (previousTank.health > 0 && tank.health <= 0) {
      events.push(`${name} was destroyed.`);
    }
  });

  const previousBulletIds = new Set(
    previousSnapshot.arena.bullets.map((bullet) => bullet.id),
  );
  const tankNames = new Map(currentTanks.map((tank) => [tank.id, tank.name]));
  currentSnapshot.arena.bullets.forEach((bullet) => {
    if (!previousBulletIds.has(bullet.id)) {
      events.push(`${tankNames.get(bullet.ownerId) ?? `Tank ${bullet.ownerId}`} fired a bullet.`);
    }
  });

  if (result) {
    events.push('Battle ended.');
    if (result.status === 'win' && result.winner) {
      events.push(`Tank #${result.winner.id} (${result.winner.name}) wins the battle.`);
    } else if (result.status === 'tie') {
      events.push("The battle ended in a tie.");
    } else {
      events.push('The battle ended without a winner.');
    }
  }

  return events;
}
