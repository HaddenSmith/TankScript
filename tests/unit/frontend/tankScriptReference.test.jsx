/** @jest-environment jsdom */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, jest, test } from '@jest/globals';
import { TankScriptReference } from '../../../frontend/src/tank-editor/components/TankScriptReference.jsx';

// Different values prove the reference follows configuration, rather than timing literals.
jest.mock('../../../shared/battlePreferences.js', () => ({
  ...jest.requireActual('../../../shared/battlePreferences.js'),
  LIGHTNING_DURATION_TICKS: 17,
  POWERUP_SPAWN_INTERVAL_TICKS: 43,
}));

describe('TankScript API reference', () => {
  test.each(['javascript', 'typescript', 'python'])('groups %s state with descriptions beneath property names', language => {
    const { container } = render(<TankScriptReference language={language} />);
    const state = screen.getByRole('region', { name: 'Read-only state' });
    for (const name of ['Tank state', 'Arena objects', 'Arena dimensions']) {
      expect(within(state).getByRole('heading', { name })).toBeInTheDocument();
    }
    const python = language === 'python';
    for (const name of python
      ? ['tank_id', 'tank_position', 'tank_rotation', 'tank_health', 'arena_width', 'arena_height', 'all_tanks', 'all_bullets', 'all_walls', 'all_powerups', 'tank_max_health', 'tank_bullet_speed', 'tank_lightning_ticks_remaining', 'last_move_blocked', 'last_move_blocked_reason']
      : ['tankId', 'tankPosition', 'tankRotation', 'tankHealth', 'arenaWidth', 'arenaHeight', 'allTanks', 'allBullets', 'allWalls', 'allPowerups', 'tankMaxHealth', 'tankBulletSpeed', 'tankLightningTicksRemaining', 'lastMoveBlocked', 'lastMoveBlockedReason']) {
      const term = within(state).getByText(name, { selector: 'dt code' }).closest('dt');
      expect(term.nextElementSibling.tagName).toBe('DD');
      expect(term.nextElementSibling.textContent.length).toBeGreaterThan(10);
      expect(term.parentElement.parentElement.tagName).toBe('DL');
    }
    expect(state).toHaveClass('tank-reference-state');
    expect(state.querySelectorAll('dt')).toHaveLength(15);
    expect(state).toHaveTextContent('N+1 through N+17');
    expect(state).toHaveTextContent('Recollection resets the duration; pausing uses no ticks');
    expect(state).toHaveTextContent('replenished every 43 game ticks');
    expect(state).toHaveTextContent('Existing bullets keep their firing speed');
    const lightning = within(state).getByText(python ? 'tank_lightning_ticks_remaining' : 'tankLightningTicksRemaining', { selector: 'dt code' }).closest('div');
    expect(lightning).toHaveTextContent('N+1 through N+17');
    const pickups = within(state).getByText(python ? 'all_powerups' : 'allPowerups', { selector: 'dt code' }).closest('div');
    expect(pickups).toHaveTextContent('replenished every 43 game ticks');
    expect(container.querySelector('.tank-reference-strategy pre code')).toHaveTextContent(python ? 'all_powerups' : 'allPowerups');
    const movement = screen.getByRole('region', { name: 'Reacting to blocked movement' });
    expect(movement).toHaveTextContent('previous completed tick');
    expect(movement).toHaveTextContent('Generate Command does not predict');
    expect(movement.querySelector('pre code')).toHaveTextContent(python ? 'last_move_blocked_reason' : 'lastMoveBlockedReason');
    expect(state).toHaveTextContent('"out-of-bounds", "tank", or "wall"');
    expect(state).toHaveTextContent(python ? 'otherwise None' : 'otherwise null');
    expect(screen.getByText(/Generate Command remains static/)).toBeInTheDocument();
    const examples = screen.getByRole('region', { name: 'Examples' });
    expect(examples.querySelectorAll('pre')).toHaveLength(2);
    const snapshot = screen.getByLabelText('Illustrative API snapshot');
    expect(snapshot).toHaveTextContent(python ? '"tank_position": { "x": 4, "y": 7 }' : 'tankPosition: { x: 4, y: 7 }');
    expect(snapshot).toHaveTextContent(python ? '"last_move_blocked": True' : 'lastMoveBlocked: true');
    expect(snapshot).toHaveTextContent(python ? '"last_move_blocked_reason": "wall"' : 'lastMoveBlockedReason: "wall"');
    expect(snapshot.parentElement.querySelector('figcaption')).toHaveTextContent('illustrative, not live');
    expect(snapshot.querySelectorAll('.code-token--api')).toHaveLength(4);
    for (const block of container.querySelectorAll('pre')) expect(block).toHaveAttribute('tabindex', '0');
  });

  test('documents the experimental Java limitation without offering unavailable fields', () => {
    render(<TankScriptReference language="java" />);
    expect(screen.getByText(/Experimental Java retains the older snapshot API/)).toBeInTheDocument();
    expect(screen.queryByText('state.allWalls()')).not.toBeInTheDocument();
    expect(screen.queryByText('state.lastMoveBlocked()')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Reacting to blocked movement' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Illustrative API snapshot')).not.toBeInTheDocument();
    expect(screen.getByText('state.allTanks()')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Actions' })).getByText('api.shoot()')).toBeInTheDocument();
  });
});
