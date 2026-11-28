import { useCallback, useEffect, useRef, useState } from 'react';
import './tank-editor.css';
import { registerTankScriptDefinitions } from './editor/tankScriptMonaco';
import starterJavaScriptCode from './editor/starter-code/starterJavaScriptCode.js';
import starterTypeScriptCode from './editor/starter-code/starterTypeScriptCode.js';
import starterPythonCode from './editor/starter-code/starterPythonCode.js';
import starterJavaCode from './editor/starter-code/starterJavaCode.js';
import { JAVA_DEBUGGER_ENABLED } from '../game/tank-script/shared/tankScriptFeatures.js';
import { isSupportedTankLanguage } from '../game/tank-script/shared/tankLanguages.js';
import {
  createTank,
  deleteTank,
  generateTankNames,
  getTanks,
  getUserPreferences,
  updateTank,
  updateUserPreferences,
} from '../services/api';
import { StatusMessage } from '../components/status-message';
import { TankConfiguration } from './components/TankConfiguration';
import { TankCodeEditor } from './components/TankCodeEditor';
import { TankScriptReference } from './components/TankScriptReference';
import { TankScriptDebugger } from './debugger/TankScriptDebugger';
import { DEFAULT_TANK_COLOR } from '../game/tankColors.js';

const starterTankCodes = {
  javascript: starterJavaScriptCode, typescript: starterTypeScriptCode, python: starterPythonCode,
  ...(JAVA_DEBUGGER_ENABLED ? { java: starterJavaCode } : {}),
};

