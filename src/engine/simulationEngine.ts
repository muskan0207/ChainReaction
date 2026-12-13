import type {
  BottleneckComponent,
  CriticalityScore,
  GraphEdge,
  GraphNode,
  NodeSimulationOutcome,
  ResilienceScoreBreakdown,
  SimulationConfig,
  SimulationEvent,
  SimulationEventType,
  SimulationFailureMode,
  SimulationFrame,
  SimulationImpactStep,
  SimulationNodeStatus,
  SimulationResult,
  SimulationRiskMetrics,
  SimulationTimelinePoint,
  WhatIfComparisonResult,
} from '../types';
import { criticalityLevelToScore, normalizeNodeCategory } from '../utils/cn';
import { createId } from '../utils/id';
import { computeGraphIntelligence } from './graphIntelligence';

export const DEFAULT_MAX_SIMULATION_EVENTS = 2500;
export const DEFAULT_MAX_TIME_MINUTES = 1440; // 24 hours
const MAX_TRANSITIONS_PER_NODE = 6;

export const SIMULATION_MODEL_ASSUMPTIONS: string[] = [
  'Edge direction A → B means component B depends on component A; failure events propagate strictly along outgoing edges from A to B.',
  'Failure probabilities, propagation probabilities, recovery times (MTTR), and hourly operational costs are user-configured estimates rather than measured production telemetry.',
  'Required dependencies (required = true) can cause full downstream outage (failed); optional dependencies (required = false) at most degrade downstream performance (degraded).',
  'Redundant path protection: when a component has multiple incoming dependencies sharing the same dependency category and at least one alternative upstream peer remains healthy, optional or medium-strength faults are absorbed while critical required faults are downgraded to degraded rather than full outage.',
  'Recovery events transition affected components to recovering at 60% of configured MTTR and back to healthy at 100% of MTTR once no required unmitigated upstream dependency remains failed.',
  'Cyclic topologies are protected against infinite event loops via per-node transition caps, a 2,500-event ceiling, and a 24-hour simulation horizon.',
];

export const RESILIENCE_SCORE_SPEC = {
  formula:
    'Resilience (0–100) = 0.40 × BlastRadiusContainment + 0.25 × CriticalProtection + 0.20 × RecoverySpeed + 0.15 × StructuralHealth',
  limitations:
    'This resilience score is a deterministic heuristic index for comparing candidate architectures and scenarios inside ChainReaction. It is not a certified industry SLA, uptime guarantee, or empirical reliability prediction.',
};

/**
 * Deterministic Mulberry32 PRNG for reproducible probabilistic simulations.
 */
export function createSeededRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface QueuedTask {
  timeMinutes: number;
  order: number;
  kind: 'initial-failure' | 'propagate' | 'recovery-start' | 'recovery-complete';
  nodeId: string;
  causedByNodeId: string | null;
  causedByEdgeId: string | null;
  depth: number;
}

function getSystemNodes(nodes: GraphNode[]): GraphNode[] {
  return nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup);
}

function getFailureModeMultipliers(mode: SimulationFailureMode): {
  initialStatus: SimulationNodeStatus;
  probMultiplier: number;
  maxDownstreamStatus: 'failed' | 'degraded';
} {
  switch (mode) {
    case 'degraded-latency':
      return {
        initialStatus: 'degraded',
        probMultiplier: 0.78,
        maxDownstreamStatus: 'degraded',
      };
    case 'capacity-drop':
      return {
        initialStatus: 'degraded',
        probMultiplier: 0.88,
        maxDownstreamStatus: 'failed',
      };
    case 'partition':
      return {
        initialStatus: 'failed',
        probMultiplier: 1.0,
        maxDownstreamStatus: 'failed',
      };
    case 'complete-outage':
    default:
      return {
        initialStatus: 'failed',
        probMultiplier: 1.0,
        maxDownstreamStatus: 'failed',
      };
  }
}

function statusRank(status: SimulationNodeStatus): number {
  switch (status) {
    case 'failed':
      return 3;
    case 'degraded':
      return 2;
    case 'recovering':
      return 1;
    case 'healthy':
    case 'inactive':
    default:
      return 0;
  }
}

function toLegacyHealth(status: SimulationNodeStatus): 'healthy' | 'warning' | 'failed' {
  if (status === 'failed') return 'failed';
  if (status === 'degraded' || status === 'recovering') return 'warning';
  return 'healthy';
}

