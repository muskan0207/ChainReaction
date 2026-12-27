import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { WorkspaceRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { validateBackendEnv } from '../src/common/env-validation';
import { WorkspaceAccessGuard } from '../src/common/guards/workspace-access.guard';
import { redactSensitiveText } from '../src/common/structured-logger.service';
import { resolveBackendGeminiModel } from '../src/modules/ai/ai.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { generateSecureToken, hashOpaqueToken } from '../src/modules/auth/password.util';
import { CollaborationGateway } from '../src/modules/collaboration/collaboration.gateway';
import { WorkspacesService } from '../src/modules/workspaces/workspaces.service';

function makeExecutionContext(request: Record<string, any>): any {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  };
}

describe('Security Hardening Regression Suite', () => {
  it('blocks cross-workspace bypass when caller spoofs workspaceId in query or body for another workspace project', async () => {
    const prismaMock: any = {
      project: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.id === 'proj-ws-b') return { id: 'proj-ws-b', workspaceId: 'ws-b' };
          return null;
        }),
      },
      workspaceMember: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (
            where.workspaceId_userId.workspaceId === 'ws-a' &&
            where.workspaceId_userId.userId === 'attacker-owner-of-a'
          ) {
            return { role: WorkspaceRole.OWNER };
          }
          return null;
        }),
      },
    };

    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([WorkspaceRole.OWNER]);
    const guard = new WorkspaceAccessGuard(reflector, prismaMock);

    // Spoofed query workspaceId
    await expect(
      guard.canActivate(
        makeExecutionContext({
          user: { userId: 'attacker-owner-of-a' },
          params: { projectId: 'proj-ws-b' },
          query: { workspaceId: 'ws-a' },
        })
      )
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Spoofed body workspaceId
    await expect(
      guard.canActivate(
        makeExecutionContext({
          user: { userId: 'attacker-owner-of-a' },
          params: { projectId: 'proj-ws-b' },
          body: { workspaceId: 'ws-a' },
        })
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents concurrent refresh-token rotation from minting duplicate sessions and revokes token family', async () => {
    const jwtService = new JwtService({ secret: 'test-only-signing-secret-32-chars!!' });
    const rawRefresh = generateSecureToken(32);
    const tokenHash = hashOpaqueToken(rawRefresh);
    const revokedFamilies: string[] = [];

    const prismaMock: any = {
      session: {
        findUnique: vi.fn(async () => ({
          id: 'sess-1',
          userId: 'user-1',
          tokenFamily: 'fam-race',
          refreshTokenHash: tokenHash,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 86_400_000),
          user: {
            id: 'user-1',
            email: 'u@acme.io',
            displayName: 'User',
            avatarColor: '#6366F1',
            isActive: true,
          },
        })),
        // Simulate another concurrent request having already revoked this session row
        updateMany: vi.fn(async ({ where }: any) => {
          if (where.id) return { count: 0 };
          if (where.tokenFamily) revokedFamilies.push(where.tokenFamily);
          return { count: 1 };
        }),
        create: vi.fn(),
      },
      $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
    };

    const authService = new AuthService(prismaMock, jwtService);
    await expect(
      authService.rotateRefreshToken(rawRefresh, { ipAddress: '127.0.0.1' })
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revokedFamilies).toEqual(['fam-race']);
    expect(prismaMock.session.create).not.toHaveBeenCalled();
  });

  it('enforces CSRF protection on cookie refresh even when a dummy body refreshToken is supplied', async () => {
    const authServiceMock: any = { rotateRefreshToken: vi.fn() };
    const controller = new AuthController(authServiceMock);
    const resMock: any = { cookie: vi.fn() };

    await expect(
      controller.refresh(
        { refreshToken: 'attacker-dummy-body-value' },
        {
          cookies: { cr_refresh_token: 'victim-cookie-token' },
          headers: { origin: 'https://evil.example' },
          ip: '127.0.0.1',
        } as any,
        resMock
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authServiceMock.rotateRefreshToken).not.toHaveBeenCalled();
  });

  it('re-checks live DB role and session validity on Socket.IO graph updates and disconnects removed users', async () => {
    const jwtService = new JwtService({ secret: 'test-ws-secret-key-minimum-32-chars!!' });
    let dbRole: WorkspaceRole | null = WorkspaceRole.VIEWER;
    let sessionRevokedAt: Date | null = null;

    const prismaMock: any = {
      session: {
        findUnique: vi.fn(async () => ({
          userId: 'user-1',
          revokedAt: sessionRevokedAt,
          expiresAt: new Date(Date.now() + 86_400_000),
          user: { isActive: true },
        })),
      },
      project: {
        findUnique: vi.fn(async () => ({ id: 'proj-1', workspaceId: 'ws-1' })),
      },
      workspaceMember: {
        findUnique: vi.fn(async () => (dbRole ? { role: dbRole } : null)),
      },
    };
    const graphsServiceMock: any = { saveProjectGraph: vi.fn() };
    const loggerMock: any = { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

    const gateway = new CollaborationGateway(
      jwtService,
      prismaMock,
      graphsServiceMock,
      loggerMock
    );

    const socket: any = {
      id: 'sock-1',
      data: {
        userId: 'user-1',
        sessionId: 'sess-1',
        projectId: 'proj-1',
        workspaceId: 'ws-1',
        role: WorkspaceRole.EDITOR, // stale cached role!
      },
      emit: vi.fn(),
      disconnect: vi.fn(),
      leave: vi.fn(async () => {}),
      to: vi.fn(() => ({ emit: vi.fn() })),
    };

    // 1. Demoted to VIEWER in DB -> blocked despite cached EDITOR role
    const demotedRes = await gateway.handleGraphUpdate(socket, {
      expectedVersion: 1,
      nodes: [],
      edges: [],
    });
    expect(demotedRes.ok).toBe(false);
    expect(demotedRes.code).toBe('FORBIDDEN_READ_ONLY');
    expect(graphsServiceMock.saveProjectGraph).not.toHaveBeenCalled();

    // 2. Removed from workspace -> blocked and disconnected
    dbRole = null;
    const removedRes = await gateway.handleGraphUpdate(socket, {
      expectedVersion: 1,
      nodes: [],
      edges: [],
    });
    expect(removedRes.ok).toBe(false);
    expect(removedRes.code).toBe('FORBIDDEN');
    expect(socket.disconnect).toHaveBeenCalledWith(true);

    // 3. Revoked session -> blocked on sync:request and disconnected
    socket.data.projectId = 'proj-1';
    socket.disconnect.mockClear();
    sessionRevokedAt = new Date();
    const syncRes = await gateway.handleReconnectSync(socket);
    expect(syncRes.ok).toBe(false);
    expect(syncRes.code).toBe('UNAUTHORIZED');
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('rejects non-access JWT types on Socket.IO connection', async () => {
    const jwtService = new JwtService({ secret: 'test-ws-secret-key-minimum-32-chars!!' });
    const badToken = await jwtService.signAsync({
      sub: 'u1',
      sid: 's1',
      typ: 'refresh',
    });
    const prismaMock: any = { session: { findUnique: vi.fn() } };
    const gateway = new CollaborationGateway(
      jwtService,
      prismaMock,
      {} as any,
      { log: vi.fn() } as any
    );
    const socket: any = {
      handshake: { auth: { token: badToken }, headers: {} },
      data: {},
      emit: vi.fn(),
      disconnect: vi.fn(),
    };

    await gateway.handleConnection(socket);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    expect(prismaMock.session.findUnique).not.toHaveBeenCalled();
  });

  it('validates production environment variables and rejects weak/placeholder defaults', () => {
    const badErrors = validateBackendEnv({
      NODE_ENV: 'production',
      PORT: '4000',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/app',
      JWT_ACCESS_SECRET: 'local_dev_access_secret_replace_in_production_32chars',
      JWT_REFRESH_SECRET: 'CHANGE_ME_REFRESH_SECRET_MIN_32_CHARS',
      CORS_ORIGINS: '*',
      REDIS_PASSWORD: '',
    });
    expect(badErrors.length).toBeGreaterThanOrEqual(5);

    const goodErrors = validateBackendEnv({
      NODE_ENV: 'production',
      PORT: '4000',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/app?sslmode=require',
      JWT_ACCESS_SECRET: '9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e',
      JWT_REFRESH_SECRET: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0',
      CORS_ORIGINS: 'https://chainreaction.example.com',
      REDIS_PASSWORD: 'strong-redis-auth-value-123456',
    });
    expect(goodErrors).toEqual([]);
  });

  it('validates configurable Gemini model against supported non-deprecated models', () => {
    expect(resolveBackendGeminiModel('gemini-helium')).toBe('gemini-helium');
    expect(resolveBackendGeminiModel('gemini-4-hydrogen')).toBe('gemini-4-hydrogen');
    expect(resolveBackendGeminiModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(resolveBackendGeminiModel('gemini-1.5-flash')).toBe('gemini-4-hydrogen');
    expect(resolveBackendGeminiModel('gemini-2.0-flash')).toBe('gemini-4-hydrogen');
    expect(resolveBackendGeminiModel('gemini-pro')).toBe('gemini-4-hydrogen');
  });

  it('redacts sensitive tokens, API keys, and passwords from server logs', () => {
    const redacted = redactSensitiveText(
      'Authorization: Bearer eyJhbGciOi.abc.def password=SuperSecret123 apiKey: "AIzaSyDummyKey12345678901234567890"'
    );
    expect(redacted).not.toContain('eyJhbGciOi');
    expect(redacted).not.toContain('SuperSecret123');
    expect(redacted).not.toContain('AIzaSyDummyKey');
    expect(redacted).toContain('[REDACTED]');
  });

  it('prevents concurrent double-acceptance of workspace invitations', async () => {
    const prismaMock: any = {
      workspaceInvitation: {
        findUnique: vi.fn(async () => ({
          id: 'inv-1',
          workspaceId: 'ws-1',
          email: 'sre@acme.io',
          role: WorkspaceRole.EDITOR,
          acceptedAt: null,
          expiresAt: new Date(Date.now() + 86_400_000),
          workspace: { name: 'Core' },
        })),
        updateMany: vi.fn(async () => ({ count: 0 })),
      },
      workspaceMember: { upsert: vi.fn() },
      $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
    };

    const service = new WorkspacesService(prismaMock);
    await expect(
      service.acceptInvitation('user-1', 'sre@acme.io', 'valid-raw-token-string')
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.workspaceMember.upsert).not.toHaveBeenCalled();
  });
});
