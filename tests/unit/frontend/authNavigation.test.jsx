/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import App from '../../../frontend/src/app.jsx';
import { createAccount, getCurrentUser, login } from '../../../frontend/src/services/api.js';

jest.mock('../../../frontend/src/services/api.js', () => ({
  createAccount: jest.fn(), getCurrentUser: jest.fn(), login: jest.fn(), logout: jest.fn(),
}));
jest.mock('../../../frontend/src/components/ScrambleText.jsx', () => ({ ScrambleText: ({ text }) => text }));
jest.mock('../../../frontend/src/components/OnlineUserCount.jsx', () => ({ OnlineUserCount: () => null }));
jest.mock('../../../frontend/src/tank-editor/tank-editor.jsx', () => ({ TankEditor: () => <h1>Editor fixture</h1> }));
jest.mock('../../../frontend/src/battle/battle.jsx', () => ({ Battle: () => <h1>Battle fixture</h1> }));

beforeEach(() => {
  jest.useFakeTimers();
  getCurrentUser.mockResolvedValue({ ok: false });
  login.mockResolvedValue({ ok: true, data: { username: 'Pilot' } });
  createAccount.mockResolvedValue({ ok: true, data: { username: 'Pilot' } });
});
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); });

test.each(['/login', '/register'])('%s redirects through auth state once and preserves subsequent navigation', async path => {
  window.history.pushState({}, '', path);
  render(<App />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText(path === '/login' ? 'Username or email' : 'Username'), { target: { value: 'Pilot' } });
  fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'password123' } });
  if (path === '/register') {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.test' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'password123' } });
  }
  await act(async () => fireEvent.submit(document.querySelector('main form')));
  expect(screen.getByRole('heading', { name: 'Editor fixture' })).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Battle' }));
  await act(async () => jest.advanceTimersByTime(2500));
  expect(window.location.pathname).toBe('/battle');
  expect(screen.getByRole('heading', { name: 'Battle fixture' })).toBeInTheDocument();
});
