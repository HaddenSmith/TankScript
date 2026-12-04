// Trusted, development-only evaluation. Actual QuickJS limits are tested separately.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { BattleEngine } from '../../frontend/src/game/engine/battleEngine.js';
import { Tank } from '../../frontend/src/game/engine/tank.js';
import { createTankScriptApi } from '../../frontend/src/game/tank-script/shared/tankScriptApi.js';
import { executeTankScript } from '../../frontend/src/game/tank-script/javascript/tankScriptExecutor.js';
import { TANK_SCRIPT_ACTIONS } from '../../frontend/src/game/tank-script/shared/tankScriptRunnerProtocol.js';
import { officialTankBaselines } from '../helpers/officialTankBaselines.mjs';
import hadden from '../../frontend/src/game/builtInTanks/legacy/haddenTank.js';

const args = process.argv.slice(2);
function option(name, fallback) { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; }
const seed = Number(option('seed', 7193));
const cases = Number(option('cases', 48));
if (![16, 48].includes(cases) || !Number.isSafeInteger(seed)) throw Error('Use --cases 16 or 48 and an integer --seed.');
const tiers = ['easy', 'medium', 'hard', 'expert', 'overkill'];
const current = await Promise.all(tiers.map(async tier => (await import(`../../frontend/src/game/builtInTanks/${tier}Tank.js`)).default));
const definitions = option('codes', null) ? JSON.parse(readFileSync(option('codes'), 'utf8')) : current;
if (option('save-codes', null)) writeFileSync(option('save-codes'), JSON.stringify(definitions, null, 2) + '\n');
const before = option('reference-codes', null) ? JSON.parse(readFileSync(option('reference-codes'), 'utf8')) : definitions;
const references = [
  ...officialTankBaselines.map(tank => ({ ...tank, id: 'reference:' + tank.id })),
  { ...hadden, id: 'reference:hadden' },
  { ...before.find(tank => tank.id === 'overkill'), id: 'reference:previous-checkmate' },
];
function rng(initial) {
  let value = initial >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let n = Math.imul(value ^ value >>> 15, value | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}
function scenario(index, count = 2) {
  const size = [8, 12, 16, 20][index % 4];
  const mode = Math.floor(index / 4) % 4;
  const health = [1, 3, 5][(index + Math.floor(index / 16)) % 3];
  const random = rng(seed + index);
  const layouts = [
    [[1, 1], [size - 2, size - 2]],
    [[1, Math.floor(size / 2)], [size - 2, Math.floor(size / 2)]],
    [[Math.floor(size / 2), 2], [Math.floor(size / 2) + 1, 3]],
    [[0, size - 1], [size - 1, 0]],
  ];
  let positions = layouts[(Math.floor(index / 4) + index + Math.floor(index / 16)) % 4];
  if (index % 5 === 0) {
    positions = [];
    while (positions.length < 2) {
      const point = [Math.floor(random() * size), Math.floor(random() * size)];
      if (!positions.some(p => p[0] === point[0] && p[1] === point[1])) positions.push(point);
    }
  }
  if (count > 2) positions = [[1, 1], [size - 2, 1], [size - 2, size - 2], [1, size - 2], [Math.floor(size / 2), Math.floor(size / 2)]];
  return { size, health, walls: Boolean(mode & 1), powerups: Boolean(mode & 2),
    positions, rotations: Array.from({ length: count }, () => Math.floor(random() * 4) * 90) };
}
function battle(participants, setup, matchSeed) {
  const originalRandom = Math.random;
  const worldRandom = rng(matchSeed);
  const policyRandom = participants.map((_, i) => rng(matchSeed + (i + 1) * 104729));
  try {
    Math.random = worldRandom;
    const engine = new BattleEngine(setup.size, setup.size, false, setup.powerups);
    participants.forEach((definition, i) => {
      const tank = new Tank(i + 1, definition.name, ...setup.positions[i], definition.code, setup.health, definition.color);
      tank.rotation = setup.rotations[i]; engine.addTank(tank);
    });
    if (setup.walls) engine.arena.generateWalls();
    let result, blocked = 0, longestBlock = 0;
    const streaks = participants.map(() => 0);
    for (let tick = 0; tick < BattleEngine.MAX_TICKS && !result; tick++) {
      const commands = {};
      for (const state of engine.getTankScriptStates()) {
        const index = state.tankId - 1;
        Math.random = policyRandom[index];
        const api = createTankScriptApi();
        executeTankScript(participants[index].code, api, state);
        const action = api.getSubmittedCommand()?.action;
        if (!TANK_SCRIPT_ACTIONS.includes(action)) throw Error('Missing/invalid action: ' + participants[index].id);
        commands[state.tankId] = action;
      }
      Math.random = worldRandom;
      result = engine.resolveTick(commands);
      for (const [i, tank] of engine.arena.tanks.entries()) {
        streaks[i] = tank.lastMoveBlocked ? streaks[i] + 1 : 0;
        if (tank.lastMoveBlocked) blocked++;
        longestBlock = Math.max(longestBlock, streaks[i]);
        if (tank.x < 0 || tank.x >= setup.size || tank.y < 0 || tank.y >= setup.size) throw Error('Tank left arena');
      }
    }
    if (!result) throw Error('Engine did not finish within its normal limit');
    return { winner: result.winner ? result.winner.id - 1 : null, ticks: result.tickCount, reason: result.reason,
      blocked, longestBlock, damage: engine.arena.tanks.map(tank => tank.damageDealt) };
  } finally { Math.random = originalRandom; }
}
function summary(participants, matches) {
  return { tanks: participants.map((tank, i) => ({ id: tank.id,
    wins: matches.filter(match => match.winner === i).length,
    damage: matches.reduce((sum, match) => sum + match.damage[i], 0) })),
    games: matches.length, ties: matches.filter(match => match.winner === null).length,
    stalemates: matches.filter(match => match.reason === 'stalemate').length,
    totalTicks: matches.reduce((sum, match) => sum + match.ticks, 0),
    blocked: matches.reduce((sum, match) => sum + match.blocked, 0),
    longestBlock: Math.max(...matches.map(match => match.longestBlock)) };
}
const report = { seed, cases, configuration: { sizes: [8, 12, 16, 20], health: [1, 3, 5],
  modes: ['open', 'walls', 'pickups', 'both'], mirroredSeats: true, independentWorldAndTankRandomness: true,
  mirroredInstanceIds: true,
  maxTicks: BattleEngine.MAX_TICKS, noDamageTicks: BattleEngine.MAX_NO_PROGRESS_TICKS },
  sourceHashes: Object.fromEntries(definitions.map(tank => [tank.id,
  createHash('sha256').update(tank.code).digest('hex')])), official: [], references: [], freeForAll: null };
const pairs = [];
for (let a = 0; a < definitions.length; a++) for (let b = a + 1; b < definitions.length; b++) pairs.push([definitions[a], definitions[b]]);
if (!args.includes('--no-references')) for (const tank of definitions) for (const reference of references) pairs.push([tank, reference]);
const started = performance.now();
for (const participants of args.includes('--ffa-only') ? [] : pairs) {
  if (option('pair', null) && participants.map(tank => tank.id).join(',') !== option('pair')) continue;
  const matches = [], configurations = {};
  for (let index = 0; index < cases; index++) {
    const setup = scenario(index);
    for (const reverse of [false, true]) {
      const match = battle(reverse ? [...participants].reverse() : participants, setup, seed + index + 91437);
      if (reverse) {
        match.winner = match.winner === null ? null : 1 - match.winner;
        match.damage.reverse();
      }
      matches.push(match);
      const key = setup.walls ? setup.powerups ? 'both' : 'walls' : setup.powerups ? 'pickups' : 'open';
      (configurations[key] ??= []).push(match);
    }
  }
  const result = { ...summary(participants, matches), configurations: Object.fromEntries(Object.entries(configurations).map(([key, games]) => [key, summary(participants, games)])) };
  (participants[1].id.startsWith('reference:') ? report.references : report.official).push(result);
  console.log(participants.map(tank => tank.id).join(' vs ') + ': ' + result.tanks.map(tank => tank.wins).join('-') + '-' + result.ties);
}
if (!args.includes('--no-ffa') && !option('pair', null)) {
  const games = [];
  for (let index = 0; index < 16; index++) for (let seat = 0; seat < 5; seat++) {
    const setup = scenario(index, 5);
    const seated = definitions.map((_, i) => definitions[(i + seat) % 5]);
    const match = battle(seated, setup, seed + index + 49157);
    games.push({ ...match, winner: match.winner === null ? null : (match.winner + seat) % 5,
      damage: definitions.map((_, i) => match.damage[(i - seat + 5) % 5]) });
  }
  report.freeForAll = summary(definitions, games);
}
report.elapsedSeconds = (performance.now() - started) / 1000;
const output = option('out', 'coverage/official-balance/latest.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Saved ' + output + ' in ' + report.elapsedSeconds.toFixed(1) + ' seconds');
