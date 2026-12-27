/**
 * Single authoritative pure-TypeScript cascading failure simulation & Monte Carlo core.
 *
 * Shared across both the ChainReaction frontend (`src/engine/simulationEngine.ts`)
 * and NestJS backend (`backend/src/engine/simulation.engine.ts`).
 *
 * Zero React, DOM, NestJS, or Prisma dependencies.
 * Keep `backend/src/engine/simulationCore.ts` byte-for-byte identical via:
 *   npm run sync:engine
 *
 * Graph direction convention:
 *   Edge A -> B means B depends on A, and failures propagate strictly from A to B.
 */

export type CoreNodeCategory =
  | 'api-service'
  | 'database'
  | 'server'
  | 'auth-service'
  | 'cloud-service'
  | 'payment-gateway'
  | 'cache'
  | 'message-queue'
  | 'external-service'
  | 'human-resource'
  | 'supplier'
  | 'infrastructure'
  | 'custom-component';

export type CoreCriticalityScore = 1 | 2 | 3 | 4 | 5;

export type CoreComponentHealth = 'healthy' | 'warning' | 'failed';

export type CoreSimulationNodeStatus =
  | 'healthy'
  | 'degraded'
  | 'failed'
  | 'recovering'
  | 'inactive';

export type CoreSimulationExecutionMode = 'deterministic' | 'probabilistic';

export type CoreSimulationFailureMode =
  | 'complete-outage'
  | 'degraded-latency'
  | 'capacity-drop'
  | 'partition';

export type CoreSimulationEventType =
  | 'initial-failure'
  | 'propagation-failed'
  | 'propagation-degraded'
  | 'mitigated-by-redundancy'
  | 'propagation-blocked'
  | 'recovery-started'
  | 'recovered';

export interface CoreGraphNodeInput {
  id: string;
  type?: string;
  data: {
    label: string;
    category?: string;
    health?: string;
    criticality?: string;
    criticalityScore?: number;
    recoveryTimeMinutes?: number;
    operationalCostPerHour?: number;
    isGroup?: boolean;
  };
}

export interface CoreGraphEdgeInput {
  id: string;
  source: string;
  target: string;
  data?: {
    dependencyType?: string;
    strength?: string;
    strengthScore?: number;
    propagationProbability?: number;
    propagationDelayMinutes?: number;
    required?: boolean;
  };
}

export interface CoreSimulationConfig {
  projectId: string;
  scenarioId?: string;
  scenarioName: string;
  description?: string;
  triggerNodeIds: string[];
  failureMode: CoreSimulationFailureMode;
  severity: number;
  mode: CoreSimulationExecutionMode;
  seed: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
  maxEvents?: number;
  maxTimeMinutes?: number;
}

export interface CoreSimulationEvent {
  id: string;
  stepIndex: number;
  timeMinutes: number;
  type: CoreSimulationEventType;
  nodeId: string;
  nodeLabel: string;
  fromStatus: CoreSimulationNodeStatus;
  toStatus: CoreSimulationNodeStatus;
  causedByNodeId: string | null;
  causedByEdgeId: string | null;
  depth: number;
  probabilityUsed?: number;
  randomRoll?: number;
  message: string;
}

export interface CoreSimulationFrame {
  stepIndex: number;
  timeMinutes: number;
  eventId: string | null;
  nodeStatuses: Record<string, CoreSimulationNodeStatus>;
  activeEdgeIds: string[];
  impactedEdgeIds: string[];
  affectedCount: number;
  failedCount: number;
  degradedCount: number;
  recoveringCount: number;
  healthyCount: number;
  inactiveCount: number;
}

export interface CoreSimulationTimelinePoint {
  timeMinutes: number;
  healthyCount: number;
  degradedCount: number;
  failedCount: number;
  recoveringCount: number;
  inactiveCount: number;
  affectedCount: number;
  cumulativeCostUsd: number;
}

export interface CoreNodeSimulationOutcome {
  nodeId: string;
  label: string;
  category: CoreNodeCategory;
  criticalityScore: CoreCriticalityScore;
  initialStatus: CoreSimulationNodeStatus;
  peakStatus: CoreSimulationNodeStatus;
  finalStatus: CoreSimulationNodeStatus;
  firstAffectedMinute: number | null;
  recoveredMinute: number | null;
  downtimeMinutes: number;
  estimatedCostUsd: number;
  maxDepth: number;
  mitigatedCount: number;
  isTrigger: boolean;
}

