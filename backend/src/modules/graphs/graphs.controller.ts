import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import {
  CurrentUser,
  WorkspaceRoles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { WorkspaceAccessGuard } from '../../common/guards/workspace-access.guard';
import { SaveGraphDto } from './graphs.dto';
import { GraphsService } from './graphs.service';

@ApiTags('Graphs')
@ApiBearerAuth()
@Controller('projects/:projectId/graph')
@UseGuards(WorkspaceAccessGuard)
export class GraphsController {
  constructor(private readonly graphsService: GraphsService) {}

  @Get()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Retrieve normalized dependency graph and current version' })
  getGraph(@Param('projectId') projectId: string) {
    return this.graphsService.getProjectGraph(projectId);
  }

  @Put()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({
    summary: 'Save project dependency graph with optimistic concurrency control',
  })
  saveGraph(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveGraphDto
  ) {
    return this.graphsService.saveProjectGraph(projectId, user.userId, dto);
  }
}
