import type {
  GraphEdge,
  GraphNode,
  MonteCarloConfig,
  MonteCarloResult,
} from '../types';
import {
  MAX_MONTE_CARLO_ITERATIONS,
  MIN_MONTE_CARLO_ITERATIONS,
  runMonteCarloCore,
} from './simulationCore';

export { MAX_MONTE_CARLO_ITERATIONS, MIN_MONTE_CARLO_ITERATIONS };

/**
 * Pure synchronous Monte Carlo runner delegating directly to the shared
 * authoritative simulation core (executed inside a Web Worker or tests).
 */
export function runMonteCarloSimulation(
  rawNodes: GraphNode[],
  rawEdges: GraphEdge[],
  projectId: string,
  projectName: string,
  config: MonteCarloConfig,
  onProgress?: (completed: number, total: number) => void
): MonteCarloResult {
  return runMonteCarloCore(rawNodes, rawEdges, projectId, projectName, config, onProgress);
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
