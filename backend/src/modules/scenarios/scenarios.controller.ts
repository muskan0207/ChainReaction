import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import {
  CurrentUser,
  WorkspaceRoles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { WorkspaceAccessGuard } from '../../common/guards/workspace-access.guard';
import { CreateScenarioDto } from './scenarios.dto';
import { ScenariosService } from './scenarios.service';

@ApiTags('Scenarios')
@ApiBearerAuth()
@Controller('projects/:projectId/scenarios')
@UseGuards(WorkspaceAccessGuard)
export class ScenariosController {
  constructor(private readonly scenariosService: ScenariosService) {}

  @Get()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'List saved simulation scenarios for a project' })
  list(@Param('projectId') projectId: string) {
    return this.scenariosService.listByProject(projectId);
  }

  @Post()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Create a saved failure scenario' })
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateScenarioDto
  ) {
    return this.scenariosService.create(projectId, user.userId, dto);
  }

  @Delete(':scenarioId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Delete a saved failure scenario' })
  remove(
    @Param('projectId') projectId: string,
    @Param('scenarioId') scenarioId: string
  ) {
    return this.scenariosService.remove(projectId, scenarioId);
  }
}
