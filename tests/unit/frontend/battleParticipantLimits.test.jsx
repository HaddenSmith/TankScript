/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { Battle } from '../../../frontend/src/battle/battle.jsx';
import { getAllTanks, getUserPreferences, updateUserPreferences } from '../../../frontend/src/services/api.js';
import { createTankScriptBattleRunner } from '../../../frontend/src/game/tank-script/shared/tankScriptWorkerRunner.js';
import * as preferences from '../../../shared/battlePreferences.js';
import { testParticipantLimit } from '../../helpers/participantLimitPolicy.js';

jest.mock('../../../shared/battlePreferences.js', () => ({
  ...jest.requireActual('../../../shared/battlePreferences.js'),
  maxBattleParticipants: jest.fn(require('../../helpers/participantLimitPolicy.js').testParticipantLimit),
}));
jest.mock('../../../frontend/src/game/builtInTanks/builtInTanks.js', () => ({ builtInTanks: [
  { id: 'easy', name: 'Firefly (Easy)', difficulty: 'easy', code: 'rotateRight();', color: '#317d84' },
] }));
jest.mock('../../../frontend/src/services/api.js', () => ({ getAllTanks: jest.fn(), getUserPreferences: jest.fn(), updateUserPreferences: jest.fn() }));
jest.mock('../../../frontend/src/game/tank-script/shared/tankScriptWorkerRunner.js', () => ({ createTankScriptBattleRunner: jest.fn() }));
const runTick = jest.fn();
beforeEach(() => {
  jest.useFakeTimers();
  preferences.maxBattleParticipants.mockImplementation(testParticipantLimit);
  getAllTanks.mockResolvedValue({ ok: true, data: [] });
  getUserPreferences.mockResolvedValue({ ok: true, data: {} });
  updateUserPreferences.mockResolvedValue({ ok: true, data: {} });
  runTick.mockResolvedValue({ results: [] });
  createTankScriptBattleRunner.mockResolvedValue({ runTick, dispose: jest.fn().mockResolvedValue() });
  window.matchMedia = () => ({ matches: true });
});
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); jest.restoreAllMocks(); });

async function selectSixteen() {
  render(<Battle username="Pilot" />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText('Arena size'), { target: { value: '20' } });
  for (let index = 0; index < 16; index++) fireEvent.click(screen.getByRole('button', { name: 'Add one Firefly (Easy)' }));
}

test('a changed shared policy permits sixteen duplicates, updates controls and starts all sixteen', async () => {
  await selectSixteen();
  expect(screen.getByText('16 / 16 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add one Firefly (Easy)' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Start Battle' })).toBeEnabled();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start Battle' })));
  expect(createTankScriptBattleRunner.mock.calls[0][0]).toHaveLength(16);
  expect(updateUserPreferences.mock.calls[0][0].battle.lastSelectedTanks).toEqual(Array(16).fill('builtin:easy'));
  await act(async () => jest.advanceTimersByTimeAsync(500));
  expect(runTick.mock.calls[0][0]).toHaveLength(16);
  const positions = runTick.mock.calls[0][0].map(state => `${state.tankPosition.x},${state.tankPosition.y}`);
  expect(new Set(positions).size).toBe(16);
  fireEvent.click(screen.getByRole('button', { name: 'Reset Battle' }));
  expect(screen.getByText('16 / 16 selected')).toBeInTheDocument();
});

test('shrinking the arena uses its shared limit and requires removing excess participants', async () => {
  await selectSixteen();
  fireEvent.change(screen.getByLabelText('Arena size'), { target: { value: '8' } });
  expect(screen.getByText('16 / 10 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Battle' })).toBeDisabled();
  for (let index = 0; index < 6; index++) fireEvent.click(screen.getByRole('button', { name: 'Remove one Firefly (Easy)' }));
  expect(screen.getByText('10 / 10 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Battle' })).toBeEnabled();
});

test('a policy exceeding physical spawn capacity reports the problem before starting workers', async () => {
  preferences.maxBattleParticipants.mockReturnValue(40);
  render(<Battle username="Pilot" />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText('Arena size'), { target: { value: '8' } });
  for (let index = 0; index < 37; index++) fireEvent.click(screen.getByRole('button', { name: 'Add one Firefly (Easy)' }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start Battle' })));
  expect(screen.getByText(/not have enough distinct starting positions/)).toBeInTheDocument();
  expect(createTankScriptBattleRunner).not.toHaveBeenCalled();
});
