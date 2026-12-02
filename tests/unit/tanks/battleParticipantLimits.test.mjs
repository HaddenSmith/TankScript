import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { withTestParticipantLimit } from '../../helpers/participantLimitPolicy.js';
import { MAX_ARENA_SIZE, maxBattleParticipants } from '../../../shared/battlePreferences.js';
import { TANK_SCRIPT_LIMITS } from '../../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js';

const sharedURL = new URL('../../../shared/battlePreferences.js', import.meta.url);
const dataURL = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const policyURL = dataURL(withTestParticipantLimit(readFileSync(sharedURL, 'utf8')));
const policy = await import(policyURL);

// Load real consumers against the changed shared module, without editing repository files.
async function withPolicy(path, shared = policyURL) {
  const url = new URL(path, import.meta.url);
  const source = readFileSync(url, 'utf8').replace(/from '([^']+)'/g, (_, dependency) => {
    const resolved = new URL(dependency, url);
    return 'from ' + JSON.stringify(resolved.href === sharedURL.href ? shared : resolved.href);
  });
  return import(dataURL(source));
}
const protocol = await withPolicy('../../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js');
const controller = await withPolicy('../../../frontend/src/game/battleController.js');
const tank = { id: 'same-saved-id', name: 'Duplicate', code: 'shoot();', color: '#317d84' };

test('the proposed fourteen-tank policy fits every supported arena without changing production limits', async () => {
  const proposedURL = dataURL(withTestParticipantLimit(readFileSync(sharedURL, 'utf8'), 'Math.min(14, Math.floor(arenaSize / 2) + 4)'));
  const proposed = await import(proposedURL);
  const limits = await withPolicy('../../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js', proposedURL);
  const placement = await withPolicy('../../../frontend/src/game/battleController.js', proposedURL);
  assert.equal(maxBattleParticipants(20), 12);
  assert.equal(proposed.maxBattleParticipants(8), 8);
  assert.equal(limits.TANK_SCRIPT_LIMITS.participants, 14);
  assert.equal(limits.TANK_SCRIPT_LIMITS.workerBatchMs, 1700);
  for (let size = 8; size <= 20; size++) {
    const count = proposed.maxBattleParticipants(size);
    const preferences = { battle: { ...proposed.DEFAULT_BATTLE_PREFERENCES, arenaSize: size,
      battleSpeed: 0.01, lastSelectedTanks: Array(count).fill('builtin:easy') } };
    assert.equal(proposed.validateUserPreferences(preferences), null);
    const engine = placement.createBattleFromSelectedTanks(Array(count).fill(tank), size, 3, true, true);
    assert.equal(new Set(engine.arena.tanks.map(tank => `${tank.x},${tank.y}`)).size, count);
    assert.ok(engine.arena.tanks.every(tank => !engine.arena.isTankOutOfBounds(tank) && !engine.arena.isPositionOccupiedByWall(tank.x, tank.y)));
    engine.resolveTick({});
    assert.equal(engine.arena.hearts.length, 1);
    assert.equal(engine.arena.lightnings.length, 1);
    assert.ok([...engine.arena.hearts, ...engine.arena.lightnings].every(pickup => !engine.arena.isPositionOccupiedByTank(pickup.x, pickup.y)));
  }
});

test('the normal runner ceiling and batch deadline derive from the current policy', () => {
  const maximum = maxBattleParticipants(MAX_ARENA_SIZE);
  assert.equal(TANK_SCRIPT_LIMITS.participants, maximum);
  assert.equal(TANK_SCRIPT_LIMITS.workerBatchMs, maximum * TANK_SCRIPT_LIMITS.executionMs + 300);
});

test('changing only the shared formula updates preference validation and runner admission above twelve', () => {
  assert.equal(policy.maxBattleParticipants(20), 16);
  assert.equal(protocol.TANK_SCRIPT_LIMITS.participants, 16);
  assert.equal(protocol.TANK_SCRIPT_LIMITS.executionMs, 100);
  assert.equal(protocol.TANK_SCRIPT_LIMITS.workerBatchMs, 1900);
  const preferences = { battle: { ...policy.DEFAULT_BATTLE_PREFERENCES, arenaSize: 20, lastSelectedTanks: Array(16).fill('builtin:easy') } };
  assert.equal(policy.validateUserPreferences(preferences), null);
  preferences.battle.lastSelectedTanks.push('builtin:easy');
  assert.equal(typeof policy.validateUserPreferences(preferences), 'string');
  const participants = Array.from({ length: 16 }, (_, tankId) => ({ tankId }));
  assert.equal(protocol.validateBattleParticipants(participants).size, 16);
  assert.throws(() => protocol.validateBattleParticipants([...participants, { tankId: 16 }]), { code: 'INVALID_BATCH' });
  assert.throws(() => protocol.validateBattleParticipants([...participants.slice(1), { tankId: 1 }]), { code: 'INVALID_BATCH' });
});

for (let size = 8; size <= 20; size++) {
  test(`changed policy: maximum roster fits ${size}x${size} with walls and pickups`, () => {
    const count = policy.maxBattleParticipants(size);
    const engine = controller.createBattleFromSelectedTanks(Array(count).fill(tank), size, 3, true, true);
    const positions = engine.arena.tanks.map(tank => `${tank.x},${tank.y}`);
    assert.equal(new Set(positions).size, count);
    assert.equal(new Set(engine.arena.tanks.map(tank => tank.id)).size, count);
    assert.ok(engine.arena.tanks.every(tank => !engine.arena.isTankOutOfBounds(tank) && !engine.arena.isPositionOccupiedByWall(tank.x, tank.y)));
    assert.ok(engine.arena.tanks.every(runtimeTank => runtimeTank.sourceTankId === tank.id));
    engine.resolveTick({});
    assert.equal(engine.arena.hearts.length, 1);
    assert.equal(engine.arena.lightnings.length, 1);
    for (const pickup of [...engine.arena.hearts, ...engine.arena.lightnings]) {
      assert.equal(engine.arena.isPositionOccupiedByTank(pickup.x, pickup.y), false);
      assert.equal(engine.arena.isPositionOccupiedByWall(pickup.x, pickup.y), false);
    }
    assert.equal(engine.getTankScriptStates().length, count);
    assert.throws(() => controller.createBattleFromSelectedTanks(Array(count + 1).fill(tank), size), /supports at most/);
  });
}

test('an oversized custom policy cannot create overlapping spawn positions', async () => {
  const oversized = dataURL(withTestParticipantLimit(readFileSync(sharedURL, 'utf8'), '1000'));
  const { createBattleFromSelectedTanks } = await withPolicy('../../../frontend/src/game/battleController.js', oversized);
  assert.throws(() => createBattleFromSelectedTanks(Array(37).fill(tank), 8), /distinct starting positions/);
});