export interface CoreSinglePointOfFailure {
  nodeId: string;
  label: string;
  downstreamCount: number;
  criticalDependentsCount: number;
  disconnectsGraph: boolean;
  reason: string;
}

export interface CoreResilienceScoreBreakdown {
  score: number;
  blastRadiusSubscore: number;
  criticalProtectionSubscore: number;
  recoverySubscore: number;
  structuralSubscore: number;
  formulaDescription: string;
  limitationsNote: string;
}

export interface CoreBottleneckComponent {
  nodeId: string;
  label: string;
  downstreamCount: number;
  propagationsCaused: number;
  criticalityScore: CoreCriticalityScore;
  reason: string;
}

export interface CoreSimulationRiskMetrics {
  totalComponents: number;
  totalAffectedComponents: number;
  affectedPercentage: number;
  peakFailedCount: number;
  peakDegradedCount: number;
  criticalComponentsAffected: number;
  estimatedOperationalCostUsd: number;
  estimatedRecoveryDurationMinutes: number;
  failurePropagationDepth: number;
  dependencyConcentrationIndex: number;
  bottlenecks: CoreBottleneckComponent[];
  singlePointsOfFailure: CoreSinglePointOfFailure[];
  resilience: CoreResilienceScoreBreakdown;
}

export interface CoreSimulationImpactStep {
  depth: number;
  nodeId: string;
  previousHealth: CoreComponentHealth;
  projectedHealth: CoreComponentHealth;
  impactScore: number;
  triggeredByNodeId: string;
}

export interface CoreSimulationResult {
  id: string;
  scenarioId: string;
  projectId: string;
  projectVersion?: number;
  projectName: string;
  scenarioName: string;
  executedAt: string;
  status: 'completed';
  config: CoreSimulationConfig;
  affectedNodeIds: string[];
  cascadeDepth: number;
  steps: CoreSimulationImpactStep[];
  events: CoreSimulationEvent[];
  frames: CoreSimulationFrame[];
  timeline: CoreSimulationTimelinePoint[];
  nodeOutcomes: CoreNodeSimulationOutcome[];
  metrics: CoreSimulationRiskMetrics;
  assumptions: string[];
  truncatedBySafetyLimit: boolean;
  summary: string;
}

export interface CoreWhatIfComparisonResult {
  originalResult: CoreSimulationResult;
  proposedResult: CoreSimulationResult;
  affectedDelta: number;
  resilienceDelta: number;
  recoveryMinutesDelta: number;
  costDeltaUsd: number;
  modificationsSummary: string[];
}

export interface CoreMonteCarloConfig {
  iterations: number;
  baseSeed: number;
  triggerNodeIds: string[];
  failureMode: CoreSimulationFailureMode;
  severity: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
}

export interface CoreMonteCarloNodeFrequency {
  nodeId: string;
  label: string;
  category: CoreNodeCategory;
  criticalityScore: CoreCriticalityScore;
  failureCount: number;
  degradedCount: number;
  affectedFrequencyPct: number;
  failureFrequencyPct: number;
  avgCostUsd: number;
}

export interface CoreMonteCarloHistogramBucket {
  rangeLabel: string;
  minAffected: number;
  maxAffected: number;
  runCount: number;
  percentage: number;
}

export interface CoreMonteCarloResult {
  id: string;
  projectId: string;
  executedAt: string;
  config: CoreMonteCarloConfig;
  iterationsCompleted: number;
  averageAffectedCount: number;
  medianAffectedCount: number;
  p95AffectedCount: number;
  worstAffectedCount: number;
  worstCaseSeed: number;
  worstCaseCostUsd: number;
  averageCostUsd: number;
  averageResilienceScore: number;
  estimatedRiskTier: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Severe';
  nodeFrequencies: CoreMonteCarloNodeFrequency[];
  outcomeDistribution: CoreMonteCarloHistogramBucket[];
}

export const DEFAULT_MAX_SIMULATION_EVENTS = 2500;
export const DEFAULT_MAX_TIME_MINUTES = 1440; // 24 hours
export const MIN_MONTE_CARLO_ITERATIONS = 10;
export const MAX_MONTE_CARLO_ITERATIONS = 500;
const MAX_TRANSITIONS_PER_NODE = 6;
const MONTE_CARLO_PRIME_STRIDE = 7919;

