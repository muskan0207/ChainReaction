import type { GraphEdge, GraphNode } from '../types';

export interface GraphHistoryEntry {
  nodes: GraphNode[];
  edges: GraphEdge[];
  actionLabel?: string;
}

export interface GraphHistoryState {
  past: GraphHistoryEntry[];
  present: GraphHistoryEntry;
  future: GraphHistoryEntry[];
  maxSize: number;
}

function cloneEntry(entry: GraphHistoryEntry): GraphHistoryEntry {
  return {
    actionLabel: entry.actionLabel,
    nodes: entry.nodes.map((n) => ({
      ...n,
      position: { ...n.position },
      style: n.style ? { ...n.style } : undefined,
      data: {
        ...n.data,
        tags: n.data.tags ? [...n.data.tags] : undefined,
        customMetadata: n.data.customMetadata
          ? { ...n.data.customMetadata }
          : undefined,
      },
    })),
    edges: entry.edges.map((e) => ({
      ...e,
      data: e.data ? { ...e.data } : undefined,
    })),
  };
}

export function createGraphHistory(
  initialNodes: GraphNode[],
  initialEdges: GraphEdge[],
  maxSize = 60
): GraphHistoryState {
  return {
    past: [],
    present: cloneEntry({ nodes: initialNodes, edges: initialEdges, actionLabel: 'Initial' }),
    future: [],
    maxSize,
  };
}

export function pushGraphHistory(
  history: GraphHistoryState,
  nextNodes: GraphNode[],
  nextEdges: GraphEdge[],
  actionLabel?: string
): GraphHistoryState {
  const nextPast = [...history.past, cloneEntry(history.present)];
  if (nextPast.length > history.maxSize) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: cloneEntry({ nodes: nextNodes, edges: nextEdges, actionLabel }),
    future: [],
    maxSize: history.maxSize,
  };
}

export function undoGraphHistory(history: GraphHistoryState): GraphHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  return {
    past: nextPast,
    present: cloneEntry(previous),
    future: [cloneEntry(history.present), ...history.future],
    maxSize: history.maxSize,
  };
}

export function redoGraphHistory(history: GraphHistoryState): GraphHistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  return {
    past: [...history.past, cloneEntry(history.present)],
    present: cloneEntry(next),
    future: nextFuture,
    maxSize: history.maxSize,
  };
}

export function canUndoHistory(history: GraphHistoryState): boolean {
  return history.past.length > 0;
}

export function canRedoHistory(history: GraphHistoryState): boolean {
  return history.future.length > 0;
}
