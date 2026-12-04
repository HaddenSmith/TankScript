import { describe, expect, jest, test } from '@jest/globals';
import { registerTankScriptDefinitions } from '../../../frontend/src/tank-editor/editor/tankScriptMonaco.js';

jest.mock('../../../frontend/src/game/tank-script/shared/tankScript.d.ts?raw', () => ({
  __esModule: true,
  default: require('node:fs').readFileSync(require('node:path').resolve(__dirname,
    '../../../frontend/src/game/tank-script/shared/tankScript.d.ts'), 'utf8'),
}));

describe('TankScript Monaco definitions', () => {
  test('registers API types for both languages and configures only TypeScript defaults once', () => {
    const javascriptDefaults = { addExtraLib: jest.fn(), setCompilerOptions: jest.fn() };
    const typescriptDefaults = { addExtraLib: jest.fn(), setCompilerOptions: jest.fn(), setDiagnosticsOptions: jest.fn() };
    const monaco = { typescript: { javascriptDefaults, typescriptDefaults, ScriptTarget: { ES2020: 7 }, ModuleKind: { ES2020: 6 } } };
    monaco.languages = { registerCompletionItemProvider: jest.fn() };
    registerTankScriptDefinitions(monaco);
    registerTankScriptDefinitions(monaco);
    expect(javascriptDefaults.addExtraLib).toHaveBeenCalledTimes(1);
    expect(typescriptDefaults.addExtraLib).toHaveBeenCalledTimes(1);
    for (const defaults of [javascriptDefaults, typescriptDefaults]) {
      const definitions = defaults.addExtraLib.mock.calls[0][0];
      expect(definitions).toContain('declare const lastMoveBlocked: boolean;');
      expect(definitions).toContain('declare const lastMoveBlockedReason: TankScriptMoveBlockedReason;');
      expect(definitions).toContain("'out-of-bounds' | 'tank' | 'wall' | null");
    }
    expect(typescriptDefaults.setCompilerOptions).toHaveBeenCalledWith({
      target: 7, module: 6, lib: ['lib.es2020.d.ts'], strict: true, moduleDetection: 3,
    });
    expect(typescriptDefaults.setDiagnosticsOptions).toHaveBeenCalledWith({ diagnosticCodesToIgnore: [1108] });
    expect(javascriptDefaults.setCompilerOptions).not.toHaveBeenCalled();
    expect(monaco.languages.registerCompletionItemProvider).toHaveBeenCalledTimes(1);
    expect(monaco.languages.registerCompletionItemProvider).toHaveBeenCalledWith('python', expect.any(Object));
  });
});