function countStatuses(statuses: Record<string, SimulationNodeStatus>) {
  let healthyCount = 0;
  let degradedCount = 0;
  let failedCount = 0;
  let recoveringCount = 0;
  let inactiveCount = 0;

  for (const s of Object.values(statuses)) {
    if (s === 'healthy') healthyCount++;
    else if (s === 'degraded') degradedCount++;
    else if (s === 'failed') failedCount++;
    else if (s === 'recovering') recoveringCount++;
    else inactiveCount++;
  }

  return {
    healthyCount,
    degradedCount,
    failedCount,
    recoveringCount,
    inactiveCount,
    affectedCount: degradedCount + failedCount + recoveringCount,
  };
}

/**
 * Pure, independent, event-driven cascading failure simulation engine.
 */
export function runCascadingSimulation(
  rawNodes: GraphNode[],
  rawEdges: GraphEdge[],
  config: SimulationConfig,
  projectName = 'System Graph'
): SimulationResult {
  const nodes = getSystemNodes(rawNodes);
  const nodeMap = new Map<string, GraphNode>(nodes.map((n) => [n.id, n]));
  const edges = rawEdges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target));

  const outgoing = new Map<string, GraphEdge[]>();
  const incoming = new Map<string, GraphEdge[]>();
  const undirected = new Map<string, Set<string>>();

  for (const n of nodes) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
    undirected.set(n.id, new Set());
  }
  for (const e of edges) {
    outgoing.get(e.source)?.push(e);
    incoming.get(e.target)?.push(e);
    undirected.get(e.source)?.add(e.target);
    undirected.get(e.target)?.add(e.source);
  }

  const validTriggers = Array.from(
    new Set(config.triggerNodeIds.filter((id) => nodeMap.has(id)))
  );
  const triggerSet = new Set(validTriggers);

  const severity = Math.max(0.1, Math.min(1, config.severity));
  const maxEvents = Math.max(50, Math.min(5000, config.maxEvents ?? DEFAULT_MAX_SIMULATION_EVENTS));
  const maxTimeMinutes = Math.max(
    10,
    Math.min(2880, config.maxTimeMinutes ?? DEFAULT_MAX_TIME_MINUTES)
  );
  const rng = createSeededRng(config.seed);
  const modeSpec = getFailureModeMultipliers(config.failureMode);

  // Determine which components belong to the connected subgraph(s) touching any trigger.
  // Completely disconnected subgraphs / isolated components not touching triggers render as 'inactive' (gray).
  const activeDomainNodes = new Set<string>();
  const bfsQueue = [...validTriggers];
  for (const t of validTriggers) activeDomainNodes.add(t);
  while (bfsQueue.length > 0) {
    const curr = bfsQueue.shift()!;
    for (const neighbor of undirected.get(curr) ?? []) {
      if (!activeDomainNodes.has(neighbor)) {
        activeDomainNodes.add(neighbor);
        bfsQueue.push(neighbor);
      }
    }
  }

  // Initial node statuses before fault injection
  const currentStatuses: Record<string, SimulationNodeStatus> = {};
  const initialStatuses: Record<string, SimulationNodeStatus> = {};
  const peakStatuses: Record<string, SimulationNodeStatus> = {};
  const firstAffectedAt = new Map<string, number>();
  const recoveredAt = new Map<string, number>();
  const lastStateChangeAt = new Map<string, number>();
  const failedDurationMin = new Map<string, number>();
  const degradedDurationMin = new Map<string, number>();
  const maxDepthByNode = new Map<string, number>();
  const mitigatedCounts = new Map<string, number>();
  const transitionsByNode = new Map<string, number>();
  const propagationsCaused = new Map<string, number>();
  const recoveryScheduled = new Set<string>();

  for (const n of nodes) {
    const baseStatus: SimulationNodeStatus =
      validTriggers.length > 0 && !activeDomainNodes.has(n.id)
        ? 'inactive'
        : n.data.health === 'failed'
        ? 'failed'
        : n.data.health === 'warning'
        ? 'degraded'
        : 'healthy';
    currentStatuses[n.id] = baseStatus;
    initialStatuses[n.id] = baseStatus;
    peakStatuses[n.id] = baseStatus;
    lastStateChangeAt.set(n.id, 0);
    failedDurationMin.set(n.id, 0);
    degradedDurationMin.set(n.id, 0);
    maxDepthByNode.set(n.id, 0);
    mitigatedCounts.set(n.id, 0);
    transitionsByNode.set(n.id, 0);
    propagationsCaused.set(n.id, 0);
  }

  const events: SimulationEvent[] = [];
  const frames: SimulationFrame[] = [];
  const impactSteps: SimulationImpactStep[] = [];
  const impactedEdges = new Set<string>();

  // Record Frame 0 (Before fault injection)
  const initialCounts = countStatuses(currentStatuses);
  frames.push({
    stepIndex: 0,
    timeMinutes: 0,
    eventId: null,
    nodeStatuses: { ...currentStatuses },
    activeEdgeIds: [],
    impactedEdgeIds: [],
    ...initialCounts,
  });

  // Priority queue implemented with binary insertion/sort (fast for <= 2500 events)
  const queue: QueuedTask[] = [];
  let seq = 0;

  const enqueue = (task: Omit<QueuedTask, 'order'>) => {
    if (task.timeMinutes > maxTimeMinutes) return;
    queue.push({ ...task, order: seq++ });
  };

  const popNext = (): QueuedTask | undefined => {
    if (queue.length === 0) return undefined;
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      const a = queue[i];
      const b = queue[bestIdx];
      if (
        a.timeMinutes < b.timeMinutes ||
        (a.timeMinutes === b.timeMinutes && a.order < b.order)
      ) {
        bestIdx = i;
      }
    }
    const [item] = queue.splice(bestIdx, 1);
    return item;
  };

  // Helper: accumulate state duration when node changes status at `timeMinutes`
  const accrueDuration = (nodeId: string, timeMinutes: number) => {
    const prevTime = lastStateChangeAt.get(nodeId) ?? 0;
    const dt = Math.max(0, timeMinutes - prevTime);
    const status = currentStatuses[nodeId];
    if (status === 'failed') {
      failedDurationMin.set(nodeId, (failedDurationMin.get(nodeId) ?? 0) + dt);
    } else if (status === 'degraded' || status === 'recovering') {
      degradedDurationMin.set(nodeId, (degradedDurationMin.get(nodeId) ?? 0) + dt);
    }
    lastStateChangeAt.set(nodeId, timeMinutes);
  };

  const hasHealthyRedundantAlternative = (
    targetNodeId: string,
    failingEdge: GraphEdge
  ): boolean => {
    if (!config.redundancyProtection) return false;
    const depType = failingEdge.data?.dependencyType ?? 'sync';
    const peers = (incoming.get(targetNodeId) ?? []).filter(
      (e) =>
        e.id !== failingEdge.id &&
        (e.data?.dependencyType ?? 'sync') === depType
    );
    return peers.some((peerEdge) => currentStatuses[peerEdge.source] === 'healthy');
  };

  const hasUnmitigatedFailedRequiredUpstream = (nodeId: string): boolean => {
    const inEdges = incoming.get(nodeId) ?? [];
    for (const e of inEdges) {
      if (e.data?.required === false) continue;
      if (currentStatuses[e.source] === 'failed') {
        if (!hasHealthyRedundantAlternative(nodeId, e)) {
          return true;
        }
      }
    }
    return false;
  };

  const scheduleRecoveryFor = (nodeId: string, currentTime: number) => {
    if (!config.includeRecovery) return;
    if (recoveryScheduled.has(nodeId)) return;
    const node = nodeMap.get(nodeId);
    if (!node) return;

    const mttr = Math.max(2, Math.round(node.data.recoveryTimeMinutes ?? 30));
    const recoverStart = currentTime + Math.max(1, Math.round(mttr * 0.6));
    const recoverDone = currentTime + mttr;

    recoveryScheduled.add(nodeId);
    enqueue({
      timeMinutes: recoverStart,
      kind: 'recovery-start',
      nodeId,
      causedByNodeId: null,
      causedByEdgeId: null,
      depth: maxDepthByNode.get(nodeId) ?? 0,
    });
    enqueue({
      timeMinutes: recoverDone,
      kind: 'recovery-complete',
      nodeId,
      causedByNodeId: null,
      causedByEdgeId: null,
      depth: maxDepthByNode.get(nodeId) ?? 0,
    });
  };

  const emitEvent = (params: {
    timeMinutes: number;
    type: SimulationEventType;
    nodeId: string;
    fromStatus: SimulationNodeStatus;
    toStatus: SimulationNodeStatus;
    causedByNodeId: string | null;
    causedByEdgeId: string | null;
    depth: number;
    probabilityUsed?: number;
    randomRoll?: number;
    message: string;
  }) => {
    const node = nodeMap.get(params.nodeId);
    const stepIndex = events.length + 1;
    const evt: SimulationEvent = {
      id: createId('sevt'),
      stepIndex,
      timeMinutes: params.timeMinutes,
      type: params.type,
      nodeId: params.nodeId,
      nodeLabel: node?.data.label ?? params.nodeId,
      fromStatus: params.fromStatus,
      toStatus: params.toStatus,
      causedByNodeId: params.causedByNodeId,
      causedByEdgeId: params.causedByEdgeId,
      depth: params.depth,
      probabilityUsed: params.probabilityUsed,
      randomRoll: params.randomRoll,
      message: params.message,
    };
    events.push(evt);

    if (
      params.causedByEdgeId &&
      (params.type === 'propagation-failed' || params.type === 'propagation-degraded')
    ) {
      impactedEdges.add(params.causedByEdgeId);
    }

    const counts = countStatuses(currentStatuses);
    frames.push({
      stepIndex,
      timeMinutes: params.timeMinutes,
      eventId: evt.id,
      nodeStatuses: { ...currentStatuses },
      activeEdgeIds: params.causedByEdgeId ? [params.causedByEdgeId] : [],
      impactedEdgeIds: Array.from(impactedEdges),
      ...counts,
    });
  };

  // Seed initial failure events at t = 0
  for (const triggerId of validTriggers) {
    enqueue({
      timeMinutes: 0,
      kind: 'initial-failure',
      nodeId: triggerId,
      causedByNodeId: null,
      causedByEdgeId: null,
      depth: 0,
    });
  }

  let truncatedBySafetyLimit = false;
  let lastEventTime = 0;

  while (queue.length > 0) {
    if (events.length >= maxEvents) {
      truncatedBySafetyLimit = true;
      break;
    }

    const task = popNext()!;
    const node = nodeMap.get(task.nodeId);
    if (!node) continue;

    lastEventTime = Math.max(lastEventTime, task.timeMinutes);

    if (task.kind === 'initial-failure') {
      const fromStatus = currentStatuses[node.id];
      const targetStatus: SimulationNodeStatus =
        config.failureMode === 'capacity-drop' && severity >= 0.85
          ? 'failed'
          : modeSpec.initialStatus;

      accrueDuration(node.id, task.timeMinutes);
      currentStatuses[node.id] = targetStatus;
      if (statusRank(targetStatus) > statusRank(peakStatuses[node.id])) {
        peakStatuses[node.id] = targetStatus;
      }
      if (!firstAffectedAt.has(node.id)) {
        firstAffectedAt.set(node.id, task.timeMinutes);
      }
      transitionsByNode.set(node.id, (transitionsByNode.get(node.id) ?? 0) + 1);

      emitEvent({
        timeMinutes: task.timeMinutes,
        type: 'initial-failure',
        nodeId: node.id,
        fromStatus,
        toStatus: targetStatus,
        causedByNodeId: null,
        causedByEdgeId: null,
        depth: 0,
        message: `Initial ${config.failureMode.replace('-', ' ')} injected on ${node.data.label} (status → ${targetStatus}).`,
      });

      impactSteps.push({
        depth: 0,
        nodeId: node.id,
        previousHealth: toLegacyHealth(fromStatus),
        projectedHealth: toLegacyHealth(targetStatus),
        impactScore: severity,
        triggeredByNodeId: node.id,
      });

      scheduleRecoveryFor(node.id, task.timeMinutes);

      // Schedule propagation along outgoing edges
      for (const edge of outgoing.get(node.id) ?? []) {
        const delay = Math.max(0, Math.round(edge.data?.propagationDelayMinutes ?? 0));
        enqueue({
          timeMinutes: task.timeMinutes + delay,
          kind: 'propagate',
          nodeId: edge.target,
          causedByNodeId: node.id,
          causedByEdgeId: edge.id,
          depth: 1,
        });
      }
      continue;
    }

    if (task.kind === 'propagate') {
      const sourceId = task.causedByNodeId;
      const edge = edges.find((e) => e.id === task.causedByEdgeId);
      if (!sourceId || !edge) continue;

      const sourceNode = nodeMap.get(sourceId);
      const sourceStatus = currentStatuses[sourceId];
      // If upstream already recovered before delayed propagation arrived, ignore
      if (sourceStatus !== 'failed' && sourceStatus !== 'degraded') {
        continue;
      }

      const currentTargetStatus = currentStatuses[node.id];
      // Prevent cycle infinite re-triggering
      if ((transitionsByNode.get(node.id) ?? 0) >= MAX_TRANSITIONS_PER_NODE) {
        continue;
      }

      const isRequired = edge.data?.required !== false;
      const strengthScore =
        edge.data?.strengthScore ?? criticalityLevelToScore(edge.data?.strength);
      const baseProb = edge.data?.propagationProbability ?? (isRequired ? 85 : 40);
      const sourceFactor = sourceStatus === 'failed' ? 1.0 : 0.72;
      const strengthFactor = 0.72 + strengthScore * 0.07; // 0.79 (S1) to 1.07 (S5)
      const effectiveProb = Math.max(
        0,
        Math.min(100, Math.round(baseProb * modeSpec.probMultiplier * severity * sourceFactor * strengthFactor))
      );

      let propagates = false;
      let randomRoll: number | undefined;

      if (config.mode === 'deterministic') {
        const threshold = isRequired ? (strengthScore >= 4 ? 38 : 50) : 55;
        propagates = effectiveProb >= threshold;
      } else {
        randomRoll = Number((rng() * 100).toFixed(1));
        propagates = randomRoll < effectiveProb;
      }

      if (!propagates) {
        emitEvent({
          timeMinutes: task.timeMinutes,
          type: 'propagation-blocked',
          nodeId: node.id,
          fromStatus: currentTargetStatus,
          toStatus: currentTargetStatus,
          causedByNodeId: sourceId,
          causedByEdgeId: edge.id,
          depth: task.depth,
          probabilityUsed: effectiveProb,
          randomRoll,
          message: `${node.data.label} resisted propagation from ${sourceNode?.data.label ?? sourceId} (p=${effectiveProb}%${
            randomRoll !== undefined ? `, roll=${randomRoll}` : ''
          }).`,
        });
        continue;
      }

      // Compute intended target status before redundancy check
      let intendedStatus: SimulationNodeStatus = 'failed';
      if (!isRequired) {
        intendedStatus = 'degraded';
      } else if (
        modeSpec.maxDownstreamStatus === 'degraded' &&
        !(strengthScore >= 5 && severity >= 0.9)
      ) {
        intendedStatus = 'degraded';
      } else if (sourceStatus === 'degraded' && strengthScore <= 3) {
        intendedStatus = 'degraded';
      } else if (strengthScore <= 2) {
        intendedStatus = 'degraded';
      }

      // Evaluate redundant alternative paths
      const hasAlternative = hasHealthyRedundantAlternative(node.id, edge);
      if (hasAlternative) {
        mitigatedCounts.set(node.id, (mitigatedCounts.get(node.id) ?? 0) + 1);
        if (!isRequired || strengthScore <= 3) {
          // Completely absorbed by healthy redundant alternative
          emitEvent({
            timeMinutes: task.timeMinutes,
            type: 'mitigated-by-redundancy',
            nodeId: node.id,
            fromStatus: currentTargetStatus,
            toStatus: currentTargetStatus,
            causedByNodeId: sourceId,
            causedByEdgeId: edge.id,
            depth: task.depth,
            probabilityUsed: effectiveProb,
            randomRoll,
            message: `Redundant alternative absorbed ${sourceNode?.data.label ?? sourceId} → ${node.data.label} fault; component remains ${currentTargetStatus}.`,
          });
          continue;
        }
        // Required high-strength edge downgraded from failed -> degraded by healthy alternative
        if (intendedStatus === 'failed') {
          intendedStatus = 'degraded';
        }
      }

      // Only escalate if intended status is strictly worse than current status
      if (statusRank(intendedStatus) <= statusRank(currentTargetStatus)) {
        continue;
      }

      accrueDuration(node.id, task.timeMinutes);
      currentStatuses[node.id] = intendedStatus;
      if (statusRank(intendedStatus) > statusRank(peakStatuses[node.id])) {
        peakStatuses[node.id] = intendedStatus;
      }
      if (!firstAffectedAt.has(node.id)) {
        firstAffectedAt.set(node.id, task.timeMinutes);
      }
      maxDepthByNode.set(node.id, Math.max(maxDepthByNode.get(node.id) ?? 0, task.depth));
      transitionsByNode.set(node.id, (transitionsByNode.get(node.id) ?? 0) + 1);
      propagationsCaused.set(sourceId, (propagationsCaused.get(sourceId) ?? 0) + 1);
      recoveryScheduled.delete(node.id); // Re-schedule recovery from latest escalation

      const eventType: SimulationEventType = hasAlternative
        ? 'mitigated-by-redundancy'
        : intendedStatus === 'failed'
        ? 'propagation-failed'
        : 'propagation-degraded';

      emitEvent({
        timeMinutes: task.timeMinutes,
        type: eventType,
        nodeId: node.id,
        fromStatus: currentTargetStatus,
        toStatus: intendedStatus,
        causedByNodeId: sourceId,
        causedByEdgeId: edge.id,
        depth: task.depth,
        probabilityUsed: effectiveProb,
        randomRoll,
        message: hasAlternative
          ? `Failover mitigated ${sourceNode?.data.label ?? sourceId} → ${node.data.label}; downgraded to degraded.`
          : `${node.data.label} ${
              intendedStatus === 'failed' ? 'failed' : 'degraded'
            } via ${isRequired ? 'required' : 'optional'} dependency from ${
              sourceNode?.data.label ?? sourceId
            } (p=${effectiveProb}%).`,
      });

      impactSteps.push({
        depth: task.depth,
        nodeId: node.id,
        previousHealth: toLegacyHealth(currentTargetStatus),
        projectedHealth: toLegacyHealth(intendedStatus),
        impactScore: Number((effectiveProb / 100).toFixed(2)),
        triggeredByNodeId: sourceId,
      });

      scheduleRecoveryFor(node.id, task.timeMinutes);

      // Propagate further downstream
      for (const nextEdge of outgoing.get(node.id) ?? []) {
        const delay = Math.max(0, Math.round(nextEdge.data?.propagationDelayMinutes ?? 0));
        enqueue({
          timeMinutes: task.timeMinutes + delay,
          kind: 'propagate',
          nodeId: nextEdge.target,
          causedByNodeId: node.id,
          causedByEdgeId: nextEdge.id,
          depth: task.depth + 1,
        });
      }
      continue;
    }

    if (task.kind === 'recovery-start') {
      const curr = currentStatuses[node.id];
      if (curr !== 'failed' && curr !== 'degraded') continue;
      // Non-trigger nodes wait if a required upstream is still failed
      if (!triggerSet.has(node.id) && hasUnmitigatedFailedRequiredUpstream(node.id)) {
        continue;
      }

      accrueDuration(node.id, task.timeMinutes);
      currentStatuses[node.id] = 'recovering';

      emitEvent({
        timeMinutes: task.timeMinutes,
        type: 'recovery-started',
        nodeId: node.id,
        fromStatus: curr,
        toStatus: 'recovering',
        causedByNodeId: null,
        causedByEdgeId: null,
        depth: maxDepthByNode.get(node.id) ?? 0,
        message: `${node.data.label} entered recovery phase.`,
      });
      continue;
    }

    if (task.kind === 'recovery-complete') {
      const curr = currentStatuses[node.id];
      if (curr === 'healthy' || curr === 'inactive') continue;
      if (!triggerSet.has(node.id) && hasUnmitigatedFailedRequiredUpstream(node.id)) {
        // Still blocked by failed required upstream; will be re-queued when upstream recovers
        recoveryScheduled.delete(node.id);
        continue;
      }

      accrueDuration(node.id, task.timeMinutes);
      currentStatuses[node.id] = 'healthy';
      recoveredAt.set(node.id, task.timeMinutes);
      recoveryScheduled.delete(node.id);

      emitEvent({
        timeMinutes: task.timeMinutes,
        type: 'recovered',
        nodeId: node.id,
        fromStatus: curr,
        toStatus: 'healthy',
        causedByNodeId: null,
        causedByEdgeId: null,
        depth: maxDepthByNode.get(node.id) ?? 0,
        message: `${node.data.label} recovered to healthy operation.`,
      });

      // Notify downstream dependents that may now begin recovering
      for (const outEdge of outgoing.get(node.id) ?? []) {
        const depStatus = currentStatuses[outEdge.target];
        if (
          (depStatus === 'failed' || depStatus === 'degraded') &&
          !hasUnmitigatedFailedRequiredUpstream(outEdge.target)
        ) {
          scheduleRecoveryFor(outEdge.target, task.timeMinutes);
        }
      }
    }
  }

  // Finalize accrued outage durations up to simulation horizon
  const horizonMinute = Math.max(
    lastEventTime,
    config.includeRecovery ? lastEventTime : lastEventTime + 30
  );
  for (const n of nodes) {
    accrueDuration(n.id, horizonMinute);
  }

  // Build per-node simulation outcomes and operational cost estimates
  let totalCostUsd = 0;
  let maxDepth = 0;
  let peakFailedCount = 0;
  let peakDegradedCount = 0;
  let criticalAffected = 0;
  let totalCritical = 0;
  let latestRecoveryMinute = 0;

  const affectedNodeIds: string[] = [];
  const nodeOutcomes: NodeSimulationOutcome[] = nodes.map((n) => {
    const critScore =
      n.data.criticalityScore ?? criticalityLevelToScore(n.data.criticality);
    if (critScore >= 4) totalCritical++;

    const peak = peakStatuses[n.id];
    const wasAffected = peak === 'failed' || peak === 'degraded';
    if (wasAffected) {
      affectedNodeIds.push(n.id);
      if (critScore >= 4) criticalAffected++;
    }
    if (peak === 'failed') peakFailedCount++;
    if (peak === 'degraded') peakDegradedCount++;

    const fMin = failedDurationMin.get(n.id) ?? 0;
    const dMin = degradedDurationMin.get(n.id) ?? 0;
    const hourlyCost = Math.max(0, n.data.operationalCostPerHour ?? 0);
    const estCost = Math.round(((fMin + dMin * 0.35) / 60) * hourlyCost);
    totalCostUsd += estCost;

    const depth = maxDepthByNode.get(n.id) ?? 0;
    if (depth > maxDepth) maxDepth = depth;

    const recMin = recoveredAt.get(n.id) ?? null;
    if (recMin !== null && recMin > latestRecoveryMinute) {
      latestRecoveryMinute = recMin;
    }

    return {
      nodeId: n.id,
      label: n.data.label,
      category: normalizeNodeCategory(n.data.category),
      criticalityScore: critScore as CriticalityScore,
      initialStatus: initialStatuses[n.id],
      peakStatus: peak,
      finalStatus: currentStatuses[n.id],
      firstAffectedMinute: firstAffectedAt.get(n.id) ?? null,
      recoveredMinute: recMin,
      downtimeMinutes: Math.round(fMin + dMin),
      estimatedCostUsd: estCost,
      maxDepth: depth,
      mitigatedCount: mitigatedCounts.get(n.id) ?? 0,
      isTrigger: triggerSet.has(n.id),
    };
  });

  // If recovery was disabled or some nodes never recovered, estimate recovery duration from MTTR of affected nodes
  let estimatedRecoveryDurationMinutes = latestRecoveryMinute;
  if (affectedNodeIds.length > 0 && estimatedRecoveryDurationMinutes === 0) {
    estimatedRecoveryDurationMinutes = Math.max(
      ...affectedNodeIds.map((id) =>
        Math.round(nodeMap.get(id)?.data.recoveryTimeMinutes ?? 30)
      )
    );
  }

  // Build deduplicated time-series timeline for analytics charts
  const timelineByMinute = new Map<number, SimulationTimelinePoint>();
  for (const frame of frames) {
    const t = frame.timeMinutes;
    // Estimate cumulative cost up to minute t
    let cumCost = 0;
    for (const outcome of nodeOutcomes) {
      if (outcome.firstAffectedMinute !== null && outcome.firstAffectedMinute <= t) {
        const endT =
          outcome.recoveredMinute !== null ? Math.min(t, outcome.recoveredMinute) : t;
        const elapsed = Math.max(0, endT - outcome.firstAffectedMinute);
        const rate = (nodeMap.get(outcome.nodeId)?.data.operationalCostPerHour ?? 0) / 60;
        const mult = outcome.peakStatus === 'failed' ? 1 : 0.35;
        cumCost += elapsed * rate * mult;
      }
    }
    timelineByMinute.set(t, {
      timeMinutes: t,
      healthyCount: frame.healthyCount,
      degradedCount: frame.degradedCount,
      failedCount: frame.failedCount,
      recoveringCount: frame.recoveringCount,
      inactiveCount: frame.inactiveCount,
      affectedCount: frame.affectedCount,
      cumulativeCostUsd: Math.round(cumCost),
    });
  }
  const timeline = Array.from(timelineByMinute.values()).sort(
    (a, b) => a.timeMinutes - b.timeMinutes
  );

  // Structural risk metrics from Graph Intelligence Engine
  const intelligence = computeGraphIntelligence(nodes, edges);

  // Dependency Concentration Index (0-100): Herfindahl-Hirschman Index over outgoing dependency shares
  let dependencyConcentrationIndex = 0;
  if (edges.length > 0 && nodes.length > 1) {
    let hhi = 0;
    for (const n of nodes) {
      const share = (outgoing.get(n.id)?.length ?? 0) / edges.length;
      hhi += share * share;
    }
    dependencyConcentrationIndex = Math.round(Math.min(1, hhi) * 100);
  }

  // Bottleneck components: combine structural fan-out with actual propagations caused
  const bottlenecks: BottleneckComponent[] = nodes
    .map((n) => {
      const outCount = outgoing.get(n.id)?.length ?? 0;
      const propCaused = propagationsCaused.get(n.id) ?? 0;
      const crit = (n.data.criticalityScore ??
        criticalityLevelToScore(n.data.criticality)) as CriticalityScore;
      return {
        nodeId: n.id,
        label: n.data.label,
        downstreamCount: outCount,
        propagationsCaused: propCaused,
        criticalityScore: crit,
        score: propCaused * 3 + outCount * 2 + (crit >= 4 ? 2 : 0),
        reason:
          propCaused > 0
            ? `Propagated ${propCaused} downstream impact${propCaused === 1 ? '' : 's'} across ${outCount} direct dependent${outCount === 1 ? '' : 's'}.`
            : `High fan-out hub with ${outCount} direct dependent${outCount === 1 ? '' : 's'}.`,
      };
    })
    .filter((b) => b.propagationsCaused > 0 || b.downstreamCount >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ score: _s, ...rest }) => rest);

  // Documented Heuristic Resilience Score (0 - 100)
  const totalComponents = nodes.length;
  const affectedPct =
    totalComponents > 0 ? (affectedNodeIds.length / totalComponents) * 100 : 0;

  const blastRadiusSubscore = Math.round(Math.max(0, 100 - affectedPct));
  const criticalProtectionSubscore =
    totalCritical > 0
      ? Math.round(Math.max(0, (1 - criticalAffected / totalCritical) * 100))
      : 100;
  const recoverySubscore =
    affectedNodeIds.length === 0
      ? 100
      : Math.round(Math.max(0, Math.min(100, (1 - estimatedRecoveryDurationMinutes / 240) * 100)));
  const spofPenalty =
    totalComponents > 0
      ? (intelligence.singlePointsOfFailure.length / totalComponents) * 65
      : 0;
  const cyclePenalty =
    totalComponents > 0 ? (intelligence.cyclicNodeIds.length / totalComponents) * 35 : 0;
  const structuralSubscore = Math.round(Math.max(0, 100 - spofPenalty - cyclePenalty));

  const resilienceScore = Math.round(
    blastRadiusSubscore * 0.4 +
      criticalProtectionSubscore * 0.25 +
      recoverySubscore * 0.2 +
      structuralSubscore * 0.15
  );

  const resilience: ResilienceScoreBreakdown = {
    score: Math.max(0, Math.min(100, resilienceScore)),
    blastRadiusSubscore,
    criticalProtectionSubscore,
    recoverySubscore,
    structuralSubscore,
    formulaDescription: RESILIENCE_SCORE_SPEC.formula,
    limitationsNote: RESILIENCE_SCORE_SPEC.limitations,
  };

  const metrics: SimulationRiskMetrics = {
    totalComponents,
    totalAffectedComponents: affectedNodeIds.length,
    affectedPercentage: Number(affectedPct.toFixed(1)),
    peakFailedCount,
    peakDegradedCount,
    criticalComponentsAffected: criticalAffected,
    estimatedOperationalCostUsd: totalCostUsd,
    estimatedRecoveryDurationMinutes,
    failurePropagationDepth: maxDepth,
    dependencyConcentrationIndex,
    bottlenecks,
    singlePointsOfFailure: intelligence.singlePointsOfFailure,
    resilience,
  };

  const triggerLabels = validTriggers
    .map((id) => nodeMap.get(id)?.data.label ?? id)
    .join(', ');

  const summary =
    validTriggers.length === 0
      ? 'No starting failure components were selected.'
      : `${affectedNodeIds.length} of ${totalComponents} components (${metrics.affectedPercentage}%) impacted after ${config.failureMode.replace('-', ' ')} on ${triggerLabels}. Max cascade depth ${maxDepth}, estimated recovery ${estimatedRecoveryDurationMinutes} min, heuristic resilience score ${resilience.score}/100.`;

  return {
    id: createId('simrun'),
    scenarioId: config.scenarioId ?? createId('scen'),
    projectId: config.projectId,
    projectName,
    scenarioName: config.scenarioName,
    executedAt: new Date().toISOString(),
    status: 'completed',
    config,
    affectedNodeIds,
    cascadeDepth: maxDepth,
    steps: impactSteps,
    events,
    frames,
    timeline,
    nodeOutcomes,
    metrics,
    assumptions: SIMULATION_MODEL_ASSUMPTIONS,
    truncatedBySafetyLimit,
    summary,
  };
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
  const originalResult = runCascadingSimulation(
    originalNodes,
    originalEdges,
    config,
    projectName
  );
  const proposedResult = runCascadingSimulation(
    proposedNodes,
    proposedEdges,
    {
      ...config,
      scenarioName: `${config.scenarioName} (What-If)`,
    },
    `${projectName} (Proposed)`
  );

  const origM = originalResult.metrics!;
  const propM = proposedResult.metrics!;

  return {
    originalResult,
    proposedResult,
    affectedDelta: propM.totalAffectedComponents - origM.totalAffectedComponents,
    resilienceDelta: propM.resilience.score - origM.resilience.score,
    recoveryMinutesDelta:
      propM.estimatedRecoveryDurationMinutes - origM.estimatedRecoveryDurationMinutes,
    costDeltaUsd:
      propM.estimatedOperationalCostUsd - origM.estimatedOperationalCostUsd,
    modificationsSummary,
  };
}
