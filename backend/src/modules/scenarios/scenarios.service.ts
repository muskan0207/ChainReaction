import { Injectable, NotFoundException } from '@nestjs/common';
import { SimulationExecutionMode, SimulationFailureMode } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { sanitizeText } from '../../common/sanitize.util';
import { CreateScenarioDto } from './scenarios.dto';

const FAILURE_TO_ENUM: Record<string, SimulationFailureMode> = {
  'complete-outage': SimulationFailureMode.COMPLETE_OUTAGE,
  'degraded-latency': SimulationFailureMode.DEGRADED_LATENCY,
  'capacity-drop': SimulationFailureMode.CAPACITY_DROP,
  partition: SimulationFailureMode.PARTITION,
};

const ENUM_TO_FAILURE: Record<SimulationFailureMode, string> = {
  COMPLETE_OUTAGE: 'complete-outage',
  DEGRADED_LATENCY: 'degraded-latency',
  CAPACITY_DROP: 'capacity-drop',
  PARTITION: 'partition',
};

@Injectable()
export class ScenariosService {
  constructor(private readonly prisma: PrismaService) {}

  async listByProject(projectId: string) {
    const rows = await this.prisma.scenario.findMany({
      where: { projectId },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.serialize(r));
  }

  async create(projectId: string, actorUserId: string, dto: CreateScenarioDto) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const created = await this.prisma.scenario.create({
      data: {
        projectId,
        createdById: actorUserId,
        name: sanitizeText(dto.name, 120, 'Untitled Scenario'),
        description: sanitizeText(dto.description, 500, ''),
        triggerNodeIds: dto.triggerNodeIds.map((id) => sanitizeText(id, 100)).filter(Boolean),
        failureMode: FAILURE_TO_ENUM[dto.failureMode] ?? SimulationFailureMode.COMPLETE_OUTAGE,
        severity: dto.severity,
        mode:
          dto.mode === 'probabilistic'
            ? SimulationExecutionMode.PROBABILISTIC
            : SimulationExecutionMode.DETERMINISTIC,
        seed: dto.seed ?? 42,
        includeRecovery: dto.includeRecovery !== false,
        redundancyProtection: dto.redundancyProtection !== false,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: project.id,
        actorUserId,
        action: 'scenario_saved',
        projectName: project.name,
        details: `Saved scenario "${created.name}" (${created.triggerNodeIds.length} triggers).`,
      },
    });

    return this.serialize(created);
  }

  async remove(projectId: string, scenarioId: string) {
    const deleted = await this.prisma.scenario.deleteMany({
      where: { id: scenarioId, projectId },
    });
    if (deleted.count === 0) throw new NotFoundException('Scenario not found.');
    return { deleted: true };
  }

  private serialize(r: {
    id: string;
    projectId: string;
    name: string;
    description: string;
    triggerNodeIds: string[];
    failureMode: SimulationFailureMode;
    severity: number;
    mode: SimulationExecutionMode;
    seed: number;
    includeRecovery: boolean;
    redundancyProtection: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: r.id,
      projectId: r.projectId,
      name: r.name,
      description: r.description,
      triggerNodeIds: r.triggerNodeIds,
      failureMode: ENUM_TO_FAILURE[r.failureMode],
      severity: r.severity,
      mode: r.mode === SimulationExecutionMode.PROBABILISTIC ? 'probabilistic' : 'deterministic',
      seed: r.seed,
      includeRecovery: r.includeRecovery,
      redundancyProtection: r.redundancyProtection,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
