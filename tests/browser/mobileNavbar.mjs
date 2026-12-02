import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { build, preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';

// Run after npm run build: node tests/browser/mobileNavbar.mjs
// Local authentication fixtures and real browser WebSockets; no database or real accounts.
// --compare-desktop additionally compares against HEAD before committing this UI change.
const compareDesktop = process.argv.includes('--compare-desktop');
const output = new URL('../../coverage/mobile-navbar-browser/', import.meta.url);
const report = { layouts: [], checks: [] };
const check = text => { report.checks.push(text); console.log('PASS:', text); };
let account = null;
let connections = 0;
let fixture, sockets, server, baselineServer, chrome;
try {
  fixture = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : {};
    const path = new URL(request.url, 'http://fixture.invalid').pathname;
    response.setHeader('Content-Type', 'application/json');
    const reply = (status, data) => { response.writeHead(status); response.end(JSON.stringify(data)); };
    if (path === '/api/auth/me') return reply(account ? 200 : 401, account ?? {});
    if (path === '/api/auth/login') { account = { username: body.loginIdentifier }; return reply(200, account); }
    if (path === '/api/auth/logout') { account = null; return reply(200, {}); }
    if (path === '/api/auth/preferences') return reply(200, {});
    if (path === '/api/tanks' || path === '/api/tanks/all') return reply(200, []);
    reply(404, {});
  });
  sockets = new WebSocketServer({ server: fixture, path: '/ws' });
  function broadcastCount() {
    const clients = [...sockets.clients].filter(client => client.readyState === WebSocket.OPEN);
    for (const client of clients) client.send(JSON.stringify({ type: 'online-count', count: clients.length }));
  }
  sockets.on('connection', client => { connections++; broadcastCount(); client.on('close', broadcastCount); });
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
  const fixtureOrigin = 'http://127.0.0.1:' + fixture.address().port;
  const proxy = { '/api': { target: fixtureOrigin }, '/ws': { target: fixtureOrigin.replace('http:', 'ws:'), ws: true } };
  server = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy } });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  let baselineOrigin;
  if (compareDesktop) {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const sources = new Map(['frontend/src/app.css', 'frontend/src/app.jsx'].map(path => [path,
      execFileSync('git', ['show', 'HEAD:' + path], { cwd: root, encoding: 'utf8', windowsHide: true })]));
    const baselinePath = fileURLToPath(new URL('baseline/', output));
    await build({ logLevel: 'silent', build: { outDir: baselinePath, emptyOutDir: true }, plugins: [{
      name: 'navbar-before-mobile-polish', enforce: 'pre', transform(source, id) {
        for (const [path, original] of sources) if (id.replaceAll('\\', '/').endsWith('/' + path)) return original;
      },
    }] });
    baselineServer = await preview({ logLevel: 'error', build: { outDir: baselinePath }, preview: { host: '127.0.0.1', port: 0, proxy } });
    baselineOrigin = 'http://127.0.0.1:' + baselineServer.httpServer.address().port;
  }
  chrome = await launchChrome({ pauseNewTargets: false });
  report.browser = chrome.version.Browser;
  const page = await chrome.newPage(origin + '/about');
  const baseline = baselineOrigin ? await chrome.newPage(baselineOrigin + '/about') : null;
  const evaluate = expression => page.evaluate(expression);
  const send = (method, params, surface = page) => chrome.send(method, params, surface.target.sessionId);
  async function until(expression, surface = page) {
    for (let attempt = 0; attempt < 600; attempt++) {
      if (await surface.evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Timed out: ' + expression);
  }
  const metrics = `(() => {
    const box = node => { const r = node.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; };
    const links = [...document.querySelectorAll('nav a')];
    return { header:box(document.querySelector('header')), brand:box(document.querySelector('.site-brand > a')),
      player:box(document.querySelector('.current-user')), logout:document.querySelector('.site-brand button') ? box(document.querySelector('.site-brand button')) : null,
      links:links.map(link => ({ text:link.textContent, ...box(link) })), status:box(document.querySelector('.online-user-count')) };
  })()`;
  async function viewport(width, surface = page) {
    await send('Page.bringToFront', {}, surface);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 }, surface);
    await surface.evaluate('document.fonts.ready');
    await surface.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  }
  async function screenshot(name, width) {
    await send('Page.bringToFront', {});
    const height = await evaluate('Math.ceil(document.querySelector("header").getBoundingClientRect().bottom) + 12');
    const result = await send('Page.captureScreenshot', { clip: { x:0, y:0, width, height, scale:1 } });
    await mkdir(output, { recursive: true });
    await writeFile(new URL(name + '-' + width + '.png', output), Buffer.from(result.data, 'base64'));
  }
  async function tap(selector) {
    const point = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.x + r.width/2, y:r.y + r.height/2}; })()`);
    await send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ ...point, id:0 }] });
    await send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  }
  const longName = 'LongPlayerName_123456789';
  for (const [name, username] of [['logged-out', null], ['logged-in', 'Pilot'], ['long-name', longName]]) {
    account = username ? { username } : null;
    await send('Page.navigate', { url: origin + '/about' });
    if (baseline) await send('Page.navigate', { url: baselineOrigin + '/about' }, baseline);
    await until(`!!document.querySelector('.current-user [aria-label=${JSON.stringify('PLAYER: ' + (username ?? 'null'))}]')`);
    if (baseline) await until(`!!document.querySelector('.current-user [aria-label=${JSON.stringify('PLAYER: ' + (username ?? 'null'))}]')`, baseline);
    await until('document.querySelector(".online-user-count").textContent.trim() === "' + (baseline ? 2 : 1) + ' online"');
    const expectedLinks = username ? ['Home', 'Tank Editor', 'Battle', 'About'] : ['Home', 'Login', 'About'];
    for (const width of [320, 375, 390, 768, 1280]) {
      await viewport(width);
      if (width === 320) await until(`document.querySelector('.current-user .scramble-text__animated').textContent === ${JSON.stringify('PLAYER: ' + (username ?? 'null'))}`);
      const layout = await evaluate(metrics);
      assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
      assert.deepEqual(layout.links.map(link => link.text), expectedLinks);
      assert.equal(await evaluate('document.querySelector("nav a[aria-current=page]").textContent'), 'About');
      assert.equal(await evaluate('!!document.querySelector(".online-user-count").closest("a,button")'), false);
      if (width <= 390) {
        assert.ok(layout.links.every(link => link.height >= 44));
        assert.ok(Math.abs(layout.links[0].y - layout.links[1].y) < 1);
        assert.ok(layout.links[2].y >= layout.links[0].y + 44);
        assert.ok(Math.abs(layout.links[0].x - layout.links[2].x) < 1);
        if (username) {
          assert.ok(Math.abs(layout.links[2].y - layout.links[3].y) < 1);
          assert.ok(Math.abs(layout.links[1].x - layout.links[3].x) < 1);
          assert.ok(layout.logout.height >= 44 && layout.logout.x + layout.logout.width <= width);
          assert.ok(layout.player.x + layout.player.width < layout.logout.x);
          assert.ok(layout.status.x > layout.brand.x + layout.brand.width);
          assert.ok(layout.status.y + layout.status.height < layout.links[0].y);
          if (username === longName && width === 320) assert.equal(await evaluate('getComputedStyle(document.querySelector(".current-user .scramble-text__animated")).textOverflow'), 'ellipsis');
        } else {
          assert.ok(Math.abs(layout.status.x - layout.links[1].x) < 1);
          assert.ok(Math.abs(layout.status.y - layout.links[2].y) < 1);
        }
        assert.equal(await evaluate('getComputedStyle(document.querySelector(".online-user-count")).borderTopWidth'), '0px');
      } else if (baseline) {
        await viewport(width, baseline);
        await until(`document.querySelector('.current-user .scramble-text__animated').textContent === ${JSON.stringify('PLAYER: ' + (username ?? 'null'))}`, baseline);
        await until('document.querySelector(".online-user-count").textContent.trim() === "2 online"', baseline);
        assert.deepEqual(layout, await baseline.evaluate(metrics), `Desktop changed: ${name} at ${width}`);
      }
      report.layouts.push({ name, width, ...layout });
      await screenshot(name, width);
    }
  }
  check('Logged-in/out and long usernames at 320, 375, 390, 768 and 1280px; correct grid order, status placement, tap targets and no overflow');
  if (baseline) check('768px and desktop header geometry exactly matches HEAD for all three authentication cases');

  await viewport(320);
  await evaluate('window.navbarStatus = document.querySelector(".online-user-count"); document.querySelector("nav a").focus()');
  await send('Input.dispatchKeyEvent', { type:'rawKeyDown', key:'Tab', code:'Tab', windowsVirtualKeyCode:9 });
  await send('Input.dispatchKeyEvent', { type:'keyUp', key:'Tab', code:'Tab', windowsVirtualKeyCode:9 });
  assert.equal(await evaluate('document.activeElement.textContent'), 'Tank Editor');
  assert.equal(await evaluate('document.activeElement.matches(":focus-visible") && getComputedStyle(document.activeElement).outlineStyle === "solid"'), true);
  const connectionsBeforeAuth = connections;
  await send('Emulation.setTouchEmulationEnabled', { enabled:true });
  await tap('.site-brand button');
  await until('!!document.querySelector(\'.current-user [aria-label="PLAYER: null"]\')');
  assert.equal(await evaluate('window.navbarStatus === document.querySelector(".online-user-count")'), true);
  await tap('nav a[href="/login"]');
  await until('!!document.querySelector("#username")');
  await evaluate('document.querySelector("#username").value = "Pilot"; document.querySelector("#password").value = "local-test-password"; document.querySelector("form").requestSubmit()');
  await until('location.pathname === "/tank-editor" && !!document.querySelector(\'.current-user [aria-label="PLAYER: Pilot"]\')');
  assert.equal(await evaluate('window.navbarStatus === document.querySelector(".online-user-count")'), true);
  assert.equal(connections, connectionsBeforeAuth);
  await tap('nav a[href="/about"]');
  await until('location.pathname === "/about" && document.querySelector("nav a[aria-current=page]").textContent === "About"');
  check('Native keyboard focus and mobile login/logout/navigation work; the same online status and WebSocket survive auth changes');

  const extra = new WebSocket(origin.replace('http:', 'ws:') + '/ws');
  await new Promise(resolve => extra.on('open', resolve));
  await until('document.querySelector(".online-user-count").textContent.trim() === "' + (baseline ? 3 : 2) + ' online"');
  extra.close();
  await until('document.querySelector(".online-user-count").textContent.trim() === "' + (baseline ? 2 : 1) + ' online"');
  check('Real WebSocket joins and departures update the displayed online count');
  await evaluate('window.previousNavbarDocument = true');
  await send('Page.reload', {});
  await until('!window.previousNavbarDocument && !!document.querySelector(\'.current-user [aria-label="PLAYER: Pilot"]\') && document.querySelectorAll("nav a").length === 4');
  await until('document.querySelector(".current-user .scramble-text__animated").textContent === "PLAYER: Pilot"');
  for (const client of sockets.clients) client.terminate();
  await until('!!document.querySelector(".online-user-count--disconnected")');
  await screenshot('disconnected', 320);
  assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false);
  check('Session restoration and disconnected status retain a compact mobile header');
  const unexpected = chrome.errors.filter(error => !(error.method === 'Network.loadingFailed' && (error.canceled || error.errorText === 'net::ERR_ABORTED')));
  assert.deepEqual(unexpected, []);
  assert.deepEqual(chrome.network.filter(resource => resource.status >= 400 && !(resource.status === 401 && resource.url.endsWith('/api/auth/me'))), []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; process.exitCode = 1; console.error(error);
} finally {
  if (chrome) { report.browserErrors = chrome.errors; await chrome.close(); }
  await server?.close(); await baselineServer?.close();
  if (sockets) { for (const client of sockets.clients) client.terminate(); await new Promise(resolve => sockets.close(resolve)); }
  if (fixture) await new Promise(resolve => fixture.close(resolve));
  await mkdir(output, { recursive:true });
  await writeFile(new URL('report.json', output), JSON.stringify(report, null, 2));
}
