import { expect, jest, test } from '@jest/globals';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Bullet } from '../../../frontend/src/game/engine/bullet.js';
import { MAX_BATTLE_TICKS, MAX_TICKS_WITHOUT_DAMAGE } from '../../../shared/battlePreferences.js';

jest.mock('../../../shared/battlePreferences.js', () => ({
  ...jest.requireActual('../../../shared/battlePreferences.js'),
  MAX_BATTLE_TICKS: 6,
  MAX_TICKS_WITHOUT_DAMAGE: 3,
}));

function createBattle() {
  const engine = new BattleEngine(8, 8);
  engine.addTank(new Tank(1, 'Attacker', 0, 0, ''));
  engine.addTank(new Tank(2, 'Target', 4, 3, ''));
  return engine;
}

test('shared battle limits drive the existing engine constants and no-damage stopping point', () => {
  expect(BattleEngine.MAX_TICKS).toBe(MAX_BATTLE_TICKS);
  expect(BattleEngine.MAX_NO_PROGRESS_TICKS).toBe(MAX_TICKS_WITHOUT_DAMAGE);
  const engine = createBattle();
  expect(engine.resolveTick({})).toBeNull();
  expect(engine.resolveTick({})).toBeNull();
  expect(engine.resolveTick({})).toMatchObject({ reason: 'stalemate', tickCount: 3 });
});

test('the shared total tick limit still ends a battle when damage resets the inactivity timer', () => {
  const engine = createBattle();
  for (let tick = 1; tick <= MAX_BATTLE_TICKS; tick++) {
    if (tick === 2 || tick === 4) engine.arena.addBullet(new Bullet(tick, 1, 3.5, 3, 0));
    const result = engine.resolveTick({});
    if (tick < MAX_BATTLE_TICKS) expect(result).toBeNull();
    else expect(result).toMatchObject({ reason: 'timeout', tickCount: 6 });
  }
});
