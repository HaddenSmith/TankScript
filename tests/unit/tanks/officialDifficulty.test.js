import { describe, expect, jest, test } from '@jest/globals';
import easy from '../../../frontend/src/game/builtInTanks/easyTank.js';
import medium from '../../../frontend/src/game/builtInTanks/mediumTank.js';
import hard from '../../../frontend/src/game/builtInTanks/hardTank.js';
import expert from '../../../frontend/src/game/builtInTanks/expertTank.js';
import overkill from '../../../frontend/src/game/builtInTanks/overkillTank.js';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Bullet } from '../../../frontend/src/game/engine/bullet.js';
import { Wall } from '../../../frontend/src/game/engine/wall.js';
import { Heart } from '../../../frontend/src/game/engine/heart.js';
import { Lightning } from '../../../frontend/src/game/engine/lightning.js';
import { createTankScriptApi } from '../../../frontend/src/game/tank-script/shared/tankScriptApi.js';
import { executeTankScript } from '../../../frontend/src/game/tank-script/javascript/tankScriptExecutor.js';

const advanced = [hard, expert, overkill];
function arena(x = 3, y = 3, enemyX = 7, enemyY = 7) {
  const engine = new BattleEngine(8, 8);
  const own = new Tank(1, 'Own', x, y, '');
  const enemy = new Tank(2, 'Enemy', enemyX, enemyY, '');
  engine.addTank(own); engine.addTank(enemy);
  return { engine, own, enemy };
}
function choose(tank, engine, snapshot = engine.getTankScriptStates()[0]) {
  const api = createTankScriptApi();
  const random = jest.spyOn(Math, 'random').mockReturnValue(0.5);
  try { executeTankScript(tank.code, api, snapshot); }
  finally { random.mockRestore(); }
  return api.getSubmittedCommand()?.action;
}

describe('deliberate official difficulty differences', () => {
  test('Firefly pauses pursuit to watch its shot and ignores incoming bullets and pickups', () => {
    const { engine, own } = arena(3, 3, 5, 6);
    expect(choose(easy, engine)).toBe('moveRight');
    engine.arena.addBullet(new Bullet(1, 2, 5, 3, 180, 1));
    engine.arena.addHeart(new Heart(3, 4)); own.takeDamage();
    expect(choose(easy, engine)).toBe('moveRight');
    engine.arena.addBullet(new Bullet(2, 1, 6.5, 6, 0));
    expect(choose(easy, engine)).toBe('rotateLeft');
  });

  test('Bloodhound tracks a nearby enemy while Firefly follows its first target', () => {
    const { engine } = arena(3, 3, 0, 0);
    engine.addTank(new Tank(3, 'Nearby', 4, 3, ''));
    expect(choose(easy, engine)).toBe('moveUp');
    expect(choose(medium, engine)).toBe('shoot');
  });

  test.each([0.5, 1])('Bloodhound can dodge an approaching speed-%s bullet while aiming, but prioritizes a ready shot', speed => {
    const { engine, own } = arena(3, 3, 3, 6);
    engine.arena.addBullet(new Bullet(1, 2, 3 + speed * 2, 3, 180, speed));
    const dodge = choose(medium, engine);
    expect(dodge).toBe('moveUp');
    own.rotation = 270;
    expect(choose(medium, engine)).toBe('shoot');
    engine.resolveTick({ 1: dodge }); engine.resolveTick({});
    expect(own.health).toBe(3);
  });

  test('Bloodhound uses adjacent healing and inactive Lightning without planning a distant pickup route', () => {
    const { engine, own } = arena(3, 3, 0, 0);
    own.takeDamage();
    engine.arena.addHeart(new Heart(6, 3));
    expect(choose(medium, engine)).toBe('moveUp');
    engine.arena.removeHeart(engine.arena.hearts[0]);
    engine.arena.addHeart(new Heart(4, 3));
    expect(choose(medium, engine)).toBe('moveRight');
    own.heal();
    expect(choose(medium, engine)).toBe('moveUp');
    engine.arena.removeHeart(engine.arena.hearts[0]);
    engine.arena.addLightning(new Lightning(4, 3));
    expect(choose(medium, engine)).toBe('moveRight');
    own.lightningTicksRemaining = 1;
    expect(choose(medium, engine)).toBe('moveUp');
  });
});

