import { describe, expect, test } from '@jest/globals';
import hadden from '../../../frontend/src/game/builtInTanks/legacy/haddenTank.js';
import { createTankScriptApi } from '../../../frontend/src/game/tank-script/shared/tankScriptApi.js';
import { executeTankScript } from '../../../frontend/src/game/tank-script/javascript/tankScriptExecutor.js';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Heart } from '../../../frontend/src/game/engine/heart.js';
import { Lightning } from '../../../frontend/src/game/engine/lightning.js';

function state(overrides = {}) {
  const snapshot = {
    tankId: 1, tankPosition: { x: 4, y: 4 }, tankRotation: 0,
    tankHealth: 3, tankMaxHealth: 3, tankBulletSpeed: 0.5, tankLightningTicksRemaining: 0,
    allTanks: [{ id: 2, x: 9, y: 4, rotation: 90, health: 3 }],
    allBullets: [], allWalls: [], allPowerups: [], arenaWidth: 12, arenaHeight: 12,
    ...overrides,
  };
  snapshot.allTanks = [{ id: snapshot.tankId, ...snapshot.tankPosition,
    health: snapshot.tankHealth, rotation: snapshot.tankRotation }, ...snapshot.allTanks];
  return snapshot;
}

function action(snapshot) {
  const api = createTankScriptApi();
  executeTankScript(hadden.code, api, snapshot);
  return api.getSubmittedCommand()?.action;
}

