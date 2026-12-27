import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runMonteCarloSimulation } from '../monteCarlo';
import { runCascadingSimulation } from '../simulationEngine';
import {
  runAuthoritativeMonteCarlo,
  runAuthoritativeSimulation,
} from '../../../backend/src/engine/simulation.engine';
import type { CoreGraphEdgeInput, CoreGraphNodeInput } from '../simulationCore';
import type { GraphEdge, GraphNode, SimulationConfig, SimulationResult } from '../../types';

function makeNode(
  id: string,
  label: string,
  opts?: {
    criticalityScore?: 1 | 2 | 3 | 4 | 5;
    recoveryTimeMinutes?: number;
    operationalCostPerHour?: number;
    category?: 'api-service' | 'database' | 'server' | 'cache';
    health?: 'healthy' | 'warning' | 'failed';
  }
): GraphNode {
  const score = opts?.criticalityScore ?? 4;
  return {
    id,
    type: 'systemNode',
    position: { x: 0, y: 0 },
    data: {
      label,
      category: opts?.category ?? 'api-service',
      health: opts?.health ?? 'healthy',
      criticality: score >= 5 ? 'critical' : score === 4 ? 'high' : 'medium',
      criticalityScore: score,
      description: '',
      failureProbability: 10,
      recoveryTimeMinutes: opts?.recoveryTimeMinutes ?? 20,
      operationalCostPerHour: opts?.operationalCostPerHour ?? 600,
      tags: [],
      customMetadata: {},
      isGroup: false,
    },
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  opts?: {
    dependencyType?: 'sync' | 'async' | 'data' | 'physical' | 'operational';
    strengthScore?: 1 | 2 | 3 | 4 | 5;
    propagationProbability?: number;
    propagationDelayMinutes?: number;
    required?: boolean;
  }
): GraphEdge {
  const score = opts?.strengthScore ?? 4;
  return {
    id,
    source,
    target,
    type: 'dependencyEdge',
    label: 'Depends on',
    data: {
      dependencyType: opts?.dependencyType ?? 'sync',
      strength: score >= 5 ? 'critical' : score === 4 ? 'high' : 'medium',
      strengthScore: score,
      propagationProbability: opts?.propagationProbability ?? 95,
      propagationDelayMinutes: opts?.propagationDelayMinutes ?? 5,
      required: opts?.required ?? true,
      description: '',
    },
  };
}

function toBackendNodes(nodes: GraphNode[]): CoreGraphNodeInput[] {
  return nodes.map((n) => ({
    id: n.id,
    type: n.type === 'groupNode' ? 'groupNode' : 'systemNode',
    data: {
      label: n.data.label,
      category: n.data.category,
      health: n.data.health,
      criticality: n.data.criticality,
      criticalityScore: n.data.criticalityScore ?? 3,
      recoveryTimeMinutes: n.data.recoveryTimeMinutes ?? 30,
      operationalCostPerHour: n.data.operationalCostPerHour ?? 0,
      isGroup: Boolean(n.data.isGroup),
    },
  }));
}

function toBackendEdges(edges: GraphEdge[]): CoreGraphEdgeInput[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    data: {
      dependencyType: e.data?.dependencyType ?? 'sync',
      strength: e.data?.strength ?? 'high',
      strengthScore: e.data?.strengthScore ?? 3,
      propagationProbability: e.data?.propagationProbability ?? 85,
      propagationDelayMinutes: e.data?.propagationDelayMinutes ?? 5,
      required: e.data?.required !== false,
    },
  }));
}

function normalizeForParity(res: SimulationResult) {
  return {
    scenarioName: res.scenarioName,
    projectName: res.projectName,
    status: res.status,
    affectedNodeIds: res.affectedNodeIds,
    cascadeDepth: res.cascadeDepth,
    truncatedBySafetyLimit: res.truncatedBySafetyLimit,
    summary: res.summary,
    assumptions: res.assumptions,
    metrics: res.metrics,
    nodeOutcomes: res.nodeOutcomes,
    timeline: res.timeline,
    steps: res.steps,
    events: (res.events ?? []).map(({ id: _id, ...rest }) => rest),
    frames: (res.frames ?? []).map(({ eventId: _eid, ...rest }) => rest),
  };
}

