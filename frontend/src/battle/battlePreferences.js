import { DEFAULT_BATTLE_PREFERENCES, maxBattleParticipants, validateUserPreferences } from '../../../shared/battlePreferences.js';
import { MAX_JAVA_BATTLE_TANKS } from '../game/tank-script/shared/tankScriptFeatures.js';

export function communityTankOption(tank) {
  return {
    id: `saved:${JSON.stringify([tank.ownerUsername, tank.id])}`,
    label: `${tank.name} (${tank.ownerUsername})`,
    definition: tank,
  };
}

export function restoreBattlePreferences(preferences, options) {
  const stored = preferences?.battle;
  let settings = { ...DEFAULT_BATTLE_PREFERENCES, ...stored, lastSelectedTanks: [] };
  const invalid = Boolean(stored && validateUserPreferences({ battle: settings }));
  if (invalid) settings = { ...DEFAULT_BATTLE_PREFERENCES };
  const references = !invalid && Array.isArray(stored?.lastSelectedTanks) ? stored.lastSelectedTanks : [];
  const available = new Map(options.map(option => [option.id, option]));
  const participants = [];
  let javaCount = 0;
  for (const reference of references) {
    if (participants.length >= maxBattleParticipants(settings.arenaSize)) break;
    const option = available.get(reference);
    // Resolve only from the current accessible catalog, never from preference data itself.
    if (!option) continue;
    if (option.definition.language === 'java') {
      if (javaCount >= MAX_JAVA_BATTLE_TANKS) continue;
      javaCount++;
    }
    participants.push(option);
  }
  return { settings, participants, invalid, skippedTanks: references.length - participants.length };
}
