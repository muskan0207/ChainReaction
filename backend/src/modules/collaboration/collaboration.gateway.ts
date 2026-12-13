import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { WorkspaceRole } from '@prisma/client';
import type { Server, Socket } from 'socket.io';
import type { AccessTokenPayload } from '../../common/guards/jwt-auth.guard';
import { StructuredLoggerService } from '../../common/structured-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { GraphsService } from '../graphs/graphs.service';
import type { GraphEdgeDto, GraphNodeDto } from '../graphs/graphs.dto';

export interface CollaboratorPresence {
  socketId: string;
  userId: string;
  displayName: string;
  email: string;
  avatarColor: string;
  role: WorkspaceRole;
  selectedNodeId?: string | null;
  cursor?: { x: number; y: number } | null;
  lastActiveAt: string;
}

interface AuthenticatedSocket extends Socket {
  data: {
    userId?: string;
    email?: string;
    displayName?: string;
    avatarColor?: string;
    projectId?: string;
    workspaceId?: string;
    role?: WorkspaceRole;
  };
}

@WebSocketGateway({
  namespace: '/collaboration',
  cors: {
    origin: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    credentials: true,
  },
})
export class CollaborationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  // projectId -> Map<socketId, CollaboratorPresence>
  private readonly roomPresence = new Map<string, Map<string, CollaboratorPresence>>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly graphsService: GraphsService,
    private readonly logger: StructuredLoggerService
  ) {}

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      const rawToken =
        (client.handshake.auth?.token as string | undefined) ||
        client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!rawToken) {
        client.emit('auth:error', { message: 'Missing authentication token.' });
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(rawToken);
      const session = await this.prisma.session.findUnique({
        where: { id: payload.sid },
        include: {
          user: { select: { id: true, email: true, displayName: true, avatarColor: true, isActive: true } },
        },
      });

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now() ||
        !session.user.isActive
      ) {
        client.emit('auth:error', { message: 'Session expired or revoked.' });
        client.disconnect(true);
        return;
      }

      client.data.userId = session.user.id;
      client.data.email = session.user.email;
      client.data.displayName = session.user.displayName;
      client.data.avatarColor = session.user.avatarColor;
    } catch {
      client.emit('auth:error', { message: 'Invalid WebSocket authentication token.' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    const projectId = client.data.projectId;
    if (!projectId) return;

    const roomMap = this.roomPresence.get(projectId);
    if (roomMap) {
      roomMap.delete(client.id);
      if (roomMap.size === 0) {
        this.roomPresence.delete(projectId);
      } else {
        this.broadcastPresence(projectId);
      }
    }
  }

  @SubscribeMessage('project:join')
  async handleJoinProject(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: { projectId: string }
  ) {
    if (!client.data.userId || !payload?.projectId) {
      return { ok: false, error: 'Invalid join request.' };
    }

    const project = await this.prisma.project.findUnique({
      where: { id: payload.projectId },
      select: { id: true, workspaceId: true, version: true },
    });
    if (!project) {
      return { ok: false, error: 'Project not found.' };
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: project.workspaceId,
          userId: client.data.userId,
        },
      },
    });
    if (!membership) {
      return { ok: false, error: 'Forbidden: you are not a member of this workspace.' };
    }

    // Leave previous project room if switching projects
    if (client.data.projectId && client.data.projectId !== project.id) {
      await client.leave(this.roomKey(client.data.projectId));
      this.roomPresence.get(client.data.projectId)?.delete(client.id);
      this.broadcastPresence(client.data.projectId);
    }

    client.data.projectId = project.id;
    client.data.workspaceId = project.workspaceId;
    client.data.role = membership.role;
    await client.join(this.roomKey(project.id));

    if (!this.roomPresence.has(project.id)) {
      this.roomPresence.set(project.id, new Map());
    }
    this.roomPresence.get(project.id)!.set(client.id, {
      socketId: client.id,
      userId: client.data.userId,
      displayName: client.data.displayName || 'Collaborator',
      email: client.data.email || '',
      avatarColor: client.data.avatarColor || '#6366F1',
      role: membership.role,
      selectedNodeId: null,
      cursor: null,
      lastActiveAt: new Date().toISOString(),
    });

    const latestGraph = await this.graphsService.getProjectGraph(project.id);
    this.broadcastPresence(project.id);

    this.logger.log(
      `User ${client.data.userId} joined project room ${project.id} as ${membership.role}`,
      'CollaborationGateway'
    );

    return {
      ok: true,
      role: membership.role,
      graph: latestGraph,
      members: this.getRoomMembers(project.id),
    };
  }

  @SubscribeMessage('cursor:move')
  handleCursorMove(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() payload: { x: number; y: number; selectedNodeId?: string | null }
  ) {
    const projectId = client.data.projectId;
    if (!projectId || !Number.isFinite(payload?.x) || !Number.isFinite(payload?.y)) return;

    const entry = this.roomPresence.get(projectId)?.get(client.id);
    if (!entry) return;

    entry.cursor = { x: Math.round(payload.x), y: Math.round(payload.y) };
    entry.selectedNodeId = payload.selectedNodeId ?? null;
    entry.lastActiveAt = new Date().toISOString();

    client.to(this.roomKey(projectId)).emit('cursor:update', {
      socketId: client.id,
      userId: entry.userId,
      displayName: entry.displayName,
      avatarColor: entry.avatarColor,
      cursor: entry.cursor,
      selectedNodeId: entry.selectedNodeId,
    });
  }

  /**
   * Versioned graph mutation handler with server-side RBAC and optimistic concurrency control.
   */
  @SubscribeMessage('graph:update')
  async handleGraphUpdate(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    payload: {
      expectedVersion: number;
      nodes: GraphNodeDto[];
      edges: GraphEdgeDto[];
    }
  ) {
    const projectId = client.data.projectId;
    if (!projectId || !client.data.userId) {
      return { ok: false, code: 'NOT_IN_ROOM', error: 'Join a project room first.' };
    }

    if (client.data.role === WorkspaceRole.VIEWER) {
      return {
        ok: false,
        code: 'FORBIDDEN_READ_ONLY',
        error: 'Viewer role cannot modify project graphs.',
      };
    }

    try {
      const saved = await this.graphsService.saveProjectGraph(
        projectId,
        client.data.userId,
        {
          expectedVersion: payload.expectedVersion,
          nodes: payload.nodes,
          edges: payload.edges,
        }
      );

      // Broadcast authoritative state to all other collaborators in this project room
      client.to(this.roomKey(projectId)).emit('graph:synced', {
        projectId,
        version: saved.version,
        updatedBy: {
          userId: client.data.userId,
          displayName: client.data.displayName,
        },
        nodes: saved.nodes,
        edges: saved.edges,
        updatedAt: saved.updatedAt,
      });

      return { ok: true, version: saved.version, updatedAt: saved.updatedAt };
    } catch (err: unknown) {
      const latestGraph = await this.graphsService.getProjectGraph(projectId);
      const message = err instanceof Error ? err.message : 'Graph conflict detected.';
      client.emit('graph:conflict', {
        projectId,
        message,
        latestGraph,
      });
      return { ok: false, code: 'VERSION_CONFLICT', error: message, latestGraph };
    }
  }

  @SubscribeMessage('sync:request')
  async handleReconnectSync(@ConnectedSocket() client: AuthenticatedSocket) {
    const projectId = client.data.projectId;
    if (!projectId) {
      return { ok: false, error: 'No active project room.' };
    }
    const latestGraph = await this.graphsService.getProjectGraph(projectId);
    return {
      ok: true,
      graph: latestGraph,
      members: this.getRoomMembers(projectId),
    };
  }

  private roomKey(projectId: string): string {
    return `project:${projectId}`;
  }

  private getRoomMembers(projectId: string): CollaboratorPresence[] {
    return Array.from(this.roomPresence.get(projectId)?.values() ?? []);
  }

  private broadcastPresence(projectId: string): void {
    this.server
      ?.to(this.roomKey(projectId))
      .emit('presence:update', {
        projectId,
        members: this.getRoomMembers(projectId),
      });
  }
}
