import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Edge, Node } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  sanitizeMetadata,
  sanitizeTags,
  sanitizeText,
} from '../../common/sanitize.util';
import { GraphEdgeDto, GraphNodeDto, SaveGraphDto } from './graphs.dto';

export interface SerializedGraphNode {
  id: string;
  type: 'systemNode' | 'groupNode';
  position: { x: number; y: number };
  parentId?: string;
  width?: number;
  height?: number;
  data: {
    label: string;
    category: string;
    health: string;
    criticality: string;
    criticalityScore: number;
    description: string;
    failureProbability: number;
    recoveryTimeMinutes: number;
    operationalCostPerHour: number;
    owner?: string;
    region?: string;
    capacity?: string;
    tags: string[];
    customMetadata: Record<string, string>;
    isGroup: boolean;
    groupAccent?: string;
  };
}

export interface SerializedGraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'dependencyEdge';
  label: string;
  data: {
    dependencyType: string;
    strength: string;
    strengthScore: number;
    propagationProbability: number;
    propagationDelayMinutes: number;
    required: boolean;
    description: string;
  };
}

export function serializeNodeRow(row: Node): SerializedGraphNode {
  return {
    id: row.clientKey,
    type: row.nodeType === 'groupNode' ? 'groupNode' : 'systemNode',
    position: { x: row.positionX, y: row.positionY },
    parentId: row.parentClientKey ?? undefined,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
    data: {
      label: row.label,
      category: row.category,
      health: row.health,
      criticality: row.criticality,
      criticalityScore: row.criticalityScore,
      description: row.description,
      failureProbability: row.failureProbability,
      recoveryTimeMinutes: row.recoveryTimeMinutes,
      operationalCostPerHour: row.operationalCostPerHour,
      owner: row.owner ?? undefined,
      region: row.region ?? undefined,
      capacity: row.capacity ?? undefined,
      tags: row.tags,
      customMetadata: (row.customMetadata as Record<string, string>) ?? {},
      isGroup: row.isGroup,
      groupAccent: row.groupAccent ?? undefined,
    },
  };
}

export function serializeEdgeRow(
  row: Edge,
  idToClientKey: Map<string, string>
): SerializedGraphEdge | null {
  const source = idToClientKey.get(row.sourceNodeId);
  const target = idToClientKey.get(row.targetNodeId);
  if (!source || !target) return null;
  return {
    id: row.clientKey,
    source,
    target,
    type: 'dependencyEdge',
    label: row.label,
    data: {
      dependencyType: row.dependencyType,
      strength: row.strength,
      strengthScore: row.strengthScore,
      propagationProbability: row.propagationProbability,
      propagationDelayMinutes: row.propagationDelayMinutes,
      required: row.required,
      description: row.description,
    },
  };
}

export function buildNodeCreateData(projectId: string, node: GraphNodeDto) {
  return {
    projectId,
    clientKey: sanitizeText(node.id, 100),
    nodeType: node.type === 'groupNode' ? 'groupNode' : 'systemNode',
    label: sanitizeText(node.data.label, 120, 'Component'),
    category: sanitizeText(node.data.category, 40, 'custom-component'),
    health: sanitizeText(node.data.health, 20, 'healthy'),
    criticality: sanitizeText(node.data.criticality, 20, 'medium'),
    criticalityScore: node.data.criticalityScore ?? 3,
    description: sanitizeText(node.data.description, 500, ''),
    failureProbability: node.data.failureProbability ?? 5,
    recoveryTimeMinutes: node.data.recoveryTimeMinutes ?? 30,
    operationalCostPerHour: node.data.operationalCostPerHour ?? 250,
    positionX: Number.isFinite(node.position.x) ? node.position.x : 0,
    positionY: Number.isFinite(node.position.y) ? node.position.y : 0,
    width: node.width ?? null,
    height: node.height ?? null,
    parentClientKey: node.parentId ? sanitizeText(node.parentId, 100) : null,
    owner: node.data.owner ? sanitizeText(node.data.owner, 80) : null,
    region: node.data.region ? sanitizeText(node.data.region, 80) : null,
    capacity: node.data.capacity ? sanitizeText(node.data.capacity, 80) : null,
    tags: sanitizeTags(node.data.tags),
    customMetadata: sanitizeMetadata(node.data.customMetadata),
    isGroup: Boolean(node.data.isGroup || node.type === 'groupNode'),
    groupAccent: node.data.groupAccent ? sanitizeText(node.data.groupAccent, 20) : null,
  };
}

