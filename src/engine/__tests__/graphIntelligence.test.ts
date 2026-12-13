import { describe, expect, it } from 'vitest';
import type { GraphEdge, GraphNode } from '../../types';
import {
  analyzeNodeDegrees,
  bfsTraversal,
  computeGraphIntelligence,
  detectDirectedCycles,
  dfsTraversal,
  findDisconnectedComponents,
  findDownstreamDependents,
  findSinglePointsOfFailure,
  findStronglyConnectedComponents,
  findUpstreamDependencies,
  topologicalSort,
} from '../graphIntelligence';

function makeNode(
  id: string,
  label = id,
  opts?: Partial<GraphNode['data']>
): GraphNode {
  return {
    id,
    type: 'systemNode',
    position: { x: 0, y: 0 },
    data: {
      label,
      category: 'api-service',
      health: 'healthy',
      criticality: 'high',
      criticalityScore: 4,
      description: '',
      ...opts,
    },
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  required = true
): GraphEdge {
  return {
    id,
    source,
    target,
    type: 'dependencyEdge',
    data: {
      dependencyType: 'sync',
      strength: 'high',
      strengthScore: 4,
      propagationProbability: 90,
      propagationDelayMinutes: 0,
      required,
    },
  };
}

describe('graphIntelligence engine', () => {
  const dagNodes = [
    makeNode('A', 'DNS'),
    makeNode('B', 'Gateway'),
    makeNode('C', 'Checkout'),
    makeNode('D', 'Orders DB', { criticalityScore: 5, criticality: 'critical' }),
    makeNode('E', 'Notifications'),
  ];
  // A -> B -> C -> D and B -> E
  const dagEdges = [
    makeEdge('e1', 'A', 'B'),
    makeEdge('e2', 'B', 'C'),
    makeEdge('e3', 'C', 'D'),
    makeEdge('e4', 'B', 'E'),
  ];

  it('performs deterministic BFS and DFS traversals', () => {
    const bfs = bfsTraversal(dagNodes, dagEdges, 'A', 'downstream');
    expect(bfs.visitedOrder).toEqual(['A', 'B', 'C', 'E', 'D']);
    expect(bfs.depthMap).toEqual({ A: 0, B: 1, C: 2, E: 2, D: 3 });

    const dfs = dfsTraversal(dagNodes, dagEdges, 'A', 'downstream');
    expect(dfs.visitedOrder[0]).toBe('A');
    expect(new Set(dfs.visitedOrder)).toEqual(new Set(['A', 'B', 'C', 'D', 'E']));
  });

  it('discovers upstream dependencies and downstream dependents consistently (A -> B means B depends on A)', () => {
    const upstreamOfD = findUpstreamDependencies(dagNodes, dagEdges, 'D');
    expect(upstreamOfD.directIds).toEqual(['C']);
    expect(new Set(upstreamOfD.transitiveIds)).toEqual(new Set(['B', 'A']));

    const downstreamOfB = findDownstreamDependents(dagNodes, dagEdges, 'B');
    expect(new Set(downstreamOfB.directIds)).toEqual(new Set(['C', 'E']));
    expect(downstreamOfB.cascadingIds).toEqual(['D']);
  });

  it('computes accurate in-degree and out-degree metrics', () => {
    const degrees = analyzeNodeDegrees(dagNodes, dagEdges);
    expect(degrees.A).toEqual({ nodeId: 'A', inDegree: 0, outDegree: 1, totalDegree: 1 });
    expect(degrees.B).toEqual({ nodeId: 'B', inDegree: 1, outDegree: 2, totalDegree: 3 });
    expect(degrees.D).toEqual({ nodeId: 'D', inDegree: 1, outDegree: 0, totalDegree: 1 });
  });

  it('computes valid topological sort on DAGs', () => {
    const topo = topologicalSort(dagNodes, dagEdges);
    expect(topo.isAcyclic).toBe(true);
    expect(topo.cycleNodeIds).toEqual([]);
    expect(topo.order).toHaveLength(5);
    expect(topo.order.indexOf('A')).toBeLessThan(topo.order.indexOf('B'));
    expect(topo.order.indexOf('B')).toBeLessThan(topo.order.indexOf('C'));
    expect(topo.order.indexOf('C')).toBeLessThan(topo.order.indexOf('D'));
  });

  it('detects directed cycles and strongly connected components', () => {
    const cyclicNodes = [
      makeNode('N1'),
      makeNode('N2'),
      makeNode('N3'),
      makeNode('N4'),
    ];
    // N1 -> N2 -> N3 -> N1 (cycle) and N3 -> N4 (tail)
    const cyclicEdges = [
      makeEdge('c1', 'N1', 'N2'),
      makeEdge('c2', 'N2', 'N3'),
      makeEdge('c3', 'N3', 'N1'),
      makeEdge('c4', 'N3', 'N4'),
    ];

    const scc = findStronglyConnectedComponents(cyclicNodes, cyclicEdges);
    expect(scc.nonTrivialSccs).toHaveLength(1);
    expect(new Set(scc.nonTrivialSccs[0])).toEqual(new Set(['N1', 'N2', 'N3']));

    const cycleReport = detectDirectedCycles(cyclicNodes, cyclicEdges);
    expect(cycleReport.cycles.length).toBeGreaterThanOrEqual(1);
    expect(new Set(cycleReport.cyclicNodeIds)).toEqual(new Set(['N1', 'N2', 'N3']));
    expect(new Set(cycleReport.cyclicEdgeIds)).toEqual(new Set(['c1', 'c2', 'c3']));

    const topo = topologicalSort(cyclicNodes, cyclicEdges);
    expect(topo.isAcyclic).toBe(false);
    expect(topo.cycleNodeIds).toEqual(expect.arrayContaining(['N1', 'N2', 'N3']));
  });

  it('identifies disconnected subgraphs and isolated nodes', () => {
    const nodes = [
      makeNode('G1A'),
      makeNode('G1B'),
      makeNode('G2A'),
      makeNode('G2B'),
      makeNode('ORPHAN'),
    ];
    const edges = [makeEdge('e1', 'G1A', 'G1B'), makeEdge('e2', 'G2A', 'G2B')];

    const res = findDisconnectedComponents(nodes, edges);
    expect(res.components).toHaveLength(3);
    expect(res.isolatedNodeIds).toEqual(['ORPHAN']);
  });

  it('identifies single points of failure based on graph reachability and articulation', () => {
    const spofs = findSinglePointsOfFailure(dagNodes, dagEdges);
    const spofIds = spofs.map((s) => s.nodeId);
    // B disconnects A from C/D/E and is sole upstream for C and E
    expect(spofIds).toContain('B');
    const bSpof = spofs.find((s) => s.nodeId === 'B')!;
    expect(bSpof.downstreamCount).toBe(3);
    expect(bSpof.disconnectsGraph).toBe(true);
  });

  it('aggregates actionable warnings in computeGraphIntelligence', () => {
    const nodes = [
      makeNode('X1', 'Auth', { health: 'failed' }),
      makeNode('X2', 'API'),
      makeNode('X3', 'Orphan'),
    ];
    const edges = [makeEdge('e1', 'X1', 'X2'), makeEdge('e2', 'X2', 'X1')];

    const report = computeGraphIntelligence(nodes, edges);
    const kinds = report.warnings.map((w) => w.kind);
    expect(kinds).toContain('cycle');
    expect(kinds).toContain('failed-node');
    expect(kinds).toContain('disconnected');
    expect(kinds).toContain('isolated');
  });
});
