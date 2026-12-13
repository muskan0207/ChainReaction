import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkspaceRole } from '@prisma/client';
import {
  CurrentUser,
  WorkspaceRoles,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import { WorkspaceAccessGuard } from '../../common/guards/workspace-access.guard';
import { CreateSnapshotDto } from './snapshots.dto';
import { SnapshotsService } from './snapshots.service';

@ApiTags('Snapshots')
@ApiBearerAuth()
@Controller('projects/:projectId/snapshots')
@UseGuards(WorkspaceAccessGuard)
export class SnapshotsController {
  constructor(private readonly snapshotsService: SnapshotsService) {}

  @Get()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'List named snapshots for a project' })
  list(@Param('projectId') projectId: string) {
    return this.snapshotsService.listByProject(projectId);
  }

  @Post()
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Capture a named snapshot of the current graph' })
  create(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSnapshotDto
  ) {
    return this.snapshotsService.create(projectId, user.userId, dto);
  }

  @Post(':snapshotId/restore')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Restore project graph from a saved snapshot' })
  restore(
    @Param('projectId') projectId: string,
    @Param('snapshotId') snapshotId: string,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.snapshotsService.restore(projectId, snapshotId, user.userId);
  }

  @Delete(':snapshotId')
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR)
  @ApiOperation({ summary: 'Delete a saved snapshot' })
  remove(
    @Param('projectId') projectId: string,
    @Param('snapshotId') snapshotId: string
  ) {
    return this.snapshotsService.remove(projectId, snapshotId);
  }
}
