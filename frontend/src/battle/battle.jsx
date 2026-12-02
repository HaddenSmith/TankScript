import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getAllTanks, getUserPreferences, updateUserPreferences } from '../services/api';
import { DEFAULT_BATTLE_PREFERENCES, MIN_STARTING_HEALTH, MAX_STARTING_HEALTH, isBattleTankReference } from '../../../shared/battlePreferences.js';
import { communityTankOption, restoreBattlePreferences } from './battlePreferences.js';
import { builtInTanks } from '../game/builtInTanks/builtInTanks';
import { BattleEngine } from '../game/engine/battleEngine.js';
import { TANK_SCRIPT_LIMITS, TankScriptCompileError, TankScriptExecutionError, validateTankSource } from '../game/tank-script/shared/tankScriptRunnerProtocol.js';
import { JAVA_DEBUGGER_ENABLED, MAX_JAVA_BATTLE_TANKS } from '../game/tank-script/shared/tankScriptFeatures.js';
import { DEFAULT_TANK_COLOR } from '../game/tankColors.js';
import { TankLanguageLogo } from '../components/TankLanguageLogo.jsx';
import { BattleArena } from './components/BattleArena';
import { PowerupIcon } from './components/BattlePowerup';
import {
  BATTLE_SPEED_OPTIONS,
  MAX_ARENA_SIZE,
  MIN_ARENA_SIZE,
  createBattleFromSelectedTanks,
  maxBattleParticipants,
} from '../game/battleController.js';
import { createBattleEventsFromSnapshots, createBattleStateSnapshot } from '../game/battleState.js';

const DEFAULT_ARENA_SIZE = DEFAULT_BATTLE_PREFERENCES.arenaSize;
const DEFAULT_STARTING_HEALTH = DEFAULT_BATTLE_PREFERENCES.startingHealth;
const DEFAULT_TICK_INTERVAL_SECONDS = DEFAULT_BATTLE_PREFERENCES.battleSpeed;
const PREFERENCE_REQUEST_TIMEOUT_MS = 8000;
const MAX_BATTLE_EVENTS = 50;
const BUILT_IN_DIFFICULTY_ORDER = {
  easy: 0,
  medium: 1,
  hard: 2,
  expert: 3,
  overkill: 4,
};
const EMPTY_ARENA = {
  width: DEFAULT_ARENA_SIZE,
  height: DEFAULT_ARENA_SIZE,
  tanks: [],
  bullets: [],
  walls: [],
  hearts: [],
  lightnings: [],
};
const OFFICIAL_TANK_OPTIONS = [...builtInTanks]
  .sort((first, second) => (
    BUILT_IN_DIFFICULTY_ORDER[first.difficulty] -
      BUILT_IN_DIFFICULTY_ORDER[second.difficulty] ||
    first.name.localeCompare(second.name)
  ))
  .map((tank) => ({
    id: `builtin:${tank.id}`,
    label: tank.name,
    definition: tank,
  }));

