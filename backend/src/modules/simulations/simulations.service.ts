import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, SimulationRunStatus } from '@prisma/client';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { sanitizeText } from '../../common/sanitize.util';
import { runAuthoritativeSimulation } from '../../engine/simulation.engine';
import { GraphsService } from '../graphs/graphs.service';
import { RunSimulationDto, SubmitMonteCarloJobDto } from './simulations.dto';
import {
  SIMULATION_QUEUE_NAME,
  type SimulationJobPayload,
} from './simulations.processor';

@Injectable()
export class SimulationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graphsService: GraphsService,
    @Optional()
    @InjectQueue(SIMULATION_QUEUE_NAME)
    private readonly queue?: Queue<SimulationJobPayload>
  ) {}

  private async resolveScenarioId(projectId: string, scenarioId?: string): Promise<string | null> {
    if (!scenarioId) return null;
    const scenario = await this.prisma.scenario.findFirst({
      where: { id: scenarioId, projectId },
      select: { id: true },
    });
    if (!scenario) {
      throw new BadRequestException('Referenced scenario was not found for this project.');
    }
    return scenario.id;
  }

  async runSynchronous(projectId: string, actorUserId: string, dto: RunSimulationDto) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, workspaceId: true, name: true, version: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const resolvedScenarioId = await this.resolveScenarioId(projectId, dto.scenarioId);
    const graph = await this.graphsService.getProjectGraph(projectId);
    const validTriggers = dto.triggerNodeIds.filter((id) =>
      graph.nodes.some((n) => n.id === id)
    );
    if (validTriggers.length === 0) {
      throw new BadRequestException('At least one valid triggerNodeId is required.');
    }

    const config = {
      projectId,
      scenarioId: resolvedScenarioId ?? undefined,
      scenarioName: sanitizeText(dto.scenarioName, 120, 'Cascade Simulation'),
      triggerNodeIds: validTriggers,
      failureMode: dto.failureMode,
      severity: dto.severity,
      mode: dto.mode,
      seed: dto.seed,
      includeRecovery: dto.includeRecovery,
      redundancyProtection: dto.redundancyProtection,
      projectVersion: project.version,
    };

    const output = runAuthoritativeSimulation(
      graph.nodes,
      graph.edges,
      config,
      project.name
    );

    const saved = await this.prisma.simulationRun.create({
      data: {
        projectId,
        scenarioId: resolvedScenarioId,
        executedById: actorUserId,
        scenarioName: config.scenarioName,
        status: SimulationRunStatus.COMPLETED,
        progress: 100,
        configJson: config as unknown as Prisma.InputJsonValue,
        metricsJson: output.metrics as unknown as Prisma.InputJsonValue,
        timelineJson: output.timeline as unknown as Prisma.InputJsonValue,
        nodeOutcomesJson: output.nodeOutcomes as unknown as Prisma.InputJsonValue,
        assumptions: output.assumptions,
        affectedNodeIds: output.affectedNodeIds,
        cascadeDepth: output.cascadeDepth,
        truncatedBySafetyLimit: output.truncatedBySafetyLimit,
        summary: output.summary,
        completedAt: new Date(),
        events: {
          create: output.events.map((ev) => ({
            stepIndex: ev.stepIndex,
            timeMinutes: ev.timeMinutes,
            type: ev.type,
            nodeId: ev.nodeId,
            nodeLabel: ev.nodeLabel,
            fromStatus: ev.fromStatus,
            toStatus: ev.toStatus,
            causedByNodeId: ev.causedByNodeId,
            causedByEdgeId: ev.causedByEdgeId,
            depth: ev.depth,
            probabilityUsed: ev.probabilityUsed ?? null,
            randomRoll: ev.randomRoll ?? null,
            message: ev.message,
          })),
        },
      },
      include: { events: { orderBy: { stepIndex: 'asc' } } },
    });

    await this.prisma.activityLog.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: project.id,
        actorUserId,
        action: 'simulation_executed',
        projectName: project.name,
        details: `Executed "${config.scenarioName}" on v${project.version} — ${output.summary}`,
      },
    });

    return {
      ...saved,
      projectName: output.projectName,
      projectVersion: project.version,
      config: output.config,
      steps: output.steps,
      frames: output.frames,
      timeline: output.timeline,
      nodeOutcomes: output.nodeOutcomes,
      metrics: output.metrics,
    };
  }

  async submitMonteCarloJob(
    projectId: string,
    actorUserId: string,
    dto: SubmitMonteCarloJobDto
  ) {
    if (!this.queue) {
      throw new BadRequestException(
        'Background job queue (BullMQ/Redis) is not enabled in this runtime.'
      );
    }

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, version: true },
    });
    if (!project) throw new NotFoundException('Project not found.');

    const resolvedScenarioId = await this.resolveScenarioId(projectId, dto.scenarioId);
    const graph = await this.graphsService.getProjectGraph(projectId);
    const validTriggers = dto.triggerNodeIds.filter((id) =>
      graph.nodes.some((n) => n.id === id)
    );
    if (validTriggers.length === 0) {
      throw new BadRequestException('At least one valid triggerNodeId is required.');
    }

    const config = {
      projectId,
      scenarioId: resolvedScenarioId ?? undefined,
      scenarioName: sanitizeText(dto.scenarioName, 120, 'Monte Carlo Risk Study'),
      triggerNodeIds: validTriggers,
      failureMode: dto.failureMode,
      severity: dto.severity,
      mode: 'probabilistic' as const,
      seed: dto.seed,
      includeRecovery: dto.includeRecovery,
      redundancyProtection: dto.redundancyProtection,
      iterations: Math.min(500, Math.max(10, dto.iterations)),
      projectVersion: project.version,
    };

    const runRecord = await this.prisma.simulationRun.create({
      data: {
        projectId,
        scenarioId: resolvedScenarioId,
        executedById: actorUserId,
        scenarioName: config.scenarioName,
        status: SimulationRunStatus.QUEUED,
        progress: 0,
        isMonteCarlo: true,
        configJson: config as unknown as Prisma.InputJsonValue,
        summary: `Queued ${config.iterations}-iteration Monte Carlo simulation.`,
      },
    });

    const job = await this.queue.add(
      'monte-carlo',
      {
        runId: runRecord.id,
        projectId,
        config,
      },
      {
        jobId: runRecord.id,
        attempts: 2,
        removeOnComplete: 50,
        removeOnFail: 50,
      }
    );

    await this.prisma.simulationRun.update({
      where: { id: runRecord.id },
      data: { jobId: String(job.id) },
    });

    return {
      runId: runRecord.id,
      jobId: String(job.id),
      status: SimulationRunStatus.QUEUED,
      progress: 0,
    };
  }

  async getJobStatus(projectId: string, runId: string) {
    const run = await this.prisma.simulationRun.findFirst({
      where: { id: runId, projectId },
      include: { events: { orderBy: { stepIndex: 'asc' } } },
    });
    if (!run) throw new NotFoundException('Simulation run not found.');
    return run;
  }

  async cancelJob(projectId: string, runId: string) {
    const run = await this.prisma.simulationRun.findFirst({
      where: { id: runId, projectId },
    });
    if (!run) throw new NotFoundException('Simulation run not found.');

    if (
      run.status === SimulationRunStatus.COMPLETED ||
      run.status === SimulationRunStatus.FAILED
    ) {
      return { runId, status: run.status, cancelled: false };
    }

    await this.prisma.simulationRun.update({
      where: { id: runId },
      data: {
        status: SimulationRunStatus.CANCELLED,
        summary: 'Cancelled by user request.',
        completedAt: new Date(),
      },
    });

    if (this.queue && run.jobId) {
      const job = await this.queue.getJob(run.jobId);
      if (job) {
        const state = await job.getState();
        if (state === 'waiting' || state === 'delayed') {
          await job.remove();
        }
      }
    }

    return { runId, status: SimulationRunStatus.CANCELLED, cancelled: true };
  }

  async listRuns(projectId: string) {
    const rows = await this.prisma.simulationRun.findMany({
      where: { projectId },
      orderBy: { executedAt: 'desc' },
      take: 40,
      include: {
        project: { select: { name: true } },
        events: { orderBy: { stepIndex: 'asc' }, take: 200 },
      },
    });

    return rows.map((row) => {
      const cfg =
        row.configJson && typeof row.configJson === 'object'
          ? (row.configJson as Record<string, unknown>)
          : undefined;
      const projectVersion =
        typeof cfg?.projectVersion === 'number' ? cfg.projectVersion : undefined;
      return {
        ...row,
        projectName: row.project.name,
        projectVersion,
        config: row.configJson,
        metrics: row.metricsJson,
        timeline: row.timelineJson,
        nodeOutcomes: row.nodeOutcomesJson,
      };
    });
  }
}
