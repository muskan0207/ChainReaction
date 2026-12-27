import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  WORKSPACE_ROLES_KEY,
  type AuthenticatedUser,
} from '../decorators/auth.decorators';

/**
 * Enforces workspace membership and Owner / Editor / Viewer RBAC on every
 * workspace-scoped or project-scoped endpoint to prevent cross-workspace access.
 */
@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<WorkspaceRole[] | undefined>(
      WORKSPACE_ROLES_KEY,
      [context.getHandler(), context.getClass()]
    );

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('Authenticated user context missing.');
    }

    const projectId: string | undefined = request.params?.projectId;
    const callerWorkspaceId: string | undefined =
      request.params?.workspaceId || request.body?.workspaceId || request.query?.workspaceId;

    let workspaceId: string | undefined;
    if (projectId) {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, workspaceId: true },
      });
      if (!project) {
        throw new NotFoundException('Project not found.');
      }
      if (callerWorkspaceId && callerWorkspaceId !== project.workspaceId) {
        throw new ForbiddenException('Project does not belong to the specified workspace.');
      }
      workspaceId = project.workspaceId;
    } else {
      workspaceId = callerWorkspaceId;
    }

    if (!workspaceId) {
      if (!requiredRoles || requiredRoles.length === 0) return true;
      throw new ForbiddenException('Workspace context is required for this operation.');
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: user.userId,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      throw new ForbiddenException('You do not have access to this workspace.');
    }

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(membership.role)) {
      throw new ForbiddenException(
        `Insufficient workspace permissions. Required role: ${requiredRoles.join(' or ')}.`
      );
    }

    request.workspaceId = workspaceId;
    request.workspaceRole = membership.role;
    return true;
  }
}
