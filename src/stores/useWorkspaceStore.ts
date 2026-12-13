import { create } from 'zustand';
import type { GraphEdge, GraphNode, SimulationNodeStatus } from '../types';
import { createId } from '../utils/id';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}

export type CanvasHighlightMode =
  | 'none'
  | 'upstream'
  | 'downstream'
  | 'cycle'
  | 'spof'
  | 'warning';

export interface ClipboardPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type SimulationViewMode = 'playback' | 'before' | 'after';

export interface SimulationCanvasOverlay {
  active: boolean;
  viewMode: SimulationViewMode;
  nodeStatuses: Record<string, SimulationNodeStatus>;
  activeEdgeIds: string[];
  impactedEdgeIds: string[];
  currentEventNodeId: string | null;
  triggerNodeIds: string[];
  reducedMotion: boolean;
}

const DEFAULT_SIMULATION_OVERLAY: SimulationCanvasOverlay = {
  active: false,
  viewMode: 'playback',
  nodeStatuses: {},
  activeEdgeIds: [],
  impactedEdgeIds: [],
  currentEventNodeId: null,
  triggerNodeIds: [],
  reducedMotion: false,
};

interface WorkspaceStoreState {
  /** Transient selection state, separated from persisted project data */
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;

  /** Intelligence / trace visual highlighting */
  highlightMode: CanvasHighlightMode;
  highlightLabel: string | null;
  highlightedNodeIds: string[];
  highlightedEdgeIds: string[];

  /** Live Simulation visual overlay (never mutates persisted node health) */
  simulationOverlay: SimulationCanvasOverlay;

  /** Copy/paste clipboard */
  clipboard: ClipboardPayload | null;

  /** Viewport & feedback */
  zoomLevel: number;
  toasts: ToastMessage[];

  setMultiSelection: (nodeIds: string[], edgeIds: string[]) => void;
  setSelection: (nodeId: string | null, edgeId: string | null) => void;
  clearSelection: () => void;

  setHighlight: (params: {
    mode: CanvasHighlightMode;
    label: string;
    nodeIds: string[];
    edgeIds: string[];
  }) => void;
  clearHighlight: () => void;

  setSimulationOverlay: (patch: Partial<SimulationCanvasOverlay>) => void;
  resetSimulationOverlay: () => void;

  setClipboard: (payload: ClipboardPayload | null) => void;
  setZoomLevel: (zoom: number) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set) => ({
  selectedNodeIds: [],
  selectedEdgeIds: [],
  selectedNodeId: null,
  selectedEdgeId: null,

  highlightMode: 'none',
  highlightLabel: null,
  highlightedNodeIds: [],
  highlightedEdgeIds: [],

  simulationOverlay: DEFAULT_SIMULATION_OVERLAY,

  clipboard: null,
  zoomLevel: 1,
  toasts: [],

  setMultiSelection: (nodeIds, edgeIds) =>
    set({
      selectedNodeIds: nodeIds,
      selectedEdgeIds: edgeIds,
      selectedNodeId: nodeIds.length === 1 ? nodeIds[0] : null,
      selectedEdgeId: nodeIds.length === 0 && edgeIds.length === 1 ? edgeIds[0] : null,
    }),

  setSelection: (selectedNodeId, selectedEdgeId) =>
    set({
      selectedNodeId,
      selectedEdgeId,
      selectedNodeIds: selectedNodeId ? [selectedNodeId] : [],
      selectedEdgeIds: selectedEdgeId ? [selectedEdgeId] : [],
    }),

  clearSelection: () =>
    set({
      selectedNodeId: null,
      selectedEdgeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: [],
    }),

  setHighlight: ({ mode, label, nodeIds, edgeIds }) =>
    set({
      highlightMode: mode,
      highlightLabel: label,
      highlightedNodeIds: nodeIds,
      highlightedEdgeIds: edgeIds,
    }),

  clearHighlight: () =>
    set({
      highlightMode: 'none',
      highlightLabel: null,
      highlightedNodeIds: [],
      highlightedEdgeIds: [],
    }),

  setSimulationOverlay: (patch) =>
    set((state) => ({
      simulationOverlay: {
        ...state.simulationOverlay,
        ...patch,
      },
    })),

  resetSimulationOverlay: () =>
    set((state) => ({
      simulationOverlay: {
        ...DEFAULT_SIMULATION_OVERLAY,
        reducedMotion: state.simulationOverlay.reducedMotion,
      },
    })),

  setClipboard: (clipboard) => set({ clipboard }),

  setZoomLevel: (zoomLevel) => set({ zoomLevel }),

  pushToast: (toast) => {
    const id = createId('toast');
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 3800);
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
