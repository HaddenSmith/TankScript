export const MIN_ARENA_SIZE = 8;
export const MAX_ARENA_SIZE = 20;
export const MIN_STARTING_HEALTH = 1;
export const MAX_STARTING_HEALTH = 5;

// End a battle after this many completed game ticks, regardless of activity.
export const MAX_BATTLE_TICKS = 1000;
// End after this many consecutive ticks without damage to a tank.
// Movement, shooting, wall damage and collecting power-ups do not reset this timer.
export const MAX_TICKS_WITHOUT_DAMAGE = 125;

// Boost newly fired bullets for this many game ticks after collection.
// Collection on tick N boosts N+1 through N+duration; recollection resets it.
export const LIGHTNING_DURATION_TICKS = 30;
// Replenish missing pickup types before movement at completed-tick counts
// 0, interval, 2 * interval, ... while power-ups are enabled.
export const POWERUP_SPAWN_INTERVAL_TICKS = 75;

// Labels and requested seconds between tick starts.
// Slow execution/rendering delays the next tick.
// Slider order: slower on the left, faster on the right.
export const BATTLE_SPEED_PRESETS = Object.freeze([
  { speedValue: 1, label: 'Very Slow' },
  { speedValue: 0.75, label: 'Slow' },
  { speedValue: 0.5, label: 'Normal' },
  { speedValue: 0.25, label: 'Fast' },
  { speedValue: 0.125, label: 'Very Fast' },
  { speedValue: 0.01, label: 'Ultra Fast' },
]);
export const BATTLE_SPEED_OPTIONS = Object.freeze(BATTLE_SPEED_PRESETS.map(preset => preset.speedValue));
export const DEFAULT_BATTLE_PREFERENCES = Object.freeze({
  arenaSize: 12,
  startingHealth: 3,
  // Keep the default equal to one of the speedValue entries above.
  battleSpeed: 0.5,
  enableWalls: false,
  enablePowerups: false,
  lastSelectedTanks: Object.freeze([]),
});

export function maxBattleParticipants(arenaSize) {
  return Math.min(12, Math.floor(arenaSize / 2) + 2);
}

export function isBattleTankReference(value) {
  if (typeof value !== 'string' || value.length > 512) return false;
  if (/^builtin:[A-Za-z0-9_-]{1,64}$/.test(value)) return true;
  if (!value.startsWith('saved:')) return false;
  try {
    const reference = JSON.parse(value.slice(6));
    return Array.isArray(reference) && reference.length === 2 &&
      reference.every(part => typeof part === 'string' && part.length > 0 && part.length <= 128);
  } catch {
    return false;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Update one supported category per request; other stored categories remain untouched.
export function validateUserPreferences(preferences) {
  if (!isObject(preferences) || Object.keys(preferences).length !== 1 ||
      (!Object.hasOwn(preferences, 'battle') && !Object.hasOwn(preferences, 'editor'))) {
    return 'Provide a battle or editor preferences object.';
  }
  if (Object.hasOwn(preferences, 'editor')) {
    const editor = preferences.editor;
    if (!isObject(editor) || Object.keys(editor).length !== 1 || !Object.hasOwn(editor, 'lastOpenedTankId')) {
      return 'Editor preferences must contain only lastOpenedTankId.';
    }
    if (editor.lastOpenedTankId !== null &&
        (typeof editor.lastOpenedTankId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(editor.lastOpenedTankId))) {
      return 'Last opened tank must be a valid saved tank ID or null.';
    }
    return null;
  }
  const battle = preferences.battle;
  const fields = Object.keys(DEFAULT_BATTLE_PREFERENCES);
  if (!isObject(battle) || Object.keys(battle).length !== fields.length ||
      fields.some(field => !Object.hasOwn(battle, field))) {
    return 'Battle preferences must contain only the supported settings.';
  }
  if (!Number.isInteger(battle.arenaSize) || battle.arenaSize < MIN_ARENA_SIZE || battle.arenaSize > MAX_ARENA_SIZE) {
    return `Arena size must be an integer from ${MIN_ARENA_SIZE} to ${MAX_ARENA_SIZE}.`;
  }
  if (!Number.isInteger(battle.startingHealth) || battle.startingHealth < MIN_STARTING_HEALTH || battle.startingHealth > MAX_STARTING_HEALTH) {
    return `Starting health must be an integer from ${MIN_STARTING_HEALTH} to ${MAX_STARTING_HEALTH}.`;
  }
  if (!BATTLE_SPEED_OPTIONS.includes(battle.battleSpeed)) return 'Choose a supported battle speed.';
  if (typeof battle.enableWalls !== 'boolean' || typeof battle.enablePowerups !== 'boolean') {
    return 'Walls and power-ups must be true or false.';
  }
  if (!Array.isArray(battle.lastSelectedTanks) || battle.lastSelectedTanks.length > maxBattleParticipants(battle.arenaSize) ||
      !battle.lastSelectedTanks.every(isBattleTankReference)) {
    return 'Selected tanks must be valid references within the arena participant limit.';
  }
  return null;
}
