/** @jest-environment jsdom */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test } from '@jest/globals';
import { Home } from '../../../frontend/src/home/home.jsx';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { Wall } from '../../../frontend/src/game/engine/wall.js';
import { createTankScriptApi } from '../../../frontend/src/game/tank-script/shared/tankScriptApi.js';
import { executeTankScript } from '../../../frontend/src/game/tank-script/javascript/tankScriptExecutor.js';

describe('TankScript homepage', () => {
  test('shows the existing editor and battle destinations for an authenticated player', () => {
    render(<MemoryRouter><Home isLoggedIn /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Tank Editor' })).toHaveAttribute('href', '/tank-editor');
    expect(screen.getByRole('link', { name: 'Tank Editor' })).toHaveClass('btn-primary');
    expect(screen.getByRole('link', { name: 'Start Battle' })).toHaveAttribute('href', '/battle');
    expect(screen.getByRole('link', { name: 'Start Battle' })).toHaveClass('btn-outline-primary');
    expect(screen.queryByRole('link', { name: 'Create Account' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Log In' })).not.toBeInTheDocument();
  });

  test.each([false, true])('hides actions while the session loads, then follows auth state (%s)', isLoggedIn => {
    const { rerender } = render(<MemoryRouter><Home isLoggedIn={isLoggedIn} authLoading /></MemoryRouter>);
    const actions = document.querySelector('.home-actions');
    expect(actions).toHaveAttribute('aria-busy', 'true');
    for (const link of within(actions).getAllByRole('link', { hidden: true })) expect(link).not.toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    rerender(<MemoryRouter><Home isLoggedIn /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Tank Editor' })).toBeVisible();
    expect(actions).toHaveAttribute('aria-busy', 'false');
    rerender(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Create Account' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Tank Editor' })).not.toBeInTheDocument();
  });

  test('explains the product, public languages and existing battle features without changing destinations', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Program a tank.');
    expect(screen.getByText(/Battle other players' creations/)).toBeInTheDocument();
    const languages = screen.getByRole('list', { name: 'Supported programming languages' });
    expect(within(languages).getAllByRole('listitem')).toHaveLength(3);
    for (const name of ['JavaScript', 'TypeScript', 'Python']) expect(within(languages).getByText(name)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create Account' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Log In' })).toHaveAttribute('href', '/login');
    const features = screen.getByRole('list', { name: 'Battle features' });
    expect(features).toHaveTextContent('Destructible walls');
    expect(features).toHaveTextContent('Hearts & Lightning');
    for (const name of ['Write Code', 'Enter Battle', 'Improve Strategy']) expect(screen.getByRole('heading', { name })).toBeInTheDocument();
  });

  test('the displayed, highlighted example uses the actual read-only API and respects a wall ahead', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    const preview = screen.getByLabelText('JavaScript tank example');
    const source = preview.querySelector('code').textContent;
    const highlighted = [...preview.querySelectorAll('.code-token--api')].map(span => span.textContent);
    expect(highlighted).toEqual(expect.arrayContaining(['allTanks', 'tankId', 'allWalls', 'tankPosition', 'moveRight', 'shoot']));
    expect(preview).toHaveAttribute('tabindex', '0');
    const engine = new BattleEngine(8, 8);
    engine.addTank(new Tank(1, 'Player', 2, 2, ''));
    engine.addTank(new Tank(2, 'Enemy', 6, 2, ''));
    const choose = () => {
      const api = createTankScriptApi();
      executeTankScript(source, api, engine.getTankScriptStates()[0]);
      return api.getSubmittedCommand();
    };
    expect(choose()).toEqual({ action: 'moveRight' });
    engine.arena.addWall(new Wall(3, 2));
    expect(choose()).toEqual({ action: 'shoot' });
    expect(engine.arena.tanks[0].x).toBe(2);
  });
});
