/** @jest-environment jsdom */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
    expect(within(card).getByRole('heading')).toHaveTextContent(name);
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
    const toggle = within(card).getByRole('button');
    const details = document.getElementById(toggle.getAttribute('aria-controls'));
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(details).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(details).not.toBeVisible();
    expect(within(card).getByRole('heading')).toHaveTextContent(name);
    expect(within(card).getByRole('img', { name: label })).toBeVisible();
    expect(within(card).getByText('Alive')).toBeVisible();
    expect(within(card).getByTitle('Tank color: #317d84')).toBeVisible();
    expect(property(card, 'health')).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(property(card, 'health')).toBeVisible();
  });

  test('keeps duplicate instances independent by ID through reordering, damage and destruction', () => {
    const first = new Tank(1, 'Duplicate (Easy)', 1, 3, '');
    const second = new Tank(2, 'Duplicate (Easy)', 4, 3, '');
    const cards = tanks => tanks.map(tank => <BattleParticipant key={tank.id} tank={tank} />);
    const { rerender } = render(<>{cards([first, second])}</>);
    const firstCard = screen.getByRole('region', { name: 'Tank 1 live state' });
    const secondCard = screen.getByRole('region', { name: 'Tank 2 live state' });
    const firstToggle = within(firstCard).getByRole('button');
    const secondToggle = within(secondCard).getByRole('button');
    fireEvent.click(firstToggle);
    expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
    expect(secondToggle).toHaveAttribute('aria-expanded', 'true');
    first.takeDamage();
    rerender(<>{cards([second, first])}</>);
    expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
    expect(secondToggle).toHaveAttribute('aria-expanded', 'true');
    expect(property(firstCard, 'health')).toHaveTextContent('2 / 3');
    fireEvent.click(secondToggle);
    first.takeDamage(2);
    rerender(<>{cards([second, first])}</>);
    expect(firstCard).toHaveClass('battle-participant--destroyed');
    expect(within(firstCard).getByText('Destroyed')).toBeVisible();
    expect(firstToggle).toHaveAttribute('aria-expanded', 'false');
    expect(secondToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(firstToggle);
    expect(property(firstCard, 'health')).toBeVisible();
    expect(property(firstCard, 'health')).toHaveTextContent('0 / 3');
    expect(secondToggle).toHaveAttribute('aria-expanded', 'false');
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
    expect(within(destroyed).getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    expect(within(destroyed).getByText('Destroyed')).toHaveClass('battle-participant-status--destroyed');
    expect(property(destroyed, 'health')).toBeVisible();
    expect(property(destroyed, 'health')).toHaveTextContent('0 / 3');
    expect(property(destroyed, 'lightningTicks')).toHaveTextContent(/^0$/);
    expect(property(destroyed, 'damageDealt')).toHaveTextContent(/^0$/);
    expect(initial.arena.tanks[0]).toMatchObject({ damageDealt: 0, bulletSpeed: 0.5, lightningTicksRemaining: 0 });
    expect(hit.arena.tanks[0]).toMatchObject({ damageDealt: 1, bulletSpeed: 1, lightningTicksRemaining: 29 });
    expect(engine.getTankScriptStates()[0]).not.toHaveProperty('damageDealt');
  });
});
