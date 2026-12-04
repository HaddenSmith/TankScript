import { describe, expect, test } from '@jest/globals';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Wall } from '../../../frontend/src/game/engine/wall.js';
import { createBattleFromSelectedTanks } from '../../../frontend/src/game/battleController.js';

function battle(positions) {
  const engine = new BattleEngine(8, 8);
  const tanks = positions.map(([x, y], index) => new Tank(index + 1, 'Tank ' + (index + 1), x, y, ''));
  for (const tank of tanks) engine.addTank(tank);
  return { engine, tanks };
}

function expectStatus(tank, reason = null) {
  expect(tank).toMatchObject({ lastMoveBlocked: reason !== null, lastMoveBlockedReason: reason });
}

describe('previous completed tick movement status', () => {
  test('starts clear and clearing also removes an earlier reason', () => {
    const tank = new Tank(1, 'Fresh', 1, 1, '');
    expectStatus(tank);
    tank.lastMovedBlocked(true, 'wall');
    tank.lastMovedBlocked(false, 'wall');
    expectStatus(tank);
  });

  test.each([
    [0, 2, 'moveLeft'], [7, 2, 'moveRight'], [2, 0, 'moveUp'], [2, 7, 'moveDown'],
  ])('reports boundary damage and blocking at (%i, %i) for %s', (x, y, command) => {
    const { engine, tanks: [tank, other] } = battle([[x, y], [6, 6]]);
    engine.resolveTick({ 1: command });
    expectStatus(tank, 'out-of-bounds');
    expect([tank.x, tank.y, tank.health]).toEqual([x, y, 2]);
    expectStatus(other);
  });

  test('records a boundary impact even when it destroys the tank', () => {
    const { engine, tanks: [tank] } = battle([[0, 2], [6, 6]]);
    tank.takeDamage(2);
    engine.resolveTick({ 1: 'moveLeft' });
    expect(tank.isAlive()).toBe(false);
    expectStatus(tank, 'out-of-bounds');
  });

  test.each([undefined, 'shoot', 'rotateLeft', 'rotateRight'])('a stationary occupant blocks movement while submitting %s', command => {
    const { engine, tanks: [tank, other] } = battle([[1, 2], [2, 2]]);
    engine.resolveTick({ 1: 'moveRight', 2: command });
    expectStatus(tank, 'tank');
    expectStatus(other);
    expect([tank.x, other.x]).toEqual([1, 2]);
    expect(tank.health).toBe(3);
  });

  test('walls block without tank damage; destroyed walls allow movement', () => {
    const { engine, tanks: [tank] } = battle([[1, 2], [6, 6]]);
    const wall = new Wall(2, 2);
    engine.arena.addWall(wall);
    engine.resolveTick({ 1: 'moveRight' });
    expectStatus(tank, 'wall');
    expect([tank.x, tank.health, wall.health]).toEqual([1, 3, 10]);
    wall.takeDamage(10);
    engine.resolveTick({ 1: 'moveRight' });
    expectStatus(tank);
    expect([tank.x, tank.health]).toEqual([2, 3]);
  });

  test.each([undefined, 'shoot', 'rotateLeft', 'rotateRight', 'moveRight'])('clears a previous block after %s', command => {
    const { engine, tanks: [tank] } = battle([[0, 2], [6, 6]]);
    engine.resolveTick({ 1: 'moveLeft' });
    expectStatus(tank, 'out-of-bounds');
    engine.resolveTick({ 1: command });
    expectStatus(tank);
    expect(tank.health).toBe(2);
  });

  test.each([false, true])('shared destinations and swaps report tank blocks independent of array order: %s', reverse => {
    for (const positions of [[[1, 2], [3, 2]], [[1, 2], [2, 2]]]) {
      const { engine, tanks } = battle(positions);
      if (reverse) engine.arena.tanks.reverse();
      engine.resolveTick({ 1: 'moveRight', 2: 'moveLeft' });
      for (const tank of tanks) expectStatus(tank, 'tank');
      expect(tanks.map(tank => [tank.x, tank.y])).toEqual(positions);
    }
  });

  test.each([false, true])('a contested wall keeps its wall reason: reversed %s', reverse => {
    const { engine, tanks } = battle([[1, 2], [3, 2]]);
    engine.arena.addWall(new Wall(2, 2));
    if (reverse) engine.arena.tanks.reverse();
    engine.resolveTick({ 1: 'moveRight', 2: 'moveLeft' });
    for (const tank of tanks) expectStatus(tank, 'wall');
  });

  test.each(['wall', 'out-of-bounds', 'stationary'])('blocked chains retain the root reason: %s', cause => {
    const positions = cause === 'out-of-bounds' ? [[5, 2], [6, 2], [7, 2]] : [[1, 2], [2, 2], [3, 2]];
    const { engine, tanks } = battle(positions);
    if (cause === 'wall') engine.arena.addWall(new Wall(4, 2));
    engine.resolveTick({ 1: 'moveRight', 2: 'moveRight', 3: cause === 'stationary' ? undefined : 'moveRight' });
    expectStatus(tanks[0], 'tank'); expectStatus(tanks[1], 'tank');
    expectStatus(tanks[2], cause === 'stationary' ? null : cause);
    expect(tanks.map(tank => [tank.x, tank.y])).toEqual(positions);
    expect(tanks[2].health).toBe(cause === 'out-of-bounds' ? 2 : 3);
  });

  test('a moving chain can enter vacated positions without false blocks', () => {
    const { engine, tanks } = battle([[1, 2], [2, 2], [3, 2]]);
    for (const tank of tanks) tank.lastMovedBlocked(true, 'tank');
    engine.resolveTick({ 1: 'moveRight', 2: 'moveRight', 3: 'moveRight' });
    for (const tank of tanks) expectStatus(tank);
    expect(tanks.map(tank => tank.x)).toEqual([2, 3, 4]);
  });

  test('a permitted simultaneous movement cycle is not reported as blocked', () => {
    const { engine, tanks } = battle([[1, 1], [2, 1], [2, 2], [1, 2]]);
    engine.resolveTick({ 1: 'moveRight', 2: 'moveDown', 3: 'moveLeft', 4: 'moveUp' });
    for (const tank of tanks) expectStatus(tank);
    expect(tanks.map(tank => [tank.x, tank.y])).toEqual([[2, 1], [2, 2], [1, 2], [1, 1]]);
  });

  test('scripts see the previous completed result before the next tick resets it', () => {
    const { engine, tanks: [tank] } = battle([[0, 2], [6, 6]]);
    tank.code = "if (lastMoveBlocked && lastMoveBlockedReason === 'out-of-bounds') moveRight(); else moveLeft();";
    const initial = engine.getTankScriptStates()[0];
    engine.tick();
    const blocked = engine.getTankScriptStates()[0];
    expect(blocked).toMatchObject({ lastMoveBlocked: true, lastMoveBlockedReason: 'out-of-bounds' });
    expect(initial).toMatchObject({ lastMoveBlocked: false, lastMoveBlockedReason: null });
    engine.tick();
    expect(tank.x).toBe(1); expectStatus(tank);
    expect(blocked).toMatchObject({ lastMoveBlocked: true, lastMoveBlockedReason: 'out-of-bounds' });
  });

  test('new battles and duplicate source selections receive independent cleared state', () => {
    const source = { id: 'same', name: 'Duplicate', code: 'moveRight();', color: '#317d84' };
    const first = createBattleFromSelectedTanks([source, source], 8);
    const tank = first.arena.tanks[0];
    first.arena.addWall(new Wall(tank.x + 1, tank.y));
    first.resolveTick({ 1: 'moveRight' });
    expectStatus(first.arena.tanks[0], 'wall'); expectStatus(first.arena.tanks[1]);
    const snapshots = first.getTankScriptStates();
    expect(snapshots[0].lastMoveBlocked).toBe(true);
    expect(snapshots[1]).toMatchObject({ lastMoveBlocked: false, lastMoveBlockedReason: null });
    const reset = createBattleFromSelectedTanks([source, source], 8);
    expect(reset.getTickCount()).toBe(0);
    for (const tank of reset.arena.tanks) expectStatus(tank);
    expect(source).not.toHaveProperty('lastMoveBlocked');
  });
});
