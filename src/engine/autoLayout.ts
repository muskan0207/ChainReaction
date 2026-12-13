import dagre from '@dagrejs/dagre';
import type { GraphEdge, GraphNode } from '../types';

export type LayoutDirection = 'LR' | 'TB';

const DEFAULT_NODE_WIDTH = 244;
const DEFAULT_NODE_HEIGHT = 104;

/**
 * Computes clean non-overlapping positions using Dagre for top-level nodes.
 * Preserves relative positions inside explicit Group container nodes.
 */
export function computeAutoLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  direction: LayoutDirection = 'LR'
): GraphNode[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === 'LR' ? 48 : 56,
    ranksep: direction === 'LR' ? 92 : 80,
    marginx: 32,
    marginy: 32,
  });

  // Top-level nodes (unparented component nodes and group containers)
  const topLevelNodes = nodes.filter((n) => !n.parentId);
  const topLevelIds = new Set(topLevelNodes.map((n) => n.id));
  const parentLookup = new Map<string, string>();

  for (const node of nodes) {
    if (node.parentId) {
      parentLookup.set(node.id, node.parentId);
    }
  }

  for (const node of topLevelNodes) {
    const width =
      node.style?.width ??
      node.width ??
      (node.type === 'groupNode' ? 360 : DEFAULT_NODE_WIDTH);
    const height =
      node.style?.height ??
      node.height ??
      (node.type === 'groupNode' ? 240 : DEFAULT_NODE_HEIGHT);
    g.setNode(node.id, { width, height });
  }

  const addedEdgeKeys = new Set<string>();
  for (const edge of edges) {
    const mappedSource = parentLookup.get(edge.source) ?? edge.source;
    const mappedTarget = parentLookup.get(edge.target) ?? edge.target;
    if (
      mappedSource === mappedTarget ||
      !topLevelIds.has(mappedSource) ||
      !topLevelIds.has(mappedTarget)
    ) {
      continue;
    }
    const key = `${mappedSource}->${mappedTarget}`;
    if (addedEdgeKeys.has(key)) continue;
    addedEdgeKeys.add(key);
    g.setEdge(mappedSource, mappedTarget);
  }

  dagre.layout(g);

  return nodes.map((node) => {
    if (node.parentId) {
      return { ...node, position: { ...node.position } };
    }
    const layoutNode = g.node(node.id);
    if (!layoutNode) return node;

    const width =
      node.style?.width ??
      node.width ??
      (node.type === 'groupNode' ? 360 : DEFAULT_NODE_WIDTH);
    const height =
      node.style?.height ??
      node.height ??
      (node.type === 'groupNode' ? 240 : DEFAULT_NODE_HEIGHT);

    return {
      ...node,
      position: {
        x: Math.round(layoutNode.x - width / 2),
        y: Math.round(layoutNode.y - height / 2),
      },
    };
  });
}
