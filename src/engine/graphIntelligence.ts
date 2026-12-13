import type {
  GraphEdge,
  GraphHealthWarning,
  GraphIntelligenceReport,
  GraphNode,
  NodeDegreeStats,
  SinglePointOfFailure,
} from '../types';
import { criticalityLevelToScore } from '../utils/cn';

/**
 * Pure TypeScript Graph Intelligence Engine.
 * Zero React or DOM dependencies.
 *
 * Edge Semantics:
 * A -> B means B depends on A, and failures may propagate from A to B.
 */

export interface TraversalResult {
  visitedOrder: string[];
  depthMap: Record<string, number>;
  traversedEdgeIds: string[];
}

function getComponentNodes(nodes: GraphNode[]): GraphNode[] {
  return nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup);
}

function getValidEdges(nodes: GraphNode[], edges: GraphEdge[]): GraphEdge[] {
  const idSet = new Set(getComponentNodes(nodes).map((n) => n.id));
  return edges.filter((e) => idSet.has(e.source) && idSet.has(e.target));
}

function buildAdjacency(
  nodes: GraphNode[],
  edges: GraphEdge[]
): {
  outgoing: Map<string, GraphEdge[]>;
  incoming: Map<string, GraphEdge[]>;
} {
  const outgoing = new Map<string, GraphEdge[]>();
  const incoming = new Map<string, GraphEdge[]>();

  for (const node of getComponentNodes(nodes)) {
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }

  for (const edge of getValidEdges(nodes, edges)) {
    outgoing.get(edge.source)!.push(edge);
    incoming.get(edge.target)!.push(edge);
  }

  return { outgoing, incoming };
}

/**
 * Breadth-First Search from startId.
 * direction = 'downstream' follows A -> B (who depends on startId / receives failures).
 * direction = 'upstream' follows B <- A (what startId depends on).
 */
export function bfsTraversal(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: string,
  direction: 'downstream' | 'upstream' = 'downstream'
): TraversalResult {
  const { outgoing, incoming } = buildAdjacency(nodes, edges);
  if (!outgoing.has(startId)) {
    return { visitedOrder: [], depthMap: {}, traversedEdgeIds: [] };
  }

  const visitedOrder: string[] = [];
  const depthMap: Record<string, number> = { [startId]: 0 };
  const traversedEdgeIds = new Set<string>();
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    visitedOrder.push(current);
    const currentDepth = depthMap[current];
    const nextEdges =
      direction === 'downstream'
        ? outgoing.get(current) ?? []
        : incoming.get(current) ?? [];

    for (const edge of nextEdges) {
      const nextId = direction === 'downstream' ? edge.target : edge.source;
      traversedEdgeIds.add(edge.id);
      if (depthMap[nextId] === undefined) {
        depthMap[nextId] = currentDepth + 1;
        queue.push(nextId);
      }
    }
  }

  return {
    visitedOrder,
    depthMap,
    traversedEdgeIds: Array.from(traversedEdgeIds),
  };
}

/**
 * Depth-First Search from startId.
 */
export function dfsTraversal(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startId: string,
  direction: 'downstream' | 'upstream' = 'downstream'
): TraversalResult {
  const { outgoing, incoming } = buildAdjacency(nodes, edges);
  if (!outgoing.has(startId)) {
    return { visitedOrder: [], depthMap: {}, traversedEdgeIds: [] };
  }

  const visited = new Set<string>();
  const visitedOrder: string[] = [];
  const depthMap: Record<string, number> = {};
  const traversedEdgeIds = new Set<string>();

  const dfs = (current: string, depth: number) => {
    visited.add(current);
    visitedOrder.push(current);
    depthMap[current] = depth;

    const nextEdges =
      direction === 'downstream'
        ? outgoing.get(current) ?? []
        : incoming.get(current) ?? [];

    for (const edge of nextEdges) {
      const nextId = direction === 'downstream' ? edge.target : edge.source;
      traversedEdgeIds.add(edge.id);
      if (!visited.has(nextId)) {
        dfs(nextId, depth + 1);
      }
    }
  };

  dfs(startId, 0);

  return {
    visitedOrder,
    depthMap,
    traversedEdgeIds: Array.from(traversedEdgeIds),
  };
}