export function Battle({ username }) {
  const [savedTanks, setSavedTanks] = useState([]);
  const [javaTankOptions, setJavaTankOptions] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [arenaSize, setArenaSize] = useState(DEFAULT_ARENA_SIZE);
  const [startingHealth, setStartingHealth] = useState(DEFAULT_STARTING_HEALTH);
  const [wallsEnabled, setWallsEnabled] = useState(DEFAULT_BATTLE_PREFERENCES.enableWalls);
  const [powerupsEnabled, setPowerupsEnabled] = useState(DEFAULT_BATTLE_PREFERENCES.enablePowerups);
  const [tickIntervalSeconds, setTickIntervalSeconds] = useState(DEFAULT_TICK_INTERVAL_SECONDS);
  const [loadError, setLoadError] = useState('');
  const [setupLoading, setSetupLoading] = useState(true);
  const [preferenceNotice, setPreferenceNotice] = useState('');
  const [battlePhase, setBattlePhase] = useState('ready');
  const [battleError, setBattleError] = useState('');
  const [loadingMessage, setLoadingMessage] = useState('');
  const [battleState, setBattleState] = useState(null);
  const [activeEffects, setActiveEffects] = useState([]);
  const [setupCollapsed, setSetupCollapsed] = useState(false);
  const arenaRef = useRef(null);
  const activeBattleRef = useRef(null);
  const nextEffectIdRef = useRef(1);
  const nextJavaTankId = useRef(1);
  const preferenceSaveRef = useRef(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), PREFERENCE_REQUEST_TIMEOUT_MS);
    resetBattle();
    setSavedTanks([]);
    setJavaTankOptions([]);
    setParticipants([]);
    setArenaSize(DEFAULT_ARENA_SIZE);
    setStartingHealth(DEFAULT_STARTING_HEALTH);
    setTickIntervalSeconds(DEFAULT_TICK_INTERVAL_SECONDS);
    setWallsEnabled(DEFAULT_BATTLE_PREFERENCES.enableWalls);
    setPowerupsEnabled(DEFAULT_BATTLE_PREFERENCES.enablePowerups);
    setLoadError('');
    setPreferenceNotice('');
    setSetupLoading(true);

    Promise.all([
      getAllTanks({ signal: controller.signal }),
      getUserPreferences({ signal: controller.signal }),
    ]).then(([tanks, preferences]) => {
      if (!active) return;
      const availableTanks = tanks.ok ? tanks.data.filter(tank => JAVA_DEBUGGER_ENABLED || tank.language !== 'java') : [];
      setSavedTanks(availableTanks);
      if (!tanks.ok) setLoadError(tanks.error);
      if (!preferences.ok) {
        setPreferenceNotice('Could not load your saved setup. You can use the default settings.');
      } else if (preferences.data?.battle) {
        const restored = restoreBattlePreferences(preferences.data, [
          ...OFFICIAL_TANK_OPTIONS, ...availableTanks.map(communityTankOption),
        ]);
        setArenaSize(restored.settings.arenaSize);
        setStartingHealth(restored.settings.startingHealth);
        setTickIntervalSeconds(restored.settings.battleSpeed);
        setWallsEnabled(restored.settings.enableWalls);
        setPowerupsEnabled(restored.settings.enablePowerups);
        setParticipants(restored.participants);
        if (restored.invalid) setPreferenceNotice('Your saved setup was invalid. Using the default settings.');
        else if (restored.skippedTanks) setPreferenceNotice('Some saved tanks are no longer available and were skipped.');
      }
      setSetupLoading(false);
    }).catch(() => {
      if (!active) return;
      setPreferenceNotice('Could not load your saved setup. You can use the default settings.');
      setSetupLoading(false);
    }).finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
      cancelPreferenceSave();
    };
  }, [username]);

  const communityTankOptions = useMemo(() => (
    [...savedTanks]
      .sort((first, second) => (
        first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }) ||
        first.ownerUsername.localeCompare(second.ownerUsername, undefined, { sensitivity: 'base' }) ||
        first.id.localeCompare(second.id)
      ))
      .map(communityTankOption)
  ), [savedTanks]);
  const participantQuantities = useMemo(() => (
    participants.reduce((quantities, participant) => {
      const currentQuantity = quantities.get(participant.definition) ?? 0;
      quantities.set(participant.definition, currentQuantity + 1);
      return quantities;
    }, new Map())
  ), [participants]);
  const hasValidSelections = participants.length >= 2;
  const maxParticipants = maxBattleParticipants(arenaSize);
  const javaParticipantCount = participants.filter(participant => participant.definition.language === 'java').length;
  const canStartBattle = !setupLoading && hasValidSelections && participants.length <= maxParticipants && javaParticipantCount <= MAX_JAVA_BATTLE_TANKS;
  const participantCount = participants.length;
  const tickIntervalLabel = tickIntervalSeconds === 1
    ? '1.0'
    : String(tickIntervalSeconds);
  const arena = battleState?.arena ?? {
    ...EMPTY_ARENA,
    width: arenaSize,
    height: arenaSize,
  };
  const events = battleState?.events ?? [];
  const result = battleState?.result ?? null;
  const tickCount = battleState?.tickCount ?? 0;
  const battleStatus = {
    ready: 'READY',
    starting: loadingMessage || 'INITIALIZING TANKSCRIPTS...',
    running: 'EXECUTING TANKSCRIPTS...',
    paused: 'BATTLE PAUSED',
    complete: 'BATTLE COMPLETE',
    stopped: 'BATTLE STOPPED',
  }[battlePhase];

  const stopBattle = useCallback(() => {
    const battle = activeBattleRef.current;
    activeBattleRef.current = null;
    battle?.controller.abort();
  }, []);

  useLayoutEffect(() => stopBattle, [stopBattle]);

  const reportBattleError = useCallback((error) => {
    console.error('TankScript battle stopped:', error);
    stopBattle();
    setBattlePhase('stopped');
    setBattleError(error instanceof TankScriptCompileError || error instanceof TankScriptExecutionError
      ? error.message
      : 'The TankScript runner stopped. Start a new battle to try again.');
  }, [stopBattle]);

  async function handleStartBattle(event) {
    event.preventDefault();
    if (!canStartBattle) return;

    stopBattle();
    let engine;
    try {
      engine = createBattleFromSelectedTanks(
        participants.map((participant) => participant.definition),
        arenaSize,
        startingHealth,
        wallsEnabled,
        powerupsEnabled,
      );
    } catch (error) {
      setBattleError(error.message);
      return;
    }
    const battle = {
      engine,
      controller: new AbortController(),
      runner: null,
      pendingTick: null,
      tickStartedAt: null,
      paused: false,
      reportedErrors: new Map(),
    };
    activeBattleRef.current = battle;
    saveBattlePreferences();
    setActiveEffects([]);
    setBattleError('');
    setLoadingMessage('');
    const snapshot = createBattleStateSnapshot(engine, startingHealth);
    const roster = participants.map(({ definition }, index) => `Tank #${index + 1} (${definition.name})`);
    setBattleState({ ...snapshot, events: [`Initializing tanks: ${roster.join(', ')}.`], result: null, tickCount: 0 });
    setBattlePhase('starting');
    setSetupCollapsed(true);
    window.requestAnimationFrame(() => {
      if (activeBattleRef.current !== battle) return;
      const arenaElement = arenaRef.current?.querySelector('.battle-arena')
        ?? arenaRef.current;
      const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      arenaElement?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    });

    try {
      const { createTankScriptBattleRunner } = await import('../game/tank-script/shared/tankScriptWorkerRunner');
      if (activeBattleRef.current !== battle) return;

      const tanks = engine.arena.tanks.map((tank, index) => ({
        tankId: tank.id,
        source: tank.code,
        language: participants[index].definition.language ?? 'javascript',
      }));
      const options = { signal: battle.controller.signal };
      if (tanks.some(tank => tank.language === 'python' || tank.language === 'java')) {
        options.onStatus = (message) => {
          if (activeBattleRef.current === battle) setLoadingMessage(message);
        };
      }
      battle.runner = await createTankScriptBattleRunner(tanks, options);
      if (activeBattleRef.current !== battle) {
        await battle.runner.dispose();
        return;
      }
      setBattleState((current) => ({ ...current, events: [`Battle started: ${roster.join(', ')}.`] }));
      setBattlePhase('running');
    } catch (error) {
      if (activeBattleRef.current === battle) {
        reportBattleError(error);
      }
    }
  }

  function cancelPreferenceSave() {
    const request = preferenceSaveRef.current;
    preferenceSaveRef.current = null;
    if (!request) return;
    window.clearTimeout(request.timeout);
    request.controller.abort();
  }

  function saveBattlePreferences() {
    cancelPreferenceSave();
    setPreferenceNotice('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), PREFERENCE_REQUEST_TIMEOUT_MS);
    const request = { controller, timeout };
    preferenceSaveRef.current = request;
    // Local Java uploads have temporary IDs and must be imported again after a reload.
    const lastSelectedTanks = participants.map(participant => participant.id).filter(isBattleTankReference);
    updateUserPreferences({ battle: {
      arenaSize, startingHealth, battleSpeed: tickIntervalSeconds,
      enableWalls: wallsEnabled, enablePowerups: powerupsEnabled, lastSelectedTanks,
    } }, { signal: controller.signal }).then(result => {
      if (preferenceSaveRef.current !== request) return;
      if (!result.ok) setPreferenceNotice('Could not save your setup. This battle can still run; try again when connected.');
    }).finally(() => {
      window.clearTimeout(timeout);
      if (preferenceSaveRef.current === request) preferenceSaveRef.current = null;
    });
  }

  const removeActiveEffect = useCallback((effectId) => {
    setActiveEffects((currentEffects) => (
      currentEffects.filter((effect) => effect.id !== effectId)
    ));
  }, []);

  useLayoutEffect(() => {
    const battle = activeBattleRef.current;
    if (battlePhase !== 'running' || !battle) return;

    let active = true;
    const elapsed = battle.tickStartedAt === null ? 0 : performance.now() - battle.tickStartedAt;
    const delay = battle.pendingTick ? 0 : Math.max(0, tickIntervalSeconds * 1000 - elapsed);
    const timer = window.setTimeout(async () => {
      if (activeBattleRef.current !== battle || battle.paused) return;

      try {
        // Keep the same batch if the player pauses or changes speed during execution.
        if (!battle.pendingTick) {
          battle.tickStartedAt = performance.now();
          battle.pendingTick = battle.runner.runTick(battle.engine.getTankScriptStates());
        }
        const { results } = await battle.pendingTick;
        if (!active || activeBattleRef.current !== battle || battle.paused) return;
        battle.pendingTick = null;

        const commands = {};
        for (const { tankId, command } of results) {
          if (command) commands[tankId] = command.action;
        }
        const tickResult = battle.engine.resolveTick(commands);
        const snapshot = createBattleStateSnapshot(battle.engine, startingHealth);
        const tickEffects = battle.engine.getLastTickEvents().map((effect) => ({
          ...effect,
          id: nextEffectIdRef.current++,
        }));
        if (tickEffects.length > 0) {
          setActiveEffects((currentEffects) => [...currentEffects, ...tickEffects]);
        }
        const newEvents = createBattleEventsFromSnapshots(battleState, snapshot, tickResult);
        for (const { tankId, error } of results) {
          const message = error?.message ?? error?.code;
          if (!error) {
            battle.reportedErrors.delete(tankId);
          } else if (battle.reportedErrors.get(tankId) !== message) {
            battle.reportedErrors.set(tankId, message);
            newEvents.push(`Tank #${tankId}: ${message}`);
          }
        }
        const nextEvents = [...battleState.events, ...newEvents].slice(-MAX_BATTLE_EVENTS);
        setBattleState({
          ...snapshot,
          events: nextEvents,
          result: tickResult,
          tickCount: battle.engine.getTickCount(),
        });

        if (tickResult !== null) {
          setBattlePhase('complete');
          battle.runner.dispose().catch((error) => {
            if (!battle.controller.signal.aborted) console.error('Could not clean up the battle runner:', error);
          }).finally(() => {
            if (activeBattleRef.current === battle) activeBattleRef.current = null;
          });
        }
      } catch (error) {
        if (activeBattleRef.current === battle) reportBattleError(error);
      }
    }, delay);

    // Schedule from the committed snapshot so slow batches never queue extra ticks.
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [battlePhase, battleState, tickIntervalSeconds, startingHealth, reportBattleError]);

  function togglePause() {
    const battle = activeBattleRef.current;
    if (!battle?.runner) return;

    battle.paused = !battle.paused;
    if (!battle.paused) battle.tickStartedAt = null;
    setBattlePhase(battle.paused ? 'paused' : 'running');
  }

  function resetBattle() {
    stopBattle();
    setBattlePhase('ready');
    setBattleError('');
    setBattleState(null);
    setActiveEffects([]);
    setSetupCollapsed(false);
  }

  function handleArenaSizeChange(event) {
    setArenaSize(Number(event.target.value));
    resetBattle();
  }

  function handleStartingHealthChange(event) {
    setStartingHealth(Number(event.target.value));
    resetBattle();
  }

  function handleBattleSpeedChange(event) {
    setTickIntervalSeconds(BATTLE_SPEED_OPTIONS[Number(event.target.value)]);
  }

  function handleAddParticipant(option) {
    if (participantCount >= maxParticipants) return;
    if (option.definition.language === 'java' && javaParticipantCount >= MAX_JAVA_BATTLE_TANKS) {
      setBattleError(`Experimental battles support at most ${MAX_JAVA_BATTLE_TANKS} Java tanks.`);
      return;
    }

    setParticipants(currentParticipants => [...currentParticipants, option]);
    resetBattle();
  }

  function handleRemoveParticipant(option) {
    let participantIndex = -1;
    for (let index = participants.length - 1; index >= 0; index -= 1) {
      if (participants[index].definition === option.definition) {
        participantIndex = index;
        break;
      }
    }
    if (participantIndex < 0) return;

    setParticipants((currentParticipants) => [
      ...currentParticipants.slice(0, participantIndex),
      ...currentParticipants.slice(participantIndex + 1),
    ]);
    resetBattle();
  }

  async function handleJavaFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!JAVA_DEBUGGER_ENABLED || !file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.java') || file.size > TANK_SCRIPT_LIMITS.sourceLength) {
        throw new Error('Choose a .java source file up to 100 KB.');
      }
      const code = await file.text();
      validateTankSource(code);
      const id = 'experimental-java:' + nextJavaTankId.current++;
      const name = file.name.slice(0, -5);
      setJavaTankOptions(options => [...options, {
        id, label: name + ' (Java — experimental)',
        definition: { id, name, code, language: 'java', color: DEFAULT_TANK_COLOR },
      }]);
      resetBattle();
    } catch (error) {
      setBattleError(error.message);
    }
  }

  function renderTankOption(option) {
    const quantity = participantQuantities.get(option.definition) ?? 0;
    return (
      <li
        className={`battle-tank-option${quantity > 0 ? ' battle-tank-option--selected' : ''}`}
        key={option.id}
      >
        <div className="battle-tank-option-name">
          <span
            className="battle-roster-swatch"
            style={{ backgroundColor: option.definition.color }}
            aria-hidden="true"
          />
          <TankLanguageLogo language={option.definition.language} />
          <span>{option.label}</span>
        </div>
        <div className="battle-tank-quantity">
          <button
            className="battle-quantity-button"
            type="button"
            onClick={() => handleRemoveParticipant(option)}
            disabled={quantity === 0}
            aria-label={`Remove one ${option.label}`}
          >
            −
          </button>
          <output aria-label={`${quantity} ${option.label} selected`}>
            {quantity}
          </output>
          <button
            className="battle-quantity-button"
            type="button"
            onClick={() => handleAddParticipant(option)}
            disabled={participantCount >= maxParticipants || (option.definition.language === 'java' && javaParticipantCount >= MAX_JAVA_BATTLE_TANKS)}
            aria-label={`Add one ${option.label}`}
          >
            +
          </button>
        </div>
      </li>
    );
  }

  const setupSummary = `${participantCount} ${participantCount === 1 ? 'tank' : 'tanks'} • `
    + `${arenaSize} × ${arenaSize} • ${startingHealth} HP • ${tickIntervalLabel}s/tick`
    + (wallsEnabled ? ' • Walls enabled' : '')
    + (powerupsEnabled ? ' • Power-ups enabled' : '');

  return (
    <main className="battle-page">
      <h1>Battle Arena</h1>

      <section className="battle-setup" aria-labelledby="setup-heading">
        {setupLoading && <p className="battle-field-help" role="status">Loading your saved battle setup…</p>}
        {preferenceNotice && <p className="battle-field-help" role="status">{preferenceNotice}</p>}
        {setupCollapsed ? (
          <div className="battle-setup-summary">
            <div>
              <p className="battle-label">BATTLE CONTROL</p>
              <h2 id="setup-heading">Battle Setup</h2>
              <p>{setupSummary}</p>
            </div>
            <button
              className="btn btn-outline-primary"
              type="button"
              onClick={() => setSetupCollapsed(false)}
            >
              Edit Setup
            </button>
          </div>
        ) : (
          <>
            <p className="battle-label">BATTLE CONTROL</p>
            <h2 id="setup-heading">Battle Setup</h2>
            <form onSubmit={handleStartBattle}>
              <fieldset disabled={setupLoading}>
                <div className="battle-field mb-3">
                  <div className="battle-roster-heading">
                    <h3>Tanks</h3>
                    <span aria-live="polite">{participantCount} / {maxParticipants} selected</span>
                  </div>
                  {participantCount > maxParticipants && (
                    <p className="battle-field-help" role="alert">
                      Remove {participantCount - maxParticipants} tank
                      {participantCount - maxParticipants === 1 ? '' : 's'} to fit this arena.
                    </p>
                  )}
                  <ul className="battle-tank-selector">
                    {JAVA_DEBUGGER_ENABLED && (
                      <>
                        <li className="battle-tank-group-heading">
                          <h4>Experimental Java Tanks</h4>
                        </li>
                        <li className="battle-tank-empty">
                          <label htmlFor="java-tank-file">Load Java tank (.java)</label>
                          <input className="form-control mt-2" id="java-tank-file" type="file" accept=".java" onChange={handleJavaFile} />
                          <p className="battle-field-help">Use saved Java tanks below or load a local MyTank source file.
                            Local files stay on this page. Each battle supports up to {MAX_JAVA_BATTLE_TANKS} Java tanks.</p>
                        </li>
                        {javaTankOptions.map(renderTankOption)}
                      </>
                    )}
                    <li className="battle-tank-group-heading">
                      <h4>Community Tanks</h4>
                    </li>
                    {communityTankOptions.length === 0 && !loadError ? (
                      <li className="battle-tank-empty">{setupLoading ? 'Loading community tanks…' : 'No community tanks available yet.'}</li>
                    ) : communityTankOptions.map(renderTankOption)}
                    <li className="battle-tank-group-heading">
                      <h4>Official Tanks</h4>
                    </li>
                    {OFFICIAL_TANK_OPTIONS.map(renderTankOption)}
                  </ul>
                  <p className="battle-field-help">
                    Select at least two tanks. You can add the same tank more than once.
                  </p>
                  {JAVA_DEBUGGER_ENABLED && javaParticipantCount > 0 && (
                    <p className="battle-field-help" role="status">
                      Java: {javaParticipantCount} / {MAX_JAVA_BATTLE_TANKS}.
                      {javaParticipantCount >= MAX_JAVA_BATTLE_TANKS && ' Java limit reached. Remove a Java tank to add another, or choose another language.'}
                    </p>
                  )}
                </div>
                <div className="battle-config-grid">
                  <div className="battle-size-control">
                    <div className="battle-size-heading">
                      <label htmlFor="arena-size">Arena size</label>
                      <output htmlFor="arena-size">{arenaSize} × {arenaSize}</output>
                    </div>
                    <input
                      className="form-range"
                      id="arena-size"
                      name="arena-size"
                      type="range"
                      min={MIN_ARENA_SIZE}
                      max={MAX_ARENA_SIZE}
                      step="1"
                      value={arenaSize}
                      onChange={handleArenaSizeChange}
                      aria-describedby="arena-size-help"
                    />
                    <p className="battle-field-help" id="arena-size-help">
                      Choose a square arena from {MIN_ARENA_SIZE} × {MIN_ARENA_SIZE} to {MAX_ARENA_SIZE} × {MAX_ARENA_SIZE}.
                    </p>
                  </div>
                  <div className="battle-size-control battle-health-control">
                    <div className="battle-size-heading">
                      <label htmlFor="starting-health">Starting tank health</label>
                      <output htmlFor="starting-health">{startingHealth}</output>
                    </div>
                    <input
                      className="form-range"
                      id="starting-health"
                      name="starting-health"
                      type="range"
                      min={MIN_STARTING_HEALTH}
                      max={MAX_STARTING_HEALTH}
                      step="1"
                      value={startingHealth}
                      onChange={handleStartingHealthChange}
                      aria-describedby="starting-health-help"
                    />
                    <p className="battle-field-help" id="starting-health-help">
                      Every tank starts with this many health points.
                    </p>
                  </div>
                  <div className="battle-size-control">
                    <div className="battle-size-heading">
                      <label htmlFor="battle-speed">Battle Speed</label>
                      <output htmlFor="battle-speed">
                        {tickIntervalLabel} seconds per tick
                      </output>
                    </div>
                    <input
                      className="form-range"
                      id="battle-speed"
                      name="battle-speed"
                      type="range"
                      min="0"
                      max={BATTLE_SPEED_OPTIONS.length - 1}
                      step="1"
                      value={BATTLE_SPEED_OPTIONS.indexOf(tickIntervalSeconds)}
                      onChange={handleBattleSpeedChange}
                      aria-valuetext={`${tickIntervalLabel} seconds per tick`}
                      aria-describedby="battle-speed-help"
                    />
                    <p className="battle-field-help" id="battle-speed-help">
                      Lower intervals advance the battle faster.
                    </p>
                  </div>
                </div>
                {loadError && <p className="alert alert-danger" role="alert">{loadError}</p>}
                <div className="battle-feature-options">
                  <div className="battle-feature-option">
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        id="enable-walls"
                        type="checkbox"
                        checked={wallsEnabled}
                        onChange={(event) => {
                          setWallsEnabled(event.target.checked);
                          resetBattle();
                        }}
                        aria-describedby="enable-walls-help"
                      />
                      <label className="form-check-label" htmlFor="enable-walls">Enable Walls</label>
                    </div>
                    <p className="battle-field-help" id="enable-walls-help">
                      Random destructible walls provide cover and block movement and bullets.
                    </p>
                  </div>
                  <div className="battle-feature-option">
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        id="enable-powerups"
                        type="checkbox"
                        checked={powerupsEnabled}
                        onChange={(event) => {
                          setPowerupsEnabled(event.target.checked);
                          resetBattle();
                        }}
                        aria-describedby="enable-powerups-help"
                      />
                      <label className="form-check-label" htmlFor="enable-powerups">Enable Power-Ups</label>
                    </div>
                    <p className="battle-field-help" id="enable-powerups-help">
                      Pickups replenish every 75 ticks. Hearts restore health; lightning boosts bullet speed for 30 ticks.
                    </p>
                  </div>
                </div>
                <div className="battle-control-actions">
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={!canStartBattle}
                  >
                    Start Battle
                  </button>
                </div>
              </fieldset>
            </form>
          </>
        )}
      </section>

      <div className="battle-arena-layout">
        <section
          className="battle-arena-panel"
          aria-labelledby="arena-heading"
          ref={arenaRef}
          tabIndex="-1"
        >
          <div className="battle-arena-heading mb-3">
            <div>
              <p className="battle-label">LIVE SIMULATION</p>
              <h2 id="arena-heading">Battle Arena</h2>
            </div>
            <div className="battle-arena-tools">
              <div className="battle-arena-metrics">
                <span className="battle-tick-count">
                  TICK {tickCount} / {BattleEngine.MAX_TICKS}
                </span>
                <span className="battle-arena-size">{arena.width} × {arena.height}</span>
              </div>
              {battleState && (
                <div className="battle-control-actions">
                  {(battlePhase === 'running' || battlePhase === 'paused') && (
                    <button className="btn btn-outline-primary" type="button" onClick={togglePause}>
                      {battlePhase === 'paused' ? 'Resume Battle' : 'Pause Battle'}
                    </button>
                  )}
                  <button className="btn btn-outline-primary" type="button" onClick={resetBattle}>
                    Reset Battle
                  </button>
                </div>
              )}
            </div>
          </div>
          {battleError && <p className="alert alert-danger" role="alert">{battleError}</p>}
          {result && (
            <div
              className={`alert ${result.status === 'win' ? 'alert-success' : 'alert-info'}`}
              role="status"
            >
              <h3 className="h5 mb-1">Battle Results</h3>
              <p className="mb-0">
                {result.status === 'win' && result.winner && <>
                  <TankLanguageLogo language={participants[result.winner.id - 1]?.definition.language} />{' '}
                </>}
                {getBattleResultMessage(result)}
              </p>
            </div>
          )}
          <BattleArena
            width={arena.width}
            height={arena.height}
            tanks={arena.tanks}
            bullets={arena.bullets}
            walls={arena.walls}
            hearts={arena.hearts}
            lightnings={arena.lightnings}
            effects={activeEffects}
            startingHealth={startingHealth}
            status={battleStatus}
            onEffectComplete={removeActiveEffect}
            emptyMessage="Select tanks and start a battle to display the arena."
          />
        </section>

        <aside className="battle-info-panel" aria-labelledby="info-heading">
          <p className="battle-label">PARTICIPANT DATA</p>
          <h2 id="info-heading">Battle Info</h2>
          <div className="battle-participant-list">
            {battleState ? (
              arena.tanks.map((tank) => (
                <BattleParticipant key={tank.id} tank={tank} language={participants[tank.id - 1]?.definition.language} />
              ))
            ) : (
              <p className="battle-empty-state">Start a battle to view live tank state.</p>
            )}
          </div>
        </aside>
      </div>

      <section className="battle-feed-panel" aria-labelledby="events-heading">
        <p className="battle-label">EVENT STREAM</p>
        <h2 id="events-heading">Live Battle Feed</h2>
        <div id="realtime-battle-feed" aria-live="polite">
          {events.length > 0 ? (
            events.map((event, index) => <p key={`${index}-${event}`}>&gt; {event}</p>)
          ) : (
            <p className="battle-feed-empty">Battle events will appear here.</p>
          )}
        </div>
      </section>
    </main>
  );
}

