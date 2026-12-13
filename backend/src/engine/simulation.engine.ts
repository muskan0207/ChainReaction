/**
 * Shared authoritative cascading failure simulation & Monte Carlo engine
 * for the ChainReaction NestJS backend.
 *
 * Graph direction convention:
 *   Edge A -> B means B depends on A, and failures propagate from A to B.
 */

import type {
  SerializedGraphEdge,
  SerializedGraphNode,
} from '../modules/graphs/graphs.service';

export type SimulationNodeStatus =
  | 'healthy'
  | 'degraded'
  | 'failed'
  | 'recovering'
  | 'inactive';

export interface BackendSimulationConfig {
  projectId: string;
  scenarioId?: string;
  scenarioName: string;
  triggerNodeIds: string[];
  failureMode: 'complete-outage' | 'degraded-latency' | 'capacity-drop' | 'partition';
  severity: number;
  mode: 'deterministic' | 'probabilistic';
  seed: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
  maxEvents?: number;
  maxTimeMinutes?: number;
}

export interface BackendSimulationEvent {
  stepIndex: number;
  timeMinutes: number;
  type: string;
  nodeId: string;
  nodeLabel: string;
  fromStatus: SimulationNodeStatus;
  toStatus: SimulationNodeStatus;
  causedByNodeId: string | null;
  causedByEdgeId: string | null;
  depth: number;
  probabilityUsed?: number;
  randomRoll?: number;
  message: string;
}

export const BACKEND_SIMULATION_ASSUMPTIONS: string[] = [
  'Directed edge A -> B signifies that B depends on A; outages propagate strictly downstream from A to B.',
  'Failure probabilities, propagation delays, recovery times (MTTR), and hourly operational costs are user-defined estimates.',
  'Deterministic mode propagates whenever effective propagation probability >= 50%; probabilistic mode uses a reproducible Mulberry32 PRNG seed.',
  'Redundancy protection degrades rather than fails a dependent node when an alternative healthy upstream path exists.',
  'Execution enforces hard cyclic-graph safety limits (max 2,500 events, max 1,440 simulated minutes).',
];

export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ScheduledTask {
  timeMinutes: number;
  order: number;
  kind: 'initial' | 'propagate' | 'recovery-start' | 'recover';
  nodeId: string;
  causedByNodeId: string | null;
  causedByEdgeId: string | null;
  edge?: SerializedGraphEdge;
  depth: number;
}

const FAILURE_MODE_MULTIPLIER: Record<BackendSimulationConfig['failureMode'], number> = {
  'complete-outage': 1.0,
  partition: 0.9,
  'capacity-drop': 0.75,
  'degraded-latency': 0.6,
};

