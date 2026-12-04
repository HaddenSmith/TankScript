import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';
import { BATTLE_SPEED_PRESETS, LIGHTNING_DURATION_TICKS, POWERUP_SPAWN_INTERVAL_TICKS, validateUserPreferences } from '../../shared/battlePreferences.js';

// Run after npm run build. Preferences use an in-memory fixture; the React UI is real.
const output = new URL('../../coverage/setup-reference-browser/', import.meta.url);
const report = { checks: [], layouts: [] };
const check = name => { report.checks.push(name); console.log('PASS:', name); };
let fixture, server, chrome, page;
let preferences = {};
try {
  fixture = await startTankWorkflowFixture();
  await fetch(fixture.origin + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'UiPolish', email: 'ui@example.test', password: 'abcdefg' }) });
  fixture.tanks.set('speed-test', { id: 'speed-test', name: 'Speed Test', ownerUsername: 'UiPolish',
    language: 'javascript', code: 'rotateRight();', color: '#317d84' });
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: fixture.origin }, '/ws': { target: fixture.origin.replace('http:', 'ws:'), ws: true },
  } }, plugins: [{ name: 'ui-preference-fixture', configurePreviewServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.url !== '/api/auth/preferences') return next();
      response.setHeader('Content-Type', 'application/json');
      if (request.method === 'GET') return response.end(JSON.stringify(preferences));
      let text = ''; for await (const chunk of request) text += chunk;
      const value = JSON.parse(text), error = validateUserPreferences(value);
      if (error) { response.statusCode = 400; return response.end(JSON.stringify({ msg: error })); }
      preferences = { ...preferences, ...value }; response.end(JSON.stringify(preferences));
    });
  } }] });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({ pauseNewTargets: false }); report.browser = chrome.version.Browser;
  page = await chrome.newPage(origin + '/battle');
  const evaluate = expression => page.evaluate(expression);
  const send = (method, params) => chrome.send(method, params, page.target.sessionId);
  async function until(expression) {
    for (let attempt = 0; attempt < 600; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression);
  }
  const click = text => evaluate(`(() => { const node = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(text)}); if (!node) throw Error('Missing button'); node.click(); })()`);
  async function key(name, virtual) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: virtual });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: virtual });
  }
  async function range(position) {
    const point = await evaluate(`(() => { const input = document.querySelector('#battle-speed'); input.scrollIntoView({block:'center',behavior:'instant'}); const r = input.getBoundingClientRect(); return {x:r.left + 8 + (r.width - 16) * ${position} / ${BATTLE_SPEED_PRESETS.length - 1},y:r.top + r.height / 2}; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  async function expectPreset(index) {
    const preset = BATTLE_SPEED_PRESETS[index];
    assert.equal(await evaluate('document.querySelector("#battle-speed").value'), String(index));
    assert.equal(await evaluate('document.querySelector("#battle-speed").getAttribute("aria-valuetext")'),
      `${preset.label} · ${preset.speedValue === 1 ? '1.0' : preset.speedValue} seconds per tick`);
    assert.equal(await evaluate('document.querySelector(".battle-speed-value span").textContent.trim()'), preset.label);
  }
  async function viewport(width) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width <= 390 });
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  }
  async function screenshot(name, selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start',behavior:'instant'})`);
    await mkdir(output, { recursive: true });
    await writeFile(new URL(name + '.png', output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  async function layout(name, width) {
    const size = await evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})');
    assert.ok(size.scrollWidth <= width, JSON.stringify({ name, ...size }));
    report.layouts.push({ name, ...size });
  }
  await until('!!document.querySelector(".battle-setup fieldset:not(:disabled)")');
  await expectPreset(2);
  await evaluate('document.querySelector("#battle-speed").focus()');
  await key('Home', 36); await expectPreset(0);
  for (let index = 1; index < BATTLE_SPEED_PRESETS.length; index++) { await key('ArrowRight', 39); await expectPreset(index); }
  await key('ArrowRight', 39); await expectPreset(5);
  await key('ArrowLeft', 37); await expectPreset(4);
  await key('Home', 36); await key('ArrowLeft', 37); await expectPreset(0);
  await key('End', 35); await expectPreset(5);
  await range(2.2); await expectPreset(2);
  await range(2.8); await expectPreset(3);
  check('Native keyboard direction, endpoints, fractional pointer snapping and default Normal position');

  await evaluate('document.querySelector(\'button[aria-label="Add one Speed Test (UiPolish)"]\').click()');
  await evaluate('document.querySelector(\'button[aria-label="Add one Speed Test (UiPolish)"]\').click()');
  for (const [index, preset] of BATTLE_SPEED_PRESETS.entries()) {
    await range(index); await expectPreset(index);
    await click('Start Battle');
    await until('Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1]) >= 1');
    await click('Pause Battle');
    assert.equal(preferences.battle.battleSpeed, preset.speedValue);
    await click('Reset Battle'); await expectPreset(index);
    await send('Page.reload', {});
    await until('!!document.querySelector(".battle-setup fieldset:not(:disabled)")'); await expectPreset(index);
  }
  check('All six real speed selections save numeric values, run, reset and restore after page refresh');
  for (const width of [1440, 768, 390, 375, 320]) {
    await viewport(width);
    for (const [index, preset] of BATTLE_SPEED_PRESETS.entries()) { await range(index); await expectPreset(index); await layout(preset.label, width); }
    await screenshot('battle-' + width, '.battle-config-grid');
  }
  check('Battle controls at desktop, tablet and 320–390px mobile widths, with every speed');

  await evaluate('document.querySelector(\'header nav a[href="/tank-editor"]\').click()');
  await until('!!document.querySelector("#tank-language")');
  for (const [name, id] of [['JavaScript', 'javascript'], ['TypeScript', 'typescript'], ['Python', 'python']]) {
    await evaluate('document.querySelector("#tank-language").click()');
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(node => node.textContent === ${JSON.stringify(name)}).click()`);
    await until(`document.querySelector('[data-mode-id]')?.getAttribute('data-mode-id') === ${JSON.stringify(id)}`);
    for (const width of [1440, 768, 390, 320]) {
      await viewport(width); await layout(id + ' reference', width);
      assert.equal(await evaluate('document.querySelectorAll(".tank-reference-state dt").length'), 15);
      assert.equal(await evaluate('document.querySelectorAll("section[aria-labelledby=actions-heading] dt").length'), 7);
      assert.equal(await evaluate('document.querySelectorAll(".tank-reference-example-grid pre").length'), 2);
      const state = await evaluate('document.querySelector(".tank-reference-state").textContent');
      assert.ok(state.includes(`N+1 through N+${LIGHTNING_DURATION_TICKS}`));
      assert.ok(state.includes(`replenished every ${POWERUP_SPAWN_INTERVAL_TICKS} game ticks`));
      const compact = await evaluate(`(() => {
        const entries = [...document.querySelectorAll('.tank-reference-state dl > div')];
        return entries.every(node => {
          const r = node.getBoundingClientRect(), code = node.querySelector('dt code').getBoundingClientRect();
          const next = node.nextElementSibling;
          return code.right <= r.right + 1 && (!next || next.getBoundingClientRect().top - r.bottom <= 9);
        });
      })()`);
      assert.ok(compact, 'Property entries overflow or have large vertical gaps');
      assert.equal(await evaluate(`(() => {
        const action = getComputedStyle(document.querySelector('section[aria-labelledby=actions-heading] dl > div'));
        const state = getComputedStyle(document.querySelector('.tank-reference-state dl > div'));
        return action.backgroundColor === state.backgroundColor && action.padding === state.padding && action.border === state.border;
      })()`), true);
      assert.equal(await evaluate('document.querySelectorAll(".tank-reference-snapshot .code-token--api").length'), 4);
      assert.ok(await evaluate('document.querySelector(".tank-reference-snapshot figcaption").textContent.includes("illustrative, not live")'));
      await screenshot(`state-${id}-${width}`, '.tank-reference-state');
      await screenshot(`examples-${id}-${width}`, '.tank-reference-examples');
    }
    check(`${name}: complete API, compact property cards, matching action cards, timing notes, illustrative snapshot and examples`);
  }
  report.unexpectedErrors = chrome.errors.filter(error => !(error.method === 'Network.loadingFailed' && error.canceled));
  assert.deepEqual(report.unexpectedErrors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; console.error(error); process.exitCode = 1;
} finally {
  await chrome?.close(); await server?.close(); await fixture?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
