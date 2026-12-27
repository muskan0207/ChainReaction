import { create } from 'zustand';
import { runCascadingSimulation } from '../engine/simulationEngine';
import { apiRepository } from '../repositories/apiRepository';
import {
  activityRepository,
  scenarioRepository,
  simulationRunRepository,
} from '../repositories/localStorageRepository';
import { getAccessToken, getApiBaseUrl } from '../services/apiClient';
import type {
  MonteCarloResult,
  Project,
  Scenario,
  SimulationConfig,
  SimulationResult,
} from '../types';
import { createId } from '../utils/id';

interface SimulationStoreState {
  persistenceMode: 'local' | 'api';
  activeWorkspaceId: string | null;
  scenarios: Scenario[];
  runs: SimulationResult[];
  activeRun: SimulationResult | null;
  activeRunSource: 'local' | 'server' | null;
  monteCarloResults: Record<string, MonteCarloResult>;
  initialized: boolean;
  syncError: string | null;
  simulationError: string | null;

  hydrate: () => void;
  resetForRemoteWorkspace: (workspaceId: string) => void;
  hydrateLocalWorkspace: () => void;
  syncScenariosFromApi: (projectIds: string[]) => Promise<void>;
  syncProjectRunsFromApi: (projectId: string) => Promise<void>;
  clearErrors: () => void;

  executeSimulation: (
    project: Project,
    config: SimulationConfig,
    persistRun?: boolean
  ) => SimulationResult;
  setActiveRun: (run: SimulationResult | null) => void;
  saveScenario: (
    input: Omit<Scenario, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    projectName: string
  ) => Promise<Scenario>;
  deleteScenario: (scenarioId: string) => Promise<boolean>;
  deleteRun: (runId: string) => void;
  saveMonteCarloResult: (projectId: string, result: MonteCarloResult) => void;
  clearProjectSimulations: (projectId: string) => void;
}

function isBackendActive(
  state: Pick<SimulationStoreState, 'persistenceMode' | 'activeWorkspaceId'>
): boolean {
  return (
    state.persistenceMode === 'api' &&
    Boolean(state.activeWorkspaceId && getApiBaseUrl() && getAccessToken())
  );
}

function scenarioMatchesConfig(
  existing: Scenario,
  input: Omit<Scenario, 'id' | 'createdAt' | 'updatedAt'>
): boolean {
  const normalizedName = input.name.trim() || 'Untitled Scenario';
  const normalizedDesc = input.description.trim();
  const sameTriggers =
    existing.triggerNodeIds.length === input.triggerNodeIds.length &&
    existing.triggerNodeIds.every((id, idx) => id === input.triggerNodeIds[idx]);
  return (
    existing.projectId === input.projectId &&
    existing.name === normalizedName &&
    existing.description === normalizedDesc &&
    sameTriggers &&
    existing.failureMode === input.failureMode &&
    existing.severity === input.severity &&
    (existing.mode ?? 'deterministic') === (input.mode ?? 'deterministic') &&
    (existing.seed ?? 42) === (input.seed ?? 42) &&
    (existing.includeRecovery !== false) === (input.includeRecovery !== false) &&
    (existing.redundancyProtection !== false) === (input.redundancyProtection !== false)
  );
}

let simEpoch = 0;
let latestRunSeq = 0;
const inFlightScenarioSaves = new Map<string, Promise<Scenario>>();

