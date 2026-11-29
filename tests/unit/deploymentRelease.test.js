import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, test } from '@jest/globals';

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
const script = readFileSync('scripts/deploy-release.sh', 'utf8');
const checkRelease = script.match(/check_release\(\) \{[\s\S]*?\n\}/)[0];

// Test the actual health function with local stubs, never a deployment or SSH.
const shell = checkRelease + `
service=startup
port=4000
current=/services/startup
target=/services/.startup-releases/20261111000000-0123456789abcdef
pm2() { printf 123; }
readlink() { printf '%s' "$PROCESS_TARGET"; }
curl() {
  case "\${@: -1}" in
    */api/health)
      case "$*" in
        *'%{http_code}'*) printf '%s\\n%s' "$HEALTH_BODY" "$HEALTH_STATUS" ;;
        *) [[ $HEALTH_STATUS == 200 ]] || return 22; printf '%s' "$HEALTH_BODY" ;;
      esac ;;
    */api/test) printf '%s' "$TEST_BODY" ;;
    */) printf 'release page' ;;
  esac
}
cmp() { [[ $(cat) == 'release page' && "$WRONG_PAGE" != yes ]]; }
check_release "$target" "$ALLOW_LEGACY"
`;

(existsSync(bash) ? describe : describe.skip)('deployment health compatibility', () => {
  const ready = JSON.stringify({ express: 'ready', database: 'ready' });
  function run(body, status, allowLegacy, extra = {}) {
    return spawnSync(bash, ['-c', shell], { encoding: 'utf8', env: {
      ...process.env, HEALTH_BODY: body, HEALTH_STATUS: String(status), ALLOW_LEGACY: allowLegacy,
      TEST_BODY: JSON.stringify({ message: 'TankScript service is running' }),
      PROCESS_TARGET: '/services/.startup-releases/20261111000000-0123456789abcdef', ...extra,
    } });
  }
  test.each([
    [ready, 200, 'no', 0],
    [JSON.stringify({ express: 'ready', database: 'ready', extra: true }), 200, 'no', 0],
    ['{}', 404, 'yes', 0], ['{}', 404, 'no', 1],
    [JSON.stringify({ express: 'ready', database: 'unavailable' }), 503, 'yes', 1],
    [JSON.stringify({ express: 'ready' }), 200, 'yes', 1],
  ])('health %s (%i), legacy fallback %s => %i', (body, status, legacy, expected) => {
    const result = run(body, status, legacy);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(expected);
  });
  test.each([{ PROCESS_TARGET: '/another-release' }, { WRONG_PAGE: 'yes' }])('rejects the wrong process/page (%p)', mismatch => {
    expect(run(ready, 200, 'no', mismatch).status).toBe(1);
  });
});
