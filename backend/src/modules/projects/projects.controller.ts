import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import { CreateProjectDto, UpdateProjectDto } from './projects.dto';
import { ProjectsService } from './projects.service';

@ApiTags('Projects')
@ApiBearerAuth()
@Controller()
@UseGuards(WorkspaceAccessGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get('workspaces/:workspaceId/projects')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'List all projects inside a workspace' })
  list(@Param('workspaceId') workspaceId: string) {
    return this.projectsService.listByWorkspace(workspaceId);
  }

  @Post('workspaces/:workspaceId/projects')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Create or import a project in a workspace' })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProjectDto
  ) {
    return this.projectsService.create(workspaceId, user.userId, dto);
  }

  @Get('projects/:projectId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Fetch a single project including its graph topology' })
  getOne(@Param('projectId') projectId: string) {
    return this.projectsService.getById(projectId);
  }

  @Patch('projects/:projectId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Update project name, description, or domain' })
  update(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProjectDto
  ) {
    return this.projectsService.updateMetadata(projectId, user.userId, dto);
  }

  @Post('projects/:projectId/duplicate')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Duplicate a project inside the same workspace' })
  duplicate(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.projectsService.duplicate(projectId, user.userId);
  }

  @Get('projects/:projectId/export')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Export project and snapshots as versioned schema v2 JSON' })
  exportProject(@Param('projectId') projectId: string) {
    return this.projectsService.exportProjectV2(projectId);
  }

  @Delete('projects/:projectId')
  @WorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({ summary: 'Delete a project and all dependent records (OWNER only)' })
  remove(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.projectsService.remove(projectId, user.userId);
  }
}
