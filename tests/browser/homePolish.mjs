import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';

// Run after npm run build. Account/storage requests are local fixtures;
// the homepage, Monaco, compiler and execution workers are production assets.
const output = new URL('../../coverage/home-polish-browser/', import.meta.url);
const report = { checks: [], layouts: [] };
const check = name => { report.checks.push(name); console.log('PASS:', name); };
let fixture, server, chrome;
try {
  fixture = await startTankWorkflowFixture();
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: fixture.origin }, '/ws': { target: fixture.origin.replace('http:', 'ws:'), ws: true },
  } } });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({ pauseNewTargets: false });
  report.browser = chrome.version.Browser;
  const page = await chrome.newPage(origin + '/');
  const evaluate = expression => page.evaluate(expression);
  async function until(expression) {
    for (let attempt = 0; attempt < 1200; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression + '\n' + await evaluate('document.body.innerText.slice(-1500)'));
  }
  const click = text => evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(text)});
    if (!button) throw Error('Missing button: ' + ${JSON.stringify(text)});
    button.click();
  })()`);
  await until('!!document.querySelector(".home-code-preview code")');
  await evaluate('document.fonts.ready');
  for (const width of [1440, 768, 390, 320]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width <= 390 }, page.target.sessionId);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const layout = await evaluate(`({width:innerWidth, scrollWidth:document.documentElement.scrollWidth,
      languages:[...document.querySelectorAll('.home-languages img')].map(img=>({loaded:img.complete && img.naturalWidth>0,width:img.width,height:img.height})),
      color:getComputedStyle(document.querySelector('.code-token--api')).color,
      columns:getComputedStyle(document.querySelector('.home-steps')).gridTemplateColumns})`);
    assert.ok(layout.scrollWidth <= width, JSON.stringify(layout));
    assert.equal(layout.color, 'rgb(117, 221, 210)');
    assert.ok(layout.languages.every(logo => logo.loaded && logo.width === logo.height));
    report.layouts.push(layout);
    const metrics = await chrome.send('Page.getLayoutMetrics', {}, page.target.sessionId);
    const screenshot = await chrome.send('Page.captureScreenshot', { captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: metrics.cssContentSize.height, scale: 1 } }, page.target.sessionId);
    await mkdir(output, { recursive: true });
    await writeFile(new URL(`home-${width}.png`, output), Buffer.from(screenshot.data, 'base64'));
  }
  assert.equal(chrome.network.some(resource => /\/assets\/(editor\.api-|quickjsTankWorker-|typeScriptCompilerWorker-)/.test(resource.url)), false);
  check('Homepage: four responsive widths, real language logos, readable API accent and no editor/runtime download');

  await fetch(fixture.origin + '/api/auth/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'HomePolishTest', email: 'home@example.test', password: 'abcdefg' }) });
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false }, page.target.sessionId);
  await chrome.send('Page.navigate', { url: origin + '/tank-editor' }, page.target.sessionId);
  await until('!!document.querySelector("#tank-language")');
  const editorFile = (await readdir(new URL('../../dist/assets/', import.meta.url))).find(name => /^editor\.api-.*\.js$/.test(name));
  // The editor stays lazy on the homepage. Import its public API only after selecting a language.
  async function language(name, id) {
    await evaluate('document.querySelector("#tank-language").click()');
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(node=>node.textContent===${JSON.stringify(name)}).click()`);
    await until(`document.querySelector('[data-mode-id]')?.getAttribute('data-mode-id') === ${JSON.stringify(id)}`);
  }
  async function code(source) {
    await evaluate(`(() => {
      const editor = editorApi.getEditors().find(editor=>editor.getDomNode()?.isConnected);
      editor.getModel().setValue(${JSON.stringify(source)});
      editor.setPosition({lineNumber:editor.getModel().getLineCount(),column:editor.getModel().getLineMaxColumn(editor.getModel().getLineCount())});
      editor.focus();
    })()`);
    await until(`document.querySelector('input[name="tank-code"]').value.replaceAll('\\r\\n','\\n') === ${JSON.stringify(source)}`);
  }
  const actions = ['moveUp', 'moveDown', 'moveLeft', 'moveRight', 'rotateLeft', 'rotateRight', 'shoot'];
  const state = ['tankId', 'tankPosition', 'tankRotation', 'tankHealth', 'allTanks', 'allBullets', 'arenaWidth', 'arenaHeight',
    'allWalls', 'allPowerups', 'tankMaxHealth', 'tankBulletSpeed', 'tankLightningTicksRemaining'];
  for (const [name, id] of [['JavaScript', 'javascript'], ['TypeScript', 'typescript'], ['Python', 'python']]) {
    await language(name, id);
    if (id === 'javascript') await evaluate(`import('/assets/${editorFile}').then(module=>window.editorApi=Object.values(module).find(value=>value && typeof value.getEditors==='function'))`);
    const apiName = name => id === 'python' ? name.replace(/[A-Z]/g, letter=>'_'+letter.toLowerCase()) : name;
    const comment = id === 'python' ? '#' : '//';
    const source = [
      `${comment} shoot() allTanks all_tanks`,
      id === 'python' ? 'label = "shoot() all_tanks" # move_up()' : 'const label = "shoot() allTanks"; // moveUp()',
      ...actions.map(action=>apiName(action)+'()'),
      ...state.map(apiName),
      id === 'python' ? 'shooting = 1' : 'const shootMore = 1; const allTanks$copy = 1;',
    ].join('\n');
    await code(source);
    const tokens = await evaluate(`(() => {
      const source=${JSON.stringify(source)},lines=source.split('\\n');
      return editorApi.tokenize(source,${JSON.stringify(id)}).flatMap((tokens,row)=>tokens.flatMap((token,index)=>
        token.type.startsWith('tankscript.api') ? [lines[row].slice(token.offset,tokens[index+1]?.offset??lines[row].length)] : []));
    })()`);
    assert.deepEqual(tokens, [...actions, ...state].map(apiName), `${id}: ${JSON.stringify(tokens)}`);
    await code('shoot()');
    await until(`(() => {const span=[...document.querySelectorAll('.view-line span')].find(span=>span.textContent==='shoot');return span && getComputedStyle(span).color==='rgb(117, 221, 210)';})()`);
    await evaluate('new Promise(resolve=>setTimeout(resolve,500))');
    assert.equal(await evaluate(`getComputedStyle([...document.querySelectorAll('.view-line span')].find(span=>span.textContent==='shoot')).color`), 'rgb(117, 221, 210)');
    await code(id === 'python' ? 'all_wa' : 'allWa');
    await evaluate('editorApi.getEditors().find(editor=>editor.getDomNode()?.isConnected).trigger("keyboard","editor.action.triggerSuggest",{})');
    await until(`document.querySelector('.suggest-widget.visible')?.textContent.includes(${JSON.stringify(apiName('allWalls'))})`);
    if (id === 'typescript') {
      await code('allWalls[0].health = 0;');
      await until('editorApi.getModelMarkers({}).some(marker=>/read-only/.test(marker.message))');
    }
    await code(id === 'python' ? '# Python draft\nshoot()' : id === 'typescript' ? 'const ready: boolean = true; if (ready) shoot();' : '// JavaScript draft\nshoot();');
    await click('Debugger');
    await click('Generate Command');
    await until('!document.querySelector(".debugger-generate-button").disabled');
    assert.match(await evaluate('document.querySelector(".debugger-command-output").textContent'), /"action": "shoot"/);
    check(`${name}: all public API names colored, comments/strings unchanged, completions and real Debugger execution`);
  }
  await language('JavaScript', 'javascript');
  assert.equal(await evaluate('document.querySelector(\'input[name="tank-code"]\').value.replaceAll("\\r\\n","\\n")'), '// JavaScript draft\nshoot();');
  await click('Reset Scenario');
  await until('document.querySelectorAll(\'iframe[title="Python execution"]\').length === 0');
  check('Separate drafts and execution-frame cleanup preserved');
  report.browserErrors = chrome.errors;
  assert.deepEqual(chrome.errors, []);
  assert.deepEqual(chrome.network.filter(resource=>resource.status>=400 && !(resource.status===401 && resource.url.endsWith('/api/auth/me'))), []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; console.error(error); process.exitCode = 1;
} finally {
  if (chrome) { report.browserErrors = chrome.errors; await chrome.close(); }
  await server?.close(); await fixture?.close();
  await mkdir(output, { recursive: true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
