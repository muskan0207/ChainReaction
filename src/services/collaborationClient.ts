import { io, type Socket } from 'socket.io-client';
import type { GraphEdge, GraphNode } from '../types';
import { getAccessToken, getApiBaseUrl } from './apiClient';

export interface RemoteCollaborator {
  socketId: string;
  userId: string;
  displayName: string;
  email: string;
  avatarColor: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  selectedNodeId?: string | null;
  cursor?: { x: number; y: number } | null;
}

export interface RemoteGraphSyncPayload {
  projectId: string;
  version: number;
  updatedBy: { userId: string; displayName: string };
  nodes: GraphNode[];
  edges: GraphEdge[];
  updatedAt: string;
}

export interface CollaborationCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting') => void;
  onPresenceUpdate: (members: RemoteCollaborator[]) => void;
  onCursorUpdate: (payload: {
    socketId: string;
    userId: string;
    displayName: string;
    avatarColor: string;
    cursor: { x: number; y: number };
    selectedNodeId?: string | null;
  }) => void;
  onGraphSynced: (payload: RemoteGraphSyncPayload) => void;
  onConflict: (payload: {
    projectId: string;
    message: string;
    latestGraph: { version: number; nodes: GraphNode[]; edges: GraphEdge[] };
  }) => void;
}

/**
 * Socket.IO client for real-time workspace collaboration (/collaboration namespace).
 * Automatically re-synchronizes authoritative graph state after network reconnections.
 */
export class CollaborationClient {
  private socket: Socket | null = null;
  private activeProjectId: string | null = null;
  private lastCursorEmit = 0;

  connect(projectId: string, callbacks: CollaborationCallbacks): void {
    this.disconnect();

    const apiBase = getApiBaseUrl();
    const token = getAccessToken();
    if (!apiBase || !token) {
      callbacks.onStatusChange('disconnected');
      return;
    }

    const wsOrigin = apiBase.replace(/\/api\/v1\/?$/, '');
    this.activeProjectId = projectId;
    callbacks.onStatusChange('connecting');

    this.socket = io(`${wsOrigin}/collaboration`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    this.socket.on('connect', () => {
      callbacks.onStatusChange('connected');
      this.socket?.emit(
        'project:join',
        { projectId },
        (ack: { ok?: boolean; members?: RemoteCollaborator[] }) => {
          if (ack?.ok && Array.isArray(ack.members)) {
            callbacks.onPresenceUpdate(ack.members);
          }
        }
      );
    });

    this.socket.io.on('reconnect_attempt', () => {
      callbacks.onStatusChange('reconnecting');
    });

    this.socket.io.on('reconnect', () => {
      callbacks.onStatusChange('connected');
      this.socket?.emit(
        'sync:request',
        {},
        (ack: {
          ok?: boolean;
          graph?: { projectId: string; version: number; nodes: GraphNode[]; edges: GraphEdge[]; updatedAt: string };
          members?: RemoteCollaborator[];
        }) => {
          if (ack?.ok && ack.members) {
            callbacks.onPresenceUpdate(ack.members);
          }
          if (ack?.ok && ack.graph) {
            callbacks.onGraphSynced({
              projectId: ack.graph.projectId,
              version: ack.graph.version,
              updatedBy: { userId: 'server', displayName: 'Reconnect Sync' },
              nodes: ack.graph.nodes,
              edges: ack.graph.edges,
              updatedAt: ack.graph.updatedAt,
            });
          }
        }
      );
    });

    this.socket.on('disconnect', () => {
      callbacks.onStatusChange('disconnected');
    });

    this.socket.on('presence:update', (payload: { members: RemoteCollaborator[] }) => {
      callbacks.onPresenceUpdate(payload.members || []);
    });

    this.socket.on('cursor:update', callbacks.onCursorUpdate);
    this.socket.on('graph:synced', callbacks.onGraphSynced);
    this.socket.on('graph:conflict', callbacks.onConflict);
  }

  emitCursor(x: number, y: number, selectedNodeId?: string | null): void {
    if (!this.socket?.connected) return;
    const now = Date.now();
    if (now - this.lastCursorEmit < 60) return;
    this.lastCursorEmit = now;
    this.socket.emit('cursor:move', { x, y, selectedNodeId: selectedNodeId ?? null });
  }

  emitGraphUpdate(
    expectedVersion: number,
    nodes: GraphNode[],
    edges: GraphEdge[],
    onAck?: (ack: { ok: boolean; version?: number; error?: string }) => void
  ): void {
    if (!this.socket?.connected || !this.activeProjectId) return;
    this.socket.emit('graph:update', { expectedVersion, nodes, edges }, onAck);
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.activeProjectId = null;
  }
}

export const collaborationClient = new CollaborationClient();
