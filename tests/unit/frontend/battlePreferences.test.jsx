/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { Battle } from '../../../frontend/src/battle/battle.jsx';
import { getAllTanks, getUserPreferences, updateUserPreferences } from '../../../frontend/src/services/api.js';
import { createTankScriptBattleRunner } from '../../../frontend/src/game/tank-script/shared/tankScriptWorkerRunner.js';
import { BATTLE_SPEED_PRESETS, BATTLE_SPEED_OPTIONS, DEFAULT_BATTLE_PREFERENCES } from '../../../shared/battlePreferences.js';

jest.mock('../../../frontend/src/game/builtInTanks/builtInTanks.js', () => ({ builtInTanks: [
  { id: 'easy', name: 'Firefly (Easy)', difficulty: 'easy', code: 'shoot();', color: '#317d84' },
] }));
jest.mock('../../../frontend/src/services/api.js', () => ({ getAllTanks: jest.fn(), getUserPreferences: jest.fn(), updateUserPreferences: jest.fn() }));
jest.mock('../../../frontend/src/game/tank-script/shared/tankScriptWorkerRunner.js', () => ({ createTankScriptBattleRunner: jest.fn() }));
const runTick = jest.fn();
const dispose = jest.fn();
const community = { id: 'easy', name: 'Custom', ownerUsername: 'Pilot', language: 'typescript', code: 'shoot();', color: '#317d84' };
const preferences = updates => ({ battle: { ...DEFAULT_BATTLE_PREFERENCES, ...updates } });