export const SIMULATION_MODEL_ASSUMPTIONS: string[] = [
  'Edge direction A → B means component B depends on component A; failure events propagate strictly along outgoing edges from A to B.',
  'Failure probabilities, propagation probabilities, recovery times (MTTR), and hourly operational costs are user-configured estimates rather than measured production telemetry.',
  'Deterministic propagation uses strength-adjusted thresholds: required high-strength dependencies (strength >= 4) propagate at effective probability >= 38%, other required dependencies at >= 50%, and optional dependencies at >= 55%. Probabilistic and Monte Carlo runs use a seeded Mulberry32 PRNG (roll < effective probability) for reproducible results.',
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

function createCoreId(prefix = 'id'): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto && typeof g.crypto.randomUUID === 'function') {
    return `${prefix}_${g.crypto.randomUUID().slice(0, 12)}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${random}`;
}

function criticalityLevelToScore(level?: string): CoreCriticalityScore {
  switch (level) {
    case 'critical':
      return 5;
    case 'high':
      return 4;
    case 'medium':
      return 3;
    case 'low':
      return 1;
    default:
      return 3;
  }
}

function normalizeNodeCategory(category?: string): CoreNodeCategory {
  switch (category) {
    case 'api-service':
    case 'service':
      return 'api-service';
    case 'database':
      return 'database';
    case 'server':
    case 'compute':
      return 'server';
    case 'auth-service':
      return 'auth-service';
    case 'cloud-service':
    case 'storage':
      return 'cloud-service';
    case 'payment-gateway':
      return 'payment-gateway';
    case 'cache':
      return 'cache';
    case 'message-queue':
    case 'queue':
      return 'message-queue';
    case 'external-service':
    case 'external':
      return 'external-service';
    case 'human-resource':
    case 'team':
      return 'human-resource';
    case 'supplier':
    case 'logistics':
      return 'supplier';
    case 'infrastructure':
    case 'gateway':
    case 'facility':
    case 'network':
      return 'infrastructure';
    case 'custom-component':
    default:
      return 'custom-component';
  }
}

/**
 * Deterministic Mulberry32 PRNG for reproducible probabilistic simulations.
 */
export function createSeededRng(seed: number): () => number {
  let a = Math.floor(seed) >>> 0 || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getSystemNodes<N extends CoreGraphNodeInput>(nodes: N[]): N[] {
  return nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup);
}

