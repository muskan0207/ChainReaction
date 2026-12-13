import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { sanitizeText } from '../../common/sanitize.util';
import {
  GraphsService,
  type SerializedGraphEdge,
  type SerializedGraphNode,
} from '../graphs/graphs.service';
import { CreateSnapshotDto } from './snapshots.dto';

@Injectable()
export class SnapshotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graphsService: GraphsService
  ) {}

  async listByProject(projectId: string) {
    const snapshots = await this.prisma.projectSnapshot.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });

    return snapshots.map((s) => ({
      id: s.id,
      projectId: s.projectId,
      name: s.name,
      description: s.description ?? undefined,
      nodeCount: s.nodeCount,
      edgeCount: s.edgeCount,
      nodes: s.nodesJson,
      edges: s.edgesJson,
      createdAt: s.createdAt.toISOString(),
    }));
  }

  async create(projectId: string, actorUserId: string, dto: CreateSnapshotDto) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const graph = await this.graphsService.getProjectGraph(projectId);
    const snapshot = await this.prisma.projectSnapshot.create({
      data: {
        projectId,
        createdById: actorUserId,
        name: sanitizeText(dto.name, 120, 'Snapshot'),
        description: dto.description ? sanitizeText(dto.description, 400) : null,
        nodeCount: graph.nodes.filter((n) => n.type !== 'groupNode').length,
        edgeCount: graph.edges.length,
        nodesJson: graph.nodes as unknown as Prisma.InputJsonValue,
        edgesJson: graph.edges as unknown as Prisma.InputJsonValue,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: project.id,
        actorUserId,
        action: 'snapshot_created',
        projectName: project.name,
        details: `Captured snapshot "${snapshot.name}" (${snapshot.nodeCount} nodes, ${snapshot.edgeCount} edges).`,
      },
    });

    return {
      id: snapshot.id,
      projectId: snapshot.projectId,
      name: snapshot.name,
      description: snapshot.description ?? undefined,
      nodeCount: snapshot.nodeCount,
      edgeCount: snapshot.edgeCount,
      nodes: snapshot.nodesJson,
      edges: snapshot.edgesJson,
      createdAt: snapshot.createdAt.toISOString(),
    };
  }

  async restore(projectId: string, snapshotId: string, actorUserId: string) {
    const snapshot = await this.prisma.projectSnapshot.findFirst({
      where: { id: snapshotId, projectId },
    });
    if (!snapshot) throw new NotFoundException('Snapshot not found.');

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true, version: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const restored = await this.graphsService.saveProjectGraph(projectId, actorUserId, {
      expectedVersion: project.version,
      nodes: snapshot.nodesJson as unknown as SerializedGraphNode[],
      edges: snapshot.edgesJson as unknown as SerializedGraphEdge[],
    });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: project.id,
        actorUserId,
        action: 'snapshot_restored',
        projectName: project.name,
        details: `Restored snapshot "${snapshot.name}".`,
      },
    });

    return restored;
  }

  async remove(projectId: string, snapshotId: string) {
    const deleted = await this.prisma.projectSnapshot.deleteMany({
      where: { id: snapshotId, projectId },
    });
    if (deleted.count === 0) throw new NotFoundException('Snapshot not found.');
    return { deleted: true };
  }
}
