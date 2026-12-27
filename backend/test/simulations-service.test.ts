import { BadRequestException } from '@nestjs/common';
import { SimulationRunStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { SimulationsService } from '../src/modules/simulations/simulations.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { GraphsService } from '../src/modules/graphs/graphs.service';

describe('SimulationsService validation and run serialization', () => {
  const sampleGraph = {
    projectId: 'proj-1',
    version: 4,
    updatedAt: '2026-12-01T00:00:00.000Z',
    nodes: [
      {
        id: 'n1',
        type: 'systemNode' as const,
        position: { x: 0, y: 0 },
        data: {
          label: 'API Gateway',
          category: 'api-service' as const,
          health: 'healthy' as const,
          criticality: 'critical' as const,
          criticalityScore: 5,
          description: '',
          failureProbability: 5,
          recoveryTimeMinutes: 15,
          operationalCostPerHour: 400,
          tags: [],
          customMetadata: {},
        },
      },
      {
        id: 'n2',
        type: 'systemNode' as const,
        position: { x: 200, y: 0 },
        data: {
          label: 'DB',
          category: 'database' as const,
          health: 'healthy' as const,
          criticality: 'high' as const,
          criticalityScore: 4,
          description: '',
          failureProbability: 5,
          recoveryTimeMinutes: 20,
          operationalCostPerHour: 500,
          tags: [],
          customMetadata: {},
        },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        label: 'Depends on',
        data: {
          dependencyType: 'sync' as const,
          strength: 'high' as const,
          strengthScore: 5,
          propagationProbability: 100,
          propagationDelayMinutes: 2,
          required: true,
        },
      },
    ],
  };

  it('rejects a scenarioId that does not belong to the project instead of throwing FK error', async () => {
    const prisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'proj-1',
          workspaceId: 'ws-1',
          name: 'Checkout',
          version: 4,
        }),
      },
      scenario: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const graphs = {
      getProjectGraph: vi.fn().mockResolvedValue(sampleGraph),
    } as unknown as GraphsService;

    const service = new SimulationsService(prisma, graphs);
    await expect(
      service.runSynchronous('proj-1', 'user-1', {
        scenarioId: 'foreign-scen-id',
        scenarioName: 'Bad Scenario',
        triggerNodeIds: ['n1'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'deterministic',
        seed: 42,
        includeRecovery: true,
        redundancyProtection: true,
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records projectVersion on runSynchronous and exposes normalized fields in listRuns', async () => {
    const captured: { projectVersion?: number } = {};
    const prisma = {
      project: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'proj-1',
          workspaceId: 'ws-1',
          name: 'Checkout',
          version: 4,
        }),
      },
      scenario: {
        findFirst: vi.fn().mockResolvedValue({ id: 'scen-1' }),
      },
      simulationRun: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          captured.projectVersion = data.configJson?.projectVersion;
          return {
            id: 'run-1',
            projectId: data.projectId,
            scenarioId: data.scenarioId,
            scenarioName: data.scenarioName,
            status: SimulationRunStatus.COMPLETED,
            configJson: data.configJson,
            metricsJson: data.metricsJson,
            timelineJson: data.timelineJson,
            nodeOutcomesJson: data.nodeOutcomesJson,
            affectedNodeIds: data.affectedNodeIds,
            cascadeDepth: data.cascadeDepth,
            truncatedBySafetyLimit: data.truncatedBySafetyLimit,
            summary: data.summary,
            executedAt: new Date('2026-12-07T00:00:00.000Z'),
            events: [],
          };
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'run-1',
            projectId: 'proj-1',
            scenarioId: 'scen-1',
            scenarioName: 'Outage',
            status: SimulationRunStatus.COMPLETED,
            configJson: { projectVersion: 4, triggerNodeIds: ['n1'] },
            metricsJson: { affectedPercentage: 100 },
            timelineJson: [],
            nodeOutcomesJson: {},
            affectedNodeIds: ['n1', 'n2'],
            cascadeDepth: 1,
            summary: 'ok',
            executedAt: new Date('2026-12-07T00:00:00.000Z'),
            project: { name: 'Checkout' },
            events: [],
          },
        ]),
      },
      activityLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    } as unknown as PrismaService;

    const graphs = {
      getProjectGraph: vi.fn().mockResolvedValue(sampleGraph),
    } as unknown as GraphsService;

    const service = new SimulationsService(prisma, graphs);
    const result = await service.runSynchronous('proj-1', 'user-1', {
      scenarioId: 'scen-1',
      scenarioName: 'Outage',
      triggerNodeIds: ['n1'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'deterministic',
      seed: 42,
      includeRecovery: true,
      redundancyProtection: true,
    });

    expect(captured.projectVersion).toBe(4);
    expect(result.projectVersion).toBe(4);
    expect(result.projectName).toBe('Checkout');

    const runs = await service.listRuns('proj-1');
    expect(runs).toHaveLength(1);
    expect(runs[0].projectName).toBe('Checkout');
    expect(runs[0].projectVersion).toBe(4);
    expect(runs[0].metrics).toEqual({ affectedPercentage: 100 });
  });
});
