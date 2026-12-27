/**
 * Backend adapter wrapping the single authoritative pure-TypeScript simulation core
 * (`./simulationCore.ts`, mirrored verbatim from `src/engine/simulationCore.ts`).
 *
 * Graph direction convention:
 *   Edge A -> B means B depends on A, and failures propagate strictly from A to B.
 */

import {
  createSeededRng,
  DEFAULT_MAX_SIMULATION_EVENTS,
  DEFAULT_MAX_TIME_MINUTES,
  MAX_MONTE_CARLO_ITERATIONS,
  MIN_MONTE_CARLO_ITERATIONS,
  RESILIENCE_SCORE_SPEC,
  runCascadingSimulationCore,
  runMonteCarloAsyncCore,
  SIMULATION_MODEL_ASSUMPTIONS,
  type CoreGraphEdgeInput,
  type CoreGraphNodeInput,
  type CoreMonteCarloResult,
  type CoreSimulationConfig,
  type CoreSimulationEvent,
  type CoreSimulationNodeStatus,
  type CoreSimulationResult,
} from './simulationCore';

export type SimulationNodeStatus = CoreSimulationNodeStatus;
export type BackendSimulationConfig = CoreSimulationConfig;
export type BackendSimulationEvent = CoreSimulationEvent;
export type BackendSimulationResult = CoreSimulationResult;
export type BackendMonteCarloResult = CoreMonteCarloResult;

export const BACKEND_SIMULATION_ASSUMPTIONS = SIMULATION_MODEL_ASSUMPTIONS;
export {
  createSeededRng,
  DEFAULT_MAX_SIMULATION_EVENTS,
  DEFAULT_MAX_TIME_MINUTES,
  MAX_MONTE_CARLO_ITERATIONS,
  MIN_MONTE_CARLO_ITERATIONS,
  RESILIENCE_SCORE_SPEC,
};

export function runAuthoritativeSimulation(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[],
  config: BackendSimulationConfig,
  projectName = 'System Graph'
): BackendSimulationResult {
  return runCascadingSimulationCore(nodes, edges, config, projectName);
}

export async function runAuthoritativeMonteCarlo(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[],
  config: BackendSimulationConfig & { iterations: number },
  onProgress?: (progressPercent: number) => Promise<void> | void,
  projectName = 'System Graph'
): Promise<BackendMonteCarloResult> {
  return runMonteCarloAsyncCore(
    nodes,
    edges,
    config.projectId,
    projectName,
    {
      iterations: config.iterations,
      baseSeed: config.seed,
      triggerNodeIds: config.triggerNodeIds,
      failureMode: config.failureMode,
      severity: config.severity,
      includeRecovery: config.includeRecovery,
      redundancyProtection: config.redundancyProtection,
    },
    onProgress
  );
}