/**
 * Upstream dependency discovery: all nodes that `nodeId` directly or transitively depends on.
 */
export function findUpstreamDependencies(
  nodes: GraphNode[],
  edges: GraphEdge[],
  nodeId: string
): {
  directIds: string[];
  transitiveIds: string[];
  allIds: string[];
  edgeIds: string[];
  depthMap: Record<string, number>;
} {
  const res = bfsTraversal(nodes, edges, nodeId, 'upstream');
  const directIds: string[] = [];
  const transitiveIds: string[] = [];

  for (const [id, depth] of Object.entries(res.depthMap)) {
    if (depth === 1) directIds.push(id);
    else if (depth >= 2) transitiveIds.push(id);
  }

  return {
    directIds,
    transitiveIds,
    allIds: [...directIds, ...transitiveIds],
    edgeIds: res.traversedEdgeIds,
    depthMap: res.depthMap,
  };
}

/**
 * Downstream dependent discovery: all nodes that depend on `nodeId` (impact reach).
 */
export function findDownstreamDependents(
  nodes: GraphNode[],
  edges: GraphEdge[],
  nodeId: string
): {
  directIds: string[];
  cascadingIds: string[];
  allIds: string[];
  edgeIds: string[];
  depthMap: Record<string, number>;
} {
  const res = bfsTraversal(nodes, edges, nodeId, 'downstream');
  const directIds: string[] = [];
  const cascadingIds: string[] = [];

  for (const [id, depth] of Object.entries(res.depthMap)) {
    if (depth === 1) directIds.push(id);
    else if (depth >= 2) cascadingIds.push(id);
  }

  return {
    directIds,
    cascadingIds,
    allIds: [...directIds, ...cascadingIds],
    edgeIds: res.traversedEdgeIds,
    depthMap: res.depthMap,
  };
}

/**
 * Tarjan's Strongly Connected Components algorithm (O(V + E)).
 */
export function findStronglyConnectedComponents(
  nodes: GraphNode[],
  edges: GraphEdge[]
): {
  sccs: string[][];
  nonTrivialSccs: string[][];
} {
  const compNodes = getComponentNodes(nodes);
  const { outgoing } = buildAdjacency(compNodes, edges);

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

  for (const node of compNodes) {
    if (!indices.has(node.id)) {
      strongConnect(node.id);
    }
  }

  const selfLoopNodes = new Set(
    getValidEdges(compNodes, edges)
      .filter((e) => e.source === e.target)
      .map((e) => e.source)
  );

  const nonTrivialSccs = sccs.filter(
    (scc) => scc.length > 1 || (scc.length === 1 && selfLoopNodes.has(scc[0]))
  );

  return { sccs, nonTrivialSccs };
}

/**
 * Directed cycle detection returning elementary cycle paths, cyclic nodes, and cyclic edges.
 */
export function detectDirectedCycles(
  nodes: GraphNode[],
  edges: GraphEdge[]
): {
  cycles: string[][];
  cyclicNodeIds: string[];
  cyclicEdgeIds: string[];
} {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);
  const { outgoing } = buildAdjacency(compNodes, validEdges);
  const { nonTrivialSccs } = findStronglyConnectedComponents(compNodes, validEdges);

  if (nonTrivialSccs.length === 0) {
    return { cycles: [], cyclicNodeIds: [], cyclicEdgeIds: [] };
  }

  const cyclicNodeSet = new Set<string>();
  const sccIdByNode = new Map<string, number>();

  nonTrivialSccs.forEach((scc, idx) => {
    for (const id of scc) {
      cyclicNodeSet.add(id);
      sccIdByNode.set(id, idx);
    }
  });

  const cyclicEdgeIds = validEdges
    .filter(
      (e) =>
        sccIdByNode.has(e.source) &&
        sccIdByNode.get(e.source) === sccIdByNode.get(e.target)
    )
    .map((e) => e.id);

  // Extract representative simple cycle paths (capped to avoid exponential blowup)
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();
  const MAX_CYCLES = 25;

  for (const scc of nonTrivialSccs) {
    const sccSet = new Set(scc);
    const ordered = [...scc].sort();

    for (const start of ordered) {
      if (cycles.length >= MAX_CYCLES) break;
      const path: string[] = [start];
      const visited = new Set<string>([start]);

      const backtrack = (current: string) => {
        if (cycles.length >= MAX_CYCLES) return;
        for (const edge of outgoing.get(current) ?? []) {
          const next = edge.target;
          if (!sccSet.has(next)) continue;

          if (next === start) {
            const cyclePath = [...path, start];
            const canonical = normalizeCycleSignature(path);
            if (!seenSignatures.has(canonical)) {
              seenSignatures.add(canonical);
              cycles.push(cyclePath);
            }
          } else if (!visited.has(next) && next > start) {
            visited.add(next);
            path.push(next);
            backtrack(next);
            path.pop();
            visited.delete(next);
          }
        }
      };

      backtrack(start);
    }
  }

  return {
    cycles,
    cyclicNodeIds: Array.from(cyclicNodeSet),
    cyclicEdgeIds,
  };
}

