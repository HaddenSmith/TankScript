import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';
import { BATTLE_SPEED_OPTIONS } from '../../shared/battlePreferences.js';

// Run after npm run build: node tests/browser/battleParticipants.mjs
// Local account fixtures; real BattleEngine and language workers.
const output = new URL('../../coverage/battle-participants-browser/', import.meta.url);
const report = { layouts: [] };
let fixture, server, chrome;
try {
  fixture = await startTankWorkflowFixture();
  await fetch(fixture.origin + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'CardsTest', email: 'cards@example.test', password: 'local-test-password' }) });
  for (const [id, name, language, color, code] of [
    ['js', 'Collector', 'javascript', '#317d84', 'if (tankLightningTicksRemaining === 0 && tankPosition.x === 1 && tankPosition.y === 1) moveUp(); else if (tankPosition.y === 0) moveDown(); else shoot();'],
    ['ts', 'Typed sentinel', 'typescript', '#7952a3', 'const ready: boolean = true; if (ready) rotateRight();'],
    ['py', 'Python scout', 'python', '#d97927', 'move_left()'],
    ['long', 'LongTankNameWithoutSpacesForLayoutChecks', 'javascript', '#317d84', 'rotateRight();'],
  ]) fixture.tanks.set(id, { id, name, language, color, code, ownerUsername: 'CardsTest' });
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: fixture.origin }, '/ws': { target: fixture.origin.replace('http:', 'ws:'), ws: true },
  } } });
  chrome = await launchChrome({ pauseNewTargets: false });
  report.browser = chrome.version.Browser;
  const page = await chrome.newPage('http://127.0.0.1:' + server.httpServer.address().port + '/battle');
  const evaluate = expression => page.evaluate(expression);
  const send = (method, params) => chrome.send(method, params, page.target.sessionId);
  async function until(expression) {
    for (let attempt = 0; attempt < 1200; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-1500)'));
  }
  const click = label => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(label)}); if (!button) throw Error('Missing button'); button.click(); })()`);
  const toggle = id => `document.querySelector('[aria-label="Tank ${id} live state"] .battle-participant-toggle')`;
  const details = id => `document.getElementById(${toggle(id)}.getAttribute('aria-controls'))`;
  async function key(key, code, windowsVirtualKeyCode) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, text: key === 'Enter' ? '\r' : ' ' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
  }
  async function screenshot(name, width) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width <= 390 });
    await evaluate('document.fonts.ready');
    await evaluate('document.querySelector(".battle-info-panel").scrollIntoView({behavior:"instant",block:"start"})');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
    assert.ok(await evaluate('[...document.querySelectorAll(".battle-participant")].every(card => card.scrollWidth <= card.clientWidth)'));
    await mkdir(output, { recursive: true });
    await writeFile(new URL(`${name}-${width}.png`, output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  const tick = 'Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])';
  await until('!!document.querySelector("#enable-powerups") && !document.querySelector("#enable-powerups").disabled');
  for (const name of ['Collector (CardsTest)', 'Typed sentinel (CardsTest)', 'Python scout (CardsTest)', 'Firefly (Easy)']) {
    await evaluate(`document.querySelector(${JSON.stringify(`button[aria-label="Add one ${name}"]`)}).click()`);
  }
  await evaluate('document.querySelector("#enable-powerups").click(); window.originalRandom = Math.random; Math.random = () => 0;');
  await click('Start Battle');
  await until(tick + ' >= 1');
  await evaluate('Math.random = window.originalRandom');
  await click('Pause Battle');
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant-toggle[aria-expanded=true]").length'), 4);
  const expandedHeight = await evaluate(`${toggle(3)}.closest('.battle-participant').getBoundingClientRect().height`);
  await evaluate(`${toggle(3)}.focus()`);
  await key('Enter', 'Enter', 13);
  await until(`${toggle(3)}.getAttribute('aria-expanded') === 'false'`);
  assert.equal(await evaluate(`${details(3)}.hidden`), true);
  assert.ok(await evaluate(`${toggle(3)}.closest('.battle-participant').getBoundingClientRect().height`) < expandedHeight * 0.65);
  assert.equal(await evaluate(`${toggle(3)}.querySelector('.battle-participant-status').textContent.trim()`), 'Alive');
  assert.equal(await evaluate(`getComputedStyle(${toggle(3)}).cursor`), 'pointer');
  assert.equal(await evaluate(`getComputedStyle(${toggle(3)}).outlineStyle`), 'solid');
  await evaluate(`${toggle(2)}.focus()`);
  await key(' ', 'Space', 32);
  await until(`${toggle(2)}.getAttribute('aria-expanded') === 'false'`);
  assert.equal(await evaluate(`${toggle(1)}.getAttribute('aria-expanded')`), 'true');
  await click('Resume Battle');
  await until(tick + ' >= 14');
  await click('Pause Battle');
  await evaluate(`window.cardProperty = (card, name) => [...card.querySelectorAll('dt')].find(node => node.textContent === name).nextElementSibling.textContent.trim();`);
  report.cards = await evaluate(`[...document.querySelectorAll('.battle-participant')].map(card => ({
    name: card.querySelector('.battle-participant-name').textContent, status: card.querySelector('.battle-participant-status').textContent.trim(),
    language: card.querySelector('img').alt, damageDealt: Number(cardProperty(card, 'damageDealt')),
    lightningTicks: Number(cardProperty(card, 'lightningTicks')), bulletSpeed: cardProperty(card, 'bulletSpeed'),
  }))`);
  assert.equal(report.cards.length, 4);
  assert.deepEqual(report.cards.map(card => card.language), ['JavaScript', 'TypeScript', 'Python', 'JavaScript']);
  assert.equal(report.cards[3].name, 'Firefly (Easy)');
  assert.ok(report.cards[0].damageDealt > 0);
  assert.ok(report.cards[0].lightningTicks > 0);
  assert.equal(report.cards[0].bulletSpeed, '1 cells per tick');
  assert.equal(report.cards[2].status, 'Destroyed');
  assert.equal(report.cards[2].lightningTicks, 0);
  assert.equal(report.cards[2].bulletSpeed, '0.5 cells per tick');
  assert.equal(await evaluate(`${toggle(2)}.getAttribute('aria-expanded')`), 'false');
  assert.equal(await evaluate(`${toggle(3)}.getAttribute('aria-expanded')`), 'false');
  assert.equal(await evaluate(`${toggle(3)}.querySelector('img').alt`), 'Python');
  assert.ok(await evaluate(`${toggle(3)}.querySelector('.battle-roster-swatch').getBoundingClientRect().width > 0`));
  for (const width of [1280, 390, 320]) await screenshot('collapsed', width);
  await evaluate(`${toggle(2)}.click(); ${toggle(3)}.click()`);
  await mkdir(output, { recursive: true });
  for (const width of [1280, 768, 390, 320]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width <= 390 }, page.target.sessionId);
    await evaluate('document.fonts.ready');
    await evaluate('document.querySelector(".battle-info-panel").scrollIntoView({behavior:"instant",block:"start"})');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
    const cards = await evaluate(`(() => {
      const panel = document.querySelector('.battle-info-panel');
      const cards = [...panel.querySelectorAll('.battle-participant')];
      return cards.map(card => ({
        width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height,
        background: getComputedStyle(card).backgroundColor,
        columns: getComputedStyle(card.querySelector('dl')).gridTemplateColumns.split(' ').length,
        wrappedProperties: [...card.querySelectorAll('dl > div')].filter(row =>
          row.querySelector('dd').getBoundingClientRect().top - row.querySelector('dt').getBoundingClientRect().top > 2).length,
        overflows: card.scrollWidth > card.clientWidth || card.querySelector('dl').scrollWidth > card.querySelector('dl').clientWidth,
        logoLoaded: card.querySelector('img').complete && card.querySelector('img').naturalWidth > 0,
      }));
    })()`);
    assert.ok(cards.every(card => !card.overflows && card.logoLoaded && card.wrappedProperties === 0));
    assert.notEqual(cards[0].background, cards[2].background);
    if (width === 1280) assert.ok(cards.every(card => card.columns === 2));
    if (width === 320) assert.ok(cards.every(card => card.columns === 1));
    report.layouts.push({ width, cards });
    await writeFile(new URL(`cards-${width}.png`, output), Buffer.from((await page.screenshot()).data, 'base64'));
    // The desktop panel scrolls independently; also capture the destroyed Python card.
    if (width === 1280) {
      await evaluate('document.querySelectorAll(".battle-participant")[2].scrollIntoView({behavior:"instant",block:"center"})');
      await writeFile(new URL('destroyed-1280.png', output), Buffer.from((await page.screenshot()).data, 'base64'));
    }
  }
  assert.equal(await evaluate('!!document.querySelector(".alert-danger")'), false);
  await evaluate(`${toggle(1)}.click()`);
  await click('Edit Setup');
  await click('Start Battle');
  await until(tick + ' >= 1'); await click('Pause Battle');
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant-toggle[aria-expanded=true]").length'), 4);
  await click('Reset Battle');
  await until('document.querySelectorAll(\'iframe[title="Python execution"]\').length === 0');
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant").length'), 0);
  await evaluate('window.previousCardDocument = true');
  await send('Page.reload', {});
  await until('!window.previousCardDocument && !!document.querySelector(\'button[aria-label="Add one LongTankNameWithoutSpacesForLayoutChecks (CardsTest)"]:not(:disabled)\')');
  await evaluate(`const size = document.querySelector('#arena-size'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(size, '20'); size.dispatchEvent(new Event('input', {bubbles:true}));`);
  await evaluate(`const speed = document.querySelector('#battle-speed'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(speed, '${BATTLE_SPEED_OPTIONS.indexOf(0.125)}'); speed.dispatchEvent(new Event('input', {bubbles:true}));`);
  for (let count = 0; count < 10; count++) await evaluate('document.querySelector(\'button[aria-label="Add one LongTankNameWithoutSpacesForLayoutChecks (CardsTest)"]\').click()');
  await evaluate('document.querySelector(\'button[aria-label="Add one Checkmate (Overkill)"]\').click(); document.querySelector(\'button[aria-label="Add one Typed sentinel (CardsTest)"]\').click()');
  await click('Start Battle'); await until(tick + ' >= 1'); await click('Pause Battle');
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant-toggle[aria-expanded=true]").length'), 12);
  for (const id of [2, 4, 6, 8, 10, 12]) await evaluate(`${toggle(id)}.click()`);
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant-toggle[aria-expanded=false]").length'), 6);
  for (const width of [1280, 768, 390, 320]) await screenshot('twelve-tanks', width);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await evaluate(`${toggle(2)}.scrollIntoView({behavior:'instant',block:'center'})`);
  const touchPoint = await evaluate(`(() => { const box = ${toggle(2)}.getBoundingClientRect(); return {x: box.left + box.width / 2, y: box.top + box.height / 2}; })()`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchPoint, id: 0 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await until(`${toggle(2)}.getAttribute('aria-expanded') === 'true'`);
  const pausedTick = await evaluate(tick);
  await click('Resume Battle'); await until(tick + ' >= ' + (pausedTick + 3)); await click('Pause Battle');
  assert.equal(await evaluate('document.querySelectorAll(".battle-participant-toggle[aria-expanded=false]").length'), 5);
  assert.ok(await evaluate('document.querySelector(\'[aria-label="Tank 11 live state"]\').textContent.includes("Checkmate (Overkill)")'));
  await click('Reset Battle'); await click('Start Battle');
  await until('document.querySelectorAll(".battle-participant-toggle[aria-expanded=true]").length === 12');
  await click('Reset Battle');
  const unexpected = chrome.errors.filter(error => !(error.method === 'Network.loadingFailed' && (error.canceled || error.errorText === 'net::ERR_ABORTED')));
  assert.deepEqual(unexpected, []);
  assert.equal(chrome.network.some(resource => resource.status >= 400), false);
  report.status = 'PASS';
  console.log('PASS: real JS/TS/Python cards, independent collapse through damage/death, native keyboard/touch, desktop/mobile, direct restart/reset and twelve-tank layouts');
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; process.exitCode = 1; console.error(error);
} finally {
  if (chrome) { report.browserErrors = chrome.errors; await chrome.close(); }
  await server?.close(); await fixture?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