export const useSimulationStore = create<SimulationStoreState>((set, get) => ({
  persistenceMode: 'local',
  activeWorkspaceId: null,
  scenarios: [],
  runs: [],
  activeRun: null,
  activeRunSource: null,
  monteCarloResults: {},
  initialized: false,
  syncError: null,
  simulationError: null,

  hydrate: () => {
    // Only hydrate from LocalStorage when operating in local preview mode.
    if (get().persistenceMode === 'api') return;
    simEpoch += 1;
    const scenarios = scenarioRepository.findAll();
    const runs = simulationRunRepository.findAll();
    set({
      persistenceMode: 'local',
      activeWorkspaceId: null,
      scenarios,
      runs,
      initialized: true,
      syncError: null,
      simulationError: null,
    });
  },

  resetForRemoteWorkspace: (workspaceId) => {
    simEpoch += 1;
    latestRunSeq += 1;
    inFlightScenarioSaves.clear();
    set({
      persistenceMode: 'api',
      activeWorkspaceId: workspaceId,
      scenarios: [],
      runs: [],
      activeRun: null,
      activeRunSource: null,
      monteCarloResults: {},
      initialized: false,
      syncError: null,
      simulationError: null,
    });
  },

  hydrateLocalWorkspace: () => {
    simEpoch += 1;
    latestRunSeq += 1;
    inFlightScenarioSaves.clear();
    const scenarios = scenarioRepository.findAll();
    const runs = simulationRunRepository.findAll();
    set({
      persistenceMode: 'local',
      activeWorkspaceId: null,
      scenarios,
      runs,
      activeRun: null,
      activeRunSource: null,
      monteCarloResults: {},
      initialized: true,
      syncError: null,
      simulationError: null,
    });
  },

  clearErrors: () => set({ syncError: null, simulationError: null }),

  syncScenariosFromApi: async (projectIds) => {
    const state = get();
    if (!isBackendActive(state)) return;

    const epoch = simEpoch;
    if (projectIds.length === 0) {
      set({ scenarios: [], runs: [], initialized: true, syncError: null });
      return;
    }

    const errors: string[] = [];
    const targetIds = projectIds.slice(0, 50);

    const [scenarioLists, runLists] = await Promise.all([
      Promise.all(
        targetIds.map((id) =>
          apiRepository.listScenarios(id).catch((err) => {
            errors.push(
              err instanceof Error ? err.message : `Unable to load scenarios for ${id}.`
            );
            return [] as Scenario[];
          })
        )
      ),
      Promise.all(
        targetIds.map((id) =>
          apiRepository.listSimulationRuns(id).catch((err) => {
            errors.push(
              err instanceof Error ? err.message : `Unable to load simulation runs for ${id}.`
            );
            return [] as SimulationResult[];
          })
        )
      ),
    ]);

    if (epoch !== simEpoch) return;

    const mergedScenarios = scenarioLists.flat();
    const mergedRuns = runLists
      .flat()
      .sort(
        (a, b) =>
          new Date(b.executedAt).getTime() - new Date(a.executedAt).getTime()
      );

    // Always replace scenarios & runs in backend mode (even when empty)
    // so stale data from another workspace or local preview mode never leaks.
    set({
      scenarios: mergedScenarios,
      runs: mergedRuns,
      initialized: true,
      syncError: errors.length > 0 ? errors[0] : null,
    });
  },

  syncProjectRunsFromApi: async (projectId) => {
    if (!isBackendActive(get())) return;
    const epoch = simEpoch;
    try {
      const projectRuns = await apiRepository.listSimulationRuns(projectId);
      if (epoch !== simEpoch) return;
      set((state) => {
        const others = state.runs.filter((r) => r.projectId !== projectId);
        const merged = [...projectRuns, ...others].sort(
          (a, b) =>
            new Date(b.executedAt).getTime() - new Date(a.executedAt).getTime()
        );
        return { runs: merged, syncError: null };
      });
    } catch (err) {
      if (epoch !== simEpoch) return;
      set({
        syncError:
          err instanceof Error
            ? err.message
            : 'Unable to load historical simulation runs from backend.',
      });
    }
  },

  executeSimulation: (project, config, persistRun = true) => {
    const requestSeq = ++latestRunSeq;
    const epoch = simEpoch;
    const backendMode = isBackendActive(get());

    const rawResult = runCascadingSimulation(
      project.nodes,
      project.edges,
      config,
      project.name
    );
    const result: SimulationResult = {
      ...rawResult,
      projectVersion: project.version,
    };

    if (backendMode) {
      // Backend mode: NEVER write simulations or activity events into LocalStorage.
      set({
        activeRun: result,
        activeRunSource: 'local',
        simulationError: null,
      });

      if (persistRun) {
        // Only send scenarioId to backend when it exists as a persisted scenario for this project.
        const validBackendScenarioId =
          config.scenarioId &&
          get().scenarios.some(
            (s) => s.id === config.scenarioId && s.projectId === project.id
          )
            ? config.scenarioId
            : undefined;

        const apiConfig: SimulationConfig = {
          ...config,
          scenarioId: validBackendScenarioId,
        };

        void apiRepository
          .runAuthoritativeSimulation(project.id, apiConfig)
          .then((serverRaw) => {
            if (epoch !== simEpoch) return;

            const authoritative: SimulationResult = {
              ...result,
              ...serverRaw,
              projectName: serverRaw.projectName ?? project.name,
              projectVersion: serverRaw.projectVersion ?? project.version,
              scenarioId: serverRaw.scenarioId || validBackendScenarioId || '',
              frames:
                serverRaw.frames && serverRaw.frames.length > 0
                  ? serverRaw.frames
                  : result.frames,
              steps:
                serverRaw.steps && serverRaw.steps.length > 0
                  ? serverRaw.steps
                  : result.steps,
            };

            set((state) => {
              const deduped = [
                authoritative,
                ...state.runs.filter((r) => r.id !== authoritative.id),
              ].sort(
                (a, b) =>
                  new Date(b.executedAt).getTime() - new Date(a.executedAt).getTime()
              );

              if (latestRunSeq === requestSeq) {
                return {
                  activeRun: authoritative,
                  activeRunSource: 'server',
                  runs: deduped,
                  simulationError: null,
                };
              }
              return { runs: deduped };
            });
          })
          .catch((err) => {
            if (epoch !== simEpoch) return;
            set({
              simulationError:
                err instanceof Error
                  ? `Backend simulation could not be persisted: ${err.message}`
                  : 'Backend simulation could not be persisted.',
            });
          });
      }

      return result;
    }

    // Local preview mode
    if (persistRun) {
      simulationRunRepository.save(result);
      activityRepository.append({
        id: createId('act'),
        action: 'simulation_executed',
        projectId: project.id,
        projectName: project.name,
        details: `Ran "${config.scenarioName}" on v${project.version} (${result.affectedNodeIds.length}/${
          result.metrics?.totalComponents ?? 0
        } affected, score ${result.metrics?.resilience.score ?? 0}/100).`,
        timestamp: result.executedAt,
      });
    }

    set({
      activeRun: result,
      activeRunSource: 'local',
      runs: simulationRunRepository.findAll(),
      simulationError: null,
    });
    return result;
  },

  setActiveRun: (activeRun) =>
    set({ activeRun, activeRunSource: activeRun ? 'local' : null }),

  saveScenario: async (input, projectName) => {
    const state = get();
    const backendMode = isBackendActive(state);
    const now = new Date().toISOString();

    if (backendMode) {
      // Backend mode: strictly persist via API and reconcile with the server-generated UUID.
      const epoch = simEpoch;
      const normalizedPayload: Omit<Scenario, 'id' | 'createdAt' | 'updatedAt'> = {
        projectId: input.projectId,
        name: input.name.trim() || 'Untitled Scenario',
        description: input.description.trim(),
        triggerNodeIds: [...input.triggerNodeIds],
        failureMode: input.failureMode,
        severity: input.severity,
        mode: input.mode ?? 'deterministic',
        seed: input.seed ?? 42,
        includeRecovery: input.includeRecovery !== false,
        redundancyProtection: input.redundancyProtection !== false,
      };

      const existingById = input.id
        ? state.scenarios.find(
            (s) => s.id === input.id && s.projectId === input.projectId
          )
        : undefined;

      // Idempotent guard: avoid creating duplicates when saving an unchanged scenario.
      if (existingById && scenarioMatchesConfig(existingById, normalizedPayload)) {
        return existingById;
      }

      const duplicateKey = JSON.stringify([
        normalizedPayload.projectId,
        normalizedPayload.name,
        normalizedPayload.triggerNodeIds,
        normalizedPayload.failureMode,
        normalizedPayload.severity,
        normalizedPayload.mode,
        normalizedPayload.seed,
        normalizedPayload.includeRecovery,
        normalizedPayload.redundancyProtection,
      ]);

      const inFlight = inFlightScenarioSaves.get(duplicateKey);
      if (inFlight) {
        return inFlight;
      }

      const requestPromise = (async () => {
        try {
          const created = await apiRepository.createScenario(
            normalizedPayload.projectId,
            {
              name: normalizedPayload.name,
              description: normalizedPayload.description,
              triggerNodeIds: normalizedPayload.triggerNodeIds,
              failureMode: normalizedPayload.failureMode,
              severity: normalizedPayload.severity,
              mode: normalizedPayload.mode,
              seed: normalizedPayload.seed,
              includeRecovery: normalizedPayload.includeRecovery,
              redundancyProtection: normalizedPayload.redundancyProtection,
            }
          );

          // If updating an existing persisted scenario (backend has no PATCH),
          // replace it by deleting the superseded ID after the new one succeeds.
          if (existingById && existingById.id !== created.id) {
            await apiRepository
              .deleteScenario(existingById.projectId, existingById.id)
              .catch(() => {
                // Non-fatal if already removed remotely
              });
          }

          if (epoch === simEpoch) {
            set((curr) => ({
              scenarios: [
                created,
                ...curr.scenarios.filter(
                  (s) => s.id !== created.id && s.id !== existingById?.id
                ),
              ],
              simulationError: null,
            }));
          }

          return created;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Unable to save scenario to backend.';
          if (epoch === simEpoch) {
            set({ simulationError: msg });
          }
          throw err;
        } finally {
          inFlightScenarioSaves.delete(duplicateKey);
        }
      })();

      inFlightScenarioSaves.set(duplicateKey, requestPromise);
      return requestPromise;
    }

    // Local preview mode
    const existing = input.id ? scenarioRepository.findById(input.id) : null;
    const scenario: Scenario = {
      id: existing?.id ?? input.id ?? createId('scen'),
      projectId: input.projectId,
      name: input.name.trim() || 'Untitled Scenario',
      description: input.description.trim(),
      triggerNodeIds: [...input.triggerNodeIds],
      failureMode: input.failureMode,
      severity: input.severity,
      mode: input.mode ?? 'deterministic',
      seed: input.seed ?? 42,
      includeRecovery: input.includeRecovery !== false,
      redundancyProtection: input.redundancyProtection !== false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    scenarioRepository.save(scenario);
    activityRepository.append({
      id: createId('act'),
      action: 'scenario_saved',
      projectId: scenario.projectId,
      projectName,
      details: `Saved simulation scenario "${scenario.name}" (${scenario.triggerNodeIds.length} trigger${
        scenario.triggerNodeIds.length === 1 ? '' : 's'
      }).`,
      timestamp: now,
    });

    set({ scenarios: scenarioRepository.findAll(), simulationError: null });
    return scenario;
  },

  deleteScenario: async (scenarioId) => {
    const state = get();
    const backendMode = isBackendActive(state);
    const existing = state.scenarios.find((s) => s.id === scenarioId);

    if (backendMode) {
      if (!existing) return false;
      const epoch = simEpoch;
      try {
        await apiRepository.deleteScenario(existing.projectId, scenarioId);
        if (epoch !== simEpoch) return false;
        set((curr) => ({
          scenarios: curr.scenarios.filter((s) => s.id !== scenarioId),
          simulationError: null,
        }));
        return true;
      } catch (err) {
        if (epoch === simEpoch) {
          set({
            simulationError:
              err instanceof Error
                ? err.message
                : 'Unable to delete scenario from backend.',
          });
        }
        throw err;
      }
    }

    const deleted = scenarioRepository.delete(scenarioId);
    set({ scenarios: scenarioRepository.findAll() });
    return deleted;
  },

  deleteRun: (runId) => {
    if (isBackendActive(get())) {
      // Backend does not yet expose a delete endpoint for completed historical runs;
      // hide from current session view without touching LocalStorage.
      set((state) => ({
        runs: state.runs.filter((r) => r.id !== runId),
        activeRun: state.activeRun?.id === runId ? null : state.activeRun,
      }));
      return;
    }

    simulationRunRepository.delete(runId);
    set((state) => ({
      runs: simulationRunRepository.findAll(),
      activeRun: state.activeRun?.id === runId ? null : state.activeRun,
    }));
  },

  saveMonteCarloResult: (projectId, result) =>
    set((state) => ({
      monteCarloResults: {
        ...state.monteCarloResults,
        [projectId]: result,
      },
    })),

  clearProjectSimulations: (projectId) => {
    if (isBackendActive(get())) {
      set((state) => {
        const nextMc = { ...state.monteCarloResults };
        delete nextMc[projectId];
        return {
          scenarios: state.scenarios.filter((s) => s.projectId !== projectId),
          runs: state.runs.filter((r) => r.projectId !== projectId),
          activeRun: state.activeRun?.projectId === projectId ? null : state.activeRun,
          activeRunSource:
            state.activeRun?.projectId === projectId ? null : state.activeRunSource,
          monteCarloResults: nextMc,
        };
      });
      return;
    }

    scenarioRepository.deleteByProjectId(projectId);
    simulationRunRepository.deleteByProjectId(projectId);
    set((state) => {
      const nextMc = { ...state.monteCarloResults };
      delete nextMc[projectId];
      return {
        scenarios: scenarioRepository.findAll(),
        runs: simulationRunRepository.findAll(),
        activeRun: state.activeRun?.projectId === projectId ? null : state.activeRun,
        activeRunSource:
          state.activeRun?.projectId === projectId ? null : state.activeRunSource,
        monteCarloResults: nextMc,
      };
    });
  },
}));