describe('NewHaddenTank JavaScript port', () => {
  test.each([
    [1, 1, false], [2, 1, true], [3, 1, true], [3, 2, false],
    [4, 2, true], [4, 3, false], [5, 2, true], [5, 3, false],
  ])('seeks healing at %i maximum HP and %i current HP: %s', (tankMaxHealth, tankHealth, seek) => {
    expect(action(state({ tankMaxHealth, tankHealth,
      allPowerups: [{ type: 'heart', x: 2, y: 4 }],
    }))).toBe(seek ? 'moveLeft' : 'moveRight');
  });

  test('chooses the nearest heart, without the Lightning distance restriction', () => {
    expect(action(state({ tankHealth: 1, allPowerups: [
      { type: 'heart', x: 4, y: 0 }, { type: 'heart', x: 2, y: 4 },
    ] }))).toBe('moveLeft');
    expect(action(state({ tankHealth: 1, allPowerups: [{ type: 'heart', x: 0, y: 11 }] }))).toBe('moveLeft');
  });

  test('healing has priority over Lightning', () => {
    expect(action(state({ tankHealth: 1, allPowerups: [
      { type: 'lightning', x: 2, y: 4 }, { type: 'heart', x: 4, y: 2 },
    ] }))).toBe('moveUp');
  });

  test('moves horizontally toward a pickup, then tries vertically if occupied', () => {
    const allPowerups = [{ type: 'heart', x: 6, y: 7 }];
    expect(action(state({ tankHealth: 1, allPowerups }))).toBe('moveRight');
    expect(action(state({ tankHealth: 1, allPowerups, allTanks: [
      { id: 2, x: 5, y: 4, rotation: 0, health: 3 },
    ] }))).toBe('moveDown');
  });

  test.each([
    [2, 4, 'moveLeft'], [1, 1, 'moveLeft'], [0, 2, 'moveRight'],
  ])('only pursues Lightning within 4.4 cells (%i, %i)', (x, y, expected) => {
    expect(action(state({ allPowerups: [{ type: 'lightning', x, y }] }))).toBe(expected);
  });

  test('keeps the first reachable nearby Lightning rather than adding nearest-pickup tactics', () => {
    expect(action(state({ allPowerups: [
      { type: 'lightning', x: 7, y: 5 }, { type: 'lightning', x: 4, y: 3 },
    ] }))).toBe('moveRight');
  });

  test('keeps the unsupported bomb hooks inactive even beside another tank', () => {
    expect(action(state({
      allTanks: [{ id: 2, x: 5, y: 5, rotation: 0, health: 3 }],
      allPowerups: [{ type: 'lightning', x: 2, y: 4 }],
    }))).toBe('moveLeft');
  });

  test.each([1, 10, 30])('skips Lightning while %i upgraded ticks remain', tankLightningTicksRemaining => {
    expect(action(state({ tankLightningTicksRemaining, tankBulletSpeed: 1,
      allPowerups: [{ type: 'lightning', x: 2, y: 4 }],
    }))).toBe('moveRight');
  });

  test('uses current snapshots after collection, expiration and later spawns', () => {
    expect(action(state({ allPowerups: [{ type: 'lightning', x: 2, y: 4 }] }))).toBe('moveLeft');
    expect(action(state({ allPowerups: [] }))).toBe('moveRight');
    expect(action(state({ tankLightningTicksRemaining: 0,
      allPowerups: [{ type: 'lightning', x: 4, y: 2 }],
    }))).toBe('moveUp');
  });

  test('dodging has priority over healing, Lightning and pursuit', () => {
    expect(action(state({ tankHealth: 1,
      allTanks: [{ id: 2, x: 9, y: 6, rotation: 180, health: 3 }],
      allBullets: [{ id: 1, ownerId: 2, x: 2, y: 4, rotation: 0, speed: 1 }],
      allPowerups: [{ type: 'heart', x: 2, y: 4 }, { type: 'lightning', x: 4, y: 2 }],
    }))).toBe('moveDown');
  });

  test('tries the opposite dodge if the preferred square is occupied', () => {
    expect(action(state({
      allTanks: [{ id: 2, x: 4, y: 5, rotation: 0, health: 3 }],
      allBullets: [{ id: 1, ownerId: 2, x: 2, y: 4, rotation: 0, speed: 0.5 }],
    }))).toBe('moveUp');
  });

  test.each([[7, 90], [1, 270]])('uses TankScript vertical bullet angles at y=%i', (y, rotation) => {
    expect(action(state({ allBullets: [{ id: 1, ownerId: 2, x: 4, y, rotation, speed: 1 }] }))).toBe('moveRight');
  });

  test('ignores its own bullets', () => {
    expect(action(state({ allBullets: [{ id: 1, ownerId: 1, x: 2, y: 4, rotation: 0, speed: 1 }] }))).toBe('moveRight');
  });

  test('avoids an adjacent enemy gun before seeking a heart', () => {
    expect(action(state({ tankHealth: 1,
      allTanks: [{ id: 2, x: 4, y: 3, rotation: 270, health: 3 }],
      allPowerups: [{ type: 'heart', x: 2, y: 4 }],
    }))).toBe('moveDown');
  });

  test.each([8, 12, 20])('uses actual arena edges when escaping at size %i', size => {
    expect(action(state({ arenaWidth: size, arenaHeight: size, tankPosition: { x: size - 1, y: 4 },
      allTanks: [{ id: 2, x: size - 2, y: 4, rotation: 0, health: 3 }],
    }))).toBe('moveUp');
    expect(action(state({ arenaWidth: size, arenaHeight: size, tankPosition: { x: 4, y: size - 1 },
      allTanks: [{ id: 2, x: 4, y: size - 2, rotation: 270, health: 3 }],
    }))).toBe('moveRight');
  });

  test.each([
    [9, 6, 'moveDown'], [6, 6, 'moveRight'], [9, 4, 'moveRight'],
    [6, 4, 'shoot'], [4, 2, 'rotateLeft'], [4, 6, 'rotateRight'], [2, 4, 'rotateRight'],
  ])('retains lineup, approach, aiming and firing toward (%i, %i)', (x, y, expected) => {
    expect(action(state({ allTanks: [{ id: 2, x, y, rotation: 0, health: 3 }] }))).toBe(expected);
  });

  test('does not invent an approach when the original lineup move is unsafe', () => {
    expect(action(state({
      allTanks: [{ id: 2, x: 9, y: 6, rotation: 0, health: 3 }],
      allBullets: [{ id: 1, ownerId: 2, x: 2, y: 5, rotation: 0, speed: 1 }],
    }))).toBe('shoot');
  });

  test('targets the nearest living opponent and reconsiders on the next snapshot', () => {
    expect(action(state({ allTanks: [
      { id: 2, x: 2, y: 4, health: 3, rotation: 0 }, { id: 3, x: 9, y: 4, health: 3, rotation: 0 },
    ] }))).toBe('rotateRight');
    expect(action(state({ allTanks: [
      { id: 2, x: 2, y: 4, health: 0, rotation: 0 }, { id: 3, x: 9, y: 4, health: 3, rotation: 0 },
    ] }))).toBe('moveRight');
  });

  test('handles an empty Debugger scenario and can seek a pickup without opponents', () => {
    expect(action(state({ allTanks: [] }))).toBeUndefined();
    expect(action(state({ allTanks: [], tankHealth: 1,
      allPowerups: [{ type: 'heart', x: 2, y: 4 }],
    }))).toBe('moveLeft');
  });

  test('does not mutate snapshot data', () => {
    const snapshot = state({ tankHealth: 1, allPowerups: [{ type: 'heart', x: 2, y: 4 }] });
    const original = JSON.stringify(snapshot);
    action(snapshot);
    expect(JSON.stringify(snapshot)).toBe(original);
  });

  test('collects and heals, then pursues Lightning through the actual engine snapshots', () => {
    const engine = new BattleEngine(12, 12, false, true);
    const tank = new Tank(1, hadden.name, 4, 4, hadden.code, 3);
    tank.takeDamage(2);
    engine.addTank(tank);
    engine.addTank(new Tank(2, 'Idle', 9, 9, '', 3));
    engine.arena.addHeart(new Heart(3, 4));
    engine.arena.addLightning(new Lightning(2, 4));
    engine.resolveTick({ 1: action(engine.getTankScriptStates()[0]) });
    expect([tank.x, tank.y, tank.health]).toEqual([3, 4, 2]);
    expect(engine.arena.hearts).toHaveLength(0);
    engine.resolveTick({ 1: action(engine.getTankScriptStates()[0]) });
    expect([tank.x, tank.y, tank.bulletSpeed]).toEqual([2, 4, 1]);
    expect(tank.lightningTicksRemaining).toBe(Tank.LIGHTNING_DURATION_TICKS);
    expect(engine.arena.lightnings).toHaveLength(0);
  });
});