function normalizeCycleSignature(nodesInCycle: string[]): string {
  if (nodesInCycle.length === 0) return '';
  let minIdx = 0;
  for (let i = 1; i < nodesInCycle.length; i += 1) {
    if (nodesInCycle[i] < nodesInCycle[minIdx]) minIdx = i;
  }
  const rotated = [
    ...nodesInCycle.slice(minIdx),
    ...nodesInCycle.slice(0, minIdx),
  ];
  return rotated.join('->');
}

/**
 * Undirected connected component detection & isolated node discovery.
 */
export function findDisconnectedComponents(
  nodes: GraphNode[],
  edges: GraphEdge[]
): {
  components: string[][];
  isolatedNodeIds: string[];
} {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);

  const undirected = new Map<string, Set<string>>();
  for (const node of compNodes) {
    undirected.set(node.id, new Set());
  }
  for (const edge of validEdges) {
    undirected.get(edge.source)!.add(edge.target);
    undirected.get(edge.target)!.add(edge.source);
  }

  const visited = new Set<string>();
  const components: string[][] = [];
  const isolatedNodeIds: string[] = [];

  for (const node of compNodes) {
    if (visited.has(node.id)) continue;
    const component: string[] = [];
    const queue: string[] = [node.id];
    visited.add(node.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);
      for (const neighbor of undirected.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    components.push(component);
    if (component.length === 1 && undirected.get(node.id)!.size === 0) {
      isolatedNodeIds.push(node.id);
    }
  }

  components.sort((a, b) => b.length - a.length);
  return { components, isolatedNodeIds };
}

/**
 * In-degree and out-degree analysis for every component node.
 */
export function analyzeNodeDegrees(
  nodes: GraphNode[],
  edges: GraphEdge[]
): Record<string, NodeDegreeStats> {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);
  const stats: Record<string, NodeDegreeStats> = {};

  for (const node of compNodes) {
    stats[node.id] = {
      nodeId: node.id,
      inDegree: 0,
      outDegree: 0,
      totalDegree: 0,
    };
  }

  for (const edge of validEdges) {
    stats[edge.source].outDegree += 1;
    stats[edge.source].totalDegree += 1;
    stats[edge.target].inDegree += 1;
    stats[edge.target].totalDegree += 1;
  }

  return stats;
}

/**
 * Single Points of Failure detection based on reachability & graph articulation.
 * A node u is flagged as a SPOF if:
 *  - Removing u disconnects previously connected neighbors (articulation cut vertex) OR
 *  - u has required downstream reach affecting >= 2 components with no alternative upstream path
 *    for at least one critical dependent.
 */
