import { describe, expect, it } from 'vitest';
import { runMonteCarloSimulation } from '../monteCarlo';
import {
  compareWhatIfArchitectures,
  createSeededRng,
  runCascadingSimulation,
} from '../simulationEngine';
import { buildSimulationCsv } from '../../services/reportExportService';
import type { GraphEdge, GraphNode, Project, SimulationConfig } from '../../types';

function makeNode(
  id: string,
  label: string,
  opts?: {
    criticalityScore?: 1 | 2 | 3 | 4 | 5;
    recoveryTimeMinutes?: number;
    operationalCostPerHour?: number;
  }
): GraphNode {
  const score = opts?.criticalityScore ?? 4;
  return {
    id,
    type: 'systemNode',
    position: { x: 0, y: 0 },
    data: {
      label,
      category: 'api-service',
      health: 'healthy',
      criticality: score >= 5 ? 'critical' : score === 4 ? 'high' : 'medium',
      criticalityScore: score,
      description: '',
      failureProbability: 10,
      recoveryTimeMinutes: opts?.recoveryTimeMinutes ?? 20,
      operationalCostPerHour: opts?.operationalCostPerHour ?? 600,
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
  return {
    id,
    source,
    target,
    type: 'dependencyEdge',
    label: 'Depends on',
    data: {
      dependencyType: opts?.dependencyType ?? 'sync',
      strength: 'high',
      strengthScore: opts?.strengthScore ?? 4,
      propagationProbability: opts?.propagationProbability ?? 95,
      propagationDelayMinutes: opts?.propagationDelayMinutes ?? 5,
      required: opts?.required ?? true,
    },
  };
}

function baseConfig(overrides?: Partial<SimulationConfig>): SimulationConfig {
  return {
    projectId: 'proj-test',
    scenarioName: 'Test Scenario',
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

describe('Cascading Failure Simulation Engine (Phase 3)', () => {
  it('propagates failures along linear chains A -> B -> C respecting propagation delays', () => {
    const nodes = [
      makeNode('A', 'Database', { recoveryTimeMinutes: 20, operationalCostPerHour: 1200 }),
      makeNode('B', 'API Service', { recoveryTimeMinutes: 15, operationalCostPerHour: 600 }),
      makeNode('C', 'Web App', { recoveryTimeMinutes: 10, operationalCostPerHour: 600 }),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationDelayMinutes: 5 }),
      makeEdge('e2', 'B', 'C', { propagationDelayMinutes: 7 }),
    ];

    const res = runCascadingSimulation(nodes, edges, baseConfig({ triggerNodeIds: ['A'] }));

    expect(res.affectedNodeIds).toEqual(expect.arrayContaining(['A', 'B', 'C']));
    expect(res.cascadeDepth).toBe(2);

    const outcomeB = res.nodeOutcomes?.find((o) => o.nodeId === 'B');
    const outcomeC = res.nodeOutcomes?.find((o) => o.nodeId === 'C');
    expect(outcomeB?.firstAffectedMinute).toBe(5);
    expect(outcomeC?.firstAffectedMinute).toBe(12);
    expect(outcomeB?.peakStatus).toBe('failed');
    expect(outcomeC?.peakStatus).toBe('failed');
  });

  it('handles branching dependencies and distinguishes optional vs required links', () => {
    const nodes = [
      makeNode('A', 'Auth Service'),
      makeNode('B', 'Checkout API'),
      makeNode('C', 'Analytics Worker'),
      makeNode('D', 'Storefront'),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { required: true, propagationProbability: 95, propagationDelayMinutes: 2 }),
      makeEdge('e2', 'A', 'C', { required: false, propagationProbability: 85, propagationDelayMinutes: 3 }),
      makeEdge('e3', 'B', 'D', { required: true, propagationProbability: 95, propagationDelayMinutes: 4 }),
    ];

    const res = runCascadingSimulation(nodes, edges, baseConfig({ triggerNodeIds: ['A'] }));

    const outcomeB = res.nodeOutcomes?.find((o) => o.nodeId === 'B');
    const outcomeC = res.nodeOutcomes?.find((o) => o.nodeId === 'C');
    const outcomeD = res.nodeOutcomes?.find((o) => o.nodeId === 'D');

    expect(outcomeB?.peakStatus).toBe('failed');
    expect(outcomeC?.peakStatus).toBe('degraded'); // optional dependency only degrades
    expect(outcomeD?.peakStatus).toBe('failed');
    expect(res.cascadeDepth).toBe(2);
  });

  it('protects cyclic graphs from infinite event loops and finishes cleanly', () => {
    const nodes = [
      makeNode('A', 'Service A'),
      makeNode('B', 'Service B'),
      makeNode('C', 'Service C'),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationDelayMinutes: 1 }),
      makeEdge('e2', 'B', 'C', { propagationDelayMinutes: 1 }),
      makeEdge('e3', 'C', 'A', { propagationDelayMinutes: 1 }),
    ];

    const res = runCascadingSimulation(nodes, edges, baseConfig({ triggerNodeIds: ['A'] }));

    expect(res.status).toBe('completed');
    expect(res.truncatedBySafetyLimit).toBe(false);
    expect((res.events ?? []).length).toBeLessThan(100);
    expect(res.affectedNodeIds).toHaveLength(3);
  });

  it('keeps disconnected and isolated nodes unaffected (inactive)', () => {
    const nodes = [
      makeNode('A', 'Core DB'),
      makeNode('B', 'Core API'),
      makeNode('Z', 'Isolated Batch Tool'),
    ];
    const edges = [makeEdge('e1', 'A', 'B')];

    const res = runCascadingSimulation(nodes, edges, baseConfig({ triggerNodeIds: ['A'] }));
    const outcomeZ = res.nodeOutcomes?.find((o) => o.nodeId === 'Z');

    expect(res.affectedNodeIds).not.toContain('Z');
    expect(outcomeZ?.peakStatus).toBe('inactive');
    expect(outcomeZ?.estimatedCostUsd).toBe(0);
  });

  it('mitigates cascade when redundant services exist and escalates if both peers fail simultaneously', () => {
    const nodes = [
      makeNode('DB1', 'Primary DB'),
      makeNode('DB2', 'Replica DB'),
      makeNode('API', 'Orders API'),
    ];
    const edges = [
      makeEdge('e1', 'DB1', 'API', { dependencyType: 'data', strengthScore: 3, required: true }),
      makeEdge('e2', 'DB2', 'API', { dependencyType: 'data', strengthScore: 3, required: true }),
    ];

    // Single peer outage: healthy replica absorbs fault
    const singleRes = runCascadingSimulation(
      nodes,
      edges,
      baseConfig({ triggerNodeIds: ['DB1'], redundancyProtection: true })
    );
    const apiSingle = singleRes.nodeOutcomes?.find((o) => o.nodeId === 'API');
    expect(apiSingle?.peakStatus).toBe('healthy');
    expect(apiSingle?.mitigatedCount).toBeGreaterThan(0);

    // Simultaneous failure of BOTH redundant peers: API fails
    const dualRes = runCascadingSimulation(
      nodes,
      edges,
      baseConfig({ triggerNodeIds: ['DB1', 'DB2'], redundancyProtection: true })
    );
    const apiDual = dualRes.nodeOutcomes?.find((o) => o.nodeId === 'API');
    expect(apiDual?.peakStatus).toBe('failed');
  });

  it('models recovery lifecycle (recovering -> healthy) and computes operational cost impact', () => {
    const nodes = [
      makeNode('A', 'Primary Gateway', { recoveryTimeMinutes: 20, operationalCostPerHour: 1200 }),
      makeNode('B', 'Downstream App', { recoveryTimeMinutes: 10, operationalCostPerHour: 600 }),
    ];
    const edges = [makeEdge('e1', 'A', 'B', { propagationDelayMinutes: 2 })];

    const res = runCascadingSimulation(
      nodes,
      edges,
      baseConfig({ triggerNodeIds: ['A'], includeRecovery: true })
    );

    const events = res.events ?? [];
    expect(events.some((e) => e.type === 'recovery-started' && e.nodeId === 'A')).toBe(true);
    expect(events.some((e) => e.type === 'recovered' && e.nodeId === 'A')).toBe(true);
    expect(events.some((e) => e.type === 'recovered' && e.nodeId === 'B')).toBe(true);

    const outcomeA = res.nodeOutcomes?.find((o) => o.nodeId === 'A');
    const outcomeB = res.nodeOutcomes?.find((o) => o.nodeId === 'B');
    expect(outcomeA?.finalStatus).toBe('healthy');
    expect(outcomeB?.finalStatus).toBe('healthy');
    expect(res.metrics!.estimatedRecoveryDurationMinutes).toBeGreaterThanOrEqual(20);
    expect(res.metrics!.estimatedOperationalCostUsd).toBeGreaterThan(0);
  });

  it('produces reproducible probabilistic simulations for identical seeds and aggregates Monte Carlo trials', () => {
    const rng1 = createSeededRng(12345);
    const rng2 = createSeededRng(12345);
    expect(Array.from({ length: 5 }, () => rng1())).toEqual(
      Array.from({ length: 5 }, () => rng2())
    );

    const nodes = [
      makeNode('A', 'Ingress'),
      makeNode('B', 'Service 1'),
      makeNode('C', 'Service 2'),
      makeNode('D', 'Worker'),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationProbability: 55 }),
      makeEdge('e2', 'A', 'C', { propagationProbability: 45 }),
      makeEdge('e3', 'B', 'D', { propagationProbability: 60 }),
    ];

    const run1 = runCascadingSimulation(
      nodes,
      edges,
      baseConfig({ mode: 'probabilistic', seed: 9876 })
    );
    const run2 = runCascadingSimulation(
      nodes,
      edges,
      baseConfig({ mode: 'probabilistic', seed: 9876 })
    );
    expect(run1.affectedNodeIds).toEqual(run2.affectedNodeIds);
    expect(run1.metrics?.resilience.score).toBe(run2.metrics?.resilience.score);

    const mc = runMonteCarloSimulation(nodes, edges, 'proj-test', 'Test', {
      iterations: 40,
      baseSeed: 500,
      triggerNodeIds: ['A'],
      failureMode: 'complete-outage',
      severity: 1,
      includeRecovery: true,
      redundancyProtection: true,
    });
    expect(mc.iterationsCompleted).toBe(40);
    expect(mc.averageAffectedCount).toBeGreaterThanOrEqual(1);
    expect(mc.worstAffectedCount).toBeGreaterThanOrEqual(mc.medianAffectedCount);
    expect(mc.nodeFrequencies.find((f) => f.nodeId === 'A')?.failureFrequencyPct).toBe(100);
  });

  it('computes accurate What-If comparison deltas and neutralizes CSV formula injection', () => {
    const origNodes = [
      makeNode('A', '=SUM(A1:A5)', { recoveryTimeMinutes: 60, operationalCostPerHour: 1000 }),
      makeNode('B', 'Checkout', { recoveryTimeMinutes: 40, operationalCostPerHour: 1000 }),
    ];
    const origEdges = [makeEdge('e1', 'A', 'B', { required: true, strengthScore: 5 })];

    const propNodes = [
      ...origNodes,
      makeNode('A2', 'Fallback Peer', { recoveryTimeMinutes: 20, operationalCostPerHour: 500 }),
    ];
    const propEdges = [
      makeEdge('e1', 'A', 'B', { required: true, strengthScore: 3 }),
      makeEdge('e2', 'A2', 'B', { required: true, strengthScore: 3 }),
    ];

    const diff = compareWhatIfArchitectures(
      origNodes,
      origEdges,
      propNodes,
      propEdges,
      baseConfig({ triggerNodeIds: ['A'] }),
      'Checkout Platform',
      ['Added redundant fallback peer']
    );

    expect(diff.affectedDelta).toBeLessThan(0);
    expect(diff.resilienceDelta).toBeGreaterThan(0);
    expect(diff.costDeltaUsd).toBeLessThan(0);

    const mockProject: Project = {
      id: 'proj-test',
      name: '=HYPERLINK("bad")',
      description: '',
      domain: 'software',
      nodes: origNodes,
      edges: origEdges,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    };
    const csv = buildSimulationCsv(mockProject, diff.originalResult);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'=SUM(A1:A5)");
  });
});
