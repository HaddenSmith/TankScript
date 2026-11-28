/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { TankEditor } from '../../../frontend/src/tank-editor/tank-editor.jsx';
import { getTanks, getUserPreferences, updateUserPreferences, createTank, updateTank, deleteTank } from '../../../frontend/src/services/api.js';
import { selectSavedTank, selectTankLanguage } from '../../helpers/languageSelector.js';

jest.mock('../../../frontend/src/tank-editor/editor/localMonacoEditor.js', () => ({
  __esModule: true,
  default: ({ value, onChange }) => <textarea aria-label="Tank code" value={value} onChange={event => onChange(event.target.value)} />,
}));
jest.mock('../../../frontend/src/services/api.js', () => ({
  getTanks: jest.fn(), getUserPreferences: jest.fn(), updateUserPreferences: jest.fn(),
  createTank: jest.fn(), updateTank: jest.fn(), deleteTank: jest.fn(), generateTankNames: jest.fn(),
}));

const first = { id: 'first', name: 'First', ownerUsername: 'Pilot', color: '#317d84', code: 'shoot();', language: 'javascript' };
const second = { ...first, id: 'second', name: 'Second', code: 'move_up()', language: 'python' };
const preference = id => ({ editor: { lastOpenedTankId: id } });
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  jest.clearAllMocks();
  getTanks.mockResolvedValue({ ok: true, data: [first, second] });
  getUserPreferences.mockResolvedValue({ ok: true, data: {} });
  updateUserPreferences.mockResolvedValue({ ok: true, data: {} });
});
afterEach(() => jest.restoreAllMocks());

