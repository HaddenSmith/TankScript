import request from 'supertest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { startLiveService, stopLiveService } from '../helpers/liveService.cjs';
import { createAccountDetails, getAuthCookie } from '../helpers/apiFixtures.cjs';
import { DEFAULT_BATTLE_PREFERENCES, maxBattleParticipants } from '../../shared/battlePreferences.js';

const execFileAsync = promisify(execFile);
const valid = changes => ({ battle: { ...DEFAULT_BATTLE_PREFERENCES, ...changes } });
describe('authenticated user preferences', () => {
  let baseUrl, owner, other, ownerCookie, otherCookie;
  beforeAll(async () => {
    baseUrl = await startLiveService();
    owner = createAccountDetails(); other = createAccountDetails();
    ownerCookie = getAuthCookie(await request(baseUrl).post('/api/auth/create').send(owner).expect(201));
    otherCookie = getAuthCookie(await request(baseUrl).post('/api/auth/create').send(other).expect(201));
  });
  afterAll(stopLiveService);

  test.each([0.01, 0.125])('persists Ultra Fast and regular speed %s', async battleSpeed => {
    const cookie = getAuthCookie(await request(baseUrl).post('/api/auth/create')
      .send(createAccountDetails()).expect(201));
    const saved = await request(baseUrl).put('/api/auth/preferences').set('Cookie', cookie)
      .send(valid({ battleSpeed })).expect(200);
    expect(saved.body.battle.battleSpeed).toBe(battleSpeed);
    const restored = await request(baseUrl).get('/api/auth/preferences').set('Cookie', cookie).expect(200);
    expect(restored.body.battle.battleSpeed).toBe(battleSpeed);
  });

  test('requires authentication on both endpoints', async () => {
    await request(baseUrl).get('/api/auth/preferences').expect(401);
    await request(baseUrl).put('/api/auth/preferences').send(valid()).expect(401);
  });
  test('returns an empty object for an older account without preferences', async () => {
    const result = await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie).expect(200);
    expect(result.body).toEqual({});
    expect(result.headers['cache-control']).toBe('no-store');
  });
  test('saves only the authenticated account, preserving duplicates and unrelated categories', async () => {
    await execFileAsync(process.execPath, ['tests/helpers/userPreferencesFixture.mjs', owner.email, 'category'], { timeout: 15000 });
    const preferences = valid({ arenaSize: 16, startingHealth: 5, battleSpeed: 0.25,
      enableWalls: true, enablePowerups: true, lastSelectedTanks: ['builtin:easy', 'builtin:easy', `saved:${JSON.stringify([owner.username, 'tank-1'])}`],
    });
    const updated = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(preferences).expect(200);
    expect(updated.body).toEqual({ ...preferences, futureFixture: { keep: true } });
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie).expect(200)).body).toEqual(updated.body);
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', otherCookie).expect(200)).body).toEqual({});
    await request(baseUrl).put('/api/auth/preferences').set('Cookie', otherCookie).send({ ...valid(), email: owner.email }).expect(400);
    expect((await request(baseUrl).get('/api/auth/me').set('Cookie', ownerCookie).expect(200)).body).toEqual({ email: owner.email, username: owner.username });
    const again = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(valid()).expect(200);
    expect(again.body).toEqual({ ...valid(), futureFixture: { keep: true } });
  });
  test.each([
    {}, [], { battle: [] }, { battle: { arenaSize: 12 } },
    valid({ arenaSize: 7 }), valid({ arenaSize: '12' }), valid({ startingHealth: 6 }),
    valid({ battleSpeed: 0.75 + 0.001 }), valid({ enableWalls: 'true' }), valid({ enablePowerups: null }),
    valid({ lastSelectedTanks: Array(maxBattleParticipants(DEFAULT_BATTLE_PREFERENCES.arenaSize) + 1).fill('builtin:easy') }), valid({ lastSelectedTanks: [{ code: 'shoot()' }] }),
    valid({ lastSelectedTanks: ['experimental-java:1'] }), valid({ unexpected: {} }),
    JSON.parse('{"battle":{},"__proto__":{"admin":true}}'),
  ])('rejects invalid preference structures without writing (%p)', async payload => {
    const before = await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie);
    const result = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(payload).expect(400);
    expect(result.body.msg).toEqual(expect.any(String));
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie)).body).toEqual(before.body);
  });
  test('uses existing generic error handling for a database write failure', async () => {
    await execFileAsync(process.execPath, ['tests/helpers/userPreferencesFixture.mjs', other.email, 'null'], { timeout: 15000 });
    const result = await request(baseUrl).put('/api/auth/preferences').set('Cookie', otherCookie).send(valid()).expect(500);
    expect(result.body.message).toBe('An unexpected server error occurred.');
    expect(JSON.stringify(result.body)).not.toMatch(/password|mongodb:|stack|Cannot create field/);
  });
  test('persists preferences across an Express restart', async () => {
    const before = await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie);
    await stopLiveService(); baseUrl = await startLiveService();
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie).expect(200)).body).toEqual(before.body);
  });

  test('editor and battle updates preserve each other and unrelated categories; rename keeps the reference', async () => {
    const created = await request(baseUrl).post('/api/tanks').set('Cookie', ownerCookie)
      .send({ tank: { name: 'Remembered', language: 'typescript', code: 'shoot();', color: '#317d84' } }).expect(201);
    const editor = { lastOpenedTankId: created.body.id };
    const before = (await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie)).body;
    const remembered = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send({ editor }).expect(200);
    expect(remembered.body).toEqual({ ...before, editor });
    expect(remembered.headers['cache-control']).toBe('no-store');
    const changedBattle = valid({ enableWalls: true });
    const battleUpdate = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(changedBattle).expect(200);
    expect(battleUpdate.body).toEqual({ ...before, ...changedBattle, editor });
    await request(baseUrl).put(`/api/tanks/${created.body.id}`).set('Cookie', ownerCookie)
      .send({ tank: { name: 'Renamed', language: 'typescript', code: 'moveUp();', color: '#317d84' } }).expect(200);
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie)).body.editor).toEqual(editor);
    await request(baseUrl).delete(`/api/tanks/${created.body.id}`).set('Cookie', ownerCookie).expect(204);
    const cleared = await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie)
      .send({ editor: { lastOpenedTankId: null } }).expect(200);
    expect(cleared.body).toEqual({ ...battleUpdate.body, editor: { lastOpenedTankId: null } });
  });

  test('editor writes require authentication and an available owned tank', async () => {
    const created = await request(baseUrl).post('/api/tanks').set('Cookie', ownerCookie)
      .send({ tank: { name: 'Owned', language: 'javascript', code: 'shoot();', color: '#317d84' } }).expect(201);
    const preferences = { editor: { lastOpenedTankId: created.body.id } };
    await request(baseUrl).put('/api/auth/preferences').send(preferences).expect(401);
    const before = (await request(baseUrl).get('/api/auth/preferences').set('Cookie', otherCookie)).body;
    await request(baseUrl).put('/api/auth/preferences').set('Cookie', otherCookie).send(preferences).expect(403);
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', otherCookie)).body).toEqual(before);
    await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie)
      .send({ editor: { lastOpenedTankId: 'nonexistent-tank' } }).expect(404);
    await request(baseUrl).delete(`/api/tanks/${created.body.id}`).set('Cookie', ownerCookie).expect(204);
    await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(preferences).expect(404);
  });

  test.each([
    { editor: null }, { editor: [] }, { editor: {} }, { editor: { lastOpenedTankId: '' } },
    { editor: { lastOpenedTankId: 123 } }, { editor: { lastOpenedTankId: { $ne: null } } },
    { editor: { lastOpenedTankId: '../tank' } }, { editor: { lastOpenedTankId: 'x'.repeat(129) } },
    { editor: { lastOpenedTankId: null, source: 'shoot();' } },
    { editor: { lastOpenedTankId: null }, email: 'other@example.test' },
    { ...valid(), editor: { lastOpenedTankId: null } },
  ])('rejects invalid editor payloads without changing preferences (%p)', async payload => {
    const before = (await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie)).body;
    await request(baseUrl).put('/api/auth/preferences').set('Cookie', ownerCookie).send(payload).expect(400);
    expect((await request(baseUrl).get('/api/auth/preferences').set('Cookie', ownerCookie)).body).toEqual(before);
  });
});
