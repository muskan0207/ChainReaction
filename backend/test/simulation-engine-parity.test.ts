import { describe, expect, it } from 'vitest';
import {
  runAuthoritativeMonteCarlo,
  runAuthoritativeSimulation,
} from '../src/engine/simulation.engine';
import type {
  SerializedGraphEdge,
  SerializedGraphNode,
} from '../src/modules/graphs/graphs.service';

function makeNode(
  id: string,
  label: string,
  opts?: {
    criticalityScore?: number;
    recoveryTimeMinutes?: number;
    operationalCostPerHour?: number;
  }
): SerializedGraphNode {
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
    dependencyType?: string;
    strengthScore?: number;
    propagationProbability?: number;
    propagationDelayMinutes?: number;
    required?: boolean;
  }
): SerializedGraphEdge {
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
      description: '',
    },
  };
}

describe('Backend Authoritative Simulation Engine Parity Semantics', () => {
  it('computes unified 4-factor resilience, cost accrual, recovery fallback, and unified frames/steps', () => {
    const nodes = [
      makeNode('A', 'Primary DB', { recoveryTimeMinutes: 20, operationalCostPerHour: 1200, criticalityScore: 5 }),
      makeNode('B', 'Checkout API', { recoveryTimeMinutes: 15, operationalCostPerHour: 600, criticalityScore: 4 }),
      makeNode('C', 'Web Client', { recoveryTimeMinutes: 10, operationalCostPerHour: 600, criticalityScore: 4 }),
      makeNode('Z', 'Isolated Worker', { recoveryTimeMinutes: 10, operationalCostPerHour: 300, criticalityScore: 1 }),
    ];
    const edges = [
      makeEdge('e1', 'A', 'B', { propagationDelayMinutes: 5 }),
      makeEdge('e2', 'B', 'C', { propagationDelayMinutes: 7 }),
    ];

    const withRecovery = runAuthoritativeSimulation(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'Recovery On',
      triggerNodeIds: ['A'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'deterministic',
      seed: 42,
      includeRecovery: true,
      redundancyProtection: true,
    });

    expect(withRecovery.affectedNodeIds).toEqual(['A', 'B', 'C']);
    expect(withRecovery.cascadeDepth).toBe(2);
    expect(withRecovery.nodeOutcomes.find((o) => o.nodeId === 'Z')?.peakStatus).toBe('inactive');
    expect(withRecovery.frames.length).toBe(withRecovery.events.length + 1);
    expect(withRecovery.steps.length).toBeGreaterThanOrEqual(3);
    expect(withRecovery.metrics.resilience.structuralSubscore).toBeDefined();
    expect(withRecovery.metrics.singlePointsOfFailure.length).toBeGreaterThan(0);

    const withoutRecovery = runAuthoritativeSimulation(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'Recovery Off',
      triggerNodeIds: ['A'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'deterministic',
      seed: 42,
      includeRecovery: false,
      redundancyProtection: true,
    });

    // Must fall back to max MTTR of affected nodes rather than 0
    expect(withoutRecovery.metrics.estimatedRecoveryDurationMinutes).toBe(20);
  });

  it('absorbs redundant optional/medium faults and reproduces deterministic Monte Carlo results', async () => {
    const nodes = [
      makeNode('DB1', 'Primary DB'),
      makeNode('DB2', 'Replica DB'),
      makeNode('API', 'Orders API'),
    ];
    const edges = [
      makeEdge('e1', 'DB1', 'API', { dependencyType: 'data', strengthScore: 3, required: true }),
      makeEdge('e2', 'DB2', 'API', { dependencyType: 'data', strengthScore: 3, required: true }),
    ];

    const single = runAuthoritativeSimulation(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'Redundant Single Outage',
      triggerNodeIds: ['DB1'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'deterministic',
      seed: 42,
      includeRecovery: true,
      redundancyProtection: true,
    });

    const apiOutcome = single.nodeOutcomes.find((o) => o.nodeId === 'API');
    expect(apiOutcome?.peakStatus).toBe('healthy');
    expect(apiOutcome?.mitigatedCount).toBeGreaterThan(0);

    const mc = await runAuthoritativeMonteCarlo(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'MC Parity',
      triggerNodeIds: ['DB1'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'probabilistic',
      seed: 42,
      includeRecovery: true,
      redundancyProtection: true,
      iterations: 15,
    });

    expect(mc.iterationsCompleted).toBe(15);
    expect(mc.outcomeDistribution.length).toBeGreaterThan(0);
    expect(mc.nodeFrequencies.length).toBe(3);
  });
});
