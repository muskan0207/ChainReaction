import { create } from 'zustand';
import type { GraphEdge, GraphNode } from '../types';
import {
  collaborationClient,
  type RemoteCollaborator,
  type RemoteGraphSyncPayload,
} from '../services/collaborationClient';

export interface GraphConflictState {
  projectId: string;
  message: string;
  latestGraph: {
    version: number;
    nodes: GraphNode[];
    edges: GraphEdge[];
  };
}

interface CollaborationStoreState {
  status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  projectId: string | null;
  members: RemoteCollaborator[];
  cursors: Record<
    string,
    {
      userId: string;
      displayName: string;
      avatarColor: string;
      x: number;
      y: number;
      selectedNodeId?: string | null;
    }
  >;
  conflict: GraphConflictState | null;

  connectToProject: (
    projectId: string,
    onRemoteGraphSync: (payload: RemoteGraphSyncPayload) => void
  ) => void;
  disconnect: () => void;
  sendCursor: (x: number, y: number, selectedNodeId?: string | null) => void;
  setConflict: (conflict: GraphConflictState | null) => void;
  clearConflict: () => void;
}

export const useCollaborationStore = create<CollaborationStoreState>((set) => ({
  status: 'disconnected',
  projectId: null,
  members: [],
  cursors: {},
  conflict: null,

  connectToProject: (projectId, onRemoteGraphSync) => {
    set({ projectId, conflict: null });
    collaborationClient.connect(projectId, {
      onStatusChange: (status) => set({ status }),
      onPresenceUpdate: (members) => set({ members }),
      onCursorUpdate: (payload) =>
        set((state) => ({
          cursors: {
            ...state.cursors,
            [payload.socketId]: {
              userId: payload.userId,
              displayName: payload.displayName,
              avatarColor: payload.avatarColor,
              x: payload.cursor.x,
              y: payload.cursor.y,
              selectedNodeId: payload.selectedNodeId,
            },
          },
        })),
      onGraphSynced: (payload) => {
        set({ conflict: null });
        onRemoteGraphSync(payload);
      },
      onConflict: (conflict) => set({ conflict }),
    });
  },

  disconnect: () => {
    collaborationClient.disconnect();
    set({
      status: 'disconnected',
      projectId: null,
      members: [],
      cursors: {},
      conflict: null,
    });
  },

  sendCursor: (x, y, selectedNodeId) => {
    collaborationClient.emitCursor(x, y, selectedNodeId);
  },

  setConflict: (conflict) => set({ conflict }),

  clearConflict: () => set({ conflict: null }),
}));