export function TankEditor({ username }) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const [tankName, setTankName] = useState('');
  const [tankColor, setTankColor] = useState(DEFAULT_TANK_COLOR);
  const [tankCode, setTankCode] = useState('');
  const [tankLanguage, setTankLanguage] = useState('');
  const tankLanguageRef = useRef('');
  const languageDraftsRef = useRef({ ...starterTankCodes });
  const tankCodeRef = useRef('');
  const debuggerCodeChangedRef = useRef(null);
  const [savedTanks, setSavedTanks] = useState([]);
  const [selectedTankId, setSelectedTankId] = useState('');
  const [message, setMessage] = useState(null);
  const [isGeneratingName, setIsGeneratingName] = useState(false);
  const [tankNameSuggestions, setTankNameSuggestions] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeEditorTab, setActiveEditorTab] = useState('reference');
  const isSavingRef = useRef(false);
  const accountRef = useRef(null);
  const editorInteractedRef = useRef(false);
  const lastOpenedTankIdRef = useRef(undefined);
  const preferenceSaveRef = useRef(null);
  const [preferenceNotice, setPreferenceNotice] = useState(null);
  const selectedTank = savedTanks.find((tank) => tank.id === selectedTankId);

  useEffect(() => {
    const account = {};
    accountRef.current = account;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    setSavedTanks([]);
    setSelectedTankId('');
    setTankName('');
    setTankColor(DEFAULT_TANK_COLOR);
    loadTankCode('', '');
    setMessage(null);
    setPreferenceNotice(null);
    setTankNameSuggestions([]);
    setIsGeneratingName(false);
    setIsSaving(false);
    setIsDeleting(false);
    isSavingRef.current = false;
    editorInteractedRef.current = false;
    lastOpenedTankIdRef.current = undefined;

    const tanksRequest = getTanks({ signal: controller.signal }).then((result) => {
      if (accountRef.current !== account) return null;
      if (!result.ok) {
        setMessage({ type: 'danger', text: result.error });
        return null;
      }
      const tanks = result.data.filter(tank => JAVA_DEBUGGER_ENABLED || tank.language !== 'java');
      setSavedTanks(tanks);
      return tanks;
    });

    Promise.all([tanksRequest, getUserPreferences({ signal: controller.signal })])
      .then(([tanks, preferences]) => {
        if (accountRef.current !== account || editorInteractedRef.current) return;
        if (!preferences.ok) {
          setPreferenceNotice('Could not restore your last opened tank. You can still choose a tank below.');
          return;
        }
        const tankId = preferences.data.editor?.lastOpenedTankId ?? null;
        lastOpenedTankIdRef.current = tankId;
        const tank = tanks?.find(tank => tank.id === tankId && tank.ownerUsername === username);
        if (tank) openSavedTank(tank);
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      accountRef.current = null;
      controller.abort();
      clearTimeout(timeout);
      const pendingSave = preferenceSaveRef.current;
      preferenceSaveRef.current = null;
      if (pendingSave) {
        clearTimeout(pendingSave.timeout);
        pendingSave.controller.abort();
      }
    };
  }, [username]);

  function saveLastOpenedTank() {
    if (preferenceSaveRef.current) return;
    const tankId = lastOpenedTankIdRef.current;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const request = { controller, timeout };
    preferenceSaveRef.current = request;
    setPreferenceNotice(null);
    updateUserPreferences({ editor: { lastOpenedTankId: tankId } }, { signal: controller.signal })
      .then((result) => {
        if (preferenceSaveRef.current !== request) return;
        if (!result.ok && lastOpenedTankIdRef.current === tankId) {
          setPreferenceNotice('Could not remember this selection. Your tank can still be edited and saved.');
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (preferenceSaveRef.current !== request) return;
        preferenceSaveRef.current = null;
        // Finish writes in order so a slower request cannot restore an older selection.
        if (lastOpenedTankIdRef.current !== tankId) saveLastOpenedTank();
      });
  }

  function rememberOpenedTank(tankId) {
    if (lastOpenedTankIdRef.current === tankId) return;
    lastOpenedTankIdRef.current = tankId;
    saveLastOpenedTank();
  }

  const handleJavaDiagnostics = useCallback((diagnostics) => {
    const model = editorRef.current?.getModel();
    const monaco = monacoRef.current;
    if (model?.getLanguageId() !== 'java' || !monaco) return;
    const markers = diagnostics.filter(item => /(^|[\\/])MyTank\.java$/.test(item.file) && item.line > 0).map(item => ({
      startLineNumber: item.line, endLineNumber: item.line,
      startColumn: Math.max(1, item.column || 1), endColumn: Math.max(1, item.column || 1) + 1,
      message: item.message,
      severity: String(item.severity).toLowerCase() === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
    }));
    monaco.editor.setModelMarkers(model, 'tankscript-java', markers);
  }, []);

  function handleTankCodeChange(value) {
    const code = value ?? '';
    if (tankCodeRef.current === code) return;
    editorInteractedRef.current = true;

    // Let the debugger invalidate its result without receiving every Monaco edit as a prop.
    tankCodeRef.current = code;
    if (JAVA_DEBUGGER_ENABLED) handleJavaDiagnostics([]);
    if (tankLanguageRef.current) languageDraftsRef.current[tankLanguageRef.current] = code;
    debuggerCodeChangedRef.current?.();
    setTankCode(code);
  }

  function handleLanguageChange(language) {
    if (selectedTankId || isSavingRef.current || isDeleting) return;
    if (!isSupportedTankLanguage(language) || language === tankLanguageRef.current) return;
    editorInteractedRef.current = true;
    tankLanguageRef.current = language;
    setTankLanguage(language);
    handleTankCodeChange(languageDraftsRef.current[language]);
    debuggerCodeChangedRef.current?.();
  }

  function loadTankCode(code, language = 'javascript') {
    languageDraftsRef.current = {
      ...starterTankCodes,
      ...(language ? { [language]: code } : {}),
    };
    tankLanguageRef.current = language;
    setTankLanguage(language);
    handleTankCodeChange(code);
    debuggerCodeChangedRef.current?.();
  }

  function openSavedTank(tank) {
    setSelectedTankId(tank.id);
    setTankName(tank.name);
    setTankColor(tank.color.toLowerCase());
    loadTankCode(tank.code, tank.language ?? 'javascript');
    setMessage(null);
  }

  function handleTankSelection(tankId) {
    if (isSavingRef.current || isDeleting || (tankId && tankId === selectedTankId)) return;
    editorInteractedRef.current = true;
    const selectedTank = savedTanks.find((tank) => tank.id === tankId);
    if (selectedTank) {
      openSavedTank(selectedTank);
      rememberOpenedTank(selectedTank.id);
    } else {
      handleNewTank();
    }
  }

  function handleNewTank() {
    if (isSavingRef.current || isDeleting) return;
    editorInteractedRef.current = true;
    setSelectedTankId('');
    setTankName('');
    setTankColor(DEFAULT_TANK_COLOR);
    loadTankCode('', '');
    setMessage(null);
    rememberOpenedTank(null);
  }

  function handleTankNameChange(name) {
    editorInteractedRef.current = true;
    setTankName(name);
  }

  function handleTankColorChange(color) {
    editorInteractedRef.current = true;
    setTankColor(color);
  }

  function handleEditorMount(editor, monaco) {
    registerTankScriptDefinitions(monaco);
    editorRef.current = editor;
    monacoRef.current = monaco;
  }

  function handleSuggestName() {
    if (isGeneratingName) return;
    editorInteractedRef.current = true;
    const account = accountRef.current;

    setIsGeneratingName(true);
    setTankNameSuggestions([]);
    setMessage(null);
    generateTankNames().then((result) => {
      if (accountRef.current !== account) return;
      setIsGeneratingName(false);

      if (!result.ok) {
        setMessage({
          type: 'danger',
          text: result.error,
        });
        return;
      }

      setTankNameSuggestions(result.data.names);
    });
  }

  function handleDeleteTank() {
    if (isSavingRef.current || isDeleting) return;
    if (!selectedTank) {
      setMessage({ type: 'danger', text: 'Select a saved tank before deleting.' });
      return;
    }

    if (!window.confirm(`Delete "${selectedTank.name}"? This cannot be undone.`)) {
      return;
    }

    // A late deletion must not clear a different tank or a new draft.
    const account = accountRef.current;
    setIsDeleting(true);
    deleteTank(selectedTankId).then((result) => {
      if (accountRef.current !== account) return;
      setIsDeleting(false);
      if (!result.ok) {
        setMessage({
          type: 'danger',
          text: result.error,
        });
        return;
      }

      setSavedTanks((currentTanks) => currentTanks.filter((tank) => tank.id !== selectedTankId));
      handleNewTank();
      setMessage({ type: 'success', text: `${selectedTank.name} was deleted.` });
    });
  }

  function handleSave(e) {
    e.preventDefault();
    editorInteractedRef.current = true;
    if (!isSupportedTankLanguage(tankLanguage)) {
      setMessage({ type: 'warning', text: 'Choose a programming language before saving your tank.' });
      return;
    }
    if (tankLanguage === 'java' && !JAVA_DEBUGGER_ENABLED) {
      setMessage({ type: 'warning', text: 'Experimental Java is disabled.' });
      return;
    }

    const trimmedName = tankName.trim();
    if (!trimmedName) {
      setMessage({ type: 'danger', text: 'Please enter a tank name before saving.' });
      return;
    }

    if (isSavingRef.current || isDeleting) return;
    isSavingRef.current = true;
    const account = accountRef.current;
    setIsSaving(true);

    const model = editorRef.current?.getModel();
    const isTypeScript = tankLanguage === 'typescript';
    const isPython = tankLanguage === 'python';
    const isJava = tankLanguage === 'java';
    const syntaxDescription = isTypeScript ? 'TypeScript code' : 'JavaScript syntax';
    const syntaxCheck = !isPython && !isJava && model && monacoRef.current
      ? (isTypeScript
        ? monacoRef.current.typescript.getTypeScriptWorker()
        : monacoRef.current.typescript.getJavaScriptWorker())
        .then((getWorker) => getWorker(model.uri))
        .then((worker) => Promise.all([
          worker.getSyntacticDiagnostics(model.uri.toString()),
          isTypeScript ? worker.getSemanticDiagnostics(model.uri.toString()) : [],
        ]))
        .then((diagnostics) => diagnostics.flat().filter((diagnostic) => (
          diagnostic.category === 1 && (!isTypeScript || diagnostic.code !== 1108)
        )).length)
        .catch((error) => {
          console.error('Could not check TankScript syntax with Monaco:', error);
          return null;
        })
      : Promise.resolve(null);

    syntaxCheck.then((syntaxErrorCount) => {
      if (accountRef.current !== account) return;
      const tank = {
        name: trimmedName,
        code: tankCode,
        language: tankLanguage,
        color: tankColor.toLowerCase(),
      };
      const saveRequest = selectedTankId
        ? updateTank(selectedTankId, tank)
        : createTank(tank);

      saveRequest.then((result) => {
        if (accountRef.current !== account) return;
        isSavingRef.current = false;
        setIsSaving(false);

        if (!result.ok) {
          setMessage({
            type: 'danger',
            text: result.error,
          });
          return;
        }

        const saveAction = selectedTankId ? 'updated' : 'saved';
        if (selectedTankId) {
          setSavedTanks((currentTanks) => currentTanks.map((savedTank) => (
            savedTank.id === result.data.id ? result.data : savedTank
          )));
        } else {
          setSavedTanks((currentTanks) => [...currentTanks, result.data]);
          setSelectedTankId(result.data.id);
          rememberOpenedTank(result.data.id);
        }
        setTankName(trimmedName);
        if (isPython || isJava) {
          setMessage({
            type: 'success',
            text: `${trimmedName} was ${saveAction}. Use Generate Command in the Debugger to check ${isJava ? 'Java' : 'Python'} syntax.`,
          });
        } else if (syntaxErrorCount === null) {
          setMessage({
            type: 'warning',
            text: `Tank ${saveAction}, but Monaco could not check the ${syntaxDescription}.`,
          });
        } else if (syntaxErrorCount > 0) {
          setMessage({
            type: 'warning',
            text: `Tank ${saveAction}, but the code currently contains ${syntaxErrorCount} ${isTypeScript ? 'TypeScript' : 'JavaScript syntax'} error${syntaxErrorCount === 1 ? '' : 's'}.`,
          });
        } else {
          setMessage({ type: 'success', text: `${trimmedName} was ${saveAction}.` });
        }
      });
    });
  }

  return (
    <main className="tank-editor-page">
      <h1>Tank Editor</h1>
      {preferenceNotice && <p className="tank-language-help" role="status">{preferenceNotice}</p>}
      <form className="tank-editor-form" onSubmit={handleSave}>
        {message && (
          <StatusMessage type={message.type}>
            {message.text}
          </StatusMessage>
        )}
        <TankConfiguration
          tankName={tankName}
          tankColor={tankColor}
          selectedTank={selectedTank}
          selectedTankId={selectedTankId}
          isEditing={Boolean(selectedTankId)}
          savedTanks={savedTanks}
          onTankNameChange={handleTankNameChange}
          onTankColorChange={handleTankColorChange}
          onTankSelection={handleTankSelection}
          isGeneratingName={isGeneratingName}
          tankNameSuggestions={tankNameSuggestions}
          onSuggestName={handleSuggestName}
          onTankNameSuggestionSelect={handleTankNameChange}
          onNewTank={handleNewTank}
          onDeleteTank={handleDeleteTank}
          isSaving={isSaving}
          isDeleting={isDeleting}
          saveDisabled={!isSupportedTankLanguage(tankLanguage)}
        />

        <div className="tank-workspace">
          <TankCodeEditor
            tankCode={tankCode}
            tankLanguage={tankLanguage}
            languageLocked={Boolean(selectedTankId) || isSaving || isDeleting}
            onLanguageChange={handleLanguageChange}
            onEditorMount={handleEditorMount}
            onTankCodeChange={handleTankCodeChange}
          />
        </div>
        {tankLanguage && <div className="tank-editor-tabs">
          <div className="tank-editor-tab-list" role="tablist" aria-label="Tank editor tools">
            <button
              className="tank-editor-tab"
              id="tank-reference-tab"
              type="button"
              role="tab"
              aria-selected={activeEditorTab === 'reference'}
              aria-controls="tank-reference-panel"
              onClick={() => setActiveEditorTab('reference')}
            >
              API Reference
            </button>
            <button
              className="tank-editor-tab"
              id="tank-debugger-tab"
              type="button"
              role="tab"
              aria-selected={activeEditorTab === 'debugger'}
              aria-controls="tank-debugger-panel"
              onClick={() => setActiveEditorTab('debugger')}
            >
              Debugger
            </button>
          </div>
          <div
            id="tank-reference-panel"
            className="tank-editor-tab-panel"
            role="tabpanel"
            aria-labelledby="tank-reference-tab"
            hidden={activeEditorTab !== 'reference'}
          >
            <TankScriptReference language={tankLanguage} />
          </div>
          <div
            id="tank-debugger-panel"
            className="tank-editor-tab-panel"
            role="tabpanel"
            aria-labelledby="tank-debugger-tab"
            hidden={activeEditorTab !== 'debugger'}
          >
            <TankScriptDebugger
              tankColor={tankColor}
              tankName={tankName}
              tankCodeRef={tankCodeRef}
              tankLanguageRef={tankLanguageRef}
              codeChangedRef={debuggerCodeChangedRef}
              onJavaDiagnostics={handleJavaDiagnostics}
              isActive={activeEditorTab === 'debugger'}
            />
          </div>
        </div>}
      </form>

    </main>
  );
}
