import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { readMongoUri } from '../../backend/mongoConfig.js';
import { startLiveService, stopLiveService } from '../helpers/liveService.cjs';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { BATTLE_SPEED_OPTIONS } from '../../shared/battlePreferences.js';

// Real production UI/Express, with accounts and preferences in a disposable database only.
const databaseName = 'tankscript_test_' + randomBytes(10).toString('hex');
const safeDatabase = /^tankscript_test_[a-f0-9]{20}$/;
assert.ok(safeDatabase.test(databaseName));
process.env.TANKSCRIPT_DB_NAME = databaseName;
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient } = require('mongodb');
const output = new URL('../../coverage/preferences-browser/', import.meta.url);
const report = { checks: [] };
const check = name => { report.checks.push(name); console.log('PASS:', name); };
let client, server, chrome, databaseReady = false;
let failNextRead = false, failNextSave = false;
try {
  client = new MongoClient(await readMongoUri(process.env.TANKSCRIPT_DB_CONFIG));
  await client.connect();
  await client.db(databaseName).command({ ping: 1 }); databaseReady = true;
  const backend = await startLiveService({ nodeEnv: 'production' });
  const suffix = randomBytes(5).toString('hex');
  async function account(prefix) {
    const user = { username: prefix + '_' + suffix, email: prefix + '-' + suffix + '@example.test', password: 'local-test-password' };
    const response = await fetch(backend + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(user) });
    assert.equal(response.status, 201);
    return { ...user, cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const first = await account('PrefFirst'), second = await account('PrefSecond');
  async function tank(owner, name, language, code) {
    const response = await fetch(backend + '/api/tanks', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
      body: JSON.stringify({ tank: { name, language, code, color: '#317d84' } }) });
    assert.equal(response.status, 201); return response.json();
  }
  const js = await tank(first, 'Preference JS', 'javascript', 'rotateRight();');
  const ts = await tank(second, 'Preference TS', 'typescript', 'const ready: boolean = true; if (ready) rotateRight();');
  const py = await tank(first, 'Preference Python', 'python', 'rotate_right()');
  const stored = async user => (await client.db(databaseName).collection('users').findOne({ email: user.email }, { projection: { preferences: 1 } }))?.preferences;
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: backend }, '/ws': { target: backend.replace('http:', 'ws:'), ws: true },
  } }, plugins: [{ name: 'test-preference-failures', configurePreviewServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url === '/api/auth/preferences' && ((request.method === 'GET' && failNextRead) || (request.method === 'PUT' && failNextSave))) {
        if (request.method === 'GET') failNextRead = false; else failNextSave = false;
        response.writeHead(503, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ msg: 'Test connection failure.' })); return;
      }
      next();
    });
  } }] });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({ pauseNewTargets: false }); report.browser = chrome.version.Browser;
  const page = await chrome.newPage(origin + '/login');
  const evaluate = expression => page.evaluate(expression);
  async function until(expression) {
    for (let attempt = 0; attempt < 1200; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-1800)'));
  }
  const click = text => evaluate(`(() => {
    const button=[...document.querySelectorAll('button')].find(node=>node.textContent.trim()===${JSON.stringify(text)});
    if(!button)throw Error('Missing button: '+${JSON.stringify(text)}); button.click();
  })()`);
  const range = (id, value) => evaluate(`(() => { const input=document.getElementById(${JSON.stringify(id)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  async function login(user) {
    await chrome.send('Page.navigate', { url: origin + '/login' }, page.target.sessionId);
    await until('!!document.querySelector("#username")');
    await range('username', user.username); await range('password', user.password);
    await evaluate('document.querySelector(".login-panel form").requestSubmit()');
    await until('!!document.querySelector(".tank-editor-page")');
    await new Promise(resolve => setTimeout(resolve, 2100));
  }
  async function openBattle() {
    await evaluate('document.querySelector(\'header nav a[href="/battle"]\').click()');
    await ready();
  }
  async function logout() {
    await click('Log out');
    await until('!!document.querySelector(\'header nav a[href="/login"]\')');
  }
  async function ready() { await until('!!document.querySelector(".battle-setup fieldset:not(:disabled)")'); }
  const add = name => evaluate(`document.querySelector('button[aria-label=${JSON.stringify('Add one ' + name)}]').click()`);
  async function setup() {
    return evaluate(`({arenaSize:Number(document.querySelector('#arena-size').value),startingHealth:Number(document.querySelector('#starting-health').value),
      speed:${JSON.stringify(BATTLE_SPEED_OPTIONS)}[Number(document.querySelector('#battle-speed').value)],walls:document.querySelector('#enable-walls').checked,powerups:document.querySelector('#enable-powerups').checked,
      counts:[...document.querySelectorAll('.battle-tank-quantity output')].filter(node=>Number(node.textContent)>0).map(node=>node.getAttribute('aria-label'))})`);
  }
  await login(first); await openBattle();
  assert.equal(await stored(first), undefined);
  await range('arena-size', 16); await range('starting-health', 5); await range('battle-speed', BATTLE_SPEED_OPTIONS.indexOf(0.25));
  await evaluate('document.querySelector("#enable-walls").click()');
  await evaluate('document.querySelector("#enable-powerups").click()');
  for (const name of ['Firefly (Easy)', 'Firefly (Easy)', `Preference JS (${first.username})`, `Preference JS (${first.username})`,
    `Preference TS (${second.username})`, `Preference Python (${first.username})`]) await add(name);
  assert.equal(await stored(first), undefined, 'No write before Start Battle');
  await click('Start Battle');
  await until('Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])>=1');
  await click('Pause Battle');
  const references = ['builtin:easy', 'builtin:easy', ...[js, js, ts, py].map(tank => 'saved:' + JSON.stringify([tank.ownerUsername, tank.id]))];
  const expected = { battle: { arenaSize: 16, startingHealth: 5, battleSpeed: 0.25, enableWalls: true, enablePowerups: true, lastSelectedTanks: references } };
  assert.deepEqual(await stored(first), expected);
  assert.ok(await evaluate('document.querySelectorAll(".battle-wall").length>0 && document.querySelectorAll(".battle-powerup").length===2'));
  check('Start saves settings and ordered duplicate official/community references; real JS/TS/Python battle with walls and pickups runs');
  await chrome.send('Page.reload', {}, page.target.sessionId); await ready();
  const restored = await setup();
  assert.deepEqual(restored, { arenaSize: 16, startingHealth: 5, speed: 0.25, walls: true, powerups: true,
    counts: [`2 Preference JS (${first.username}) selected`, `1 Preference Python (${first.username}) selected`, `1 Preference TS (${second.username}) selected`, '2 Firefly (Easy) selected'] });
  for (const width of [1280, 390]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width === 390 }, page.target.sessionId);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'), false);
    assert.deepEqual(await setup(), restored);
    await mkdir(output, { recursive: true });
    await writeFile(new URL(`setup-${width}.png`, output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  check('Reload restores all six settings and duplicate counts on desktop/mobile');
  assert.equal(await evaluate(`fetch('/api/tanks/${js.id}',{method:'DELETE'}).then(response=>response.status)`), 204);
  await chrome.send('Page.reload', {}, page.target.sessionId); await ready();
  assert.ok(!(await setup()).counts.some(label=>label.includes('Preference JS')));
  assert.equal(await evaluate('document.body.innerText.includes("no longer available")'), true);
  assert.deepEqual(await stored(first), expected, 'Restoration does not silently overwrite missing references');
  check('Deleted tanks are skipped without altering stored preferences until the next Start');
  failNextSave = true;
  await click('Start Battle');
  await until('document.body.innerText.includes("Could not save your setup")');
  await until('Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])>=1');
  await click('Reset Battle');
  assert.deepEqual(await stored(first), expected);
  failNextRead = true;
  await chrome.send('Page.reload', {}, page.target.sessionId); await ready();
  assert.equal((await setup()).arenaSize, 12);
  assert.equal(await evaluate('document.body.innerText.includes("Could not load your saved setup")'), true);
  assert.deepEqual(await stored(first), expected);
  check('Read failure uses defaults; save failure keeps the battle running and preserves the previous database value');
  await logout(); await login(second); await openBattle();
  assert.deepEqual(await setup(), { arenaSize: 12, startingHealth: 3, speed: 0.5, walls: false, powerups: false, counts: [] });
  await range('arena-size', 8); await range('starting-health', 1); await range('battle-speed', BATTLE_SPEED_OPTIONS.indexOf(0.01));
  await add(`Preference TS (${second.username})`); await add(`Preference TS (${second.username})`);
  await click('Start Battle');
  await until('Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])>=1');
  await click('Pause Battle');
  assert.deepEqual((await stored(second)).battle.lastSelectedTanks, Array(2).fill('saved:' + JSON.stringify([second.username, ts.id])));
  assert.equal((await stored(second)).battle.battleSpeed, 0.01);
  await click('Reset Battle');
  await chrome.send('Page.reload', {}, page.target.sessionId); await ready();
  assert.equal((await setup()).speed, 0.01);
  assert.deepEqual(await stored(first), expected);
  await logout(); await login(first); await openBattle();
  const again = await setup();
  assert.equal(again.arenaSize, 16); assert.equal(again.walls, true); assert.equal(again.powerups, true);
  assert.ok(again.counts.includes('2 Firefly (Easy) selected'));
  check('Logout/login and account switching keep each account’s preferences separate');
  report.browserErrors = chrome.errors;
  assert.deepEqual(chrome.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.name?.startsWith('Mongo') ? 'MongoDB verification failed; connection details suppressed.' : error.stack;
  console.error(report.failure); process.exitCode = 1;
} finally {
  if (chrome) { report.browserErrors = chrome.errors; await chrome.close(); }
  await server?.close(); await stopLiveService();
  if (databaseReady) {
    assert.ok(safeDatabase.test(databaseName));
    await client.db(databaseName).dropDatabase();
  }
  await client?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
