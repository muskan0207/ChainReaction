import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Prisma, SimulationRunStatus } from '@prisma/client';
import type { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { StructuredLoggerService } from '../../common/structured-logger.service';
import {
  runAuthoritativeMonteCarlo,
  type BackendSimulationConfig,
} from '../../engine/simulation.engine';
import { GraphsService } from '../graphs/graphs.service';

export const SIMULATION_QUEUE_NAME = 'chainreaction-simulations';

export interface SimulationJobPayload {
  runId: string;
  projectId: string;
  config: BackendSimulationConfig & { iterations: number };
}

@Processor(SIMULATION_QUEUE_NAME, { concurrency: 2 })
export class SimulationsProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graphsService: GraphsService,
    private readonly logger: StructuredLoggerService
  ) {
    super();
  }

  async process(job: Job<SimulationJobPayload>): Promise<unknown> {
    const { runId, projectId, config } = job.data;

    const existing = await this.prisma.simulationRun.findUnique({
      where: { id: runId },
      select: { status: true },
    });

    if (!existing || existing.status === SimulationRunStatus.CANCELLED) {
      return { cancelled: true };
    }

    await this.prisma.simulationRun.update({
      where: { id: runId },
      data: { status: SimulationRunStatus.RUNNING, progress: 5 },
    });

    try {
      const graph = await this.graphsService.getProjectGraph(projectId);
      const mcResult = await runAuthoritativeMonteCarlo(
        graph.nodes,
        graph.edges,
        config,
        async (pct) => {
          const check = await this.prisma.simulationRun.findUnique({
            where: { id: runId },
            select: { status: true },
          });
          if (check?.status === SimulationRunStatus.CANCELLED) {
            throw new Error('JOB_CANCELLED');
          }
          await job.updateProgress(pct);
          await this.prisma.simulationRun.update({
            where: { id: runId },
            data: { progress: pct },
          });
        }
      );

      await this.prisma.simulationRun.update({
        where: { id: runId },
        data: {
          status: SimulationRunStatus.COMPLETED,
          progress: 100,
          monteCarloJson: mcResult as unknown as Prisma.InputJsonValue,
          summary: `Monte Carlo (${mcResult.iterationsCompleted} runs): avg ${mcResult.averageAffectedCount} affected, P95 ${mcResult.p95AffectedCount}, risk tier ${mcResult.estimatedRiskTier}.`,
          completedAt: new Date(),
        },
      });

      return mcResult;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Job failed';
      if (message === 'JOB_CANCELLED') {
        this.logger.log(`Simulation job ${runId} stopped due to cancellation.`, 'SimulationsProcessor');
        return { cancelled: true };
      }

      await this.prisma.simulationRun.update({
        where: { id: runId },
        data: {
          status: SimulationRunStatus.FAILED,
          errorMessage: message.slice(0, 300),
          completedAt: new Date(),
        },
      });
      throw err;
    }
  }
}