export function findSinglePointsOfFailure(
  nodes: GraphNode[],
  edges: GraphEdge[]
): SinglePointOfFailure[] {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);
  if (compNodes.length < 3 || validEdges.length === 0) return [];

  const nodeMap = new Map(compNodes.map((n) => [n.id, n]));
  const baseComponents = findDisconnectedComponents(compNodes, validEdges).components.length;
  const results: SinglePointOfFailure[] = [];

  for (const candidate of compNodes) {
    const downstream = findDownstreamDependents(compNodes, validEdges, candidate.id);
    if (downstream.allIds.length === 0) continue;

    // Check if removing candidate increases undirected disconnected components
    const remainingNodes = compNodes.filter((n) => n.id !== candidate.id);
    const remainingEdges = validEdges.filter(
      (e) => e.source !== candidate.id && e.target !== candidate.id
    );
    const afterComponents = findDisconnectedComponents(
      remainingNodes,
      remainingEdges
    ).components.length;
    const disconnectsGraph = afterComponents > baseComponents;

    // Check how many direct dependents rely EXCLUSIVELY on this node as a required upstream
    const directDependentIds = new Set(
      validEdges
        .filter((e) => e.source === candidate.id && e.data?.required !== false)
        .map((e) => e.target)
    );

    let exclusiveDependents = 0;
    for (const depId of directDependentIds) {
      const otherUpstreams = validEdges.filter(
        (e) => e.target === depId && e.source !== candidate.id
      );
      if (otherUpstreams.length === 0) {
        exclusiveDependents += 1;
      }
    }

    const criticalDependentsCount = downstream.allIds.filter((id) => {
      const target = nodeMap.get(id);
      if (!target) return false;
      const score =
        target.data.criticalityScore ??
        criticalityLevelToScore(target.data.criticality);
      return score >= 4;
    }).length;

    const isSpof =
      (disconnectsGraph && downstream.allIds.length >= 1) ||
      (exclusiveDependents >= 2 && downstream.allIds.length >= 2) ||
      (exclusiveDependents >= 1 && downstream.allIds.length >= 3);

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
        `${downstream.allIds.length} downstream component${
          downstream.allIds.length === 1 ? '' : 's'
        } reachable`
      );

      results.push({
        nodeId: candidate.id,
        label: candidate.data.label,
        downstreamCount: downstream.allIds.length,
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

/**
 * Kahn's Topological Sort for directed graphs.
 * Returns isAcyclic: true with full dependency-first ordering for DAGs,
 * or isAcyclic: false with the nodes locked inside cycles.
 */
export function topologicalSort(
  nodes: GraphNode[],
  edges: GraphEdge[]
): {
  isAcyclic: boolean;
  order: string[];
  cycleNodeIds: string[];
} {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);
  const { outgoing } = buildAdjacency(compNodes, validEdges);

  const inDegree = new Map<string, number>();
  for (const node of compNodes) {
    inDegree.set(node.id, 0);
  }
  for (const edge of validEdges) {
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const node of compNodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
    }
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const u = queue.shift()!;
    order.push(u);
    for (const edge of outgoing.get(u) ?? []) {
      const nextDeg = (inDegree.get(edge.target) ?? 1) - 1;
      inDegree.set(edge.target, nextDeg);
      if (nextDeg === 0) {
        queue.push(edge.target);
      }
    }
  }

  const isAcyclic = order.length === compNodes.length;
  const processedSet = new Set(order);
  const cycleNodeIds = isAcyclic
    ? []
    : compNodes.filter((n) => !processedSet.has(n.id)).map((n) => n.id);

  return { isAcyclic, order, cycleNodeIds };
}

/**
 * Computes the complete deterministic Graph Intelligence Report + health warnings.
 */