export function buildEdgeCreateRows(
  projectId: string,
  edges: GraphEdgeDto[],
  keyToDbId: Map<string, string>
) {
  return edges.map((edge) => {
    const sourceNodeId = keyToDbId.get(edge.source);
    const targetNodeId = keyToDbId.get(edge.target);
    if (!sourceNodeId || !targetNodeId) {
      throw new BadRequestException(`Edge "${edge.id}" references an unknown node.`);
    }
    return {
      projectId,
      clientKey: sanitizeText(edge.id, 100),
      sourceNodeId,
      targetNodeId,
      label: sanitizeText(edge.label, 80, 'Depends on'),
      dependencyType: sanitizeText(edge.data?.dependencyType, 30, 'sync'),
      strength: sanitizeText(edge.data?.strength, 20, 'medium'),
      strengthScore: edge.data?.strengthScore ?? 3,
      propagationProbability: edge.data?.propagationProbability ?? 80,
      propagationDelayMinutes: edge.data?.propagationDelayMinutes ?? 2,
      required: edge.data?.required !== false,
      description: sanitizeText(edge.data?.description, 300, ''),
    };
  });
}

@Injectable()
export class GraphsService {
  constructor(private readonly prisma: PrismaService) {}

  async getProjectGraph(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { nodes: true, edges: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const idToKey = new Map(project.nodes.map((n) => [n.id, n.clientKey]));
    const nodes = project.nodes.map(serializeNodeRow);
    const edges = project.edges
      .map((e) => serializeEdgeRow(e, idToKey))
      .filter((e): e is SerializedGraphEdge => e !== null);

    return {
      projectId: project.id,
      version: project.version,
      updatedAt: project.updatedAt,
      nodes,
      edges,
    };
  }

  /**
   * Atomically replaces the project's normalized Nodes and Edges with
   * optimistic concurrency control (expectedVersion check).
   */
  async saveProjectGraph(
    projectId: string,
    actorUserId: string,
    dto: SaveGraphDto
  ) {
    this.validateGraphIntegrity(dto.nodes, dto.edges);

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true, version: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    if (project.version !== dto.expectedVersion) {
      const latest = await this.getProjectGraph(projectId);
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: `Project graph was updated to version ${project.version} by another collaborator. Reload latest changes before saving.`,
        details: {
          serverVersion: project.version,
          expectedVersion: dto.expectedVersion,
          latestGraph: latest,
        },
      });
    }

    const updatedVersion = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional version bump protects against race conditions
      const bump = await tx.project.updateMany({
        where: { id: projectId, version: dto.expectedVersion },
        data: { version: { increment: 1 } },
      });

      if (bump.count === 0) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Concurrent modification detected while saving graph.',
        });
      }

      // Clear existing edges first, then nodes
      await tx.edge.deleteMany({ where: { projectId } });
      await tx.node.deleteMany({ where: { projectId } });

      const keyToDbId = new Map<string, string>();
      for (const node of dto.nodes) {
        const created = await tx.node.create({
          data: buildNodeCreateData(projectId, node),
        });
        keyToDbId.set(created.clientKey, created.id);
      }

      if (dto.edges.length > 0) {
        const edgeRows = buildEdgeCreateRows(projectId, dto.edges, keyToDbId);
        await tx.edge.createMany({ data: edgeRows });
      }

      await tx.activityLog.create({
        data: {
          workspaceId: project.workspaceId,
          projectId: project.id,
          actorUserId,
          action: 'project_updated',
          projectName: project.name,
          details: `Saved topology v${dto.expectedVersion + 1} (${dto.nodes.length} nodes, ${dto.edges.length} edges).`,
        },
      });

      return dto.expectedVersion + 1;
    });

    const latest = await this.getProjectGraph(projectId);
    return { ...latest, version: updatedVersion };
  }

  validateGraphIntegrity(nodes: GraphNodeDto[], edges: GraphEdgeDto[]): void {
    const nodeKeys = new Set<string>();
    for (const node of nodes) {
      if (nodeKeys.has(node.id)) {
        throw new BadRequestException(`Duplicate node identifier detected: "${node.id}".`);
      }
      nodeKeys.add(node.id);
    }

    const pairKeys = new Set<string>();
    for (const edge of edges) {
      if (edge.source === edge.target) {
        throw new BadRequestException(`Self-loop edge is not allowed on node "${edge.source}".`);
      }
      if (!nodeKeys.has(edge.source) || !nodeKeys.has(edge.target)) {
        throw new BadRequestException(
          `Edge "${edge.id}" references missing endpoint(s): ${edge.source} -> ${edge.target}.`
        );
      }
      const pair = `${edge.source}->${edge.target}`;
      if (pairKeys.has(pair)) {
        throw new BadRequestException(`Duplicate directed dependency detected: ${pair}.`);
      }
      pairKeys.add(pair);
    }
  }
}
