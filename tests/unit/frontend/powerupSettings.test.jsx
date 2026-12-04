/** @jest-environment jsdom */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { Battle } from '../../../frontend/src/battle/battle.jsx';
import { About } from '../../../frontend/src/about/about.jsx';
import { BattlePowerup } from '../../../frontend/src/battle/components/BattlePowerup.jsx';
import { TankScriptReference } from '../../../frontend/src/tank-editor/components/TankScriptReference.jsx';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Lightning } from '../../../frontend/src/game/engine/lightning.js';
import { createBattleStateSnapshot } from '../../../frontend/src/game/battleState.js';
import { serializeTankSnapshot } from '../../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js';
import { LIGHTNING_DURATION_TICKS, POWERUP_SPAWN_INTERVAL_TICKS } from '../../../shared/battlePreferences.js';

// Different values prove the engine, snapshots and descriptions follow the shared settings.
// Existing regression tests continue to check the unchanged 30/75 defaults.
jest.mock('../../../shared/battlePreferences.js', () => ({
  ...jest.requireActual('../../../shared/battlePreferences.js'),
  LIGHTNING_DURATION_TICKS: 4,
  POWERUP_SPAWN_INTERVAL_TICKS: 6,
}));
jest.mock('../../../frontend/src/game/builtInTanks/builtInTanks.js', () => ({ builtInTanks: [] }));
jest.mock('../../../frontend/src/services/api.js', () => ({
  getAllTanks: jest.fn(async () => ({ ok: true, data: [] })),
  getUserPreferences: jest.fn(async () => ({ ok: true, data: {} })),
  updateUserPreferences: jest.fn(async () => ({ ok: true, data: {} })),
}));

afterEach(() => jest.restoreAllMocks());

function createBattle() {
  const engine = new BattleEngine(12, 12, false, true);
  engine.addTank(new Tank(1, 'Collector', 1, 2, ''));
  engine.addTank(new Tank(2, 'Other', 11, 11, ''));
  return engine;
}

describe('shared power-up timing', () => {
  test('controls duration, refresh, API snapshots and new shots without changing existing bullets', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const engine = createBattle();
    const tank = engine.arena.tanks[0];
    engine.arena.addLightning(new Lightning(2, 2));
    engine.resolveTick({ 1: 'moveRight' });
    expect(Tank.LIGHTNING_DURATION_TICKS).toBe(LIGHTNING_DURATION_TICKS);
    expect(tank.lightningTicksRemaining).toBe(4);
    const state = engine.getTankScriptStates()[0];
    expect(state.tankLightningTicksRemaining).toBe(4);
    expect(state.allTanks[0].lightningTicksRemaining).toBe(4);
    expect(JSON.parse(serializeTankSnapshot(state)).tankLightningTicksRemaining).toBe(4);
    expect(createBattleStateSnapshot(engine, 3).arena.tanks[0].lightningTicksRemaining).toBe(4);

    engine.resolveTick({ 1: 'shoot' });
    const firstShot = engine.arena.getBulletById(1);
    expect(firstShot.speed).toBe(1);
    expect(tank.lightningTicksRemaining).toBe(3);
    engine.arena.addLightning(new Lightning(2, 3));
    engine.resolveTick({ 1: 'moveDown' });
    expect(tank.lightningTicksRemaining).toBe(4);
    for (let elapsed = 1; elapsed <= 4; elapsed++) {
      engine.resolveTick({ 1: 'shoot' });
      expect(engine.arena.bullets.at(-1).speed).toBe(1);
      expect(tank.lightningTicksRemaining).toBe(4 - elapsed);
    }
    engine.resolveTick({ 1: 'shoot' });
    expect(engine.arena.bullets.at(-1).speed).toBe(0.5);
    expect(firstShot.speed).toBe(1);
    expect(engine.getTankScriptStates()[0].tankLightningTicksRemaining).toBe(0);
    expect(state.tankLightningTicksRemaining).toBe(4);
  });

  test('starts spawning at count zero and follows the configured interval for missing types', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const engine = createBattle();
    engine.resolveTick({});
    expect(engine.arena.hearts).toHaveLength(1);
    engine.arena.removeHeart(engine.arena.hearts[0]);
    const lightning = engine.arena.lightnings[0];
    while (engine.getTickCount() < POWERUP_SPAWN_INTERVAL_TICKS) {
      engine.resolveTick({});
      expect(engine.arena.hearts).toEqual([]);
    }
    expect(engine.getTickCount()).toBe(6);
    engine.resolveTick({});
    expect(engine.getTickCount()).toBe(7);
    expect(engine.arena.hearts).toHaveLength(1);
    expect(engine.arena.lightnings).toEqual([lightning]);
  });

  test('Battle Setup explains the current timings without adding new preference controls', async () => {
    render(<Battle username="Pilot" />);
    await act(async () => {});
    expect(screen.getByText(/Pickups replenish every/)).toHaveTextContent('every 6 ticks');
    expect(screen.getByText(/Pickups replenish every/)).toHaveTextContent('bullet speed for 4 ticks');
    expect(screen.getByLabelText('Enable Power-Ups')).not.toBeChecked();
    expect(screen.getByLabelText('Enable Walls')).not.toBeChecked();
  });

  test.each(['javascript', 'typescript', 'python'])('%s API Reference and pickup tooltips describe the configured duration and interval', language => {
    render(<>
      <TankScriptReference language={language} />
      <BattlePowerup type="lightning" x={2} y={3} />
    </>);
    const state = screen.getByRole('region', { name: 'Read-only state' });
    expect(state).toHaveTextContent('N+1 through N+4');
    expect(state).toHaveTextContent('Recollection resets the duration; pausing uses no ticks');
    expect(state).toHaveTextContent('Existing bullets keep their firing speed');
    expect(state).toHaveTextContent('replenished every 6 game ticks');
    expect(screen.getByRole('img', { name: 'Lightning, x 2, y 3' }))
      .toHaveAttribute('title', expect.stringContaining('next 4 game ticks'));
  });

  test('About describes the same configured power-up timings', () => {
    render(<About />);
    const explanation = screen.getByText(/Optional pickups replenish/);
    expect(explanation).toHaveTextContent('every 6 game ticks');
    expect(explanation).toHaveTextContent('for 4 game ticks');
  });
});
