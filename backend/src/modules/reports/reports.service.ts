import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { escapeCsvCell } from '../../common/sanitize.util';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async generateReport(projectId: string, runId: string) {
    const run = await this.prisma.simulationRun.findFirst({
      where: { id: runId, projectId },
      include: {
        project: { select: { id: true, name: true, domain: true, description: true } },
        events: { orderBy: { stepIndex: 'asc' } },
      },
    });
    if (!run) throw new NotFoundException('Simulation run not found.');

    return {
      generatedAt: new Date().toISOString(),
      project: run.project,
      simulation: {
        id: run.id,
        scenarioName: run.scenarioName,
        status: run.status,
        executedAt: run.executedAt.toISOString(),
        summary: run.summary,
        cascadeDepth: run.cascadeDepth,
        affectedNodeCount: run.affectedNodeIds.length,
        metrics: run.metricsJson,
        assumptions: run.assumptions,
        events: run.events,
      },
    };
  }

  async generateSafeCsv(projectId: string, runId: string): Promise<string> {
    const report = await this.generateReport(projectId, runId);
    const lines: string[] = [];

    lines.push(['ChainReaction Simulation Report', report.project.name].map(escapeCsvCell).join(','));
    lines.push(['Scenario', report.simulation.scenarioName].map(escapeCsvCell).join(','));
    lines.push(['Executed At', report.simulation.executedAt].map(escapeCsvCell).join(','));
    lines.push(['Summary', report.simulation.summary].map(escapeCsvCell).join(','));
    lines.push('');
    lines.push(
      ['Step', 'Minute', 'Event Type', 'Component', 'From', 'To', 'Depth', 'Message']
        .map(escapeCsvCell)
        .join(',')
    );

    for (const ev of report.simulation.events) {
      lines.push(
        [
          ev.stepIndex,
          ev.timeMinutes,
          ev.type,
          ev.nodeLabel,
          ev.fromStatus,
          ev.toStatus,
          ev.depth,
          ev.message,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    return lines.join('\n');
  }
}