function baseConfig(overrides?: Partial<SimulationConfig>): SimulationConfig {
  return {
    projectId: 'proj-parity',
    scenarioName: 'Parity Check',
    triggerNodeIds: ['A'],
    failureMode: 'complete-outage',
    severity: 1.0,
    mode: 'deterministic',
    seed: 42,
    includeRecovery: true,
    redundancyProtection: true,
    ...overrides,
  };
}

describe('Frontend / Backend Simulation Engine Parity', () => {
  it('keeps frontend and backend simulationCore.ts byte-for-byte identical', () => {
    const fePath = path.resolve(process.cwd(), 'src/engine/simulationCore.ts');
    const bePath = path.resolve(process.cwd(), 'backend/src/engine/simulationCore.ts');
    expect(fs.readFileSync(fePath)).toEqual(fs.readFileSync(bePath));
  });

  it('produces identical results for the audit 3-node chain A -> B -> C (with and without recovery)', () => {
    const nodes = [
      makeNode('A', 'Database', { category: 'database', criticalityScore: 5, recoveryTimeMinutes: 20, operationalCostPerHour: 1200 }),
      makeNode('B', 'API Service', { category: 'api-service', criticalityScore: 4, recoveryTimeMinutes: 15, operationalCostPerHour: 600 }),
      makeNode('C', 'Web App', { category: 'server', criticalityScore: 4, recoveryTimeMinutes: 10, operationalCostPerHour: 600 }),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationDelayMinutes: 5 }),
      makeEdge('e2', 'B', 'C', { propagationDelayMinutes: 7 }),
    ];

    for (const includeRecovery of [true, false]) {
      const cfg = baseConfig({ includeRecovery });
      const fe = runCascadingSimulation(nodes, edges, cfg, 'Audit Chain');
      const be = runAuthoritativeSimulation(
        toBackendNodes(nodes),
        toBackendEdges(edges),
        cfg,
        'Audit Chain'
      );

      expect(normalizeForParity(be)).toEqual(normalizeForParity(fe));
      expect(fe.affectedNodeIds).toEqual(['A', 'B', 'C']);
      expect(fe.cascadeDepth).toBe(2);
      expect(be.metrics.estimatedRecoveryDurationMinutes).toBeGreaterThan(0);
    }
  });

  it('matches across all failure modes, branching optional/required edges, cycles, disconnected nodes, and redundancy', () => {
    const complexNodes = [
      makeNode('A', 'Auth', { criticalityScore: 5, recoveryTimeMinutes: 25, operationalCostPerHour: 1000 }),
      makeNode('A2', 'Auth Backup', { criticalityScore: 4, recoveryTimeMinutes: 20, operationalCostPerHour: 500 }),
      makeNode('B', 'Orders API', { criticalityScore: 4, recoveryTimeMinutes: 15, operationalCostPerHour: 800 }),
      makeNode('C', 'Analytics', { criticalityScore: 2, recoveryTimeMinutes: 30, operationalCostPerHour: 200 }),
      makeNode('D', 'Cycle X', { criticalityScore: 3, recoveryTimeMinutes: 18, operationalCostPerHour: 400 }),
      makeNode('Z', 'Isolated Tool', { criticalityScore: 1, recoveryTimeMinutes: 10, operationalCostPerHour: 100 }),
    ];
    const complexEdges = [
      makeEdge('e1', 'A', 'B', { dependencyType: 'sync', strengthScore: 3, required: true, propagationProbability: 90, propagationDelayMinutes: 3 }),
      makeEdge('e2', 'A2', 'B', { dependencyType: 'sync', strengthScore: 3, required: true, propagationProbability: 90, propagationDelayMinutes: 3 }),
      makeEdge('e3', 'A', 'C', { dependencyType: 'async', strengthScore: 3, required: false, propagationProbability: 75, propagationDelayMinutes: 2 }),
      makeEdge('e4', 'B', 'D', { dependencyType: 'sync', strengthScore: 4, required: true, propagationProbability: 85, propagationDelayMinutes: 2 }),
      makeEdge('e5', 'D', 'B', { dependencyType: 'sync', strengthScore: 4, required: true, propagationProbability: 85, propagationDelayMinutes: 2 }),
    ];

    const scenarios: Array<Partial<SimulationConfig>> = [
      { failureMode: 'complete-outage', severity: 1, triggerNodeIds: ['A'] },
      { failureMode: 'complete-outage', severity: 1, triggerNodeIds: ['A', 'A2'] },
      { failureMode: 'degraded-latency', severity: 0.7, triggerNodeIds: ['A'] },
      { failureMode: 'capacity-drop', severity: 0.9, triggerNodeIds: ['A'] },
      { failureMode: 'capacity-drop', severity: 0.6, triggerNodeIds: ['A'] },
      { failureMode: 'partition', severity: 0.85, triggerNodeIds: ['A'] },
      { failureMode: 'complete-outage', severity: 1, triggerNodeIds: ['A'], redundancyProtection: false },
      { failureMode: 'complete-outage', severity: 1, triggerNodeIds: ['A'], mode: 'probabilistic', seed: 1337 },
    ];

    for (const override of scenarios) {
      const cfg = baseConfig(override);
      const fe = runCascadingSimulation(complexNodes, complexEdges, cfg, 'Complex Graph');
      const be = runAuthoritativeSimulation(
        toBackendNodes(complexNodes),
        toBackendEdges(complexEdges),
        cfg,
        'Complex Graph'
      );

      expect(normalizeForParity(be)).toEqual(normalizeForParity(fe));
      expect(be.nodeOutcomes.find((o) => o.nodeId === 'Z')?.peakStatus).toBe('inactive');
    }
  });

  it('produces identical Monte Carlo statistics and distributions for identical seeds', async () => {
    const nodes = [
      makeNode('A', 'Ingress', { criticalityScore: 5, recoveryTimeMinutes: 30, operationalCostPerHour: 1200 }),
      makeNode('B', 'Service 1', { criticalityScore: 4, recoveryTimeMinutes: 20, operationalCostPerHour: 700 }),
      makeNode('C', 'Service 2', { criticalityScore: 3, recoveryTimeMinutes: 15, operationalCostPerHour: 500 }),
      makeNode('D', 'Worker', { criticalityScore: 2, recoveryTimeMinutes: 10, operationalCostPerHour: 300 }),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationProbability: 65, propagationDelayMinutes: 2 }),
      makeEdge('e2', 'A', 'C', { propagationProbability: 50, propagationDelayMinutes: 3 }),
      makeEdge('e3', 'B', 'D', { propagationProbability: 70, propagationDelayMinutes: 4 }),
    ];

    const feMc = runMonteCarloSimulation(nodes, edges, 'proj-parity', 'MC Parity', {
      iterations: 30,
      baseSeed: 2026,
      triggerNodeIds: ['A'],
      failureMode: 'complete-outage',
      severity: 1,
      includeRecovery: true,
      redundancyProtection: true,
    });

    const beMc = await runAuthoritativeMonteCarlo(
      toBackendNodes(nodes),
      toBackendEdges(edges),
      {
        projectId: 'proj-parity',
        scenarioName: 'MC Parity',
        iterations: 30,
        seed: 2026,
        triggerNodeIds: ['A'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'probabilistic',
        includeRecovery: true,
        redundancyProtection: true,
      },
      undefined,
      'MC Parity'
    );

    const { id: _feId, executedAt: _feAt, ...feRest } = feMc;
    const { id: _beId, executedAt: _beAt, ...beRest } = beMc;
    expect(beRest).toEqual(feRest);
  });
});
