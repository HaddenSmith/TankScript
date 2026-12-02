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

export function createBattleTickActions(tanks, results) {
  return tanks.filter(tank => tank.isAlive()).map(tank => {
    const result = results.find(result => result.tankId === tank.id);
    const entry = {
      tankId: tank.id,
      tankName: tank.name,
      action: result?.command?.action ?? null,
    };
    if (result?.error) {
      entry.error = { code: result.error.code, message: result.error.message };
    }
    return entry;
  });
}
