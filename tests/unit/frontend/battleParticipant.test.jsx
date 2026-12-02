/** @jest-environment jsdom */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from '@jest/globals';
import { BattleParticipant } from '../../../frontend/src/battle/components/BattleParticipant.jsx';
import { createBattleStateSnapshot } from '../../../frontend/src/game/battleState.js';
import { BattleEngine } from '../../../frontend/src/game/engine/battleEngine.js';
import { Bullet } from '../../../frontend/src/game/engine/bullet.js';
import { Tank } from '../../../frontend/src/game/engine/tank.js';

function property(card, name) {
  return within(card).getByText(name, { selector: 'dt' }).nextElementSibling;
}

describe('battle participant cards', () => {
  test.each([
    ['javascript', 'JavaScript', 'Firefly (Easy)'],
    ['typescript', 'TypeScript', 'Prism (Expert)'],
    ['python', 'Python', 'Checkmate (Overkill)'],
  ])('preserves %s branding, name, difficulty, color and engine properties', (language, label, name) => {
    const tank = new Tank(2, name, 15, 2, '', 5, '#317d84');
    tank.rotation = 90;
    render(<BattleParticipant tank={tank} language={language} />);
    const card = screen.getByRole('region', { name: 'Tank 2 live state' });
    expect(card).toHaveClass('battle-participant--alive');
    expect(within(card).getByText('Alive')).toHaveClass('battle-participant-status--alive');
    expect(within(card).getByText('Tank #2')).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: label })).toHaveAttribute('src', `/language-logos/${language}.svg`);
    expect(property(card, 'health')).toHaveTextContent('5 / 5');
    expect(property(card, 'kills')).toHaveTextContent(/^0$/);
    expect(property(card, 'damageDealt')).toHaveTextContent(/^0$/);
    expect(property(card, 'position')).toHaveTextContent('[15, 2]');
    expect(property(card, 'direction')).toHaveTextContent('90°');
    expect(property(card, 'color')).toHaveTextContent('#317d84');
    expect(property(card, 'color').querySelector('.battle-roster-swatch')).toHaveStyle({ backgroundColor: '#317d84' });
    expect(property(card, 'lightningTicks')).toHaveTextContent(/^0$/);
    expect(property(card, 'bulletSpeed')).toHaveTextContent('0.5 cells per tick');
  });

  test('shows live damage attribution, countdown, expiration and destruction for multiple tanks', () => {
    const engine = new BattleEngine(8, 8);
    const attacker = new Tank(1, 'Attacker', 1, 3, '', 3);
    const target = new Tank(2, 'Target', 4, 3, '', 3);
    engine.addTank(attacker);
    engine.addTank(target);
    const cards = (snapshot) => snapshot.arena.tanks.map(tank => <BattleParticipant key={tank.id} tank={tank} />);
    const initial = createBattleStateSnapshot(engine, 3);
    const { rerender } = render(<>{cards(initial)}</>);
    const card = screen.getByRole('region', { name: 'Tank 1 live state' });

    attacker.lightningPowerup(true);
    const collected = createBattleStateSnapshot(engine, 3);
    rerender(<>{cards(collected)}</>);
    expect(property(card, 'lightningTicks')).toHaveTextContent(/^30$/);
    expect(property(card, 'bulletSpeed')).toHaveTextContent('1 cells per tick');

    engine.arena.addBullet(new Bullet(1, attacker.id, 3.5, 3, 0));
    engine.resolveTick({});
    const hit = createBattleStateSnapshot(engine, 3);
    rerender(<>{cards(hit)}</>);
    expect(property(card, 'damageDealt')).toHaveTextContent(/^1$/);
    expect(property(card, 'lightningTicks')).toHaveTextContent(/^29$/);
    expect(property(screen.getByRole('region', { name: 'Tank 2 live state' }), 'health')).toHaveTextContent('2 / 3');

    for (let tick = 0; tick < 29; tick++) engine.resolveTick({});
    engine.arena.addBullet(new Bullet(2, attacker.id, 3.5, 3, 0));
    engine.arena.addBullet(new Bullet(3, attacker.id, 3.5, 3, 0));
    engine.resolveTick({});
    rerender(<>{cards(createBattleStateSnapshot(engine, 3))}</>);
    expect(property(card, 'damageDealt')).toHaveTextContent(/^3$/);
    expect(property(card, 'kills')).toHaveTextContent(/^1$/);
    expect(property(card, 'lightningTicks')).toHaveTextContent(/^0$/);
    expect(property(card, 'bulletSpeed')).toHaveTextContent('0.5 cells per tick');
    const destroyed = screen.getByRole('region', { name: 'Tank 2 live state' });
    expect(destroyed).toHaveClass('battle-participant--destroyed');
    expect(within(destroyed).getByText('Destroyed')).toHaveClass('battle-participant-status--destroyed');
    expect(property(destroyed, 'health')).toHaveTextContent('0 / 3');
    expect(property(destroyed, 'lightningTicks')).toHaveTextContent(/^0$/);
    expect(property(destroyed, 'damageDealt')).toHaveTextContent(/^0$/);
    expect(initial.arena.tanks[0]).toMatchObject({ damageDealt: 0, bulletSpeed: 0.5, lightningTicksRemaining: 0 });
    expect(hit.arena.tanks[0]).toMatchObject({ damageDealt: 1, bulletSpeed: 1, lightningTicksRemaining: 29 });
    expect(engine.getTankScriptStates()[0]).not.toHaveProperty('damageDealt');
  });
});