test.each([first, second, { ...first, language: undefined }])('restores owned $language source after mounting/refreshing without writing', async tank => {
  getTanks.mockResolvedValue({ ok: true, data: [tank] });
  getUserPreferences.mockResolvedValue({ ok: true, data: preference(tank.id) });
  const view = render(<TankEditor username="Pilot" />);
  expect(await screen.findByLabelText('Tank code')).toHaveValue(tank.code);
  expect(screen.getByLabelText('Tank name')).toHaveValue(tank.name);
  view.unmount();
  render(<TankEditor username="Pilot" />);
  expect(await screen.findByLabelText('Tank code')).toHaveValue(tank.code);
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test.each(['missing', 'foreign', 'hidden-java', null])('keeps the blank default for unavailable selection %p', async id => {
  getTanks.mockResolvedValue({ ok: true, data: [first, { ...second, id: 'foreign', ownerUsername: 'Other' }, { ...first, id: 'hidden-java', language: 'java' }] });
  getUserPreferences.mockResolvedValue({ ok: true, data: preference(id) });
  render(<TankEditor username="Pilot" />);
  await act(async () => {});
  expect(screen.queryByLabelText('Tank code')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Tank name')).toHaveValue('');
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test.each([{}, preference('first')])('handles accounts without tanks or preferences (%p)', async preferences => {
  getTanks.mockResolvedValue({ ok: true, data: [] });
  getUserPreferences.mockResolvedValue({ ok: true, data: preferences });
  render(<TankEditor username="Pilot" />);
  await act(async () => {});
  expect(screen.getByLabelText('Language')).toHaveTextContent('Choose a language');
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test.each(['name', 'color', 'code', 'language'])('late restoration never replaces an in-progress %s draft', async field => {
  const pending = deferred();
  getUserPreferences.mockReturnValue(pending.promise);
  render(<TankEditor username="Pilot" />);
  if (field === 'name') fireEvent.change(screen.getByLabelText('Tank name'), { target: { value: 'My draft' } });
  if (field === 'color') fireEvent.click(screen.getByRole('button', { name: 'Select blue tank color' }));
  if (field === 'code' || field === 'language') {
    await selectTankLanguage('python');
    if (field === 'code') fireEvent.change(screen.getByLabelText('Tank code'), { target: { value: 'my_draft()' } });
  }
  await act(async () => pending.resolve({ ok: true, data: preference(first.id) }));
  expect(screen.getByLabelText('Tank name')).not.toHaveValue('First');
  expect(screen.getByRole('button', { name: 'Save New Tank' })).toBeInTheDocument();
  if (field === 'name') expect(screen.getByLabelText('Tank name')).toHaveValue('My draft');
  if (field === 'code') expect(screen.getByLabelText('Tank code')).toHaveValue('my_draft()');
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test('manual selection wins over a delayed preference and edits/same selection do not send writes', async () => {
  const pending = deferred();
  getUserPreferences.mockReturnValue(pending.promise);
  render(<TankEditor username="Pilot" />);
  await selectSavedTank(second.id);
  await act(async () => pending.resolve({ ok: true, data: preference(first.id) }));
  fireEvent.change(screen.getByLabelText('Tank code'), { target: { value: 'edited()' } });
  fireEvent.change(screen.getByLabelText('Tank name'), { target: { value: 'Renamed draft' } });
  await selectSavedTank(second.id);
  expect(screen.getByLabelText('Tank code')).toHaveValue('edited()');
  expect(screen.getByLabelText('Tank name')).toHaveValue('Renamed draft');
  expect(updateUserPreferences).toHaveBeenCalledTimes(1);
  expect(updateUserPreferences).toHaveBeenCalledWith(preference(second.id), { signal: expect.any(AbortSignal) });
});

test('serializes rapid selections, saving only the latest queued ID', async () => {
  const pending = deferred();
  updateUserPreferences.mockReturnValueOnce(pending.promise);
  render(<TankEditor username="Pilot" />);
  await selectSavedTank(first.id);
  await selectSavedTank(second.id);
  fireEvent.click(screen.getByRole('button', { name: 'Start New Tank' }));
  expect(updateUserPreferences).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve({ ok: true, data: preference(first.id) }));
  expect(updateUserPreferences).toHaveBeenCalledTimes(2);
  expect(updateUserPreferences.mock.calls[1][0]).toEqual(preference(null));
});

test('remembers newly saved tanks, keeps the same ID on rename and clears it after successful deletion', async () => {
  const created = { ...second, id: 'new', name: 'Created' };
  createTank.mockResolvedValue({ ok: true, data: created });
  updateTank.mockResolvedValue({ ok: true, data: { ...created, name: 'Renamed' } });
  deleteTank.mockResolvedValue({ ok: true });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<TankEditor username="Pilot" />);
  await selectTankLanguage('python');
  fireEvent.change(screen.getByLabelText('Tank name'), { target: { value: 'Created' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save New Tank' }));
  await screen.findByText(/Created was saved/);
  expect(updateUserPreferences.mock.calls[0][0]).toEqual(preference('new'));
  fireEvent.change(screen.getByLabelText('Tank name'), { target: { value: 'Renamed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Tank' }));
  await screen.findByText(/Renamed was updated/);
  expect(updateTank.mock.calls[0][0]).toBe('new');
  expect(updateUserPreferences).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Tank' }));
  await screen.findByText(/Renamed was deleted/);
  expect(updateUserPreferences.mock.calls[1][0]).toEqual(preference(null));
  expect(screen.getByLabelText('Tank name')).toHaveValue('');
});

test('a failed deletion does not clear the remembered tank', async () => {
  getUserPreferences.mockResolvedValue({ ok: true, data: preference(first.id) });
  deleteTank.mockResolvedValue({ ok: false, error: 'Delete failed.' });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<TankEditor username="Pilot" />);
  await screen.findByLabelText('Tank code');
  fireEvent.click(screen.getByRole('button', { name: 'Delete Tank' }));
  await screen.findByText('Delete failed.');
  expect(screen.getByLabelText('Tank name')).toHaveValue('First');
  expect(updateUserPreferences).not.toHaveBeenCalled();
});

test('preference read/write failures do not prevent normal editing', async () => {
  getUserPreferences.mockResolvedValue({ ok: false, error: 'Offline' });
  updateUserPreferences.mockResolvedValue({ ok: false, error: 'Offline' });
  render(<TankEditor username="Pilot" />);
  await screen.findByText(/Could not restore/);
  await selectSavedTank(second.id);
  await screen.findByText(/Could not remember/);
  fireEvent.change(screen.getByLabelText('Tank code'), { target: { value: 'safe_draft()' } });
  expect(screen.getByLabelText('Tank code')).toHaveValue('safe_draft()');
  expect(screen.getByRole('button', { name: 'Update Tank' })).toBeEnabled();
});

test('failed tank loading does not restore unavailable source', async () => {
  getTanks.mockResolvedValue({ ok: false, error: 'Tanks unavailable.' });
  getUserPreferences.mockResolvedValue({ ok: true, data: preference(first.id) });
  render(<TankEditor username="Pilot" />);
  await screen.findByText('Tanks unavailable.');
  expect(screen.queryByLabelText('Tank code')).not.toBeInTheDocument();
});

test('account switching cancels old requests, discards queued writes and ignores stale saves', async () => {
  const pendingSave = deferred(), pendingPreference = deferred(), oldRead = deferred();
  getUserPreferences.mockReturnValueOnce(oldRead.promise).mockResolvedValue({ ok: true, data: preference('other') });
  updateUserPreferences.mockReturnValueOnce(pendingPreference.promise);
  updateTank.mockReturnValueOnce(pendingSave.promise);
  const view = render(<TankEditor username="Pilot" />);
  await selectSavedTank(first.id);
  await selectSavedTank(second.id);
  fireEvent.click(screen.getByRole('button', { name: 'Update Tank' }));
  await waitFor(() => expect(updateTank).toHaveBeenCalled());
  getTanks.mockResolvedValue({ ok: true, data: [{ ...first, id: 'other', name: 'Other tank', ownerUsername: 'Other' }] });
  view.rerender(<TankEditor username="Other" />);
  await waitFor(() => expect(screen.getByLabelText('Tank name')).toHaveValue('Other tank'));
  expect(getTanks.mock.calls[0][0].signal.aborted).toBe(true);
  expect(updateUserPreferences.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => {
    oldRead.resolve({ ok: true, data: preference(first.id) });
    pendingSave.resolve({ ok: true, data: second });
    pendingPreference.resolve({ ok: true, data: preference(first.id) });
  });
  expect(screen.getByLabelText('Tank name')).toHaveValue('Other tank');
  expect(updateUserPreferences).toHaveBeenCalledTimes(1);
});