export function runAuthoritativeSimulation(
  nodes: SerializedGraphNode[],
  edges: SerializedGraphEdge[],
  config: BackendSimulationConfig
) {
  const systemNodes = nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup);
  const nodeMap = new Map(systemNodes.map((n) => [n.id, n]));
  const outgoing = new Map<string, SerializedGraphEdge[]>();
  const incoming = new Map<string, SerializedGraphEdge[]>();

  for (const n of systemNodes) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }
  for (const e of edges) {
    if (nodeMap.has(e.source) && nodeMap.has(e.target) && e.source !== e.target) {
      outgoing.get(e.source)!.push(e);
      incoming.get(e.target)!.push(e);
    }
  }

  const maxEvents = Math.min(2500, Math.max(50, config.maxEvents ?? 1500));
  const maxTime = Math.min(1440, Math.max(30, config.maxTimeMinutes ?? 720));
  const severity = Math.max(0.1, Math.min(1, config.severity || 1));
  const rng = createSeededRng(config.seed || 42);

  const statuses: Record<string, SimulationNodeStatus> = {};
  const peakStatus: Record<string, SimulationNodeStatus> = {};
  const firstAffectedMinute: Record<string, number | null> = {};
  const recoveredMinute: Record<string, number | null> = {};
  const maxDepthByNode: Record<string, number> = {};

  for (const n of systemNodes) {
    const initial: SimulationNodeStatus =
      n.data.health === 'failed'
        ? 'failed'
        : n.data.health === 'warning'
        ? 'degraded'
        : 'healthy';
    statuses[n.id] = initial;
    peakStatus[n.id] = initial;
    firstAffectedMinute[n.id] = initial === 'healthy' ? null : 0;
    recoveredMinute[n.id] = null;
    maxDepthByNode[n.id] = 0;
  }

  const queue: ScheduledTask[] = [];
  let seq = 0;
  const pushTask = (task: Omit<ScheduledTask, 'order'>) => {
    if (task.timeMinutes > maxTime) return;
    queue.push({ ...task, order: seq++ });
    queue.sort((a, b) => a.timeMinutes - b.timeMinutes || a.order - b.order);
  };

  const triggerSet = new Set(config.triggerNodeIds.filter((id) => nodeMap.has(id)));
  for (const tid of triggerSet) {
    pushTask({
      timeMinutes: 0,
      kind: 'initial',
      nodeId: tid,
      causedByNodeId: null,
      causedByEdgeId: null,
      depth: 0,
    });
  }

  const events: BackendSimulationEvent[] = [];
  const edgeEvaluations = new Map<string, number>();
  const affectedSet = new Set<string>();
  const timelineMap = new Map<number, { timeMinutes: number; failedCount: number; degradedCount: number; recoveringCount: number; healthyCount: number; affectedCount: number }>();

  const recordTimeline = (t: number) => {
    let failedCount = 0;
    let degradedCount = 0;
    let recoveringCount = 0;
    let healthyCount = 0;
    for (const s of Object.values(statuses)) {
      if (s === 'failed') failedCount++;
      else if (s === 'degraded') degradedCount++;
      else if (s === 'recovering') recoveringCount++;
      else if (s === 'healthy') healthyCount++;
    }
    timelineMap.set(t, {
      timeMinutes: t,
      failedCount,
      degradedCount,
      recoveringCount,
      healthyCount,
      affectedCount: failedCount + degradedCount + recoveringCount,
    });
  };
  recordTimeline(0);

  const severityRank: Record<SimulationNodeStatus, number> = {
    inactive: 0,
    healthy: 1,
    recovering: 2,
    degraded: 3,
    failed: 4,
  };

  let truncatedBySafetyLimit = false;
  let maxCascadeDepth = 0;

  while (queue.length > 0) {
    if (events.length >= maxEvents) {
      truncatedBySafetyLimit = true;
      break;
    }

    const task = queue.shift()!;
    const node = nodeMap.get(task.nodeId);
    if (!node) continue;

    if (task.kind === 'initial') {
      const from = statuses[node.id];
      const targetStatus: SimulationNodeStatus =
        config.failureMode === 'degraded-latency' && severity < 0.75
          ? 'degraded'
          : 'failed';

      statuses[node.id] = targetStatus;
      if (severityRank[targetStatus] > severityRank[peakStatus[node.id]]) {
        peakStatus[node.id] = targetStatus;
      }
      firstAffectedMinute[node.id] = firstAffectedMinute[node.id] ?? task.timeMinutes;
      affectedSet.add(node.id);

      events.push({
        stepIndex: events.length + 1,
        timeMinutes: task.timeMinutes,
        type: 'initial-failure',
        nodeId: node.id,
        nodeLabel: node.data.label,
        fromStatus: from,
        toStatus: targetStatus,
        causedByNodeId: null,
        causedByEdgeId: null,
        depth: 0,
        message: `Initial ${config.failureMode} triggered on ${node.data.label}.`,
      });
      recordTimeline(task.timeMinutes);

      for (const edge of outgoing.get(node.id) ?? []) {
        pushTask({
          timeMinutes: task.timeMinutes + Math.max(0, edge.data.propagationDelayMinutes ?? 2),
          kind: 'propagate',
          nodeId: edge.target,
          causedByNodeId: node.id,
          causedByEdgeId: edge.id,
          edge,
          depth: 1,
        });
      }

      if (config.includeRecovery) {
        const mttr = Math.max(5, node.data.recoveryTimeMinutes || 30);
        pushTask({
          timeMinutes: task.timeMinutes + Math.round(mttr * 0.6),
          kind: 'recovery-start',
          nodeId: node.id,
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: 0,
        });
        pushTask({
          timeMinutes: task.timeMinutes + mttr,
          kind: 'recover',
          nodeId: node.id,
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: 0,
        });
      }
      continue;
    }

    if (task.kind === 'propagate' && task.edge) {
      const evalKey = `${task.edge.id}:${task.causedByNodeId}`;
      const evalCount = edgeEvaluations.get(evalKey) ?? 0;
      if (evalCount >= 2) continue; // Cycle loop guard
      edgeEvaluations.set(evalKey, evalCount + 1);

      const sourceStatus = task.causedByNodeId ? statuses[task.causedByNodeId] : 'healthy';
      if (sourceStatus !== 'failed' && sourceStatus !== 'degraded') continue;

      const currentStatus = statuses[node.id];
      if (currentStatus === 'failed') continue;

      const strengthFactor = 0.6 + ((task.edge.data.strengthScore ?? 3) / 5) * 0.4;
      const modeMult = FAILURE_MODE_MULTIPLIER[config.failureMode];
      const sourceMult = sourceStatus === 'failed' ? 1 : 0.72;
      const effectiveProb = Math.min(
        100,
        Math.round(
          (task.edge.data.propagationProbability ?? 80) *
            strengthFactor *
            modeMult *
            severity *
            sourceMult
        )
      );

      const roll = config.mode === 'probabilistic' ? Math.round(rng() * 1000) / 10 : undefined;
      const propagates =
        config.mode === 'deterministic' ? effectiveProb >= 50 : (roll ?? 100) <= effectiveProb;

      if (!propagates) {
        events.push({
          stepIndex: events.length + 1,
          timeMinutes: task.timeMinutes,
          type: 'propagation-blocked',
          nodeId: node.id,
          nodeLabel: node.data.label,
          fromStatus: currentStatus,
          toStatus: currentStatus,
          causedByNodeId: task.causedByNodeId,
          causedByEdgeId: task.edge.id,
          depth: task.depth,
          probabilityUsed: effectiveProb,
          randomRoll: roll,
          message: `Failure did not propagate to ${node.data.label} (${effectiveProb}% effective likelihood).`,
        });
        continue;
      }

      const incomingEdges = incoming.get(node.id) ?? [];
      const hasHealthyAlternative =
        config.redundancyProtection &&
        incomingEdges.some(
          (e) =>
            e.id !== task.edge!.id &&
            e.data.dependencyType === task.edge!.data.dependencyType &&
            statuses[e.source] === 'healthy'
        );

      const nextStatus: SimulationNodeStatus =
        !task.edge.data.required || hasHealthyAlternative || sourceStatus === 'degraded'
          ? 'degraded'
          : 'failed';

      if (severityRank[nextStatus] <= severityRank[currentStatus]) continue;

      statuses[node.id] = nextStatus;
      if (severityRank[nextStatus] > severityRank[peakStatus[node.id]]) {
        peakStatus[node.id] = nextStatus;
      }
      firstAffectedMinute[node.id] = firstAffectedMinute[node.id] ?? task.timeMinutes;
      maxDepthByNode[node.id] = Math.max(maxDepthByNode[node.id], task.depth);
      maxCascadeDepth = Math.max(maxCascadeDepth, task.depth);
      affectedSet.add(node.id);

      events.push({
        stepIndex: events.length + 1,
        timeMinutes: task.timeMinutes,
        type: hasHealthyAlternative
          ? 'mitigated-by-redundancy'
          : nextStatus === 'failed'
          ? 'propagation-failed'
          : 'propagation-degraded',
        nodeId: node.id,
        nodeLabel: node.data.label,
        fromStatus: currentStatus,
        toStatus: nextStatus,
        causedByNodeId: task.causedByNodeId,
        causedByEdgeId: task.edge.id,
        depth: task.depth,
        probabilityUsed: effectiveProb,
        randomRoll: roll,
        message: hasHealthyAlternative
          ? `${node.data.label} degraded (mitigated by redundant healthy upstream path).`
          : `${node.data.label} transitioned to ${nextStatus} via ${task.edge.label}.`,
      });
      recordTimeline(task.timeMinutes);

      for (const nextEdge of outgoing.get(node.id) ?? []) {
        pushTask({
          timeMinutes: task.timeMinutes + Math.max(0, nextEdge.data.propagationDelayMinutes ?? 2),
          kind: 'propagate',
          nodeId: nextEdge.target,
          causedByNodeId: node.id,
          causedByEdgeId: nextEdge.id,
          edge: nextEdge,
          depth: task.depth + 1,
        });
      }

      if (config.includeRecovery) {
        const mttr = Math.max(5, node.data.recoveryTimeMinutes || 30);
        pushTask({
          timeMinutes: task.timeMinutes + Math.round(mttr * 0.6),
          kind: 'recovery-start',
          nodeId: node.id,
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: task.depth,
        });
        pushTask({
          timeMinutes: task.timeMinutes + mttr,
          kind: 'recover',
          nodeId: node.id,
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: task.depth,
        });
      }
      continue;
    }

    if (task.kind === 'recovery-start') {
      const from = statuses[node.id];
      if (from === 'failed' || from === 'degraded') {
        statuses[node.id] = 'recovering';
        events.push({
          stepIndex: events.length + 1,
          timeMinutes: task.timeMinutes,
          type: 'recovery-started',
          nodeId: node.id,
          nodeLabel: node.data.label,
          fromStatus: from,
          toStatus: 'recovering',
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: task.depth,
          message: `${node.data.label} entered recovery.`,
        });
        recordTimeline(task.timeMinutes);
      }
      continue;
    }

    if (task.kind === 'recover') {
      const from = statuses[node.id];
      if (from !== 'healthy') {
        statuses[node.id] = 'healthy';
        recoveredMinute[node.id] = task.timeMinutes;
        events.push({
          stepIndex: events.length + 1,
          timeMinutes: task.timeMinutes,
          type: 'recovered',
          nodeId: node.id,
          nodeLabel: node.data.label,
          fromStatus: from,
          toStatus: 'healthy',
          causedByNodeId: null,
          causedByEdgeId: null,
          depth: task.depth,
          message: `${node.data.label} returned to healthy operation.`,
        });
        recordTimeline(task.timeMinutes);
      }
    }
  }

  let totalCostUsd = 0;
  let criticalAffected = 0;
  let peakFailed = 0;
  let peakDegraded = 0;
  let maxRecoveryMinute = 0;

  const nodeOutcomes = systemNodes.map((n) => {
    const start = firstAffectedMinute[n.id];
    const end = recoveredMinute[n.id];
    const peak = peakStatus[n.id];
    const downtime =
      start === null
        ? 0
        : end !== null
        ? Math.max(0, end - start)
        : Math.max(5, n.data.recoveryTimeMinutes || 30);

    const costMult = peak === 'failed' ? 1 : peak === 'degraded' ? 0.45 : 0;
    const costUsd = Math.round(((downtime / 60) * (n.data.operationalCostPerHour || 0) * costMult) * 100) / 100;

    if (peak === 'failed') peakFailed++;
    if (peak === 'degraded') peakDegraded++;
    if (affectedSet.has(n.id) && (n.data.criticalityScore ?? 3) >= 4) criticalAffected++;
    if (end !== null) maxRecoveryMinute = Math.max(maxRecoveryMinute, end);
    totalCostUsd += costUsd;

    return {
      nodeId: n.id,
      label: n.data.label,
      category: n.data.category,
      criticalityScore: n.data.criticalityScore ?? 3,
      peakStatus: peak,
      finalStatus: statuses[n.id],
      firstAffectedMinute: start,
      recoveredMinute: end,
      downtimeMinutes: downtime,
      estimatedCostUsd: costUsd,
      maxDepth: maxDepthByNode[n.id],
      isTrigger: triggerSet.has(n.id),
    };
  });

  const totalComponents = systemNodes.length;
  const affectedCount = affectedSet.size;
  const affectedPct = totalComponents > 0 ? Math.round((affectedCount / totalComponents) * 1000) / 10 : 0;

  const blastRadiusSubscore = Math.max(0, Math.round(100 - affectedPct));
  const criticalProtectionSubscore = Math.max(0, Math.round(100 - criticalAffected * 20));
  const recoverySubscore = Math.max(0, Math.round(100 - Math.min(100, (maxRecoveryMinute / 240) * 100)));
  const resilienceScore = Math.round(
    blastRadiusSubscore * 0.45 + criticalProtectionSubscore * 0.35 + recoverySubscore * 0.2
  );

  const timeline = Array.from(timelineMap.values()).sort(
    (a, b) => a.timeMinutes - b.timeMinutes
  );

  return {
    affectedNodeIds: Array.from(affectedSet),
    cascadeDepth: maxCascadeDepth,
    truncatedBySafetyLimit,
    events,
    timeline,
    nodeOutcomes,
    assumptions: BACKEND_SIMULATION_ASSUMPTIONS,
    metrics: {
      totalComponents,
      totalAffectedComponents: affectedCount,
      affectedPercentage: affectedPct,
      peakFailedCount: peakFailed,
      peakDegradedCount: peakDegraded,
      criticalComponentsAffected: criticalAffected,
      estimatedOperationalCostUsd: Math.round(totalCostUsd * 100) / 100,
      estimatedRecoveryDurationMinutes: maxRecoveryMinute,
      failurePropagationDepth: maxCascadeDepth,
      resilience: {
        score: resilienceScore,
        blastRadiusSubscore,
        criticalProtectionSubscore,
        recoverySubscore,
        formulaDescription:
          'Weighted heuristic: 45% blast radius containment + 35% critical component protection + 20% recovery speed.',
        limitationsNote:
          'Heuristic score derived from user-defined topology estimates, not empirical production telemetry.',
      },
    },
    summary: `${affectedCount}/${totalComponents} components affected (${affectedPct}%), max depth ${maxCascadeDepth}, resilience score ${resilienceScore}/100.`,
  };
}

