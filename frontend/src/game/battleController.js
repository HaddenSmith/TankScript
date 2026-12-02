import { BattleEngine } from './engine/battleEngine.js';
import { Tank } from './engine/tank.js';
import { maxBattleParticipants } from '../../../shared/battlePreferences.js';

export { MIN_ARENA_SIZE, MAX_ARENA_SIZE, BATTLE_SPEED_OPTIONS, maxBattleParticipants } from '../../../shared/battlePreferences.js';

function getStartingPosition(participantIndex, participantCount, arenaSize) {
  const columnCount = Math.ceil(Math.sqrt(participantCount));
  const rowCount = Math.ceil(participantCount / columnCount);
  const column = participantIndex % columnCount;
  const row = Math.floor(participantIndex / columnCount);
  const spacing = arenaSize - 3;

  return {
    x: columnCount === 1
      ? Math.floor(arenaSize / 2)
      : 1 + Math.round((column / (columnCount - 1)) * spacing),
    y: rowCount === 1
      ? Math.floor(arenaSize / 2)
      : 1 + Math.round((row / (rowCount - 1)) * spacing),
  };
}

// Use the same starting positions for the Battle page and benchmarks.
export function createBattleFromSelectedTanks(
  participants,
  arenaSize,
  startingHealth = 3,
  wallsEnabled = false,
  powerupsEnabled = false,
) {
  const maxParticipants = maxBattleParticipants(arenaSize);
  if (participants.length > maxParticipants) {
    throw new Error(`This arena supports at most ${maxParticipants} tanks.`);
  }
  // Spawn positions use the inner grid, leaving the outside lane clear.
  if (participants.length > (arenaSize - 2) ** 2) {
    throw new Error('This arena does not have enough distinct starting positions for these tanks.');
  }
  const battleEngine = new BattleEngine(arenaSize, arenaSize, false, powerupsEnabled);

  participants.forEach((participant, index) => {
    const position = getStartingPosition(index, participants.length, arenaSize);
    const sourceTankId = participant.id;
    const runtimeTank = new Tank(
      index + 1,
      participant.name,
      position.x,
      position.y,
      participant.code,
      startingHealth,
      participant.color,
      sourceTankId,
    );

    battleEngine.addTank(runtimeTank);
  });

  // Generate after spawning tanks so walls cannot occupy their starting cells.
  if (wallsEnabled) battleEngine.arena.generateWalls();

  return battleEngine;
}
