import { describe, expect, test } from '@jest/globals';
import { DEFAULT_BATTLE_PREFERENCES, BATTLE_SPEED_PRESETS, BATTLE_SPEED_OPTIONS, maxBattleParticipants, validateUserPreferences } from '../../shared/battlePreferences.js';
import { communityTankOption, restoreBattlePreferences } from '../../frontend/src/battle/battlePreferences.js';

const valid = updates => ({ battle: { ...DEFAULT_BATTLE_PREFERENCES, ...updates } });

describe('editor preference validation', () => {
  test.each([null, 'tank-1', '9f5f25a0-214a-43d4-a24d-40cfd66c882c'])('accepts a saved ID or null (%p)', lastOpenedTankId => {
    expect(validateUserPreferences({ editor: { lastOpenedTankId } })).toBeNull();
  });
  test.each([
    { editor: null }, { editor: [] }, { editor: {} }, { editor: { lastOpenedTankId: 'tank', code: 'shoot()' } },
    { editor: { lastOpenedTankId: '' } }, { editor: { lastOpenedTankId: 123 } },
    { editor: { lastOpenedTankId: { $ne: null } } }, { editor: { lastOpenedTankId: 'x'.repeat(129) } },
    { editor: { lastOpenedTankId: 'saved:["Pilot","tank"]' } }, { editor: { lastOpenedTankId: '../tank' } },
    { ...valid(), editor: { lastOpenedTankId: null } }, { editor: { lastOpenedTankId: null }, email: 'other@example.test' },
  ])('rejects invalid editor updates (%p)', preferences => {
    expect(validateUserPreferences(preferences)).toEqual(expect.any(String));
  });
});

describe('battle preference validation', () => {
  test('speed names and timings share one definition while preferences remain numeric', () => {
    for (const preset of BATTLE_SPEED_PRESETS) {
      expect(preset.speedValue).toEqual(expect.any(Number));
      expect(preset.speedValue).toBeGreaterThan(0);
      expect(preset.label).toEqual(expect.any(String));
      expect(preset.label.trim()).not.toBe('');
      expect(validateUserPreferences(valid({ battleSpeed: preset.speedValue }))).toBeNull();
      expect(validateUserPreferences(valid({ battleSpeed: preset.label }))).toEqual(expect.any(String));
      expect(validateUserPreferences(valid({ battleSpeed: preset }))).toEqual(expect.any(String));
    }
  });

  test('adds Ultra Fast without changing defaults, existing speeds or participant limits', () => {
    expect(BATTLE_SPEED_OPTIONS).toEqual([1, 0.75, 0.5, 0.25, 0.125, 0.01]);
    expect(DEFAULT_BATTLE_PREFERENCES.battleSpeed).toBe(0.5);
    expect(validateUserPreferences(valid({ battleSpeed: 0.01 }))).toBeNull();
    expect(maxBattleParticipants(8)).toBe(6);
    expect(maxBattleParticipants(20)).toBe(12);
  });

  test('accepts defaults, supported speeds, boundary values and duplicate stable references', () => {
    for (const battleSpeed of BATTLE_SPEED_OPTIONS) expect(validateUserPreferences(valid({ battleSpeed }))).toBeNull();
    for (const arenaSize of [8, 20]) for (const startingHealth of [1, 5]) {
      expect(validateUserPreferences(valid({ arenaSize, startingHealth,
        lastSelectedTanks: ['builtin:easy', 'builtin:easy', 'saved:["Pilot","tank-1"]'],
      }))).toBeNull();
    }
  });

  test.each([
    ['arenaSize', 7], ['arenaSize', 21], ['arenaSize', 12.5], ['arenaSize', '12'],
    ['startingHealth', 0], ['startingHealth', 6], ['startingHealth', '3'],
    ['battleSpeed', 0], ['battleSpeed', 2], ['battleSpeed', '0.5'],
    ['enableWalls', 1], ['enablePowerups', 'false'], ['enablePowerups', null],
    ['lastSelectedTanks', {}], ['lastSelectedTanks', ['easy']], ['lastSelectedTanks', ['experimental-java:1']],
    ['lastSelectedTanks', [{ id: 'builtin:easy', code: 'shoot()' }]],
    ['lastSelectedTanks', ['saved:[{"$ne":null},"id"]']], ['lastSelectedTanks', ['saved:["Pilot"]']],
    ['lastSelectedTanks', ['saved:broken']], ['lastSelectedTanks', ['saved:["Pilot",""]']],
  ])('rejects invalid %s (%p)', (key, value) => {
    expect(validateUserPreferences(valid({ [key]: value }))).toEqual(expect.any(String));
  });

  test.each([null, [], {}, { theme: 'dark' }, { battle: [] }, { battle: { arenaSize: 12 } },
    { ...valid(), email: 'someone@example.test' }, valid({ hidden: true }),
    JSON.parse('{"battle":{},"__proto__":{"admin":true}}'),
  ])('rejects unknown, incomplete or unsafe structures (%p)', value => {
    expect(validateUserPreferences(value)).toEqual(expect.any(String));
  });

  test.each([8, 12, 20])('enforces the actual participant limit for size %i', arenaSize => {
    const count = maxBattleParticipants(arenaSize);
    expect(validateUserPreferences(valid({ arenaSize, lastSelectedTanks: Array(count).fill('builtin:easy') }))).toBeNull();
    expect(validateUserPreferences(valid({ arenaSize, lastSelectedTanks: Array(count + 1).fill('builtin:easy') }))).not.toBeNull();
  });
});

describe('battle preference restoration', () => {
  const official = { id: 'builtin:easy', definition: { id: 'easy' } };
  const community = communityTankOption({ id: 'easy', ownerUsername: 'Pilot', name: 'Own tank' });
  test('keeps defaults for old accounts without preferences', () => {
    expect(restoreBattlePreferences({}, []).settings).toEqual(DEFAULT_BATTLE_PREFERENCES);
    expect(restoreBattlePreferences({}, []).participants).toEqual([]);
  });
  test('restores counts, order and current definitions using source-qualified references', () => {
    const restored = restoreBattlePreferences(valid({ lastSelectedTanks: [official.id, community.id, official.id] }), [official, community]);
    expect(restored.participants).toEqual([official, community, official]);
    expect(restored.participants[0]).toBe(official);
    expect(restored.participants[1].definition).toBe(community.definition);
  });
  test('skips missing/inaccessible references without fetching or trusting embedded objects', () => {
    const restored = restoreBattlePreferences(valid({ lastSelectedTanks: ['builtin:gone', community.id, official.id] }), [official]);
    expect(restored.participants).toEqual([official]);
    expect(restored.skippedTanks).toBe(2);
  });
  test('caps legacy oversized rosters and rejects invalid stored settings', () => {
    expect(restoreBattlePreferences(valid({ arenaSize: 8, lastSelectedTanks: Array(20).fill(official.id) }), [official]).participants).toHaveLength(maxBattleParticipants(8));
    const invalid = restoreBattlePreferences(valid({ arenaSize: 200 }), [official]);
    expect(invalid.invalid).toBe(true);
    expect(invalid.settings).toEqual(DEFAULT_BATTLE_PREFERENCES);
  });
  test('preserves the experimental Java execution cap when references are accessible', () => {
    const java = { id: 'saved:["Pilot","java"]', definition: { language: 'java' } };
    expect(restoreBattlePreferences(valid({ lastSelectedTanks: Array(8).fill(java.id) }), [java]).participants).toHaveLength(4);
  });
});