export async function runAuthoritativeMonteCarlo(
  nodes: SerializedGraphNode[],
  edges: SerializedGraphEdge[],
  config: BackendSimulationConfig & { iterations: number },
  onProgress?: (pct: number) => Promise<void>
) {
  const iterations = Math.min(500, Math.max(10, Math.round(config.iterations)));
  const affectedCounts: number[] = [];
  let totalCost = 0;
  let totalResilience = 0;
  let worstAffected = -1;
  let worstSeed = config.seed;
  let worstCost = 0;

  const nodeFailureCounts = new Map<string, { label: string; failed: number; degraded: number }>();
  for (const n of nodes.filter((x) => x.type !== 'groupNode')) {
    nodeFailureCounts.set(n.id, { label: n.data.label, failed: 0, degraded: 0 });
  }

  for (let i = 0; i < iterations; i++) {
    const seed = config.seed + i * 7919;
    const res = runAuthoritativeSimulation(nodes, edges, {
      ...config,
      mode: 'probabilistic',
      seed,
    });

    const count = res.affectedNodeIds.length;
    affectedCounts.push(count);
    totalCost += res.metrics.estimatedOperationalCostUsd;
    totalResilience += res.metrics.resilience.score;

    if (count > worstAffected) {
      worstAffected = count;
      worstSeed = seed;
      worstCost = res.metrics.estimatedOperationalCostUsd;
    }

    for (const outcome of res.nodeOutcomes) {
      const entry = nodeFailureCounts.get(outcome.nodeId);
      if (!entry) continue;
      if (outcome.peakStatus === 'failed') entry.failed++;
      else if (outcome.peakStatus === 'degraded') entry.degraded++;
    }

    if (onProgress && (i % 10 === 0 || i === iterations - 1)) {
      await onProgress(Math.round(((i + 1) / iterations) * 100));
    }
  }

  const sorted = [...affectedCounts].sort((a, b) => a - b);
  const avgAffected = Math.round((affectedCounts.reduce((a, b) => a + b, 0) / iterations) * 10) / 10;
  const medianAffected = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const p95Affected = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  const avgResilience = Math.round(totalResilience / iterations);

  const riskTier =
    avgResilience >= 80
      ? 'Low'
      : avgResilience >= 65
      ? 'Moderate'
      : avgResilience >= 45
      ? 'Elevated'
      : avgResilience >= 25
      ? 'High'
      : 'Severe';

  return {
    iterationsCompleted: iterations,
    averageAffectedCount: avgAffected,
    medianAffectedCount: medianAffected,
    p95AffectedCount: p95Affected,
    worstAffectedCount: worstAffected,
    worstCaseSeed: worstSeed,
    worstCaseCostUsd: Math.round(worstCost * 100) / 100,
    averageCostUsd: Math.round((totalCost / iterations) * 100) / 100,
    averageResilienceScore: avgResilience,
    estimatedRiskTier: riskTier,
    nodeFrequencies: Array.from(nodeFailureCounts.entries()).map(([nodeId, counts]) => ({
      nodeId,
      label: counts.label,
      failureCount: counts.failed,
      degradedCount: counts.degraded,
      failureFrequencyPct: Math.round((counts.failed / iterations) * 1000) / 10,
      affectedFrequencyPct: Math.round(((counts.failed + counts.degraded) / iterations) * 1000) / 10,
    })),
  };
}
