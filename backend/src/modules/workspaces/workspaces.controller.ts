import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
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
import {
  AcceptInvitationDto,
  CreateWorkspaceDto,
  InviteMemberDto,
  UpdateMemberRoleDto,
} from './workspaces.dto';
import { WorkspacesService } from './workspaces.service';

@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Get()
  @ApiOperation({ summary: 'List workspaces accessible to the authenticated user' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.workspacesService.listForUser(user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new workspace (caller becomes OWNER)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWorkspaceDto) {
    return this.workspacesService.create(user.userId, dto);
  }

  @Post('invitations/accept')
  @ApiOperation({ summary: 'Accept a workspace invitation token' })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptInvitationDto
  ) {
    return this.workspacesService.acceptInvitation(user.userId, user.email, dto.token);
  }

  @Get(':workspaceId/members')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'List members in a workspace' })
  members(@Param('workspaceId') workspaceId: string) {
    return this.workspacesService.listMembers(workspaceId);
  }

  @Get(':workspaceId/invitations')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({ summary: 'List pending workspace invitations (OWNER only)' })
  invitations(@Param('workspaceId') workspaceId: string) {
    return this.workspacesService.listPendingInvitations(workspaceId);
  }

  @Post(':workspaceId/invitations')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({ summary: 'Invite a member to the workspace (OWNER only)' })
  invite(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InviteMemberDto
  ) {
    return this.workspacesService.inviteMember(workspaceId, user.userId, dto);
  }

  @Patch(':workspaceId/members/:userId')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({ summary: 'Update a workspace member role (OWNER only)' })
  updateRole(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string,
    @Body() dto: UpdateMemberRoleDto
  ) {
    return this.workspacesService.updateMemberRole(workspaceId, targetUserId, dto);
  }

  @Delete(':workspaceId/members/:userId')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({ summary: 'Remove a member from the workspace (OWNER only)' })
  removeMember(
    @Param('workspaceId') workspaceId: string,
    @Param('userId') targetUserId: string
  ) {
    return this.workspacesService.removeMember(workspaceId, targetUserId);
  }

  @Get(':workspaceId/activity')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.EDITOR, WorkspaceRole.VIEWER)
  @ApiOperation({ summary: 'Fetch recent workspace activity logs' })
  activity(@Param('workspaceId') workspaceId: string, @Query('limit') limit?: string) {
    return this.workspacesService.listActivity(workspaceId, Number(limit || 50));
  }
}
