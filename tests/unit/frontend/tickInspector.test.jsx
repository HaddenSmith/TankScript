/** @jest-environment jsdom */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test } from '@jest/globals';
import { TickInspector } from '../../../frontend/src/battle/components/TickInspector.jsx';
import { createBattleTickActions } from '../../../frontend/src/game/battleState.js';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';
import { TANK_SCRIPT_ACTIONS } from '../../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js';

const entry = (tick) => ({ tick, actions: [{ tankId: 1, tankName: 'Scout', action: 'shoot' }] });

describe('Tick Inspector', () => {
  test('shows an empty state before any completed ticks', () => {
    render(<TickInspector history={[]} />);
    expect(screen.getByRole('heading', { name: 'Tick Inspector' })).toBeInTheDocument();
    expect(screen.getByText(/No completed ticks yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('expands ticks independently and preserves expansion when a newer tick arrives', () => {
    const first = entry(1);
    const second = entry(2);
    const { rerender } = render(<TickInspector history={[second, first]} />);
    expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label')))
      .toEqual(['Tick 2 actions', 'Tick 1 actions']);
    expect(screen.getAllByRole('button').every(button => button.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(document.querySelectorAll('.tick-inspector-row')).toHaveLength(0);
    const one = screen.getByRole('button', { name: 'Tick 1 actions' });
    const two = screen.getByRole('button', { name: 'Tick 2 actions' });
    fireEvent.click(one);
    fireEvent.click(two);
    expect(one).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(one.getAttribute('aria-controls'))).toBeVisible();
    expect(two).toHaveAttribute('aria-expanded', 'true');
    rerender(<TickInspector history={[entry(3), second, first]} />);
    expect(one).toHaveAttribute('aria-expanded', 'true');
    expect(two).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Tick 3 actions' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(one);
    expect(one).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(one.getAttribute('aria-controls'))).not.toBeVisible();
    expect(two).toHaveAttribute('aria-expanded', 'true');
    rerender(<TickInspector history={[]} />);
    rerender(<TickInspector history={[entry(1)]} />);
    expect(screen.getByRole('button', { name: 'Tick 1 actions' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('renders exact API action names, null actions, errors and escaped tank names', () => {
    const actions = TANK_SCRIPT_ACTIONS.map((action, index) => ({ tankId: index + 1, tankName: 'Duplicate', action }));
    actions.push(
      { tankId: 8, tankName: '<img src=x onerror=alert(1)>', action: null },
      { tankId: 9, tankName: 'Slow', action: null, error: { code: 'EXECUTION_TIMEOUT', message: 'Execution time limit exceeded.' } },
      { tankId: 10, tankName: 'Broken', action: null, error: { code: 'RUNTIME_ERROR', message: 'Script failed.' } },
    );
    render(<TickInspector history={[{ tick: 1, actions }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tick 1 actions' }));
    for (const action of TANK_SCRIPT_ACTIONS) expect(screen.getByText(`"${action}"`)).toHaveClass('tick-inspector-action');
    expect(screen.getByText('"Duplicate #1"')).toBeInTheDocument();
    expect(screen.getByText('"Duplicate #7"')).toBeInTheDocument();
    expect(screen.getByText('null')).toBeInTheDocument();
    expect(screen.getByText('// no action')).toBeInTheDocument();
    expect(screen.getByText('"EXECUTION_TIMEOUT"')).toBeInTheDocument();
    expect(screen.getByText('"RUNTIME_ERROR"')).toBeInTheDocument();
    expect(screen.getByText('"<img src=x onerror=alert(1)> #8"')).toBeInTheDocument();
    expect(document.querySelector('img')).not.toBeInTheDocument();
  });

  test('retains the full maximum-length battle without rendering collapsed action objects', () => {
    const history = Array.from({ length: BattleEngine.MAX_TICKS }, (_, index) => entry(BattleEngine.MAX_TICKS - index));
    render(<TickInspector history={history} />);
    expect(screen.getAllByRole('button')).toHaveLength(BattleEngine.MAX_TICKS);
    expect(document.querySelectorAll('.tick-inspector-row')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Tick 1 actions' }));
    fireEvent.click(screen.getByRole('button', { name: `Tick ${BattleEngine.MAX_TICKS} actions` }));
    expect(document.querySelectorAll('.tick-inspector-row')).toHaveLength(2);
  });
});

describe('submitted tick actions', () => {
  test('uses stable IDs, omits previously destroyed tanks and copies errors without retaining runner objects', () => {
    const tanks = [1, 2, 3, 4].map(id => new Tank(id, 'Duplicate', id, 0, ''));
    tanks[3].takeDamage(3);
    const results = [
      { tankId: 4, command: { action: 'shoot' } },
      { tankId: 3, error: { code: 'EXECUTION_TIMEOUT', message: 'Too slow.' } },
      { tankId: 1, command: { action: 'moveRight' } },
    ];
    const actions = createBattleTickActions(tanks, results);
    expect(actions).toEqual([
      { tankId: 1, tankName: 'Duplicate', action: 'moveRight' },
      { tankId: 2, tankName: 'Duplicate', action: null },
      { tankId: 3, tankName: 'Duplicate', action: null, error: { code: 'EXECUTION_TIMEOUT', message: 'Too slow.' } },
    ]);
    results[1].error.message = 'Changed';
    results[2].command.action = 'shoot';
    tanks[0].name = 'Changed';
    expect(actions[0]).toMatchObject({ tankName: 'Duplicate', action: 'moveRight' });
    expect(actions[2].error.message).toBe('Too slow.');
  });
});
