import type { GraphEdge, GraphNode, MonteCarloConfig } from '../types';
import { runMonteCarloSimulation } from './monteCarlo';

interface MonteCarloWorkerMessage {
  nodes: GraphNode[];
  edges: GraphEdge[];
  projectId: string;
  projectName: string;
  config: MonteCarloConfig;
}

self.onmessage = (event: MessageEvent<MonteCarloWorkerMessage>) => {
  try {
    const { nodes, edges, projectId, projectName, config } = event.data;
    const result = runMonteCarloSimulation(
      nodes,
      edges,
      projectId,
      projectName,
      config,
      (completed, total) => {
        self.postMessage({ type: 'progress', completed, total });
      }
    );
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Monte Carlo execution error',
    });
  }
};
