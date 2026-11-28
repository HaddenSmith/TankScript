import { CODE_COLOR_STYLES } from '../components/codePalette.js';

export function HomeCodePreview() {
  return (
    <div className="home-code-window" style={CODE_COLOR_STYLES}>
      <div className="home-code-heading">
        <span>tank.js</span>
        <span>JavaScript example</span>
      </div>
      <pre className="home-code-preview" tabIndex="0" aria-label="JavaScript tank example">
        <code>
          <span className="code-token--comment">// Read the arena. Choose one action.</span>{'\n'}
          <span className="code-token--keyword">const</span>{' enemy = '}
          <span className="code-token--api">allTanks</span>{'.find(tank => tank.id !== '}
          <span className="code-token--api">tankId</span>{' && tank.health > '}
          <span className="code-token--number">0</span>{');\n\n'}
          <span className="code-token--keyword">const</span>{' wallAhead = '}
          <span className="code-token--api">allWalls</span>{'.some(wall =>\n'}
          {'  wall.x === '}<span className="code-token--api">tankPosition</span>{'.x + '}
          <span className="code-token--number">1</span>{' && wall.y === '}
          <span className="code-token--api">tankPosition</span>{'.y\n);\n\n'}
          <span className="code-token--keyword">if</span>{' (enemy && enemy.x > '}
          <span className="code-token--api">tankPosition</span>{'.x && !wallAhead) {\n  '}
          <span className="code-token--api">moveRight</span>{'();\n} '}
          <span className="code-token--keyword">else</span>{' {\n  '}
          <span className="code-token--api">shoot</span>{'();\n}'}
        </code>
      </pre>
      <p className="home-code-note"><span aria-hidden="true" /> Teal names are the TankScript API.</p>
    </div>
  );
}
