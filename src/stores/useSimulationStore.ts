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
  scenarios: Scenario[];
  runs: SimulationResult[];
  activeRun: SimulationResult | null;
  activeRunSource: 'local' | 'server' | null;
  monteCarloResults: Record<string, MonteCarloResult>;
  initialized: boolean;

  hydrate: () => void;
  syncScenariosFromApi: (projectIds: string[]) => Promise<void>;
  executeSimulation: (
    project: Project,
    config: SimulationConfig,
    persistRun?: boolean
  ) => SimulationResult;
  setActiveRun: (run: SimulationResult | null) => void;
  saveScenario: (
    input: Omit<Scenario, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    projectName: string
  ) => Scenario;
  deleteScenario: (scenarioId: string) => void;
  deleteRun: (runId: string) => void;
  saveMonteCarloResult: (projectId: string, result: MonteCarloResult) => void;
  clearProjectSimulations: (projectId: string) => void;
}

function isApiSignedIn(): boolean {
  return Boolean(getApiBaseUrl() && getAccessToken());
}

let latestRunSeq = 0;

export const useSimulationStore = create<SimulationStoreState>((set, get) => ({
  scenarios: [],
  runs: [],
  activeRun: null,
  activeRunSource: null,
  monteCarloResults: {},
  initialized: false,

  hydrate: () => {
    const scenarios = scenarioRepository.findAll();
    const runs = simulationRunRepository.findAll();
    set({ scenarios, runs, initialized: true });
  },

  syncScenariosFromApi: async (projectIds) => {
    if (!isApiSignedIn() || projectIds.length === 0) return;
    try {
      const lists = await Promise.all(
        projectIds.slice(0, 20).map((id) => apiRepository.listScenarios(id).catch(() => []))
      );
      const merged = lists.flat();
      if (merged.length > 0) {
        set({ scenarios: merged });
      }
    } catch {
      // Keep local scenarios if API sync fails
    }
  },

  executeSimulation: (project, config, persistRun = true) => {
    const requestSeq = ++latestRunSeq;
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

      if (isApiSignedIn()) {
        void apiRepository
          .runAuthoritativeSimulation(project.id, config)
          .then((serverRaw) => {
            const authoritative: SimulationResult = {
              ...result,
              ...serverRaw,
              projectName: serverRaw.projectName ?? project.name,
              projectVersion: project.version,
              scenarioId: serverRaw.scenarioId || result.scenarioId,
              frames:
                serverRaw.frames && serverRaw.frames.length > 0
                  ? serverRaw.frames
                  : result.frames,
              steps:
                serverRaw.steps && serverRaw.steps.length > 0
                  ? serverRaw.steps
                  : result.steps,
            };

            simulationRunRepository.delete(result.id);
            simulationRunRepository.save(authoritative);

            if (latestRunSeq === requestSeq) {
              set({
                activeRun: authoritative,
                activeRunSource: 'server',
                runs: simulationRunRepository.findAll(),
              });
            } else {
              set({ runs: simulationRunRepository.findAll() });
            }
          })
          .catch(() => {
            // Keep authoritative-parity local preview result if API is unreachable
          });
      }
    }

    set({
      activeRun: result,
      activeRunSource: 'local',
      runs: simulationRunRepository.findAll(),
    });
    return result;
  },

  setActiveRun: (activeRun) =>
    set({ activeRun, activeRunSource: activeRun ? 'local' : null }),

  saveScenario: (input, projectName) => {
    const now = new Date().toISOString();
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

    if (isApiSignedIn()) {
      void apiRepository
        .createScenario(scenario.projectId, {
          name: scenario.name,
          description: scenario.description,
          triggerNodeIds: scenario.triggerNodeIds,
          failureMode: scenario.failureMode,
          severity: scenario.severity,
          mode: scenario.mode,
          seed: scenario.seed,
          includeRecovery: scenario.includeRecovery,
          redundancyProtection: scenario.redundancyProtection,
        })
        .catch(() => {
          // Local scenario persisted
        });
    }

    set({ scenarios: scenarioRepository.findAll() });
    return scenario;
  },

  deleteScenario: (scenarioId) => {
    const existing = get().scenarios.find((s) => s.id === scenarioId);
    scenarioRepository.delete(scenarioId);
    if (isApiSignedIn() && existing) {
      void apiRepository.deleteScenario(existing.projectId, scenarioId).catch(() => {
        // Local delete already applied
      });
    }
    set({ scenarios: scenarioRepository.findAll() });
  },

  deleteRun: (runId) => {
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
    scenarioRepository.deleteByProjectId(projectId);
    simulationRunRepository.deleteByProjectId(projectId);
    set((state) => ({
      scenarios: scenarioRepository.findAll(),
      runs: simulationRunRepository.findAll(),
      activeRun: state.activeRun?.projectId === projectId ? null : state.activeRun,
    }));
  },
}));
