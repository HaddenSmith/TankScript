import { useState } from 'react';
import { TankLanguageLogo } from '../../components/TankLanguageLogo.jsx';

export function BattleParticipant({ tank, language }) {
  const [expanded, setExpanded] = useState(true);
  const isAlive = tank.health > 0;
  const contentId = `tank-${tank.id}-stats`;

  return (
    <section
      className={`battle-participant ${
        isAlive ? 'battle-participant--alive' : 'battle-participant--destroyed'
      }`}
      aria-label={`Tank ${tank.id} live state`}
    >
      <h3>
        <button
          type="button"
          className="battle-participant-toggle"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded(!expanded)}
        >
          <span className="battle-participant-heading">
            <TankLanguageLogo language={language} />
            <span>Tank #{tank.id}</span>
            <span
              className="battle-roster-swatch"
              style={{ backgroundColor: tank.color }}
              title={`Tank color: ${tank.color}`}
              aria-hidden="true"
            />
            <span className={`battle-participant-status ${
              isAlive ? 'battle-participant-status--alive' : 'battle-participant-status--destroyed'
            }`}>
              {isAlive ? 'Alive' : 'Destroyed'}
            </span>
            <span className="battle-participant-caret" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          </span>
          <span className="battle-participant-name">{tank.name ?? '—'}</span>
        </button>
      </h3>
      <div id={contentId} hidden={!expanded}>
        <dl className="battle-participant-stats">
          <div title="Current / maximum health">
            <dt>health</dt><dd>{tank.health} / {tank.maxHealth}</dd>
          </div>
          <div><dt>kills</dt><dd>{tank.killCount}</dd></div>
          <div><dt>damageDealt</dt><dd>{tank.damageDealt}</dd></div>
          <div><dt>direction</dt><dd>{tank.rotation}°</dd></div>
          <div><dt>position</dt><dd>[{tank.x}, {tank.y}]</dd></div>
          <div>
            <dt>color</dt>
            <dd>
              <span
                className="battle-roster-swatch"
                style={{ backgroundColor: tank.color }}
                aria-hidden="true"
              />
              {' '}{tank.color}
            </dd>
          </div>
          <div title="Lightning ticks remaining, measured in game ticks">
            <dt>lightningTicks</dt><dd>{tank.lightningTicksRemaining}</dd>
          </div>
          <div title="Cells per game tick. Applies to future shots; existing bullets keep their original speed.">
            <dt>bulletSpeed</dt>
            <dd>{tank.bulletSpeed}<span className="visually-hidden"> cells per tick</span></dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
