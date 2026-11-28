import { language as javascript } from 'monaco-editor/languages/definitions/javascript/javascript.js';
import { language as typescript } from 'monaco-editor/languages/definitions/typescript/typescript.js';
import { language as python } from 'monaco-editor/languages/definitions/python/python.js';
import { CODE_COLORS } from '../../components/codePalette.js';
import { TANK_SCRIPT_ACTIONS } from '../../game/tank-script/shared/tankScriptRunnerProtocol.js';
import { TANK_SCRIPT_WORLD_STATE_NAMES } from '../../game/tank-script/shared/tankScriptSnapshot.js';

export const TANK_SCRIPT_THEME = 'tankscript-dark';

const apiNames = [
  ...TANK_SCRIPT_ACTIONS,
  'tankId', 'tankPosition', 'tankRotation', 'tankHealth',
  'allTanks', 'allBullets', 'arenaWidth', 'arenaHeight',
  ...TANK_SCRIPT_WORLD_STATE_NAMES,
];

function withApiTokens(language, names, state) {
  return {
    ...language,
    tokenizer: {
      ...language.tokenizer,
      // Extend code identifiers only; the original string/comment states stay intact.
      [state]: [
        [new RegExp(`(?:${names.join('|')})(?![\\w$])`), 'tankscript.api'],
        ...language.tokenizer[state],
      ],
    },
  };
}

export function registerTankScriptTheme(monaco) {
  monaco.editor.defineTheme(TANK_SCRIPT_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: Object.entries(CODE_COLORS).map(([token, color]) => ({
      token: token === 'api' ? 'tankscript.api' : token,
      foreground: color.slice(1),
    })),
    colors: {
      'editor.background': '#16222D',
      'editor.foreground': '#E5E9EA',
      'editorCursor.foreground': CODE_COLORS.api,
    },
  });
  monaco.languages.setMonarchTokensProvider('javascript', withApiTokens(javascript, apiNames, 'common'));
  monaco.languages.setMonarchTokensProvider('typescript', withApiTokens(typescript, apiNames, 'common'));
  const pythonNames = apiNames.map(name => name.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase()));
  monaco.languages.setMonarchTokensProvider('python', withApiTokens(python, pythonNames, 'root'));
}