describe('blocked movement and tactical safety', () => {
  test.each([hard, expert])('$name changes a contested approach using the previous completed tick', definition => {
    const { engine, own } = arena(3, 3, 4, 4);
    own.rotation = 270;
    expect(choose(definition, engine)).toBe('moveRight');
    engine.resolveTick({ 1: 'moveRight', 2: 'moveUp' });
    expect(own.lastMoveBlockedReason).toBe('tank');
    expect(choose(definition, engine)).not.toBe('moveRight');
  });

  test('Checkmate prepares a firing lane after a contested move and punishes a subsequent aiming turn', () => {
    const { engine, own, enemy } = arena(3, 3, 4, 4);
    own.rotation = 270; enemy.health = 1;
    engine.resolveTick({ 1: 'moveRight', 2: 'moveUp' });
    expect(own.lastMoveBlockedReason).toBe('tank');
    const preparation = choose(overkill, engine);
    expect(preparation).toBe('rotateLeft');
    engine.resolveTick({ 1: preparation, 2: 'moveUp' });
    expect(own.lastMoveBlocked).toBe(false);
    expect(choose(overkill, engine)).toBe('shoot');
    engine.resolveTick({ 1: 'shoot', 2: 'rotateLeft' });
    engine.resolveTick({ 2: 'moveUp' });
    expect(enemy.health).toBe(0);
    expect(own.health).toBe(3);
  });

  test.each(advanced)('$name routes away from a wall block and an arena boundary block', definition => {
    const { engine, own } = arena(0, 3, 6, 3);
    engine.resolveTick({ 1: 'moveLeft' });
    expect(own.lastMoveBlockedReason).toBe('out-of-bounds');
    expect(choose(definition, engine)).not.toBe('moveLeft');
    engine.arena.addWall(new Wall(1, 3));
    engine.resolveTick({ 1: 'moveRight' });
    expect(own.lastMoveBlockedReason).toBe('wall');
    expect(choose(definition, engine)).not.toBe('moveRight');
  });

  test.each(advanced.flatMap(tank => [0.5, 1].map(speed => [tank.name, speed, tank])))(
    '%s avoids a two-projectile trap with captured speed %s', (_name, speed, definition) => {
      const { engine, own } = arena();
      engine.arena.addBullet(new Bullet(1, 2, 3 + speed * 2, 3, 180, speed));
      engine.arena.addBullet(new Bullet(2, 2, 3, 3 + speed * 2, 90, speed));
      const action = choose(definition, engine);
      expect(['moveLeft', 'moveUp']).toContain(action);
      engine.resolveTick({ 1: action }); engine.resolveTick({});
      expect(own.health).toBe(3);
    },
  );

  test('Checkmate chooses an accessible enemy over wounded prey behind sealed cover', () => {
    const engine = new BattleEngine(10, 10);
    engine.addTank(new Tank(1, 'Own', 3, 3, ''));
    engine.addTank(new Tank(2, 'Sealed', 6, 3, '', 1));
    engine.addTank(new Tank(3, 'Reachable', 3, 5, ''));
    for (const [x, y] of [[5, 3], [6, 2], [7, 3], [6, 4]]) engine.arena.addWall(new Wall(x, y));
    expect(choose(overkill, engine)).toBe('rotateRight');
  });

  test.each(advanced)('$name uses observable state, not opponent names or difficulty metadata', definition => {
    const { engine } = arena(3, 3, 5, 5);
    engine.addTank(new Tank(3, 'Other', 1, 3, ''));
    const state = engine.getTankScriptStates()[0];
    const renamed = { ...state, allTanks: state.allTanks.map(tank => ({ ...tank,
      name: tank.id === 2 ? 'Checkmate (Overkill)' : 'Firefly (Easy)', difficulty: 'overkill', code: 'shoot();' })) };
    expect(choose(definition, engine, renamed)).toBe(choose(definition, engine, state));
  });
});