function BattleParticipant({ tank, language }) {
  const isAlive = tank.health > 0;

  return (
    <section
      className={`battle-participant ${
        isAlive ? 'battle-participant--alive' : 'battle-participant--destroyed'
      }`}
      aria-label={`Tank ${tank.id} live state`}
    >
      <h3>Tank #{tank.id}: {tank.name ?? '—'}</h3>
      {tank.hasLightningPowerup && (
        <p className="battle-lightning-upgrade" title="Applies to future shots; existing bullets keep their original speed">
          <PowerupIcon type="lightning" /> Bullet speed ×2 · Lightning: {tank.lightningTicksRemaining} {tank.lightningTicksRemaining === 1 ? 'tick' : 'ticks'} remaining
        </p>
      )}
      <dl>
        <dt>Language</dt><dd><TankLanguageLogo language={language} /></dd>
        <dt>Color</dt>
        <dd>
          <span
            className="battle-roster-swatch"
            style={{ backgroundColor: tank.color }}
            aria-hidden="true"
          />
          {' '}{tank.color}
        </dd>
        <dt>Health</dt><dd>{tank.health ?? '—'}</dd>
        <dt>Kills</dt><dd>{tank.killCount ?? 0}</dd>
        <dt>Position</dt>
        <dd>{tank.x !== undefined && tank.y !== undefined ? `[${tank.x}, ${tank.y}]` : '—'}</dd>
        <dt>Direction</dt><dd>{tank.rotation !== undefined ? `${tank.rotation}°` : '—'}</dd>
        <dt>Status</dt>
        <dd>
          <span className={`battle-participant-status ${
            isAlive ? 'battle-participant-status--alive' : 'battle-participant-status--destroyed'
          }`}>
            {isAlive ? 'Alive' : 'Destroyed'}
          </span>
        </dd>
      </dl>
    </section>
  );
}

function getBattleResultMessage(result) {
  const hasWinner = result.status === 'win' && result.winner;
  const winnerName = hasWinner
    ? `Tank #${result.winner.id} (${result.winner.name ?? 'Unnamed tank'})`
    : null;

  switch (result.reason) {
    case 'elimination':
      return winnerName
        ? `${winnerName} wins! Last tank standing.`
        : 'Draw! No winner was determined.';
    case 'timeout':
      return winnerName
        ? `${winnerName} wins on kills! Maximum tick limit reached.`
        : 'Draw! Maximum tick limit reached.';
    case 'stalemate':
      return winnerName
        ? `${winnerName} wins on kills! No damage for ${BattleEngine.MAX_NO_PROGRESS_TICKS} ticks.`
        : `Draw! No damage for ${BattleEngine.MAX_NO_PROGRESS_TICKS} ticks.`;
    case 'mutual-destruction':
      return 'Draw! All tanks destroyed.';
    default:
      return winnerName ? `${winnerName} wins!` : "It's a draw!";
  }
}
