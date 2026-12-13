import type {
  GraphEdge,
  GraphNode,
  MonteCarloConfig,
  MonteCarloHistogramBucket,
  MonteCarloNodeFrequency,
  MonteCarloResult,
} from '../types';
import { criticalityLevelToScore, normalizeNodeCategory } from '../utils/cn';
import { createId } from '../utils/id';
import { runCascadingSimulation } from './simulationEngine';

export const MIN_MONTE_CARLO_ITERATIONS = 10;
export const MAX_MONTE_CARLO_ITERATIONS = 500;

/**
 * Pure synchronous Monte Carlo runner (executed directly inside a Web Worker or tests).
 */
export function runMonteCarloSimulation(
  rawNodes: GraphNode[],
  rawEdges: GraphEdge[],
  projectId: string,
  projectName: string,
  config: MonteCarloConfig,
  onProgress?: (completed: number, total: number) => void
): MonteCarloResult {
  const iterations = Math.max(
    MIN_MONTE_CARLO_ITERATIONS,
    Math.min(MAX_MONTE_CARLO_ITERATIONS, Math.round(config.iterations))
  );
  const systemNodes = rawNodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup);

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
    const seed = config.baseSeed + i * 7919; // Distinct reproducible prime stride
    const run = runCascadingSimulation(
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
    const cost = run.metrics?.estimatedOperationalCostUsd ?? 0;
    const resilience = run.metrics?.resilience.score ?? 100;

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

    for (const outcome of run.nodeOutcomes ?? []) {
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

  const sorted = [...affectedCounts].sort((a, b) => a - b);
  const avgAffected =
    iterations > 0
      ? Number((affectedCounts.reduce((s, v) => s + v, 0) / iterations).toFixed(2))
      : 0;
  const medianAffected =
    sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 0;
  const p95Affected =
    sorted.length > 0 ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;

  const avgCostUsd = Math.round(sumCost / iterations);
  const avgResilienceScore = Number((sumResilience / iterations).toFixed(1));

  // Build outcome histogram buckets
  const maxPossible = Math.max(1, systemNodes.length);
  const bucketCount = Math.min(6, maxPossible);
  const bucketSize = Math.max(1, Math.ceil((maxPossible + 1) / bucketCount));
  const outcomeDistribution: MonteCarloHistogramBucket[] = [];

  for (let b = 0; b < bucketCount; b++) {
    const minA = b * bucketSize;
    const maxA = b === bucketCount - 1 ? maxPossible : Math.min(maxPossible, minA + bucketSize - 1);
    const runCount = affectedCounts.filter((c) => c >= minA && c <= maxA).length;
    outcomeDistribution.push({
      rangeLabel: minA === maxA ? `${minA}` : `${minA}–${maxA}`,
      minAffected: minA,
      maxAffected: maxA,
      runCount,
      percentage: Number(((runCount / iterations) * 100).toFixed(1)),
    });
  }

  const nodeFrequencies: MonteCarloNodeFrequency[] = systemNodes
    .map((n) => {
      const fCount = nodeFailureCounts.get(n.id) ?? 0;
      const dCount = nodeDegradedCounts.get(n.id) ?? 0;
      const affCount = fCount + dCount;
      return {
        nodeId: n.id,
        label: n.data.label,
        category: normalizeNodeCategory(n.data.category),
        criticalityScore:
          n.data.criticalityScore ?? criticalityLevelToScore(n.data.criticality),
        failureCount: fCount,
        degradedCount: dCount,
        affectedFrequencyPct: Number(((affCount / iterations) * 100).toFixed(1)),
        failureFrequencyPct: Number(((fCount / iterations) * 100).toFixed(1)),
        avgCostUsd: Math.round((nodeCostSums.get(n.id) ?? 0) / iterations),
      };
    })
    .sort((a, b) => b.affectedFrequencyPct - a.affectedFrequencyPct);

  const avgAffectedRatio = systemNodes.length > 0 ? avgAffected / systemNodes.length : 0;
  let estimatedRiskTier: MonteCarloResult['estimatedRiskTier'] = 'Low';
  if (avgAffectedRatio >= 0.7 || avgResilienceScore < 35) estimatedRiskTier = 'Severe';
  else if (avgAffectedRatio >= 0.5 || avgResilienceScore < 50) estimatedRiskTier = 'High';
  else if (avgAffectedRatio >= 0.3 || avgResilienceScore < 68) estimatedRiskTier = 'Elevated';
  else if (avgAffectedRatio >= 0.15 || avgResilienceScore < 82) estimatedRiskTier = 'Moderate';

  return {
    id: createId('mc'),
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
 * Runs Monte Carlo asynchronously inside a dedicated Web Worker (with chunked async fallback)
 * so the UI stays 60fps responsive during 500-iteration runs.
 */
export function runMonteCarloAsync(
  nodes: GraphNode[],
  edges: GraphEdge[],
  projectId: string,
  projectName: string,
  config: MonteCarloConfig,
  onProgress?: (completed: number, total: number) => void
): Promise<MonteCarloResult> {
  return new Promise((resolve, reject) => {
    if (typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(
          new URL('./monteCarlo.worker.ts', import.meta.url),
          { type: 'module' }
        );
        worker.onmessage = (event: MessageEvent) => {
          const payload = event.data;
          if (payload?.type === 'progress') {
            onProgress?.(payload.completed, payload.total);
          } else if (payload?.type === 'done') {
            worker.terminate();
            resolve(payload.result as MonteCarloResult);
          } else if (payload?.type === 'error') {
            worker.terminate();
            reject(new Error(payload.message || 'Monte Carlo worker failed.'));
          }
        };
        worker.onerror = () => {
          worker.terminate();
          // Fallback to async main-thread execution
          window.setTimeout(() => {
            try {
              resolve(
                runMonteCarloSimulation(
                  nodes,
                  edges,
                  projectId,
                  projectName,
                  config,
                  onProgress
                )
              );
            } catch (e) {
              reject(e);
            }
          }, 0);
        };
        worker.postMessage({ nodes, edges, projectId, projectName, config });
        return;
      } catch {
        // Fallback below if Worker construction is unavailable
      }
    }

    // Async fallback
    setTimeout(() => {
      try {
        resolve(
          runMonteCarloSimulation(
            nodes,
            edges,
            projectId,
            projectName,
            config,
            onProgress
          )
        );
      } catch (err) {
        reject(err);
      }
    }, 0);
  });
}
