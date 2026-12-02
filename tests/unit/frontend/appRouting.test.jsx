/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import App from '../../../frontend/src/app.jsx';
import { getCurrentUser, logout } from '../../../frontend/src/services/api.js';

jest.mock('../../../frontend/src/services/api.js', () => ({
  getCurrentUser: jest.fn(),
  logout: jest.fn(),
}));
jest.mock('../../../frontend/src/components/ScrambleText.jsx', () => ({
  ScrambleText: ({ text }) => text,
}));
jest.mock('../../../frontend/src/components/OnlineUserCount.jsx', () => ({
  OnlineUserCount: () => <span>Online connections</span>,
}));
jest.mock('../../../frontend/src/login/login.jsx', () => ({
  Login: ({ onUsernameChange }) => <button onClick={() => onUsernameChange('Pilot_One')}>Sign in fixture</button>,
}));
jest.mock('../../../frontend/src/register/register.jsx', () => ({ Register: () => <h1>Register fixture</h1> }));
jest.mock('../../../frontend/src/tank-editor/tank-editor.jsx', () => ({ TankEditor: () => <h1>Editor fixture</h1> }));
jest.mock('../../../frontend/src/battle/battle.jsx', () => ({ Battle: () => <h1>Battle fixture</h1> }));
jest.mock('../../../frontend/src/about/about.jsx', () => ({ About: () => null }));

describe('application authentication routing', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  afterEach(() => jest.clearAllMocks());

  test('restores a logged-out session and protects the Tank Editor route', async () => {
    getCurrentUser.mockResolvedValue({ ok: false });
    window.history.pushState({}, '', '/tank-editor');

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Log in required' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByText('Online connections')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: 'Tank Editor' })).not.toBeInTheDocument();
  });

  test('restores a logged-in user, shows private navigation, and logs out', async () => {
    getCurrentUser.mockResolvedValue({ ok: true, data: { username: 'Pilot_One' } });
    logout.mockResolvedValue({ ok: true });

    render(<App />);

    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(await navigation.findByRole('link', { name: 'Tank Editor' })).toBeInTheDocument();
    expect(navigation.getByRole('link', { name: 'Battle' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Login' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('You have been logged out.'));
    expect(screen.queryByRole('link', { name: 'Tank Editor' })).not.toBeInTheDocument();
  });

  test.each([false, true])('keeps the navigation order, current-page semantics and one status element (%s)', async authenticated => {
    getCurrentUser.mockResolvedValue(authenticated
      ? { ok: true, data: { username: 'Long_Username_12345678901' } }
      : { ok: false });
    render(<App />);
    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    await waitFor(() => expect(navigation.getAllByRole('link')).toHaveLength(authenticated ? 4 : 3));
    expect(navigation.getAllByRole('link').map(link => link.textContent))
      .toEqual(authenticated ? ['Home', 'Tank Editor', 'Battle', 'About'] : ['Home', 'Login', 'About']);
    expect(navigation.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    const status = navigation.getByText('Online connections');
    expect(status.closest('a, button')).toBeNull();
    expect(screen.getByTitle(authenticated ? 'PLAYER: Long_Username_12345678901' : 'PLAYER: null')).toBeVisible();
    if (authenticated) expect(screen.getByRole('button', { name: 'Log out' })).toBeVisible();
    fireEvent.click(navigation.getByRole('link', { name: 'About' }));
    expect(window.location.pathname).toBe('/about');
    expect(navigation.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    expect(navigation.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(navigation.getByText('Online connections')).toBe(status);
  });

  test.each([false, true])('hides homepage actions until session restoration completes (%s)', async authenticated => {
    let restoreSession;
    getCurrentUser.mockReturnValue(new Promise(resolve => { restoreSession = resolve; }));
    render(<App />);
    const actions = document.querySelector('.home-actions');
    expect(actions).toHaveAttribute('aria-busy', 'true');
    for (const link of within(actions).getAllByRole('link', { hidden: true })) expect(link).not.toBeVisible();
    await act(async () => {
      restoreSession(authenticated ? { ok: true, data: { username: 'Pilot_One' } } : { ok: false });
    });
    expect(within(actions).getByRole('link', { name: authenticated ? 'Tank Editor' : 'Create Account' })).toBeVisible();
    expect(screen.getByText(authenticated ? 'PLAYER: Pilot_One' : 'PLAYER: null')).toBeInTheDocument();
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['Create Account', '/register', 'Register fixture'],
    ['Log In', '/login', 'Sign in fixture'],
  ])('logged-out homepage %s navigates to %s', async (name, path, destination) => {
    getCurrentUser.mockResolvedValue({ ok: false });
    render(<App />);
    const actions = within(document.querySelector('.home-actions'));
    fireEvent.click(await actions.findByRole('link', { name }));
    expect(window.location.pathname).toBe(path);
    expect(screen.getByText(destination)).toBeInTheDocument();
  });

  test('homepage follows the existing login callback, private navigation and logout', async () => {
    getCurrentUser.mockResolvedValue({ ok: false });
    logout.mockResolvedValue({ ok: true });
    render(<App />);
    const onlineStatus = within(screen.getByRole('navigation', { name: 'Main navigation' })).getByText('Online connections');
    fireEvent.click(await within(document.querySelector('.home-actions')).findByRole('link', { name: 'Log In' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in fixture' }));
    await screen.findByRole('heading', { name: 'Editor fixture' });
    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(navigation.getByText('Online connections')).toBe(onlineStatus);
    expect(navigation.getAllByRole('link').map(link => link.textContent)).toEqual(['Home', 'Tank Editor', 'Battle', 'About']);
    fireEvent.click(navigation.getByRole('link', { name: 'Home' }));
    let actions = within(document.querySelector('.home-actions'));
    fireEvent.click(actions.getByRole('link', { name: 'Start Battle' }));
    expect(window.location.pathname).toBe('/battle');
    expect(screen.getByRole('heading', { name: 'Battle fixture' })).toBeInTheDocument();
    fireEvent.click(navigation.getByRole('link', { name: 'Home' }));
    actions = within(document.querySelector('.home-actions'));
    fireEvent.click(actions.getByRole('link', { name: 'Tank Editor' }));
    expect(window.location.pathname).toBe('/tank-editor');
    expect(screen.getByRole('heading', { name: 'Editor fixture' })).toBeInTheDocument();
    fireEvent.click(navigation.getByRole('link', { name: 'Home' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await within(document.querySelector('.home-actions')).findByRole('link', { name: 'Create Account' });
    expect(screen.queryByRole('link', { name: 'Start Battle' })).not.toBeInTheDocument();
    expect(screen.getByText('PLAYER: null')).toBeInTheDocument();
    expect(navigation.getAllByRole('link').map(link => link.textContent)).toEqual(['Home', 'Login', 'About']);
    expect(navigation.getByText('Online connections')).toBe(onlineStatus);
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])('restores the same homepage buttons after a fresh app mount (%s)', async authenticated => {
    getCurrentUser.mockResolvedValue(authenticated ? { ok: true, data: { username: 'Pilot_One' } } : { ok: false });
    for (let refresh = 0; refresh < 2; refresh++) {
      const view = render(<App />);
      const actions = within(document.querySelector('.home-actions'));
      expect(await actions.findByRole('link', { name: authenticated ? 'Tank Editor' : 'Create Account' })).toBeVisible();
      expect(actions.getByRole('link', { name: authenticated ? 'Start Battle' : 'Log In' })).toBeVisible();
      view.unmount();
    }
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
  });
});
