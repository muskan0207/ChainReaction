import type {
  GraphEdge,
  GraphNode,
  Project,
  ProjectGraphMetrics,
} from '../types';
import { criticalityLevelToScore } from '../utils/cn';
import {
  analyzeNodeDegrees,
  detectDirectedCycles,
  findDisconnectedComponents,
  findDownstreamDependents,
} from './graphIntelligence';

export interface DownstreamImpactMap {
  directIds: string[];
  cascadingIds: string[];
  depthMap: Record<string, number>;
  affectedEdgeIds: string[];
}

export function getDownstreamImpact(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startNodeId: string
): DownstreamImpactMap {
  const res = findDownstreamDependents(nodes, edges, startNodeId);
  return {
    directIds: res.directIds,
    cascadingIds: res.cascadingIds,
    depthMap: res.depthMap,
    affectedEdgeIds: res.edgeIds,
  };
}

export function countDirectedCycles(nodes: GraphNode[], edges: GraphEdge[]): number {
  const { cycles, cyclicNodeIds } = detectDirectedCycles(nodes, edges);
  if (cycles.length > 0) return cycles.length;
  return cyclicNodeIds.length > 0 ? 1 : 0;
}

/**
 * Calculates deterministic, real structural metrics for a project graph.
 */
export function analyzeProjectGraph(project: Project): ProjectGraphMetrics {
  const compNodes = project.nodes.filter(
    (n) => n.type !== 'groupNode' && !n.data.isGroup
  );
  const compIds = new Set(compNodes.map((n) => n.id));
  const validEdges = project.edges.filter(
    (e) => compIds.has(e.source) && compIds.has(e.target)
  );

  const nodeCount = compNodes.length;
  const edgeCount = validEdges.length;

  const degrees = analyzeNodeDegrees(compNodes, validEdges);
  const { isolatedNodeIds } = findDisconnectedComponents(compNodes, validEdges);

  let maxFanIn = 0;
  let maxFanOut = 0;
  let topNodeId: string | null = null;
  let topTotalDegree = -1;

  let healthyCount = 0;
  let warningCount = 0;
  let failedCount = 0;
  let criticalCount = 0;

  for (const node of compNodes) {
    const stat = degrees[node.id] ?? { inDegree: 0, outDegree: 0, totalDegree: 0 };
    if (stat.inDegree > maxFanIn) maxFanIn = stat.inDegree;
    if (stat.outDegree > maxFanOut) maxFanOut = stat.outDegree;
    if (stat.totalDegree > topTotalDegree && stat.totalDegree > 0) {
      topTotalDegree = stat.totalDegree;
      topNodeId = node.id;
    }

    if (node.data.health === 'healthy') healthyCount += 1;
    else if (node.data.health === 'warning') warningCount += 1;
    else if (node.data.health === 'failed') failedCount += 1;

    const score =
      node.data.criticalityScore ?? criticalityLevelToScore(node.data.criticality);
    if (score >= 5 || node.data.criticality === 'critical') criticalCount += 1;
  }

  const maxPossibleEdges = nodeCount > 1 ? nodeCount * (nodeCount - 1) : 0;
  const density =
    maxPossibleEdges > 0 ? Number((edgeCount / maxPossibleEdges).toFixed(3)) : 0;
  const avgDegree =
    nodeCount > 0 ? Number(((edgeCount * 2) / nodeCount).toFixed(2)) : 0;
  const topNode = topNodeId
    ? compNodes.find((n) => n.id === topNodeId) ?? null
    : null;

  return {
    projectId: project.id,
    projectName: project.name,
    domain: project.domain,
    nodeCount,
    edgeCount,
    density,
    avgDegree,
    maxFanIn,
    maxFanOut,
    topDependencyNodeLabel: topNode?.data.label ?? null,
    isolatedNodeCount: isolatedNodeIds.length,
    cycleCount: countDirectedCycles(compNodes, validEdges),
    healthyCount,
    warningCount,
    failedCount,
    criticalCount,
  };
}