beforeEach(() => {
  jest.useFakeTimers();
  getAllTanks.mockReset().mockResolvedValue({ ok: true, data: [community] });
  getUserPreferences.mockReset().mockResolvedValue({ ok: true, data: {} });
  updateUserPreferences.mockReset().mockResolvedValue({ ok: true, data: {} });
  runTick.mockReset().mockResolvedValue({ results: [] });
  dispose.mockReset().mockResolvedValue(undefined);
  createTankScriptBattleRunner.mockReset().mockResolvedValue({ runTick, dispose });
  window.requestAnimationFrame = callback => { callback(); return 1; };
  window.matchMedia = () => ({ matches: true });
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
async function ready() { await act(async () => {}); }
async function start() { await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start Battle' }))); }
function addTwo() {
  fireEvent.click(screen.getByRole('button', { name: 'Add one Firefly (Easy)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add one Firefly (Easy)' }));
}

test('steps from slower to faster through exactly the six named presets', async () => {
  render(<Battle username="Pilot" />); await ready();
  const slider = screen.getByRole('slider', { name: 'Battle Speed' });
  expect(slider).toHaveValue('2');
  expect(slider).toHaveAttribute('min', '0');
  expect(slider).toHaveAttribute('max', '5');
  expect(slider).toHaveAttribute('step', '1');
  expect(slider).toHaveAttribute('aria-valuetext', 'Normal · 0.5 seconds per tick');
  BATTLE_SPEED_PRESETS.forEach((preset, index) => {
    fireEvent.change(slider, { target: { value: String(index) } });
    expect(slider).toHaveValue(String(index));
    expect(slider).toHaveAttribute('aria-valuetext', `${preset.label} · ${preset.speedValue === 1 ? '1.0' : preset.speedValue} seconds per tick`);
    expect(screen.getByText(preset.label, { selector: '.battle-speed-value span' })).toBeInTheDocument();
    if (index > 0) expect(preset.speedValue).toBeLessThan(BATTLE_SPEED_PRESETS[index - 1].speedValue);
  });
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test('waits for preferences and available tanks, then restores settings, duplicates and source-qualified identities', async () => {
  let loadTanks, loadPreferences;
  getAllTanks.mockReturnValue(new Promise(resolve => { loadTanks = resolve; }));
  getUserPreferences.mockReturnValue(new Promise(resolve => { loadPreferences = resolve; }));
  render(<Battle username="Pilot" />);
  expect(screen.getByLabelText('Arena size')).toBeDisabled();
  await act(async () => loadPreferences({ ok: true, data: preferences({ arenaSize: 16, startingHealth: 5,
    battleSpeed: 0.25, enableWalls: true, enablePowerups: true,
    lastSelectedTanks: ['builtin:easy', 'saved:["Pilot","easy"]', 'builtin:easy', 'builtin:deleted'],
  }) }));
  expect(screen.getByLabelText('Arena size')).toBeDisabled();
  expect(updateUserPreferences).not.toHaveBeenCalled();
  await act(async () => loadTanks({ ok: true, data: [community] }));
  expect(screen.getByLabelText('Arena size')).toHaveValue('16');
  expect(screen.getByLabelText('Starting tank health')).toHaveValue('5');
  expect(screen.getByLabelText('Battle Speed')).toHaveValue(String(BATTLE_SPEED_OPTIONS.indexOf(0.25)));
  expect(screen.getByLabelText('Enable Walls')).toBeChecked();
  expect(screen.getByLabelText('Enable Power-Ups')).toBeChecked();
  expect(screen.getByLabelText('2 Firefly (Easy) selected')).toBeInTheDocument();
  expect(screen.getByLabelText('1 Custom (Pilot) selected')).toBeInTheDocument();
  expect(screen.getByText(/no longer available/)).toBeInTheDocument();
  await start();
  expect(createTankScriptBattleRunner.mock.calls[0][0].map(tank => tank.language)).toEqual(['javascript', 'typescript', 'javascript']);
  expect(updateUserPreferences.mock.calls[0][0].battle.lastSelectedTanks).toEqual(['builtin:easy', 'saved:["Pilot","easy"]', 'builtin:easy']);
  await act(async () => jest.advanceTimersByTimeAsync(250));
  expect(document.querySelectorAll('.battle-wall').length).toBeGreaterThan(0);
  expect(document.querySelectorAll('.battle-powerup')).toHaveLength(2);
});

test.each(BATTLE_SPEED_OPTIONS)('restores and persists supported speed %s without changing it on reset', async speed => {
  getUserPreferences.mockResolvedValue({ ok: true, data: preferences({ battleSpeed: speed,
    lastSelectedTanks: ['builtin:easy', 'builtin:easy'],
  }) });
  render(<Battle username="Pilot" />); await ready();
  expect(screen.getByLabelText('Battle Speed')).toHaveValue(String(BATTLE_SPEED_OPTIONS.indexOf(speed)));
  const preset = BATTLE_SPEED_PRESETS.find(preset => preset.speedValue === speed);
  expect(screen.getByText(preset.label, { selector: '.battle-speed-value span' })).toBeInTheDocument();
  expect(screen.getByLabelText('Battle Speed')).toHaveAttribute('aria-valuetext', `${preset.label} · ${speed === 1 ? '1.0' : speed} seconds per tick`);
  await start();
  expect(updateUserPreferences.mock.calls[0][0].battle.battleSpeed).toBe(speed);
  fireEvent.click(screen.getByRole('button', { name: 'Reset Battle' }));
  expect(screen.getByLabelText('Battle Speed')).toHaveValue(String(BATTLE_SPEED_OPTIONS.indexOf(speed)));
});

test('keeps legacy defaults and saves only on Start, preserving reset behavior', async () => {
  render(<Battle username="Pilot" />); await ready();
  expect(screen.getByLabelText('Arena size')).toHaveValue('12');
  expect(screen.getByLabelText('Starting tank health')).toHaveValue('3');
  expect(screen.getByLabelText('Battle Speed')).toHaveValue(String(BATTLE_SPEED_OPTIONS.indexOf(DEFAULT_BATTLE_PREFERENCES.battleSpeed)));
  expect(screen.getByLabelText('Enable Walls')).not.toBeChecked();
  expect(screen.getByLabelText('Enable Power-Ups')).not.toBeChecked();
  fireEvent.change(screen.getByLabelText('Arena size'), { target: { value: '14' } });
  fireEvent.click(screen.getByLabelText('Enable Walls'));
  addTwo();
  expect(updateUserPreferences).not.toHaveBeenCalled();
  await start();
  expect(updateUserPreferences).toHaveBeenCalledTimes(1);
  expect(updateUserPreferences.mock.calls[0][0]).toEqual(preferences({ arenaSize: 14, enableWalls: true, lastSelectedTanks: ['builtin:easy', 'builtin:easy'] }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset Battle' }));
  expect(screen.getByLabelText('Arena size')).toHaveValue('14');
  expect(screen.getByLabelText('2 Firefly (Easy) selected')).toBeInTheDocument();
  await start(); expect(updateUserPreferences).toHaveBeenCalledTimes(2);
});

test('falls back after a failed load and keeps gameplay running when saving times out', async () => {
  getUserPreferences.mockResolvedValue({ ok: false, error: 'offline' });
  updateUserPreferences.mockImplementation((_preferences, { signal }) => new Promise(resolve => {
    signal.addEventListener('abort', () => resolve({ ok: false }), { once: true });
  }));
  render(<Battle username="Pilot" />); await ready();
  expect(screen.getByText(/Could not load/)).toBeInTheDocument();
  addTwo(); await start();
  expect(createTankScriptBattleRunner).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Pause Battle' })).toBeInTheDocument();
  await act(async () => jest.advanceTimersByTimeAsync(8000));
  expect(screen.getByText(/Could not save/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pause Battle' })).toBeInTheDocument();
});

test('bounds preference loading and enables defaults after an aborted request', async () => {
  getUserPreferences.mockImplementation(({ signal }) => new Promise(resolve => {
    signal.addEventListener('abort', () => resolve({ ok: false }), { once: true });
  }));
  render(<Battle username="Pilot" />);
  await act(async () => jest.advanceTimersByTimeAsync(8000));
  expect(screen.getByLabelText('Arena size')).not.toBeDisabled();
  expect(screen.getByText(/Could not load/)).toBeInTheDocument();
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test('discards late settings for another account and aborts both loading and saving on cleanup', async () => {
  let oldPreferences;
  getUserPreferences.mockReturnValueOnce(new Promise(resolve => { oldPreferences = resolve; }))
    .mockResolvedValue({ ok: true, data: preferences({ arenaSize: 8 }) });
  const view = render(<Battle username="First" />);
  const oldSignal = getUserPreferences.mock.calls[0][0].signal;
  view.rerender(<Battle username="Second" />); await ready();
  expect(oldSignal.aborted).toBe(true);
  await act(async () => oldPreferences({ ok: true, data: preferences({ arenaSize: 20, lastSelectedTanks: ['builtin:easy'] }) }));
  expect(screen.getByLabelText('Arena size')).toHaveValue('8');
  expect(screen.getByLabelText('0 Firefly (Easy) selected')).toBeInTheDocument();
  let finishSave;
  updateUserPreferences.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
  addTwo(); await start();
  const saveSignal = updateUserPreferences.mock.calls[0][1].signal;
  view.unmount();
  expect(saveSignal.aborted).toBe(true);
  expect(createTankScriptBattleRunner.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => finishSave({ ok: false }));
});

test('cannot restore publicly disabled Java through saved preferences', async () => {
  getAllTanks.mockResolvedValue({ ok: true, data: [{ ...community, id: 'java', language: 'java' }] });
  getUserPreferences.mockResolvedValue({ ok: true, data: preferences({ lastSelectedTanks: ['saved:["Pilot","java"]', 'builtin:easy'] }) });
  render(<Battle username="Pilot" />); await ready();
  expect(screen.queryByRole('button', { name: 'Add one Custom (Pilot)' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('1 Firefly (Easy) selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Battle' })).toBeDisabled();
});