function getFailureModeMultipliers(mode: CoreSimulationFailureMode): {
  initialStatus: CoreSimulationNodeStatus;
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

function statusRank(status: CoreSimulationNodeStatus): number {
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

function toLegacyHealth(status: CoreSimulationNodeStatus): CoreComponentHealth {
  if (status === 'failed') return 'failed';
  if (status === 'degraded' || status === 'recovering') return 'warning';
  return 'healthy';
}

function countStatuses(statuses: Record<string, CoreSimulationNodeStatus>) {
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

// --- Pure structural graph intelligence (exact match with src/engine/graphIntelligence.ts) ---

function countUndirectedComponents(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[]
): number {
  const undirected = new Map<string, Set<string>>();
  for (const n of nodes) undirected.set(n.id, new Set());
  for (const e of edges) {
    undirected.get(e.source)?.add(e.target);
    undirected.get(e.target)?.add(e.source);
  }
  const visited = new Set<string>();
  let count = 0;
  for (const n of nodes) {
    if (visited.has(n.id)) continue;
    count += 1;
    const queue: string[] = [n.id];
    visited.add(n.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const neighbor of undirected.get(curr) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
  }
  return count;
}

function findDownstreamIds(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[],
  startId: string
): string[] {
  const outgoing = new Map<string, CoreGraphEdgeInput[]>();
  for (const n of nodes) outgoing.set(n.id, []);
  for (const e of edges) outgoing.get(e.source)?.push(e);
  if (!outgoing.has(startId)) return [];

  const seen = new Set<string>([startId]);
  const queue: string[] = [startId];
  const downstream: string[] = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const edge of outgoing.get(curr) ?? []) {
      if (!seen.has(edge.target)) {
        seen.add(edge.target);
        downstream.push(edge.target);
        queue.push(edge.target);
      }
    }
  }
  return downstream;
}

function detectCyclicNodeIds(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[]
): string[] {
  const outgoing = new Map<string, CoreGraphEdgeInput[]>();
  for (const n of nodes) outgoing.set(n.id, []);
  for (const e of edges) outgoing.get(e.source)?.push(e);

  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  const strongConnect = (v: string) => {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const edge of outgoing.get(v) ?? []) {
      const w = edge.target;
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      sccs.push(component);
    }
  };

  for (const node of nodes) {
    if (!indices.has(node.id)) {
      strongConnect(node.id);
    }
  }

  const selfLoopNodes = new Set(
    edges.filter((e) => e.source === e.target).map((e) => e.source)
  );
  const cyclic = new Set<string>();
  for (const scc of sccs) {
    if (scc.length > 1 || (scc.length === 1 && selfLoopNodes.has(scc[0]))) {
      for (const id of scc) cyclic.add(id);
    }
  }
  return Array.from(cyclic);
}

function findSinglePointsOfFailure(
  nodes: CoreGraphNodeInput[],
  edges: CoreGraphEdgeInput[]
): CoreSinglePointOfFailure[] {
  if (nodes.length < 3 || edges.length === 0) return [];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const baseComponents = countUndirectedComponents(nodes, edges);
  const results: CoreSinglePointOfFailure[] = [];

  for (const candidate of nodes) {
    const downstreamIds = findDownstreamIds(nodes, edges, candidate.id);
    if (downstreamIds.length === 0) continue;

    const remainingNodes = nodes.filter((n) => n.id !== candidate.id);
    const remainingEdges = edges.filter(
      (e) => e.source !== candidate.id && e.target !== candidate.id
    );
    const disconnectsGraph =
      countUndirectedComponents(remainingNodes, remainingEdges) > baseComponents;

    const directDependentIds = new Set(
      edges
        .filter((e) => e.source === candidate.id && e.data?.required !== false)
        .map((e) => e.target)
    );

    let exclusiveDependents = 0;
    for (const depId of directDependentIds) {
      const otherUpstreams = edges.filter(
        (e) => e.target === depId && e.source !== candidate.id
      );
      if (otherUpstreams.length === 0) {
        exclusiveDependents += 1;
      }
    }

    const criticalDependentsCount = downstreamIds.filter((id) => {
      const target = nodeMap.get(id);
      if (!target) return false;
      const score =
        target.data.criticalityScore ??
        criticalityLevelToScore(target.data.criticality);
      return score >= 4;
    }).length;

    const isSpof =
      (disconnectsGraph && downstreamIds.length >= 1) ||
      (exclusiveDependents >= 2 && downstreamIds.length >= 2) ||
      (exclusiveDependents >= 1 && downstreamIds.length >= 3);

    if (isSpof) {
      const reasons: string[] = [];
      if (disconnectsGraph) reasons.push('Disconnects topology if unavailable');
      if (exclusiveDependents > 0) {
        reasons.push(
          `Sole upstream dependency for ${exclusiveDependents} component${
            exclusiveDependents === 1 ? '' : 's'
          }`
        );
      }
      reasons.push(
        `${downstreamIds.length} downstream component${
          downstreamIds.length === 1 ? '' : 's'
        } reachable`
      );

      results.push({
        nodeId: candidate.id,
        label: candidate.data.label,
        downstreamCount: downstreamIds.length,
        criticalDependentsCount,
        disconnectsGraph,
        reason: reasons.join(' · '),
      });
    }
  }

  return results.sort(
    (a, b) =>
      b.downstreamCount - a.downstreamCount ||
      b.criticalDependentsCount - a.criticalDependentsCount
  );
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

/**
 * Pure, independent, event-driven cascading failure simulation engine.
 */
export function runCascadingSimulationCore(
  rawNodes: CoreGraphNodeInput[],
  rawEdges: CoreGraphEdgeInput[],
  config: CoreSimulationConfig,
  projectName = 'System Graph'
): CoreSimulationResult {
  const nodes = getSystemNodes(rawNodes);
  const nodeMap = new Map<string, CoreGraphNodeInput>(nodes.map((n) => [n.id, n]));
  const edges = rawEdges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target));

  const outgoing = new Map<string, CoreGraphEdgeInput[]>();
  const incoming = new Map<string, CoreGraphEdgeInput[]>();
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
  const maxEvents = Math.max(
    50,
    Math.min(5000, config.maxEvents ?? DEFAULT_MAX_SIMULATION_EVENTS)
  );
  const maxTimeMinutes = Math.max(
    10,
    Math.min(2880, config.maxTimeMinutes ?? DEFAULT_MAX_TIME_MINUTES)
  );
  const rng = createSeededRng(config.seed);
  const modeSpec = getFailureModeMultipliers(config.failureMode);

  // Connected subgraph(s) touching any trigger; disconnected nodes are marked 'inactive'.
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

  const currentStatuses: Record<string, CoreSimulationNodeStatus> = {};
  const initialStatuses: Record<string, CoreSimulationNodeStatus> = {};
  const peakStatuses: Record<string, CoreSimulationNodeStatus> = {};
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
    const baseStatus: CoreSimulationNodeStatus =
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

  const events: CoreSimulationEvent[] = [];
  const frames: CoreSimulationFrame[] = [];
  const impactSteps: CoreSimulationImpactStep[] = [];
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
    failingEdge: CoreGraphEdgeInput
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
    type: CoreSimulationEventType;
    nodeId: string;
    fromStatus: CoreSimulationNodeStatus;
    toStatus: CoreSimulationNodeStatus;
    causedByNodeId: string | null;
    causedByEdgeId: string | null;
    depth: number;
    probabilityUsed?: number;
    randomRoll?: number;
    message: string;
  }) => {
    const node = nodeMap.get(params.nodeId);
    const stepIndex = events.length + 1;
    const evt: CoreSimulationEvent = {
      id: createCoreId('sevt'),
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
      const targetStatus: CoreSimulationNodeStatus =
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
      if (sourceStatus !== 'failed' && sourceStatus !== 'degraded') {
        continue;
      }

      const currentTargetStatus = currentStatuses[node.id];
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
        Math.min(
          100,
          Math.round(
            baseProb * modeSpec.probMultiplier * severity * sourceFactor * strengthFactor
          )
        )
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

      let intendedStatus: CoreSimulationNodeStatus = 'failed';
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

      const hasAlternative = hasHealthyRedundantAlternative(node.id, edge);
      if (hasAlternative) {
        mitigatedCounts.set(node.id, (mitigatedCounts.get(node.id) ?? 0) + 1);
        if (!isRequired || strengthScore <= 3) {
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
        if (intendedStatus === 'failed') {
          intendedStatus = 'degraded';
        }
      }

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
      recoveryScheduled.delete(node.id);

      const eventType: CoreSimulationEventType = hasAlternative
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

  const horizonMinute = Math.max(
    lastEventTime,
    config.includeRecovery ? lastEventTime : lastEventTime + 30
  );
  for (const n of nodes) {
    accrueDuration(n.id, horizonMinute);
  }

  let totalCostUsd = 0;
  let maxDepth = 0;
  let peakFailedCount = 0;
  let peakDegradedCount = 0;
  let criticalAffected = 0;
  let totalCritical = 0;
  let latestRecoveryMinute = 0;

  const affectedNodeIds: string[] = [];
  const nodeOutcomes: CoreNodeSimulationOutcome[] = nodes.map((n) => {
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
      criticalityScore: critScore as CoreCriticalityScore,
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

  let estimatedRecoveryDurationMinutes = latestRecoveryMinute;
  if (affectedNodeIds.length > 0 && estimatedRecoveryDurationMinutes === 0) {
    estimatedRecoveryDurationMinutes = Math.max(
      ...affectedNodeIds.map((id) =>
        Math.round(nodeMap.get(id)?.data.recoveryTimeMinutes ?? 30)
      )
    );
  }

  const timelineByMinute = new Map<number, CoreSimulationTimelinePoint>();
  for (const frame of frames) {
    const t = frame.timeMinutes;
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

  // Structural risk metrics (identical logic to graphIntelligence.ts)
  const singlePointsOfFailure = findSinglePointsOfFailure(nodes, edges);
  const cyclicNodeIds = detectCyclicNodeIds(nodes, edges);

  let dependencyConcentrationIndex = 0;
  if (edges.length > 0 && nodes.length > 1) {
    let hhi = 0;
    for (const n of nodes) {
      const share = (outgoing.get(n.id)?.length ?? 0) / edges.length;
      hhi += share * share;
    }
    dependencyConcentrationIndex = Math.round(Math.min(1, hhi) * 100);
  }

  const bottlenecks: CoreBottleneckComponent[] = nodes
    .map((n) => {
      const outCount = outgoing.get(n.id)?.length ?? 0;
      const propCaused = propagationsCaused.get(n.id) ?? 0;
      const crit = (n.data.criticalityScore ??
        criticalityLevelToScore(n.data.criticality)) as CoreCriticalityScore;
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
      : Math.round(
          Math.max(0, Math.min(100, (1 - estimatedRecoveryDurationMinutes / 240) * 100))
        );
  const spofPenalty =
    totalComponents > 0
      ? (singlePointsOfFailure.length / totalComponents) * 65
      : 0;
  const cyclePenalty =
    totalComponents > 0 ? (cyclicNodeIds.length / totalComponents) * 35 : 0;
  const structuralSubscore = Math.round(Math.max(0, 100 - spofPenalty - cyclePenalty));

  const resilienceScore = Math.round(
    blastRadiusSubscore * 0.4 +
      criticalProtectionSubscore * 0.25 +
      recoverySubscore * 0.2 +
      structuralSubscore * 0.15
  );

  const resilience: CoreResilienceScoreBreakdown = {
    score: Math.max(0, Math.min(100, resilienceScore)),
    blastRadiusSubscore,
    criticalProtectionSubscore,
    recoverySubscore,
    structuralSubscore,
    formulaDescription: RESILIENCE_SCORE_SPEC.formula,
    limitationsNote: RESILIENCE_SCORE_SPEC.limitations,
  };

  const metrics: CoreSimulationRiskMetrics = {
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
    singlePointsOfFailure,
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
    id: createCoreId('simrun'),
    scenarioId: config.scenarioId ?? createCoreId('scen'),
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
export function compareWhatIfArchitecturesCore(
  originalNodes: CoreGraphNodeInput[],
  originalEdges: CoreGraphEdgeInput[],
  proposedNodes: CoreGraphNodeInput[],
  proposedEdges: CoreGraphEdgeInput[],
  config: CoreSimulationConfig,
  projectName: string,
  modificationsSummary: string[]
): CoreWhatIfComparisonResult {
  const originalResult = runCascadingSimulationCore(
    originalNodes,
    originalEdges,
    config,
    projectName
  );
  const proposedResult = runCascadingSimulationCore(
    proposedNodes,
    proposedEdges,
    {
      ...config,
      scenarioName: `${config.scenarioName} (What-If)`,
    },
    `${projectName} (Proposed)`
  );

  const origM = originalResult.metrics;
  const propM = proposedResult.metrics;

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

function finalizeMonteCarlo(
  systemNodes: CoreGraphNodeInput[],
  projectId: string,
  config: CoreMonteCarloConfig,
  iterations: number,
  affectedCounts: number[],
  sumCost: number,
  sumResilience: number,
  worstAffectedCount: number,
  worstCaseSeed: number,
  worstCaseCostUsd: number,
  nodeFailureCounts: Map<string, number>,
  nodeDegradedCounts: Map<string, number>,
  nodeCostSums: Map<string, number>
): CoreMonteCarloResult {
  const sorted = [...affectedCounts].sort((a, b) => a - b);
  const avgAffected =
    iterations > 0
      ? Number((affectedCounts.reduce((s, v) => s + v, 0) / iterations).toFixed(2))
      : 0;
  const medianAffected =
    sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0;
  const p95Affected =
    sorted.length > 0
      ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
      : 0;

  const avgCostUsd = Math.round(sumCost / iterations);
  const avgResilienceScore = Number((sumResilience / iterations).toFixed(1));

  const maxPossible = Math.max(1, systemNodes.length);
  const bucketCount = Math.min(6, maxPossible);
  const bucketSize = Math.max(1, Math.ceil((maxPossible + 1) / bucketCount));
  const outcomeDistribution: CoreMonteCarloHistogramBucket[] = [];

  for (let b = 0; b < bucketCount; b++) {
    const minA = b * bucketSize;
    const maxA =
      b === bucketCount - 1
        ? maxPossible
        : Math.min(maxPossible, minA + bucketSize - 1);
    const runCount = affectedCounts.filter((c) => c >= minA && c <= maxA).length;
    outcomeDistribution.push({
      rangeLabel: minA === maxA ? `${minA}` : `${minA}–${maxA}`,
      minAffected: minA,
      maxAffected: maxA,
      runCount,
      percentage: Number(((runCount / iterations) * 100).toFixed(1)),
    });
  }

  const nodeFrequencies: CoreMonteCarloNodeFrequency[] = systemNodes
    .map((n) => {
      const fCount = nodeFailureCounts.get(n.id) ?? 0;
      const dCount = nodeDegradedCounts.get(n.id) ?? 0;
      const affCount = fCount + dCount;
      return {
        nodeId: n.id,
        label: n.data.label,
        category: normalizeNodeCategory(n.data.category),
        criticalityScore: (n.data.criticalityScore ??
          criticalityLevelToScore(n.data.criticality)) as CoreCriticalityScore,
        failureCount: fCount,
        degradedCount: dCount,
        affectedFrequencyPct: Number(((affCount / iterations) * 100).toFixed(1)),
        failureFrequencyPct: Number(((fCount / iterations) * 100).toFixed(1)),
        avgCostUsd: Math.round((nodeCostSums.get(n.id) ?? 0) / iterations),
      };
    })
    .sort((a, b) => b.affectedFrequencyPct - a.affectedFrequencyPct);

  const avgAffectedRatio =
    systemNodes.length > 0 ? avgAffected / systemNodes.length : 0;
  let estimatedRiskTier: CoreMonteCarloResult['estimatedRiskTier'] = 'Low';
  if (avgAffectedRatio >= 0.7 || avgResilienceScore < 35) estimatedRiskTier = 'Severe';
  else if (avgAffectedRatio >= 0.5 || avgResilienceScore < 50) estimatedRiskTier = 'High';
  else if (avgAffectedRatio >= 0.3 || avgResilienceScore < 68)
    estimatedRiskTier = 'Elevated';
  else if (avgAffectedRatio >= 0.15 || avgResilienceScore < 82)
    estimatedRiskTier = 'Moderate';

  return {
    id: createCoreId('mc'),
    projectId,
    executedAt: new Date().toISOString(),
    config: { ...config, iterations },
    iterationsCompleted: iterations,
    averageAffectedCount: avgAffected,
    medianAffectedCount: medianAffected,
    p95AffectedCount: p95Affected,
    worstAffectedCount: Math.max(0, worstAffectedCount),
    worstCaseSeed,
    worstCaseCostUsd,
    averageCostUsd: avgCostUsd,
    averageResilienceScore: avgResilienceScore,
    estimatedRiskTier,
    nodeFrequencies,
    outcomeDistribution,
  };
}

/**
 * Pure synchronous Monte Carlo runner (for frontend Web Workers & deterministic tests).
 */
export function runMonteCarloCore(
  rawNodes: CoreGraphNodeInput[],
  rawEdges: CoreGraphEdgeInput[],
  projectId: string,
  projectName: string,
  config: CoreMonteCarloConfig,
  onProgress?: (completed: number, total: number) => void
): CoreMonteCarloResult {
  const iterations = Math.max(
    MIN_MONTE_CARLO_ITERATIONS,
    Math.min(MAX_MONTE_CARLO_ITERATIONS, Math.round(config.iterations))
  );
  const systemNodes = getSystemNodes(rawNodes);
  const nodeFailureCounts = new Map<string, number>();
  const nodeDegradedCounts = new Map<string, number>();
  const nodeCostSums = new Map<string, number>();

  for (const n of systemNodes) {
    nodeFailureCounts.set(n.id, 0);
    nodeDegradedCounts.set(n.id, 0);
    nodeCostSums.set(n.id, 0);
  }

  const affectedCounts: number[] = [];
  let sumCost = 0;
  let sumResilience = 0;
  let worstAffectedCount = -1;
  let worstCaseSeed = config.baseSeed;
  let worstCaseCostUsd = 0;

  for (let i = 0; i < iterations; i++) {
    const seed = config.baseSeed + i * MONTE_CARLO_PRIME_STRIDE;
    const run = runCascadingSimulationCore(
      rawNodes,
      rawEdges,
      {
        projectId,
        scenarioName: `Monte Carlo #${i + 1}`,
        triggerNodeIds: config.triggerNodeIds,
        failureMode: config.failureMode,
        severity: config.severity,
        mode: 'probabilistic',
        seed,
        includeRecovery: config.includeRecovery,
        redundancyProtection: config.redundancyProtection,
      },
      projectName
    );

    const affected = run.affectedNodeIds.length;
    const cost = run.metrics.estimatedOperationalCostUsd;
    const resilience = run.metrics.resilience.score;

    affectedCounts.push(affected);
    sumCost += cost;
    sumResilience += resilience;

    if (
      affected > worstAffectedCount ||
      (affected === worstAffectedCount && cost > worstCaseCostUsd)
    ) {
      worstAffectedCount = affected;
      worstCaseSeed = seed;
      worstCaseCostUsd = cost;
    }

    for (const outcome of run.nodeOutcomes) {
      if (outcome.peakStatus === 'failed') {
        nodeFailureCounts.set(
          outcome.nodeId,
          (nodeFailureCounts.get(outcome.nodeId) ?? 0) + 1
        );
      } else if (outcome.peakStatus === 'degraded') {
        nodeDegradedCounts.set(
          outcome.nodeId,
          (nodeDegradedCounts.get(outcome.nodeId) ?? 0) + 1
        );
      }
      nodeCostSums.set(
        outcome.nodeId,
        (nodeCostSums.get(outcome.nodeId) ?? 0) + outcome.estimatedCostUsd
      );
    }

    if (onProgress && ((i + 1) % 10 === 0 || i + 1 === iterations)) {
      onProgress(i + 1, iterations);
    }
  }

  return finalizeMonteCarlo(
    systemNodes,
    projectId,
    config,
    iterations,
    affectedCounts,
    sumCost,
    sumResilience,
    worstAffectedCount,
    worstCaseSeed,
    worstCaseCostUsd,
    nodeFailureCounts,
    nodeDegradedCounts,
    nodeCostSums
  );
}

/**
 * Async chunked Monte Carlo runner (for backend BullMQ workers with cancellation/progress hooks).
 * Produces identical numerical results to `runMonteCarloCore`.
 */
export async function runMonteCarloAsyncCore(
  rawNodes: CoreGraphNodeInput[],
  rawEdges: CoreGraphEdgeInput[],
  projectId: string,
  projectName: string,
  config: CoreMonteCarloConfig,
  onProgress?: (progressPercent: number) => Promise<void> | void
): Promise<CoreMonteCarloResult> {
  const iterations = Math.max(
    MIN_MONTE_CARLO_ITERATIONS,
    Math.min(MAX_MONTE_CARLO_ITERATIONS, Math.round(config.iterations))
  );
  const systemNodes = getSystemNodes(rawNodes);
  const nodeFailureCounts = new Map<string, number>();
  const nodeDegradedCounts = new Map<string, number>();
  const nodeCostSums = new Map<string, number>();

  for (const n of systemNodes) {
    nodeFailureCounts.set(n.id, 0);
    nodeDegradedCounts.set(n.id, 0);
    nodeCostSums.set(n.id, 0);
  }

  const affectedCounts: number[] = [];
  let sumCost = 0;
  let sumResilience = 0;
  let worstAffectedCount = -1;
  let worstCaseSeed = config.baseSeed;
  let worstCaseCostUsd = 0;

  for (let i = 0; i < iterations; i++) {
    const seed = config.baseSeed + i * MONTE_CARLO_PRIME_STRIDE;
    const run = runCascadingSimulationCore(
      rawNodes,
      rawEdges,
      {
        projectId,
        scenarioName: `Monte Carlo #${i + 1}`,
        triggerNodeIds: config.triggerNodeIds,
        failureMode: config.failureMode,
        severity: config.severity,
        mode: 'probabilistic',
        seed,
        includeRecovery: config.includeRecovery,
        redundancyProtection: config.redundancyProtection,
      },
      projectName
    );

    const affected = run.affectedNodeIds.length;
    const cost = run.metrics.estimatedOperationalCostUsd;
    const resilience = run.metrics.resilience.score;

    affectedCounts.push(affected);
    sumCost += cost;
    sumResilience += resilience;

    if (
      affected > worstAffectedCount ||
      (affected === worstAffectedCount && cost > worstCaseCostUsd)
    ) {
      worstAffectedCount = affected;
      worstCaseSeed = seed;
      worstCaseCostUsd = cost;
    }

    for (const outcome of run.nodeOutcomes) {
      if (outcome.peakStatus === 'failed') {
        nodeFailureCounts.set(
          outcome.nodeId,
          (nodeFailureCounts.get(outcome.nodeId) ?? 0) + 1
        );
      } else if (outcome.peakStatus === 'degraded') {
        nodeDegradedCounts.set(
          outcome.nodeId,
          (nodeDegradedCounts.get(outcome.nodeId) ?? 0) + 1
        );
      }
      nodeCostSums.set(
        outcome.nodeId,
        (nodeCostSums.get(outcome.nodeId) ?? 0) + outcome.estimatedCostUsd
      );
    }

    if (onProgress && ((i + 1) % 10 === 0 || i + 1 === iterations)) {
      const pct = Math.min(99, Math.round(((i + 1) / iterations) * 100));
      await onProgress(pct);
    }
  }

  return finalizeMonteCarlo(
    systemNodes,
    projectId,
    config,
    iterations,
    affectedCounts,
    sumCost,
    sumResilience,
    worstAffectedCount,
    worstCaseSeed,
    worstCaseCostUsd,
    nodeFailureCounts,
    nodeDegradedCounts,
    nodeCostSums
  );
}
