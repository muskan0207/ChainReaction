import { Injectable, NotFoundException } from '@nestjs/common';
import { ProjectDomain } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { sanitizeText } from '../../common/sanitize.util';
import {
  buildEdgeCreateRows,
  buildNodeCreateData,
  GraphsService,
  serializeEdgeRow,
  serializeNodeRow,
  type SerializedGraphEdge,
} from '../graphs/graphs.service';
import { CreateProjectDto, UpdateProjectDto } from './projects.dto';

const DOMAIN_TO_ENUM: Record<string, ProjectDomain> = {
  software: ProjectDomain.SOFTWARE,
  operations: ProjectDomain.OPERATIONS,
  'supply-chain': ProjectDomain.SUPPLY_CHAIN,
  infrastructure: ProjectDomain.INFRASTRUCTURE,
  healthcare: ProjectDomain.HEALTHCARE,
  education: ProjectDomain.EDUCATION,
  cloud: ProjectDomain.CLOUD,
};

const ENUM_TO_DOMAIN: Record<ProjectDomain, string> = {
  SOFTWARE: 'software',
  OPERATIONS: 'operations',
  SUPPLY_CHAIN: 'supply-chain',
  INFRASTRUCTURE: 'infrastructure',
  HEALTHCARE: 'healthcare',
  EDUCATION: 'education',
  CLOUD: 'cloud',
};

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graphsService: GraphsService
  ) {}

  async listByWorkspace(workspaceId: string) {
    const projects = await this.prisma.project.findMany({
      where: { workspaceId },
      include: { nodes: true, edges: true },
      orderBy: { updatedAt: 'desc' },
    });

    return projects.map((p) => this.serializeProject(p));
  }

  async getById(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { nodes: true, edges: true },
    });
    if (!project) throw new NotFoundException('Project not found.');
    return this.serializeProject(project);
  }

  async create(workspaceId: string, actorUserId: string, dto: CreateProjectDto) {
    const name = sanitizeText(dto.name, 120, 'Untitled System');
    const description = sanitizeText(dto.description, 500, '');
    const domain = DOMAIN_TO_ENUM[dto.domain] ?? ProjectDomain.SOFTWARE;

    const initialNodes =
      dto.nodes && dto.nodes.length > 0
        ? dto.nodes
        : [
            {
              id: 'node_entry_1',
              type: 'systemNode',
              position: { x: 260, y: 180 },
              data: {
                label: 'Primary Entry Component',
                category: dto.domain === 'supply-chain' ? 'supplier' : 'api-service',
                health: 'healthy',
                criticality: 'critical',
                criticalityScore: 5,
                failureProbability: 2,
                recoveryTimeMinutes: 15,
                operationalCostPerHour: 240,
                description: 'Starting architecture component.',
              },
            },
          ];

    const initialEdges = dto.edges ?? [];
    this.graphsService.validateGraphIntegrity(initialNodes, initialEdges);

    const createdId = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          workspaceId,
          createdById: actorUserId,
          name,
          description,
          domain,
          templateId: dto.templateId ? sanitizeText(dto.templateId, 80) : null,
          version: 1,
        },
      });

      const keyToDbId = new Map<string, string>();
      for (const node of initialNodes) {
        const createdNode = await tx.node.create({
          data: buildNodeCreateData(project.id, node),
        });
        keyToDbId.set(createdNode.clientKey, createdNode.id);
      }

      if (initialEdges.length > 0) {
        const edgeRows = buildEdgeCreateRows(project.id, initialEdges, keyToDbId);
        await tx.edge.createMany({ data: edgeRows });
      }

      await tx.activityLog.create({
        data: {
          workspaceId,
          projectId: project.id,
          actorUserId,
          action: 'project_created',
          projectName: name,
          details: `Created project "${name}" (${initialNodes.length} nodes, ${initialEdges.length} edges).`,
        },
      });

      return project.id;
    });

    return this.getById(createdId);
  }

  async updateMetadata(
    projectId: string,
    actorUserId: string,
    dto: UpdateProjectDto
  ) {
    const existing = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!existing) throw new NotFoundException('Project not found.');

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        name: dto.name !== undefined ? sanitizeText(dto.name, 120, existing.name) : undefined,
        description:
          dto.description !== undefined
            ? sanitizeText(dto.description, 500, '')
            : undefined,
        domain: dto.domain ? DOMAIN_TO_ENUM[dto.domain] : undefined,
      },
      include: { nodes: true, edges: true },
    });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: existing.workspaceId,
        projectId: existing.id,
        actorUserId,
        action: 'project_renamed',
        projectName: updated.name,
        details: `Updated project metadata (${ENUM_TO_DOMAIN[updated.domain]}).`,
      },
    });

    return this.serializeProject(updated);
  }

  async duplicate(projectId: string, actorUserId: string) {
    const source = await this.getById(projectId);
    const record = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (!record) throw new NotFoundException('Project not found.');

    return this.create(record.workspaceId, actorUserId, {
      name: `${source.name} (Copy)`,
      description: source.description,
      domain: source.domain as CreateProjectDto['domain'],
      templateId: source.templateId,
      nodes: source.nodes,
      edges: source.edges,
    });
  }

  async remove(projectId: string, actorUserId: string) {
    const existing = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true },
    });
    if (!existing) throw new NotFoundException('Project not found.');

    await this.prisma.project.delete({ where: { id: projectId } });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: existing.workspaceId,
        actorUserId,
        action: 'project_deleted',
        projectName: existing.name,
        details: `Deleted project "${existing.name}" and cascaded all dependent records.`,
      },
    });

    return { deleted: true, id: projectId };
  }

  async exportProjectV2(projectId: string) {
    const project = await this.getById(projectId);
    const snapshots = await this.prisma.projectSnapshot.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });

    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      application: 'ChainReaction',
      project,
      snapshots: snapshots.map((s) => ({
        id: s.id,
        projectId: s.projectId,
        name: s.name,
        description: s.description ?? undefined,
        createdAt: s.createdAt.toISOString(),
        nodeCount: s.nodeCount,
        edgeCount: s.edgeCount,
        nodes: s.nodesJson,
        edges: s.edgesJson,
      })),
    };
  }

  private serializeProject(p: {
    id: string;
    workspaceId: string;
    name: string;
    description: string;
    domain: ProjectDomain;
    templateId: string | null;
    version: number;
    createdAt: Date;
    updatedAt: Date;
    nodes: Parameters<typeof serializeNodeRow>[0][];
    edges: Parameters<typeof serializeEdgeRow>[0][];
  }) {
    const idToKey = new Map(p.nodes.map((n) => [n.id, n.clientKey]));
    return {
      id: p.id,
      workspaceId: p.workspaceId,
      name: p.name,
      description: p.description,
      domain: ENUM_TO_DOMAIN[p.domain],
      templateId: p.templateId ?? undefined,
      version: p.version,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      nodes: p.nodes.map(serializeNodeRow),
      edges: p.edges
        .map((e) => serializeEdgeRow(e, idToKey))
        .filter((e): e is SerializedGraphEdge => e !== null),
    };
  }
}
