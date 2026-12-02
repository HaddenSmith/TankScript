import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';
import { withTestParticipantLimit } from '../helpers/participantLimitPolicy.js';

// Build a real 16-tank policy in ignored output, without editing the normal app policy.
const output = new URL('../../coverage/participant-limits-browser/', import.meta.url);
const dist = fileURLToPath(new URL('dist/', output));
const sharedSource = withTestParticipantLimit(await readFile(new URL('../../shared/battlePreferences.js', import.meta.url), 'utf8'));
const policy = await import('data:text/javascript;base64,' + Buffer.from(sharedSource).toString('base64'));
const policyPlugin = () => ({ name: 'test-participant-policy', enforce: 'pre', transform(source, id) {
  if (id.replaceAll('\\', '/').endsWith('/shared/battlePreferences.js')) return withTestParticipantLimit(source);
} });
const report = { checks: [] };
const check = name => { report.checks.push(name); console.log('PASS:', name); };
let fixture, server, chrome;
let preferences = {};
try {
  await build({ logLevel: 'error', plugins: [policyPlugin()], worker: { plugins: () => [policyPlugin()] },
    build: { outDir: dist, emptyOutDir: true } });
  fixture = await startTankWorkflowFixture();
  await fetch(fixture.origin + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'LimitTest', email: 'limit@example.test', password: 'local-test-password' }) });
  const definitions = [
    ['js', 'Limit JS', 'javascript', 'if (allTanks.length !== 16) throw Error("Roster"); rotateRight();'],
    ['ts', 'Limit TS', 'typescript', 'const count: number = allTanks.length; if (count !== 16) throw Error("Roster"); rotateLeft();'],
    ['py', 'Limit Python', 'python', 'assert len(all_tanks) == 16\nrotate_right()'],
    ['busy', 'Limit Busy', 'javascript', 'if (tankId !== 16) { while (true) {} } rotateRight();'],
  ];
  for (const [id, name, language, code] of definitions) fixture.tanks.set(id, { id, name, language, code, ownerUsername: 'LimitTest', color: '#317d84' });
  server = await preview({ logLevel: 'error', build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: fixture.origin }, '/ws': { target: fixture.origin.replace('http:', 'ws:'), ws: true },
  } }, plugins: [{ name: 'test-preference-storage', configurePreviewServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.url !== '/api/auth/preferences') return next();
      response.setHeader('Content-Type', 'application/json');
      if (request.method === 'GET') return response.end(JSON.stringify(preferences));
      let text = ''; for await (const chunk of request) text += chunk;
      const update = JSON.parse(text);
      const error = policy.validateUserPreferences(update);
      if (error) { response.statusCode = 400; return response.end(JSON.stringify({ msg: error })); }
      preferences = { ...preferences, ...update };
      response.end(JSON.stringify(preferences));
    });
  } }] });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({ pauseNewTargets: false }); report.browser = chrome.version.Browser;
  const page = await chrome.newPage(origin + '/battle');
  const evaluate = expression => page.evaluate(expression);
  async function until(expression) {
    for (let attempt = 0; attempt < 600; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-1200)'));
  }
  const click = text => evaluate('(()=>{const button=[...document.querySelectorAll("button")].find(node=>node.textContent.trim()===' + JSON.stringify(text) + ');if(!button)throw Error("Missing button");button.click()})()');
  const add = name => evaluate('document.querySelector(' + JSON.stringify('button[aria-label="Add one ' + name + ' (LimitTest)"]') + ').click()');
  const range = (id, value) => evaluate('(()=>{const input=document.getElementById(' + JSON.stringify(id) + ');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,' + JSON.stringify(String(value)) + ');input.dispatchEvent(new Event("input",{bubbles:true}))})()');
  const tick = 'Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])';
  await until('!!document.querySelector("#arena-size") && !document.querySelector("#arena-size").disabled');
  await range('arena-size', 20); await range('battle-speed', 0);
  for (let index = 0; index < 13; index++) await add('Limit JS');
  await add('Limit TS'); await add('Limit TS'); await add('Limit Python');
  assert.equal(await evaluate('document.body.innerText.includes("16 / 16 selected")'), true);
  assert.equal(await evaluate('[...document.querySelectorAll("button[aria-label]")].filter(button=>button.getAttribute("aria-label").startsWith("Add one ")).every(button=>button.disabled)'), true);
  await evaluate('document.querySelector("#enable-walls").click();document.querySelector("#enable-powerups").click()');
  await click('Start Battle'); await until(tick + ' >= 5'); await click('Pause Battle');
  const positions = await evaluate('[...document.querySelectorAll(".battle-tank")].map(tank=>tank.style.left+","+tank.style.top)');
  assert.equal(positions.length, 16); assert.equal(new Set(positions).size, 16);
  assert.equal(await evaluate('document.querySelectorAll(".battle-wall").length>0 && document.querySelectorAll(".battle-powerup").length===2'), true);
  assert.equal(await evaluate('!!document.querySelector(".alert-danger")'), false);
  assert.equal(preferences.battle.lastSelectedTanks.length, 16);
  assert.equal(preferences.battle.lastSelectedTanks.filter(id => id === 'saved:["LimitTest","js"]').length, 13);
  report.toolbarLayouts = [];
  for (const width of [1280, 390]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width === 390 }, page.target.sessionId);
    await evaluate('document.querySelector(".battle-arena-heading").scrollIntoView({behavior:"instant",block:"start"})');
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'), false);
    const layout = await evaluate('(()=>{const title=document.querySelector("#arena-heading").getBoundingClientRect();const metrics=document.querySelector(".battle-arena-metrics").getBoundingClientRect();const controls=document.querySelector(".battle-control-actions").getBoundingClientRect();return {titleRight:title.right,titleBottom:title.bottom,metricsBottom:metrics.bottom,controlsLeft:controls.left,controlsTop:controls.top}})()');
    assert.ok(layout.controlsTop >= layout.metricsBottom + 7);
    if (width === 1280) assert.ok(layout.controlsLeft >= layout.titleRight);
    else assert.ok(layout.controlsTop >= layout.titleBottom);
    report.toolbarLayouts.push({ width, ...layout });
    await mkdir(output, { recursive: true });
    await writeFile(new URL('mixed-' + width + '.png', output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  check('Changed shared policy runs 16 JS/TS/Python tanks, including duplicates, with walls/pickups on desktop/mobile');
  await click('Resume Battle');
  await until('[...document.querySelectorAll("h3")].some(heading=>heading.textContent==="Battle Results")');
  report.resultSpacing = [];
  for (const width of [1280, 390]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width === 390 }, page.target.sessionId);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const gap = await evaluate('(()=>{const result=[...document.querySelectorAll("h3")].find(heading=>heading.textContent==="Battle Results").parentElement;return result.getBoundingClientRect().top-document.querySelector(".battle-control-actions").getBoundingClientRect().bottom})()');
    assert.ok(gap >= 15, 'Result message should have a small gap below Reset Battle');
    report.resultSpacing.push({ width, gap });
    await evaluate('document.querySelector(".battle-arena-heading").scrollIntoView({behavior:"instant",block:"start"})');
    await evaluate('new Promise(resolve=>requestAnimationFrame(resolve))');
    await writeFile(new URL('result-' + width + '.png', output), Buffer.from((await page.screenshot()).data, 'base64'));
  }
  check('Completed battle result has a 1rem gap below Reset Battle on desktop/mobile');
  await click('Reset Battle'); await until('document.querySelectorAll(\'iframe[title="Python execution"]\').length===0');
  await chrome.send('Page.reload', {}, page.target.sessionId);
  await until('document.body.innerText.includes("16 / 16 selected")');
  const invalid = { battle: { ...preferences.battle, lastSelectedTanks: Array(17).fill('builtin:easy') } };
  assert.equal(await evaluate('fetch("/api/auth/preferences",{method:"PUT",headers:{"Content-Type":"application/json"},body:' + JSON.stringify(JSON.stringify(invalid)) + '}).then(response=>response.status)'), 400);
  check('16 saved selections restore through the real UI; the changed shared validator rejects a 17th');
  preferences = {};
  await chrome.send('Page.navigate', { url: origin + '/battle' }, page.target.sessionId);
  await until('!!document.querySelector("#arena-size") && !document.querySelector("#arena-size").disabled');
  await range('arena-size', 20); await range('battle-speed', 0);
  for (let index = 0; index < 16; index++) await add('Limit Busy');
  await click('Start Battle'); await until(tick + ' >= 1'); await click('Pause Battle');
  assert.equal(await evaluate('!!document.querySelector(".alert-danger")'), false);
  assert.equal(await evaluate('document.querySelectorAll(".battle-tank")[15].style.transform.includes("rotate(-270deg)")'), true);
  check('15 genuine interpreter timeouts leave the 16th tank healthy within the derived batch watchdog');
  await click('Reset Battle');
  report.browserErrors = chrome.errors.filter(error => !(error.method === 'Network.loadingFailed' && error.canceled));
  assert.deepEqual(report.browserErrors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; console.error(error); process.exitCode = 1;
} finally {
  await chrome?.close(); await server?.close(); await fixture?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
