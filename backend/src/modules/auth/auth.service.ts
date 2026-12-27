import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { sanitizeSlug, sanitizeText } from '../../common/sanitize.util';
import type { AccessTokenPayload } from '../../common/guards/jwt-auth.guard';
import { LoginDto, RegisterDto } from './auth.dto';
import {
  generateSecureToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from './password.util';

export interface AuthTokenResult {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    avatarColor: string;
  };
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
  }>;
}

const REFRESH_TTL_DAYS = Number(process.env.JWT_REFRESH_TTL_DAYS || 7);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService
  ) {}

  async register(
    dto: RegisterDto,
    meta: { userAgent?: string; ipAddress?: string }
  ): Promise<AuthTokenResult> {
    const email = dto.email.trim().toLowerCase();
    const displayName = sanitizeText(dto.displayName, 80, 'Architect');

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with that email address already exists.');
    }

    const passwordHash = await hashPassword(dto.password);
    const workspaceName = sanitizeText(
      dto.workspaceName,
      80,
      `${displayName}'s Workspace`
    );
    const baseSlug = sanitizeSlug(workspaceName) || 'workspace';
    const slug = `${baseSlug}-${generateSecureToken(4).toLowerCase().replace(/[^a-z0-9]/g, '')}`;

    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          displayName,
          passwordHash,
          avatarColor: '#6366F1',
        },
      });

      await tx.workspace.create({
        data: {
          name: workspaceName,
          slug,
          description: 'Default dependency intelligence workspace.',
          members: {
            create: {
              userId: createdUser.id,
              role: WorkspaceRole.OWNER,
            },
          },
        },
      });

      return createdUser;
    });

    return this.createSessionTokens(user, meta);
  }

  async login(
    dto: LoginDto,
    meta: { userAgent?: string; ipAddress?: string }
  ): Promise<AuthTokenResult> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    return this.createSessionTokens(user, meta);
  }

  /**
   * Implements refresh token rotation with reuse detection:
   * - If a previously rotated/revoked refresh token is presented, the entire
   *   token family is immediately revoked to contain credential theft.
   */
  async rotateRefreshToken(
    rawRefreshToken: string,
    meta: { userAgent?: string; ipAddress?: string }
  ): Promise<AuthTokenResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is missing.');
    }

    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const existingSession = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!existingSession || !existingSession.user.isActive) {
      throw new UnauthorizedException('Refresh token is invalid.');
    }

    if (existingSession.revokedAt !== null) {
      // Reuse detected: revoke every active session in this token family
      await this.prisma.session.updateMany({
        where: { tokenFamily: existingSession.tokenFamily, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException(
        'Refresh token reuse detected. All sessions in this family were revoked.'
      );
    }

    if (existingSession.expiresAt.getTime() <= Date.now()) {
      await this.prisma.session.update({
        where: { id: existingSession.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token has expired.');
    }

    const nextRefreshToken = generateSecureToken(48);
    const nextRefreshHash = hashOpaqueToken(nextRefreshToken);
    const nextExpiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);

    const now = new Date();
    const nextSession = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.session.updateMany({
        where: {
          id: existingSession.id,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now, lastUsedAt: now },
      });

      if (revoked.count === 0) {
        // Concurrent rotation or reuse race detected: revoke the entire token family
        await tx.session.updateMany({
          where: { tokenFamily: existingSession.tokenFamily, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new UnauthorizedException(
          'Refresh token reuse detected. All sessions in this family were revoked.'
        );
      }

      return tx.session.create({
        data: {
          userId: existingSession.userId,
          tokenFamily: existingSession.tokenFamily,
          refreshTokenHash: nextRefreshHash,
          userAgent: meta.userAgent?.slice(0, 200),
          ipAddress: meta.ipAddress?.slice(0, 64),
          expiresAt: nextExpiresAt,
        },
      });
    });

    const accessToken = await this.signAccessToken(existingSession.user, nextSession.id);
    const workspaces = await this.getUserWorkspaces(existingSession.userId);

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      sessionId: nextSession.id,
      user: {
        id: existingSession.user.id,
        email: existingSession.user.email,
        displayName: existingSession.user.displayName,
        avatarColor: existingSession.user.avatarColor,
      },
      workspaces,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async createSessionTokens(
    user: { id: string; email: string; displayName: string; avatarColor: string },
    meta: { userAgent?: string; ipAddress?: string }
  ): Promise<AuthTokenResult> {
    const refreshToken = generateSecureToken(48);
    const refreshTokenHash = hashOpaqueToken(refreshToken);
    const tokenFamily = generateSecureToken(16);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenFamily,
        refreshTokenHash,
        userAgent: meta.userAgent?.slice(0, 200),
        ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt,
      },
    });

    const accessToken = await this.signAccessToken(user, session.id);
    const workspaces = await this.getUserWorkspaces(user.id);

    return {
      accessToken,
      refreshToken,
      sessionId: session.id,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
      },
      workspaces,
    };
  }

  private async signAccessToken(
    user: { id: string; email: string; displayName: string },
    sessionId: string
  ): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      displayName: user.displayName,
      sid: sessionId,
      typ: 'access',
    };
    return this.jwtService.signAsync(payload);
  }

  async getUserWorkspaces(userId: string) {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { joinedAt: 'asc' },
    });
    return memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      slug: m.workspace.slug,
      role: m.role,
    }));
  }
}
