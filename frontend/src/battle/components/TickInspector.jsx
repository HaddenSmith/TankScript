import { memo, useState } from 'react';
import { CODE_COLOR_STYLES } from '../../components/codePalette.js';

export function TickInspector({ history }) {
  return (
    <section className="tick-inspector" aria-labelledby="tick-inspector-heading" style={CODE_COLOR_STYLES}>
      <p className="battle-label">COMMAND HISTORY</p>
      <h2 id="tick-inspector-heading">Tick Inspector</h2>
      <p className="tick-inspector-help">Attempted actions, newest tick first. History stays in this page until reset or navigation.</p>
      <div className="tick-inspector-history">
        {history.length > 0 ? history.map(entry => <TickEntry key={entry.tick} entry={entry} />) : (
          <p className="tick-inspector-empty">No completed ticks yet. Start a battle to inspect its actions.</p>
        )}
      </div>
    </section>
  );
}

// Older entries never change. Keep their expansion state when a new tick arrives.
const TickEntry = memo(function TickEntry({ entry }) {
  const [expanded, setExpanded] = useState(false);
  const contentId = `tick-${entry.tick}-actions`;

  return (
    <div className="tick-inspector-entry">
      <button
        type="button"
        className="tick-inspector-toggle"
        aria-label={`Tick ${entry.tick} actions`}
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded(!expanded)}
      >
        <span className="tick-inspector-caret" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        <span className="tick-inspector-action">tick</span>{' '}
        <span className="tick-inspector-number">{entry.tick}</span>
        <span className="tick-inspector-punctuation">{expanded ? ': {' : ': { … }'}</span>
      </button>
      <div id={contentId} hidden={!expanded}>
        {expanded && <>
          <div className="tick-inspector-actions">
            {entry.actions.map((tank, index) => (
              <div className="tick-inspector-row" key={tank.tankId}>
                <span className="tick-inspector-key">{JSON.stringify(`${tank.tankName ?? 'Unnamed tank'} #${tank.tankId}`)}</span>
                <span className="tick-inspector-punctuation">: </span>
                {tank.error ? <>
                  <span className="tick-inspector-punctuation">{'{ '}</span>
                  <span className="tick-inspector-key">"error"</span>{': '}
                  <span className="tick-inspector-error">{JSON.stringify(tank.error.code)}</span>
                  <span className="tick-inspector-punctuation">{' }'}</span>
                </> : tank.action ? (
                  <span className="tick-inspector-action">"{tank.action}"</span>
                ) : <span className="tick-inspector-null">null</span>}
                {index < entry.actions.length - 1 && <span className="tick-inspector-punctuation">,</span>}
                {tank.error && <span className="tick-inspector-comment"> // {tank.error.message ?? tank.error.code}</span>}
                {!tank.error && !tank.action && <span className="tick-inspector-comment"> // no action</span>}
              </div>
            ))}
          </div>
          <p className="tick-inspector-close tick-inspector-punctuation">{'}'}</p>
        </>}
      </div>
    </div>
  );
});