export function computeGraphIntelligence(
  nodes: GraphNode[],
  edges: GraphEdge[]
): GraphIntelligenceReport {
  const compNodes = getComponentNodes(nodes);
  const validEdges = getValidEdges(compNodes, edges);
  const nodeLabelMap = new Map(compNodes.map((n) => [n.id, n.data.label]));

  const { cycles, cyclicNodeIds, cyclicEdgeIds } = detectDirectedCycles(
    compNodes,
    validEdges
  );
  const { sccs, nonTrivialSccs } = findStronglyConnectedComponents(
    compNodes,
    validEdges
  );
  const { components, isolatedNodeIds } = findDisconnectedComponents(
    compNodes,
    validEdges
  );
  const degrees = analyzeNodeDegrees(compNodes, validEdges);
  const singlePointsOfFailure = findSinglePointsOfFailure(compNodes, validEdges);
  const topo = topologicalSort(compNodes, validEdges);

  const warnings: GraphHealthWarning[] = [];

  if (cyclicNodeIds.length > 0) {
    const samplePath = cycles[0]
      ? cycles[0].map((id) => nodeLabelMap.get(id) ?? id).join(' → ')
      : `${cyclicNodeIds.length} components`;
    warnings.push({
      id: 'warn-cycles',
      kind: 'cycle',
      severity: 'critical',
      title: `Circular dependency detected (${cycles.length || nonTrivialSccs.length})`,
      description: `Directed loop involves ${cyclicNodeIds.length} components (${samplePath}). Circular dependencies risk infinite retry or deadlock cascades.`,
      affectedNodeIds: cyclicNodeIds,
      affectedEdgeIds: cyclicEdgeIds,
    });
  }

  if (singlePointsOfFailure.length > 0) {
    const top = singlePointsOfFailure[0];
    warnings.push({
      id: 'warn-spof',
      kind: 'spof',
      severity: 'warning',
      title: `${singlePointsOfFailure.length} Single Point${
        singlePointsOfFailure.length === 1 ? '' : 's'
      } of Failure identified`,
      description: `Top risk: ${top.label} (${top.reason}). Consider adding redundant upstream paths.`,
      affectedNodeIds: singlePointsOfFailure.map((s) => s.nodeId),
      affectedEdgeIds: [],
    });
  }

  const failedNodes = compNodes.filter((n) => n.data.health === 'failed');
  if (failedNodes.length > 0) {
    const impactedSet = new Set<string>(failedNodes.map((n) => n.id));
    const impactedEdgeSet = new Set<string>();
    for (const fn of failedNodes) {
      const ds = findDownstreamDependents(compNodes, validEdges, fn.id);
      ds.allIds.forEach((id) => impactedSet.add(id));
      ds.edgeIds.forEach((eid) => impactedEdgeSet.add(eid));
    }
    warnings.push({
      id: 'warn-failed',
      kind: 'failed-node',
      severity: 'critical',
      title: `${failedNodes.length} component${
        failedNodes.length === 1 ? '' : 's'
      } marked Failed`,
      description: `${impactedSet.size - failedNodes.length} downstream dependent${
        impactedSet.size - failedNodes.length === 1 ? '' : 's'
      } exposed to active failure propagation.`,
      affectedNodeIds: Array.from(impactedSet),
      affectedEdgeIds: Array.from(impactedEdgeSet),
    });
  }

  if (components.length > 1 && compNodes.length > 1) {
    const nonMainNodes = components.slice(1).flat();
    warnings.push({
      id: 'warn-disconnected',
      kind: 'disconnected',
      severity: 'info',
      title: `${components.length} disconnected subgraphs`,
      description: `Graph is split across ${components.length} unconnected clusters (${nonMainNodes.length} node${
        nonMainNodes.length === 1 ? '' : 's'
      } outside the primary cluster).`,
      affectedNodeIds: nonMainNodes,
      affectedEdgeIds: [],
    });
  }

  if (isolatedNodeIds.length > 0 && compNodes.length > 1) {
    warnings.push({
      id: 'warn-isolated',
      kind: 'isolated',
      severity: 'info',
      title: `${isolatedNodeIds.length} isolated component${
        isolatedNodeIds.length === 1 ? '' : 's'
      }`,
      description: `Nodes with zero incoming or outgoing dependencies will not participate in cascade propagation.`,
      affectedNodeIds: isolatedNodeIds,
      affectedEdgeIds: [],
    });
  }

  return {
    nodeCount: compNodes.length,
    edgeCount: validEdges.length,
    cycles,
    cyclicNodeIds,
    cyclicEdgeIds,
    stronglyConnectedComponents: sccs,
    nonTrivialSccs,
    connectedComponents: components,
    disconnectedSubgraphCount: components.length,
    isolatedNodeIds,
    degrees,
    singlePointsOfFailure,
    topologicalSort: topo,
    warnings,
  };
}
