import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import {
  CurrentUser,
  WorkspaceRoles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { WorkspaceAccessGuard } from '../../common/guards/workspace-access.guard';
import { RunSimulationDto, SubmitMonteCarloJobDto } from './simulations.dto';
import { SimulationsService } from './simulations.service';

@ApiTags('Simulations')
@ApiBearerAuth()
@Controller('projects/:projectId/simulations')
@UseGuards(WorkspaceAccessGuard)
export class SimulationsController {
  constructor(private readonly simulationsService: SimulationsService) {}

  @Get()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'List historical simulation runs for a project' })
  list(@Param('projectId') projectId: string) {
    return this.simulationsService.listRuns(projectId);
  }

  @Post('run')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({
    summary: 'Execute an authoritative cascading failure simulation and persist results',
  })
  run(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RunSimulationDto
  ) {
    return this.simulationsService.runSynchronous(projectId, user.userId, dto);
  }

  @Post('jobs')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({
    summary: 'Submit an asynchronous Monte Carlo simulation job to BullMQ/Redis',
  })
  submitJob(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitMonteCarloJobDto
  ) {
    return this.simulationsService.submitMonteCarloJob(projectId, user.userId, dto);
  }

  @Get('jobs/:runId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Inspect simulation run status, progress, and results' })
  status(@Param('projectId') projectId: string, @Param('runId') runId: string) {
    return this.simulationsService.getJobStatus(projectId, runId);
  }

  @Delete('jobs/:runId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Cancel a queued or running background simulation job' })
  cancel(@Param('projectId') projectId: string, @Param('runId') runId: string) {
    return this.simulationsService.cancelJob(projectId, runId);
  }
}
