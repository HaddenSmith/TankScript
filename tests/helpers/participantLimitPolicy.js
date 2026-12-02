// Test-only policy. The application source and its normal limits stay untouched.
export function testParticipantLimit(arenaSize) {
  return Math.min(16, Math.floor(arenaSize / 2) + 6);
}

export function withTestParticipantLimit(source, formula = 'Math.min(16, Math.floor(arenaSize / 2) + 6)') {
  const pattern = /export function maxBattleParticipants\(arenaSize\) \{[\s\S]*?\n\}/;
  if (!pattern.test(source)) throw new Error('Could not locate the shared participant policy.');
  return source.replace(pattern, () => `export function maxBattleParticipants(arenaSize) {\n  return ${formula};\n}`);
}
