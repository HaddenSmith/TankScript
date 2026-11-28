import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { readMongoUri } from '../../backend/mongoConfig.js';
import { startLiveService, stopLiveService } from '../helpers/liveService.cjs';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';

// Real production UI/Express, with accounts and preferences in a disposable database only.
const databaseName = 'tankscript_test_' + randomBytes(10).toString('hex');
const safeDatabase = /^tankscript_test_[a-f0-9]{20}$/;
assert.ok(safeDatabase.test(databaseName));
process.env.TANKSCRIPT_DB_NAME = databaseName;
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoClient } = require('mongodb');
const output = new URL('../../coverage/editor-preferences-browser/', import.meta.url);
const report = { checks: [] };
const check = name => { report.checks.push(name); console.log('PASS:', name); };
let client, server, chrome, databaseReady = false;
let failNextRead = false, failNextSave = false;
let delayNextRead = false, releaseRead;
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
  const ts = await tank(first, 'Preference TS', 'typescript', 'const ready: boolean = true; if (ready) rotateRight();');
  const py = await tank(first, 'Preference Python', 'python', 'rotate_right()');
  const other = await tank(second, 'Other tank', 'javascript', 'moveDown();');
  const stored = async user => (await client.db(databaseName).collection('users').findOne({ email: user.email }, { projection: { preferences: 1 } }))?.preferences;
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: backend }, '/ws': { target: backend.replace('http:', 'ws:'), ws: true },
  } }, plugins: [{ name: 'test-preference-failures', configurePreviewServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url === '/api/auth/preferences' && ((request.method === 'GET' && failNextRead) || (request.method === 'PUT' && failNextSave))) {
        if (request.method === 'GET') failNextRead = false; else failNextSave = false;
        response.writeHead(503, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ msg: 'Test connection failure.' })); return;
      }
      if (request.url === '/api/auth/preferences' && request.method === 'GET' && delayNextRead) {
        delayNextRead = false; releaseRead = next; return;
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
  async function logout() {
    await click('Log out'); await until('!!document.querySelector(\'header nav a[href="/login"]\')');
  }
  const selected = name => until('document.querySelector("#saved-tank-selected")?.textContent===' + JSON.stringify(name));
  async function choose(tank) {
    await evaluate('document.querySelector("#saved-tank").click()');
    await evaluate('document.querySelector("#saved-tank-menu button[value=\\"' + tank.id + '\\"]").click()');
    await selected(tank.name);
  }
  async function savedId(user, id) {
    for (let attempt = 0; attempt < 160; attempt++) {
      if ((await stored(user))?.editor?.lastOpenedTankId === id) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Selection did not persist');
  }
  const source = code => until('document.querySelector(\'input[name="tank-code"]\')?.value.replaceAll("\\r\\n","\\n")===' + JSON.stringify(code));
  const editorAsset = (await readdir(new URL('../../dist/assets/', import.meta.url))).find(name => /^editor\.api-.*\.js$/.test(name));
  async function editSource(code) {
    await evaluate('import("/assets/' + editorAsset + '").then(module=>{const api=Object.values(module).find(value=>value&&typeof value.getEditors==="function");' +
      'api.getEditors().find(editor=>editor.getDomNode()?.isConnected).getModel().setValue(' + JSON.stringify(code) + ');})');
    await source(code);
  }
  await login(first);
  assert.equal(await stored(first), undefined);
  await until('!document.querySelector("#saved-tank").disabled');
  assert.equal(await evaluate('document.querySelector("#tank-name").value'), '');
  await choose(js); await source(js.code); await savedId(first, js.id);
  await choose(ts); await source(ts.code); await savedId(first, ts.id);
  await choose(py); await source(py.code); await savedId(first, py.id);
  await chrome.send('Page.reload', {}, page.target.sessionId); await selected(py.name); await source(py.code);
  check('Existing account defaults and JS/TS/Python selections; refresh restores saved Python source');
  await evaluate('document.querySelector(\'header nav a[href="/about"]\').click()');
  await until('!!document.querySelector(".about-page")');
  await evaluate('document.querySelector(\'header nav a[href="/tank-editor"]\').click()');
  await selected(py.name); await source(py.code);
  await range('tank-name', 'Renamed Python'); await editSource('shoot()'); await click('Update Tank');
  await until('document.body.innerText.includes("Renamed Python was updated")');
  await savedId(first, py.id);
  await chrome.send('Page.reload', {}, page.target.sessionId); await selected('Renamed Python'); await source('shoot()');
  check('Returning from another page restores selection; rename/edit retains the stable ID and saved source');
  await until('!!document.querySelector(".monaco-editor")');
  for (const width of [1280, 390]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width === 390 }, page.target.sessionId);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'), false);
    await mkdir(output, { recursive: true });
    await writeFile(new URL('editor-' + width + '.png', output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  check('Desktop/mobile layouts retain selection without horizontal overflow');
  await click('Start New Tank'); await savedId(first, null);
  await range('tank-name', 'Created in browser');
  await evaluate('document.querySelector("#tank-language").click()');
  await evaluate('[...document.querySelectorAll("#tank-language-menu button")].find(button=>button.textContent.trim()==="Python").click()');
  await until('!!document.querySelector(".monaco-editor")');
  await editSource('rotate_left()'); await click('Save New Tank');
  await until('document.body.innerText.includes("Created in browser was saved")');
  let newId;
  for (let attempt = 0; attempt < 160; attempt++) {
    newId = (await stored(first)).editor.lastOpenedTankId;
    if (newId) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(typeof newId, 'string'); assert.notEqual(newId, py.id);
  await chrome.send('Page.reload', {}, page.target.sessionId);
  await selected('Created in browser'); await source('rotate_left()');
  await evaluate('setTimeout(()=>[...document.querySelectorAll("button")].find(button=>button.textContent.trim()==="Delete Tank").click(),0)');
  await new Promise(resolve => setTimeout(resolve, 100));
  await chrome.send('Page.handleJavaScriptDialog', { accept: true }, page.target.sessionId);
  await until('document.body.innerText.includes("Created in browser was deleted")'); await savedId(first, null);
  check('Start New clears selection; create remembers the new ID; successful deletion clears it');
  await choose(js); await savedId(first, js.id);
  failNextSave = true; await choose(ts); await until('document.body.innerText.includes("Could not remember")');
  assert.equal((await stored(first)).editor.lastOpenedTankId, js.id);
  await editSource('const draft: number = 42; shoot();');
  failNextRead = true; await chrome.send('Page.reload', {}, page.target.sessionId);
  await until('document.body.innerText.includes("Could not restore")');
  assert.equal(await evaluate('document.querySelector("#tank-name").value'), '');
  delayNextRead = true; await chrome.send('Page.reload', {}, page.target.sessionId);
  await until('!!document.querySelector("#tank-name")');
  await range('tank-name', 'Do not replace my draft');
  for (let attempt = 0; !releaseRead && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(typeof releaseRead, 'function'); releaseRead(); releaseRead = null;
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(await evaluate('document.querySelector("#tank-name").value'), 'Do not replace my draft');
  check('Failed requests preserve editing; a late restore does not overwrite a new draft');
  for (const id of [other.id, 'deleted-tank']) {
    await client.db(databaseName).collection('users').updateOne({ email: first.email }, { $set: { 'preferences.editor.lastOpenedTankId': id } });
    await chrome.send('Page.reload', {}, page.target.sessionId);
    await until('!!document.querySelector("#saved-tank") && !document.querySelector("#saved-tank").disabled');
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(await evaluate('document.querySelector("#tank-name").value'), '');
  }
  check('Foreign and missing saved IDs fall back to the blank editor');
  await choose(js); await savedId(first, js.id);
  await logout(); await login(second);
  await choose(other); await savedId(second, other.id); await source(other.code);
  await logout(); await login(first); await selected(js.name); await source(js.code);
  assert.equal((await stored(second)).editor.lastOpenedTankId, other.id);
  check('Logout/login and account switching restore only the authenticated player’s selection');
  report.browserErrors = chrome.errors;
  assert.deepEqual(chrome.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.name?.startsWith('Mongo') ? 'MongoDB verification failed; connection details suppressed.' : error.stack;
  console.error(report.failure); process.exitCode = 1;
} finally {
  releaseRead?.();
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
