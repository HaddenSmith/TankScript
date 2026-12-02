import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';
import { BATTLE_SPEED_OPTIONS } from '../../shared/battlePreferences.js';

// Run after npm run build: node tests/browser/tickInspector.mjs
// Only account/storage requests are fixtures. The engine and all language workers are real.
const output = new URL('../../coverage/tick-inspector-browser/', import.meta.url);
const report = { checks: [] };
const check = text => { report.checks.push(text); console.log('PASS:', text); };
let fixture, server, chrome;
try {
  fixture = await startTankWorkflowFixture();
  await fetch(fixture.origin + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'InspectorTest', email: 'inspector@example.test', password: 'local-test-password' }) });
  for (const [id, name, language, code] of [
    ['js', 'Blocked twin', 'javascript', 'moveRight(); shoot();'],
    ['ts', 'Typed turret', 'typescript', 'const ready: boolean = true; if (ready) rotateLeft(); shoot();'],
    ['py', 'Python scout', 'python', 'move_left()'],
    ['idle', 'Idle', 'typescript', 'const ready: boolean = true;'],
    ['slow', 'Slow', 'javascript', 'while (true) {}'],
    ['broken', 'Broken Python', 'python', 'raise ValueError("example failure")'],
  ]) fixture.tanks.set(id, { id, name, language, code, ownerUsername: 'InspectorTest', color: '#317d84' });
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: fixture.origin }, '/ws': { target: fixture.origin.replace('http:', 'ws:'), ws: true },
  } } });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({ pauseNewTargets: false });
  report.browser = chrome.version.Browser;
  const page = await chrome.newPage(origin + '/battle');
  const send = (method, params) => chrome.send(method, params, page.target.sessionId);
  const evaluate = expression => page.evaluate(expression);
  async function until(expression) {
    for (let attempt = 0; attempt < 1200; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-1800)'));
  }
  const click = text => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw Error('Missing button'); button.click(); })()`);
  const add = name => evaluate(`document.querySelector(${JSON.stringify(`button[aria-label="Add one ${name} (InspectorTest)"]`)}).click()`);
  const range = value => evaluate(`(() => { const input = document.querySelector('#battle-speed'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(String(BATTLE_SPEED_OPTIONS.indexOf(value)))}); input.dispatchEvent(new Event('input', {bubbles:true})); })()`);
  const tick = 'Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])';
  const toggle = number => `document.querySelector('[aria-label="Tick ${number} actions"]')`;
  async function key(key, code, windowsVirtualKeyCode) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode,
      text: key === 'Enter' ? '\r' : ' ' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
  }
  async function screenshot(name, width) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width <= 390 });
    await evaluate('document.fonts.ready');
    await evaluate('document.querySelector(".tick-inspector").scrollIntoView({behavior:"instant",block:"start"})');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
    assert.equal(await evaluate('document.querySelector(".tick-inspector-history").scrollWidth > document.querySelector(".tick-inspector-history").clientWidth'), false);
    await mkdir(output, { recursive: true });
    await writeFile(new URL(`${name}-${width}.png`, output), Buffer.from((await page.screenshot()).data, 'base64'));
  }

  await until('!!document.querySelector("#enable-walls") && !document.querySelector("#enable-walls").disabled');
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), 0);
  await add('Blocked twin'); await add('Blocked twin'); await add('Typed turret'); await add('Python scout');
  await range(0.125);
  await evaluate('document.querySelector("#enable-walls").click(); document.querySelector("#enable-powerups").click(); window.originalRandom = Math.random; Math.random = () => 0;');
  await click('Start Battle');
  await until(tick + ' >= 1');
  await evaluate('Math.random = window.originalRandom');
  await until(tick + ' >= 6');
  await click('Pause Battle');
  const pausedTick = await evaluate(tick);
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), pausedTick);
  assert.equal(await evaluate('[...document.querySelectorAll(".tick-inspector-toggle")].every(button => button.getAttribute("aria-expanded") === "false")'), true);
  await evaluate(`${toggle(1)}.focus()`);
  await key('Enter', 'Enter', 13);
  await until(`${toggle(1)}.getAttribute('aria-expanded') === 'true'`);
  const first = await evaluate('document.querySelector("#tick-1-actions").textContent');
  assert.match(first, /"Blocked twin #1": "moveRight"/);
  assert.match(first, /"Blocked twin #2": "moveRight"/);
  assert.match(first, /"Typed turret #3": "rotateLeft"/);
  assert.match(first, /"Python scout #4": "moveLeft"/);
  assert.doesNotMatch(first, /"shoot"/);
  assert.ok(await evaluate('!!document.querySelector(\'.battle-tank[aria-label="Blocked twin, x 1, y 1, health 3"]\')'));
  await evaluate(`${toggle(5)}.click()`);
  await until(`${toggle(5)}.getAttribute('aria-expanded') === 'true'`);
  assert.doesNotMatch(await evaluate('document.querySelector("#tick-5-actions").textContent'), /Blocked twin #2/);
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(await evaluate(tick), pausedTick);
  for (const width of [1280, 390, 320]) await screenshot('actions', width);
  check('Real JS/TS/Python submissions, first action wins, blocked move, duplicate IDs, destroyed omission, native Enter and responsive layout');

  await click('Resume Battle'); await until(tick + ' >= ' + (pausedTick + 2)); await click('Pause Battle');
  assert.equal(await evaluate(`${toggle(1)}.getAttribute('aria-expanded')`), 'true');
  assert.equal(await evaluate(`${toggle(5)}.getAttribute('aria-expanded')`), 'true');
  assert.equal(await evaluate('document.querySelector(".tick-inspector-toggle").getAttribute("aria-expanded")'), 'false');
  await evaluate(`${toggle(5)}.focus()`); await key(' ', 'Space', 32);
  await until(`${toggle(5)}.getAttribute('aria-expanded') === 'false'`);
  await click('Edit Setup'); await range(0.01); await click('Resume Battle');
  await until('document.body.innerText.includes("Battle Results")');
  report.finalTick = await evaluate(tick);
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), report.finalTick);
  assert.equal(await evaluate(`${toggle(1)}.getAttribute('aria-expanded')`), 'true');
  const count = await evaluate('document.querySelectorAll(".tick-inspector-entry").length');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), count);
  check('Pause/resume records exactly once, preserves independent expansion, native Space collapses, final tick retained and no post-completion ticks');

  await click('Reset Battle');
  await until('document.querySelectorAll(\'iframe[title="Python execution"]\').length === 0');
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), 0);
  await click('Start Battle');
  await until(tick + ' >= 1'); await click('Pause Battle');
  assert.equal(await evaluate(`${toggle(1)}.getAttribute('aria-expanded')`), 'false');
  await send('Page.navigate', { url: origin + '/about' });
  await until('!document.querySelector(".tick-inspector")');
  const navigation = await send('Page.getNavigationHistory');
  await send('Page.navigateToHistoryEntry', { entryId: navigation.entries[navigation.currentIndex - 1].id });
  await until('!!document.querySelector("#enable-walls") && !document.querySelector("#enable-walls").disabled');
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), 0);
  check('Reset, new battle and browser Back clear history and release Python workers');
  await evaluate('window.inspectorPreviousDocument = true');
  await send('Page.reload', {});
  await until('!window.inspectorPreviousDocument && !!document.querySelector(\'button[aria-label="Add one Idle (InspectorTest)"]:not(:disabled)\')');

  await add('Idle'); await add('Slow'); await add('Broken Python'); await range(0.125);
  await click('Start Battle'); await until(tick + ' >= 2'); await click('Pause Battle');
  await evaluate('document.querySelectorAll(".tick-inspector-toggle").forEach(button => button.click())');
  await until('[...document.querySelectorAll(".tick-inspector-toggle")].every(button => button.getAttribute("aria-expanded") === "true")');
  const failures = await evaluate('document.querySelector("#tick-1-actions").textContent');
  assert.match(failures, /"Idle #1": null, \/\/ no action/);
  assert.match(failures, /"Slow #2": \{ "error": "EXECUTION_TIMEOUT" \}/);
  assert.match(failures, /"Broken Python #3": \{ "error": "RUNTIME_ERROR" \}/);
  for (const width of [1280, 390, 320]) await screenshot('errors', width);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await evaluate('document.querySelector(".tick-inspector-toggle").scrollIntoView({behavior:"instant",block:"center"})');
  const touchPoint = await evaluate('(() => { const box = document.querySelector(".tick-inspector-toggle").getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchPoint, id: 0 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await until('document.querySelector(".tick-inspector-toggle").getAttribute("aria-expanded") === "false"');
  assert.equal(await evaluate('!!document.querySelector(".alert-danger")'), false);
  check('Actual infinite-loop timeout, Python runtime error and no-action result displayed separately; native mobile tap collapses an entry');
  await send('Page.reload', {});
  await until('!!document.querySelector(".tick-inspector-empty")');
  assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'), 0);
  const unexpected = chrome.errors.filter(error => !(error.method === 'Network.loadingFailed' && (error.canceled || error.errorText === 'net::ERR_ABORTED')));
  assert.deepEqual(unexpected, []);
  assert.equal(chrome.network.some(resource => resource.status >= 400), false);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; process.exitCode = 1; console.error(error);
} finally {
  if (chrome) { report.browserErrors = chrome.errors; await chrome.close(); }
  await server?.close(); await fixture?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
