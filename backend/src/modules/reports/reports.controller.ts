import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import type { Response } from 'express';
import { WorkspaceRoles } from '../../common/decorators/auth.decorators';
import { WorkspaceAccessGuard } from '../../common/guards/workspace-access.guard';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('projects/:projectId/reports')
@UseGuards(WorkspaceAccessGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get(':runId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Export structured JSON or spreadsheet-safe CSV simulation report' })
  async getReport(
    @Param('projectId') projectId: string,
    @Param('runId') runId: string,
    @Query('format') format = 'json',
    @Res() res: Response
  ) {
    if (format === 'csv') {
      const csv = await this.reportsService.generateSafeCsv(projectId, runId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="chainreaction-report-${runId.slice(0, 8)}.csv"`
      );
      res.send(csv);
      return;
    }

    const json = await this.reportsService.generateReport(projectId, runId);
    res.json(json);
  }
}
