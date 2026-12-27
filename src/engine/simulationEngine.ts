import type {
  GraphEdge,
  GraphNode,
  SimulationConfig,
  SimulationResult,
  WhatIfComparisonResult,
} from '../types';
import {
  compareWhatIfArchitecturesCore,
  createSeededRng,
  DEFAULT_MAX_SIMULATION_EVENTS,
  DEFAULT_MAX_TIME_MINUTES,
  RESILIENCE_SCORE_SPEC,
  runCascadingSimulationCore,
  SIMULATION_MODEL_ASSUMPTIONS,
} from './simulationCore';

export {
  createSeededRng,
  DEFAULT_MAX_SIMULATION_EVENTS,
  DEFAULT_MAX_TIME_MINUTES,
  RESILIENCE_SCORE_SPEC,
  SIMULATION_MODEL_ASSUMPTIONS,
};

/**
 * Frontend adapter delegating directly to the single authoritative pure-TypeScript
 * simulation core shared with the NestJS backend (`backend/src/engine/simulationCore.ts`).
 */
export function runCascadingSimulation(
  rawNodes: GraphNode[],
  rawEdges: GraphEdge[],
  config: SimulationConfig,
  projectName = 'System Graph'
): SimulationResult {
  return runCascadingSimulationCore(rawNodes, rawEdges, config, projectName);
}

/**
 * Pure What-If architectural comparison using identical scenario & seed.
 */
export function compareWhatIfArchitectures(
  originalNodes: GraphNode[],
  originalEdges: GraphEdge[],
  proposedNodes: GraphNode[],
  proposedEdges: GraphEdge[],
  config: SimulationConfig,
  projectName: string,
  modificationsSummary: string[]
): WhatIfComparisonResult {
  return compareWhatIfArchitecturesCore(
    originalNodes,
    originalEdges,
    proposedNodes,
    proposedEdges,
    config,
    projectName,
    modificationsSummary
  );
}
