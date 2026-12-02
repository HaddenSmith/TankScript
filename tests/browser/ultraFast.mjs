import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { launchChrome } from '../../experiments/java-cheerpj/chrome.mjs';
import { startTankWorkflowFixture } from '../helpers/tankWorkflowFixture.mjs';
import { withTestParticipantLimit } from '../helpers/participantLimitPolicy.js';
import { BATTLE_SPEED_OPTIONS, validateUserPreferences } from '../../shared/battlePreferences.js';

// Bounded local review: node tests/browser/ultraFast.mjs [--proposed-14 | --python-heavy | --lifecycle-only]
// Only ignored builds receive instrumentation or the proposed participant policy.
// Account/preferences are fixtures; the engine, compilers, workers and isolation are real.
const pythonHeavy = process.argv.includes('--python-heavy');
const proposed = process.argv.includes('--proposed-14') || pythonHeavy;
const lifecycleOnly = process.argv.includes('--lifecycle-only');
const output = new URL(`../../coverage/ultra-fast-${lifecycleOnly ? 'lifecycle' : pythonHeavy ? 'python-heavy' : proposed ? '14' : 'current'}/`, import.meta.url);
const dist = fileURLToPath(new URL('dist/', output));
const report = { proposedPolicy: proposed, cases: [], cutoffPrivateMiB: 1536 };
const formula = 'Math.min(14, Math.floor(arenaSize / 2) + 4)';
const sharedSource = await readFile(new URL('../../shared/battlePreferences.js', import.meta.url), 'utf8');
const policy = proposed ? await import('data:text/javascript;base64,' + Buffer.from(withTestParticipantLimit(sharedSource, formula)).toString('base64')) : { validateUserPreferences };
const plugin = () => ({ name: 'bounded-battle-measurements', enforce: 'pre', transform(source, id) {
  id = id.replaceAll('\\', '/');
  if (proposed && id.endsWith('/shared/battlePreferences.js')) return withTestParticipantLimit(source, formula);
  if (!id.endsWith('/frontend/src/battle/battle.jsx')) return;
  const initialization = 'battle.runner = await createTankScriptBattleRunner(tanks, options);';
  const running = "setBattlePhase('running');";
  if (!source.includes(initialization) || !source.includes(running)) throw Error('Battle measurement hook needs updating');
  return source.replace(initialization, 'const benchmarkStarted = performance.now();\n' + initialization).replace(running, `
    const metric = window.battleMetric = { initializationMs: performance.now() - benchmarkStarted,
      maxInFlight: 0, inFlight: 0, batches: [], ceiling: TANK_SCRIPT_LIMITS.participants, batchWatchdogMs: TANK_SCRIPT_LIMITS.workerBatchMs };
    const originalTick = battle.runner.runTick.bind(battle.runner);
    battle.runner.runTick = async states => {
      const start = performance.now(); metric.inFlight++; metric.maxInFlight = Math.max(metric.maxInFlight, metric.inFlight);
      try {
        const result = await originalTick(states);
        metric.batches.push({ elapsedMs: performance.now() - start, executionMs: result.executionMs,
          workerMs: result.workerMs, errors: result.results.filter(item => item.error).map(item => ({tankId:item.tankId, code:item.error.code})),
          commands: result.results.map(item => [item.tankId, item.command?.action ?? item.error?.code ?? null]) });
        return result;
      } finally { metric.inFlight--; }
    };
    ${running}`);
} });
const collector = `if(tankId!==1) rotateRight();
else if(tankPosition.x===1 && tankPosition.y===1) moveUp();
else if(tankPosition.x===1 && tankPosition.y===0) { if(tankHealth===tankMaxHealth) moveUp(); else moveLeft(); }
else if(tankPosition.x===0 && tankPosition.y===0) moveDown();
else if(allPowerups.some(p=>p.type==='heart' && p.x===0 && p.y===0)) moveRight();
else rotateRight();`;
const stats = values => {
  const sorted = [...values].sort((a,b) => a-b);
  return { median: sorted[Math.floor(sorted.length / 2)] ?? null, p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))] ?? null, max: sorted.at(-1) ?? null };
};
let fixture, server, chrome, page;
let preferences = {};
try {
  await build({ logLevel: 'silent', plugins: [plugin()], worker: { plugins: () => [plugin()] }, build: { outDir: dist, emptyOutDir: true } });
  fixture = await startTankWorkflowFixture();
  await fetch(fixture.origin + '/api/auth/create', { method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username:'SpeedTest',email:'speed@example.test',password:'local-test-password'}) });
  for (const [id, name, language, code] of [
    ['js','Spin JS','javascript','rotateRight();'], ['ts','Spin TS','typescript','const ready: boolean = true; if(ready) rotateRight();'],
    ['py','Spin Python','python','rotate_right()'], ['collector','Endurance','javascript',collector],
    ['busy','Busy JS','javascript','if(tankId===1){while(true){}}rotateRight();'],
  ]) fixture.tanks.set(id, {id,name,language,code,color:'#317d84',ownerUsername:'SpeedTest'});
  server = await preview({ logLevel:'silent', build:{outDir:dist}, preview:{host:'127.0.0.1',port:0,proxy:{
    '/api':{target:fixture.origin},'/ws':{target:fixture.origin.replace('http:','ws:'),ws:true},
  }}, plugins:[{name:'isolated-preference-fixture',configurePreviewServer(server){server.middlewares.use(async(req,res,next)=>{
    if(req.url!=='/api/auth/preferences')return next();
    res.setHeader('Content-Type','application/json');
    if(req.method==='GET')return res.end(JSON.stringify(preferences));
    let body='';for await(const chunk of req)body+=chunk;
    const value=JSON.parse(body),error=policy.validateUserPreferences(value);
    if(error){res.statusCode=400;return res.end(JSON.stringify({msg:error}));}
    preferences=value;res.end(JSON.stringify(value));
  });}}] });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  chrome = await launchChrome({pauseNewTargets:false}); report.browser = chrome.version.Browser;
  report.hardware = JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',
    '$cpu = Get-CimInstance Win32_Processor; $system = Get-CimInstance Win32_ComputerSystem; @{cpu=$cpu.Name; logicalProcessors=$system.NumberOfLogicalProcessors; physicalBytes=$system.TotalPhysicalMemory} | ConvertTo-Json -Compress'],{encoding:'utf8',windowsHide:true}));
  page = await chrome.newPage(origin + '/battle');
  const evaluate = code => page.evaluate(code, 5000);
  const send = (method,params) => chrome.send(method,params,page.target.sessionId);
  async function memory() {
    const ids = (await chrome.send('SystemInfo.getProcessInfo')).processInfo.map(p=>Number(p.id)).filter(Number.isSafeInteger);
    const privateBytes = Number(execFileSync('powershell.exe',['-NoProfile','-Command',
      `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum`],{encoding:'utf8',windowsHide:true}).trim());
    return { privateMiB:privateBytes/1048576, mainHeapMiB:(await send('Runtime.getHeapUsage',{})).usedSize/1048576,
      workers:(await chrome.memory()).map(worker=>({url:chrome.targets.get(worker.targetId)?.url,heapMiB:worker.usedSize/1048576,backingMiB:worker.backingStorageSize/1048576})) };
  }
  async function until(code, timeout=45000) {
    const deadline=Date.now()+timeout;let lastMemoryCheck=0;
    while(Date.now()<deadline){
      if(await evaluate(code))return;
      if(Date.now()-lastMemoryCheck>3000){
        const usage=await memory();lastMemoryCheck=Date.now();report.lastMemorySample=usage;
        if(usage.privateMiB>report.cutoffPrivateMiB)throw Error('Memory review cutoff reached: '+Math.round(usage.privateMiB)+' MiB');
      }
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error('Bounded wait expired: '+code);
  }
  const click = text => evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!button)throw Error('Missing control');button.click()})()`);
  const range = (id,value) => evaluate(`(()=>{const input=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(String(value))});input.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const tick = 'Number(document.querySelector(".battle-tick-count")?.textContent.match(/TICK ([0-9]+)/)?.[1])';
  async function reset() {
    await click('Reset Battle');
    await until('document.querySelectorAll(\'iframe[title="Python execution"]\').length===0',5000);
    await new Promise(resolve=>setTimeout(resolve,200));
    return {memory:await memory(),activeWorkers:[...chrome.targets.values()].filter(target=>target.alive && target.type==='worker').length};
  }
  async function run(config) {
    report.activeCase=config;
    preferences={};await send('Emulation.setCPUThrottlingRate',{rate:config.cpu??1});
    await send('Emulation.setDeviceMetricsOverride',{width:config.mobile?390:1280,height:1000,deviceScaleFactor:1,mobile:!!config.mobile});
    await send('Page.navigate',{url:origin+'/battle'});
    await until('!!document.querySelector("#arena-size:not(:disabled)") && !!document.querySelector(\'button[aria-label="Add one Spin JS (SpeedTest)"]:not(:disabled)\')');
    await range('arena-size',config.size??20);await range('battle-speed',BATTLE_SPEED_OPTIONS.indexOf(config.speed??0.01));
    const selections=config.official
      ? ['Firefly (Easy)','Bloodhound (Medium)','Sidewinder (Hard)','Prism (Expert)','Checkmate (Overkill)','Firefly (Easy)','Bloodhound (Medium)','Sidewinder (Hard)','Prism (Expert)','Checkmate (Overkill)',...(proposed?['Spin TS (SpeedTest)','Spin TS (SpeedTest)','Spin Python (SpeedTest)','Spin Python (SpeedTest)']:['Spin TS (SpeedTest)','Spin Python (SpeedTest)'])]
      : [...(config.endurance?['Endurance (SpeedTest)']:[]),...Array(config.js??0).fill('Spin JS (SpeedTest)'),...Array(config.ts??0).fill('Spin TS (SpeedTest)'),...Array(config.py??0).fill('Spin Python (SpeedTest)')];
    for(const name of selections)await evaluate(`document.querySelector(${JSON.stringify(`button[aria-label="Add one ${name}"]`)}).click()`);
    if(config.world)await evaluate('document.querySelector("#enable-walls").click();document.querySelector("#enable-powerups").click()');
    await evaluate(`window.battleMetric=null;window.tickTimes=[];window.frameTimes=[];window.longTasks=[];
      window.oldRandom=Math.random;Math.random=()=>0;
      let lastTick=0;new MutationObserver(()=>{const tick=${tick};if(tick>0&&tick!==lastTick){lastTick=tick;tickTimes.push({tick,at:performance.now()});}}).observe(document.querySelector('.battle-tick-count'),{childList:true,subtree:true,characterData:true});
      function frame(at){frameTimes.push(at);window.benchmarkFrame=requestAnimationFrame(frame);}window.benchmarkFrame=requestAnimationFrame(frame);
      window.benchmarkTasks=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>({at:e.startTime,ms:e.duration}))));benchmarkTasks.observe({type:'longtask'});
      window.pauseWindows=[];`);
    const initial=await memory();await evaluate('window.startAt=performance.now()');await click('Start Battle');
    await until(tick+' >= 3',config.startupTimeout??45000);
    let probe;
    if(config.interact){
      await evaluate('window.pauseStartedAt=performance.now()');
      await click('Pause Battle');const paused=await evaluate(tick);probe=await memory();await new Promise(resolve=>setTimeout(resolve,150));assert.equal(await evaluate(tick),paused);
      await evaluate('document.querySelector(\'[aria-label="Tick 1 actions"]\').click();document.querySelector(".battle-participant-toggle").click()');
      await evaluate('pauseWindows.push([pauseStartedAt,performance.now()])');
      await click('Resume Battle');await until(tick+' > '+paused);
    }else probe=await memory();
    await until('document.body.innerText.includes("Battle Results")',config.endurance?90000:45000);
    const result=await evaluate(`(()=>{cancelAnimationFrame(benchmarkFrame);benchmarkTasks.disconnect();return {ticks:tickTimes,metric:battleMetric,frames:frameTimes,longTasks,startAt,pauseWindows,
      finalTick:${tick},history:document.querySelectorAll('.tick-inspector-entry').length,
      final:[...document.querySelectorAll('.battle-participant')].map(card=>card.textContent),
      expandedTick:document.querySelector('[aria-label="Tick 1 actions"]')?.getAttribute('aria-expanded'),
      collapsedCard:document.querySelector('.battle-participant-toggle')?.getAttribute('aria-expanded'),
      errors:[...document.querySelectorAll('.alert-danger')].map(n=>n.textContent)};})()`);
    assert.equal(result.metric.maxInFlight,1);assert.equal(result.history,result.finalTick);assert.deepEqual(result.errors,[]);
    assert.equal(result.metric.batches.flatMap(batch=>batch.errors).length,0);
    assert.equal(new Set(result.ticks.map(t=>t.tick)).size,result.finalTick);
    if(config.interact){assert.equal(result.expandedTick,'true');assert.equal(result.collapsedCard,'false');}
    assert.equal(preferences.battle.battleSpeed,config.speed??0.01);
    const deltas=result.ticks.slice(1).flatMap((t,i)=>result.pauseWindows.some(([start,end])=>result.ticks[i].at<=end&&t.at>=start)?[]:[t.at-result.ticks[i].at]);
    const span=result.ticks.at(-1).at-result.ticks[0].at-result.pauseWindows.reduce((sum,[start,end])=>sum+end-start,0);
    const finished=await memory();
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
    await evaluate('document.querySelector(".battle-arena-heading").scrollIntoView({behavior:"instant",block:"start"})');
    await mkdir(output,{recursive:true});await writeFile(new URL(config.name+'.png',output),Buffer.from((await page.screenshot()).data,'base64'));
    const cleanup=await reset();
    const record={...config,roster:selections.length,initialMemory:initial,earlyMemory:probe,finishedMemory:finished,cleanup,
      initializationMs:result.metric.initializationMs,firstTickMs:result.ticks[0].at-result.startAt,completedTicks:result.finalTick,
      ticksPerSecond:(result.ticks.length-1)*1000/span,tickIntervalMs:stats(deltas),batchMs:stats(result.metric.batches.map(b=>b.elapsedMs)),
      interpreterMs:stats(result.metric.batches.map(b=>b.executionMs).filter(Number.isFinite)),
      renderedFramesPerSecond:result.frames.filter(at=>at>=result.ticks[0].at&&at<=result.ticks.at(-1).at&&!result.pauseWindows.some(([start,end])=>at>=start&&at<=end)).length*1000/span,
      longTasks:result.longTasks.length,longestTaskMs:Math.max(0,...result.longTasks.map(t=>t.ms)),maxInFlight:result.metric.maxInFlight,
      timeouts:result.metric.batches.flatMap(b=>b.errors).length,commands:result.metric.batches.map(b=>b.commands),final:result.final};
    report.cases.push(record);console.log('PASS:',config.name,JSON.stringify({ticks:record.completedTicks,tps:record.ticksPerSecond,p95:record.tickIntervalMs.p95,privateMiB:finished.privateMiB,startupMs:record.initializationMs}));
    await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));
    return record;
  }
  if(proposed){
    if(!pythonHeavy){
    await run({name:'small-proposed-eight',size:8,js:6,ts:1,py:1,world:true});
    await run({name:'fourteen-official-mixed',official:true,world:true,interact:true});
    await run({name:'four-python',py:4,mobile:true});
    }
    await run({name:'eight-python',py:8,mobile:true,startupTimeout:90000});
    await run({name:'fourteen-python',py:14,mobile:true,startupTimeout:120000});
  }else if(!lifecycleOnly){
    await run({name:'two-js',size:8,js:2,interact:true});
    const normal=await run({name:'mixed-normal',size:12,js:1,ts:1,py:1,speed:.125,world:true});
    const fast=await run({name:'mixed-ultra',size:12,js:1,ts:1,py:1,world:true});
    assert.deepEqual(fast.commands,normal.commands);assert.deepEqual(fast.final,normal.final);
    await run({name:'twelve-official-mixed',official:true,world:true,interact:true});
    await run({name:'twelve-endurance',endurance:true,js:7,ts:2,py:2,world:true,interact:true});
    await run({name:'mobile-throttled',size:12,js:1,ts:1,py:1,mobile:true,cpu:4,interact:true});
  }
  if(lifecycleOnly){
    await until('!!document.querySelector(\'button[aria-label="Add one Busy JS (SpeedTest)"]:not(:disabled)\')');
    await range('battle-speed',BATTLE_SPEED_OPTIONS.indexOf(0.01));
    for(let i=0;i<2;i++)await evaluate('document.querySelector(\'button[aria-label="Add one Busy JS (SpeedTest)"]\').click()');
    async function pendingBatch(){
      for(let i=0;i<300;i++){if(await evaluate('window.battleMetric?.inFlight===1'))return;await new Promise(resolve=>setTimeout(resolve,5));}
      throw Error('Could not observe the bounded busy batch');
    }
    await click('Start Battle');await pendingBatch();await click('Reset Battle');
    await new Promise(resolve=>setTimeout(resolve,250));
    assert.equal(await evaluate(tick),0);assert.equal(await evaluate('document.querySelectorAll(".tick-inspector-entry").length'),0);
    await click('Start Battle');await pendingBatch();
    await evaluate('document.querySelector(\'nav a[href="/about"]\').click()');
    await until('!!document.querySelector(".about-page")');
    await new Promise(resolve=>setTimeout(resolve,250));
    assert.equal([...chrome.targets.values()].filter(target=>target.alive&&target.type==='worker').length,0);
    report.checks=['Reset discards an in-flight infinite-loop batch; navigation aborts the next batch and releases workers.'];
    console.log('PASS:',report.checks[0]);
  }
  report.status='PASS';
}catch(error){report.status='STOPPED';report.failure=error.stack;console.error(error);process.exitCode=1;}
finally{
  if(chrome){report.browserErrors=chrome.errors;await chrome.close();}
  await server?.close();await fixture?.close();
  await mkdir(output,{recursive:true});await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));
}
