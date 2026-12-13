import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { WorkspaceRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { WorkspaceAccessGuard } from '../src/common/guards/workspace-access.guard';
import {
  runAuthoritativeMonteCarlo,
  runAuthoritativeSimulation,
} from '../src/engine/simulation.engine';
import { GraphsService } from '../src/modules/graphs/graphs.service';
import { ReportsService } from '../src/modules/reports/reports.service';

function makeExecutionContext(request: Record<string, any>): any {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  };
}

describe('RBAC, Cross-Workspace Isolation, Graph Concurrency & Authoritative Simulation', () => {
  it('blocks cross-workspace project access and enforces Owner/Editor/Viewer roles', async () => {
    const prismaMock: any = {
      project: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.id === 'proj-ws-a') return { id: 'proj-ws-a', workspaceId: 'ws-a' };
          if (where.id === 'proj-ws-b') return { id: 'proj-ws-b', workspaceId: 'ws-b' };
          return null;
        }),
      },
      workspaceMember: {
        findUnique: vi.fn(async ({ where }: any) => {
          const key = `${where.workspaceId_userId.workspaceId}:${where.workspaceId_userId.userId}`;
          if (key === 'ws-a:user-viewer') return { role: WorkspaceRole.VIEWER };
          if (key === 'ws-a:user-editor') return { role: WorkspaceRole.EDITOR };
          if (key === 'ws-a:user-owner') return { role: WorkspaceRole.OWNER };
          return null;
        }),
      },
    };

    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      WorkspaceRole.OWNER,
      WorkspaceRole.EDITOR,
    ]);

    const guard = new WorkspaceAccessGuard(reflector, prismaMock);

    // Cross-workspace user attempting access to ws-b project -> 403 Forbidden
    await expect(
      guard.canActivate(
        makeExecutionContext({
          user: { userId: 'user-owner' },
          params: { projectId: 'proj-ws-b' },
        })
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    // VIEWER attempting an EDITOR/OWNER mutation in ws-a -> 403 Forbidden
    await expect(
      guard.canActivate(
        makeExecutionContext({
          user: { userId: 'user-viewer' },
          params: { projectId: 'proj-ws-a' },
        })
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    // EDITOR allowed in ws-a
    const allowed = await guard.canActivate(
      makeExecutionContext({
        user: { userId: 'user-editor' },
        params: { projectId: 'proj-ws-a' },
      })
    );
    expect(allowed).toBe(true);
  });

  it('rejects self-loops, duplicate edges, and stale versions with 409 Conflict', async () => {
    const prismaMock: any = {
      project: {
        findUnique: vi.fn(async () => ({
          id: 'proj-1',
          workspaceId: 'ws-1',
          name: 'Checkout',
          version: 4,
          updatedAt: new Date(),
          nodes: [],
          edges: [],
        })),
      },
    };

    const graphsService = new GraphsService(prismaMock);

    // Self-loop validation
    expect(() =>
      graphsService.validateGraphIntegrity(
        [
          {
            id: 'n1',
            position: { x: 0, y: 0 },
            data: { label: 'API', category: 'api-service' },
          },
        ],
        [{ id: 'e1', source: 'n1', target: 'n1' }]
      )
    ).toThrow(BadRequestException);

    // Duplicate directed edge validation
    expect(() =>
      graphsService.validateGraphIntegrity(
        [
          { id: 'n1', position: { x: 0, y: 0 }, data: { label: 'DB', category: 'database' } },
          { id: 'n2', position: { x: 200, y: 0 }, data: { label: 'API', category: 'api-service' } },
        ],
        [
          { id: 'e1', source: 'n1', target: 'n2' },
          { id: 'e2', source: 'n1', target: 'n2' },
        ]
      )
    ).toThrow(BadRequestException);

    // Optimistic concurrency conflict when client sends version 2 while DB is at version 4
    await expect(
      graphsService.saveProjectGraph('proj-1', 'user-1', {
        expectedVersion: 2,
        nodes: [
          { id: 'n1', position: { x: 0, y: 0 }, data: { label: 'DB', category: 'database' } },
        ],
        edges: [],
      })
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('executes deterministic cascading failure and reproducible Monte Carlo on backend engine', async () => {
    const nodes: any[] = [
      {
        id: 'db',
        type: 'systemNode',
        position: { x: 0, y: 0 },
        data: {
          label: 'Primary DB',
          category: 'database',
          health: 'healthy',
          criticality: 'critical',
          criticalityScore: 5,
          description: '',
          failureProbability: 5,
          recoveryTimeMinutes: 30,
          operationalCostPerHour: 1200,
          tags: [],
          customMetadata: {},
          isGroup: false,
        },
      },
      {
        id: 'api',
        type: 'systemNode',
        position: { x: 200, y: 0 },
        data: {
          label: 'Checkout API',
          category: 'api-service',
          health: 'healthy',
          criticality: 'high',
          criticalityScore: 4,
          description: '',
          failureProbability: 5,
          recoveryTimeMinutes: 20,
          operationalCostPerHour: 900,
          tags: [],
          customMetadata: {},
          isGroup: false,
        },
      },
    ];
    const edges: any[] = [
      {
        id: 'e1',
        source: 'db',
        target: 'api',
        type: 'dependencyEdge',
        label: 'SQL Queries',
        data: {
          dependencyType: 'data',
          strength: 'critical',
          strengthScore: 5,
          propagationProbability: 95,
          propagationDelayMinutes: 2,
          required: true,
          description: '',
        },
      },
    ];

    const result = runAuthoritativeSimulation(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'DB Outage',
      triggerNodeIds: ['db'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'deterministic',
      seed: 42,
      includeRecovery: true,
      redundancyProtection: true,
    });

    expect(result.affectedNodeIds).toEqual(['db', 'api']);
    expect(result.cascadeDepth).toBe(1);
    expect(result.metrics.estimatedOperationalCostUsd).toBeGreaterThan(0);

    const mc1 = await runAuthoritativeMonteCarlo(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'MC Test',
      triggerNodeIds: ['db'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'probabilistic',
      seed: 123,
      includeRecovery: true,
      redundancyProtection: true,
      iterations: 20,
    });

    const mc2 = await runAuthoritativeMonteCarlo(nodes, edges, {
      projectId: 'p1',
      scenarioName: 'MC Test',
      triggerNodeIds: ['db'],
      failureMode: 'complete-outage',
      severity: 1,
      mode: 'probabilistic',
      seed: 123,
      includeRecovery: true,
      redundancyProtection: true,
      iterations: 20,
    });

    expect(mc1.iterationsCompleted).toBe(20);
    expect(mc1.averageAffectedCount).toBe(mc2.averageAffectedCount);
    expect(mc1.worstCaseSeed).toBe(mc2.worstCaseSeed);
  });

  it('generates spreadsheet-safe CSV reports from persisted simulation runs', async () => {
    const prismaMock: any = {
      simulationRun: {
        findFirst: vi.fn(async () => ({
          id: 'run-12345678',
          scenarioName: '=HYPERLINK("http://malicious")',
          status: 'COMPLETED',
          executedAt: new Date('2026-12-06T10:00:00Z'),
          summary: '2/2 affected',
          cascadeDepth: 1,
          affectedNodeIds: ['db', 'api'],
          metricsJson: { resilience: { score: 42 } },
          assumptions: ['A -> B'],
          project: { id: 'p1', name: 'Core Platform', domain: 'SOFTWARE', description: '' },
          events: [
            {
              stepIndex: 1,
              timeMinutes: 0,
              type: 'initial-failure',
              nodeLabel: '+AdminDB',
              fromStatus: 'healthy',
              toStatus: 'failed',
              depth: 0,
              message: 'Outage triggered',
            },
          ],
        })),
      },
    };

    const reports = new ReportsService(prismaMock);
    const csv = await reports.generateSafeCsv('p1', 'run-12345678');

    expect(csv).toContain(`"'=HYPERLINK(""http://malicious"")"`);
    expect(csv).toContain(`'+AdminDB`);
  });
});
