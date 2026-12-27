import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { escapeCsvCell, sanitizeMetadata, sanitizeText } from '../src/common/sanitize.util';
import {
  sanitizeGraphProposal,
  sanitizeTopologySuggestions,
} from '../src/modules/ai/ai.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import {
  generateSecureToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from '../src/modules/auth/password.util';
import { HealthController } from '../src/modules/health/health.controller';

describe('Backend Auth & Security Primitives', () => {
  it('hashes passwords with unique scrypt salts and verifies in constant time', async () => {
    const hash1 = await hashPassword('CorrectHorseBatteryStaple!2026');
    const hash2 = await hashPassword('CorrectHorseBatteryStaple!2026');

    expect(hash1).toMatch(/^scrypt\$[a-f0-9]+\$[a-f0-9]+$/);
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword('CorrectHorseBatteryStaple!2026', hash1)).toBe(true);
    expect(await verifyPassword('WrongPassword!2026', hash1)).toBe(false);
  });

  it('rotates refresh tokens and revokes the entire token family upon reuse detection', async () => {
    const jwtService = new JwtService({ secret: 'test-only-ephemeral-signing-key-32chars' });
    const rawRefresh = generateSecureToken(32);
    const tokenHash = hashOpaqueToken(rawRefresh);

    const sessions = new Map<string, any>([
      [
        tokenHash,
        {
          id: 'sess-1',
          userId: 'user-1',
          tokenFamily: 'fam-abc',
          refreshTokenHash: tokenHash,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 86_400_000),
          user: {
            id: 'user-1',
            email: 'architect@acme.io',
            displayName: 'Maya',
            avatarColor: '#6366F1',
            isActive: true,
          },
        },
      ],
    ]);

    const revokedFamilies: string[] = [];

    const prismaMock: any = {
      session: {
        findUnique: vi.fn(async ({ where }: any) => sessions.get(where.refreshTokenHash) ?? null),
        updateMany: vi.fn(async ({ where, data }: any) => {
          let count = 0;
          if (where.tokenFamily) {
            revokedFamilies.push(where.tokenFamily);
            for (const s of sessions.values()) {
              if (
                s.tokenFamily === where.tokenFamily &&
                (where.revokedAt !== null || s.revokedAt === null)
              ) {
                Object.assign(s, data);
                count += 1;
              }
            }
          } else if (where.id) {
            for (const s of sessions.values()) {
              const matchesRevoked = where.revokedAt !== null || s.revokedAt === null;
              const matchesExpiry =
                !where.expiresAt?.gt || s.expiresAt.getTime() > where.expiresAt.gt.getTime();
              if (s.id === where.id && matchesRevoked && matchesExpiry) {
                Object.assign(s, data);
                count += 1;
              }
            }
          }
          return { count };
        }),
        update: vi.fn(async ({ where, data }: any) => {
          for (const s of sessions.values()) {
            if (s.id === where.id) Object.assign(s, data);
          }
        }),
        create: vi.fn(async ({ data }: any) => {
          const created = { id: `sess-${sessions.size + 1}`, ...data, revokedAt: null };
          sessions.set(data.refreshTokenHash, { ...created, user: sessions.get(tokenHash).user });
          return created;
        }),
      },
      workspaceMember: {
        findMany: vi.fn(async () => [
          {
            role: 'OWNER',
            workspace: { id: 'ws-1', name: 'Core', slug: 'core' },
          },
        ]),
      },
      $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
    };

    const authService = new AuthService(prismaMock, jwtService);

    // 1. Valid rotation issues a new refresh token and revokes the old one
    const rotated = await authService.rotateRefreshToken(rawRefresh, {
      userAgent: 'vitest',
      ipAddress: '127.0.0.1',
    });
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(rawRefresh);

    // 2. Replaying the already-rotated refresh token triggers family-wide revocation
    await expect(
      authService.rotateRefreshToken(rawRefresh, { userAgent: 'attacker' })
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revokedFamilies).toContain('fam-abc');
  });

  it('sanitizes HTML tags, dangerous URI schemes, and CSV spreadsheet formulas', () => {
    expect(sanitizeText('<script>alert(1)</script>API Gateway', 100)).toBe('alert(1)API Gateway');
    expect(sanitizeMetadata({ link: 'javascript:alert(1)', region: 'us-east-1' })).toEqual({
      region: 'us-east-1',
    });
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(escapeCsvCell('+SUM(A1:A5)')).toBe(`'+SUM(A1:A5)`);
    expect(escapeCsvCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
  });

  it('sanitizes untrusted AI graph proposals and strips fabricated node references', () => {
    const proposal = sanitizeGraphProposal({
      projectName: '<script>evil()</script>Core Mesh',
      summary: 'Summary',
      nodes: [
        {
          key: 'api_1',
          label: '<b>API</b>',
          category: 'not-a-valid-category',
          criticalityScore: 99,
          failureProbability: -20,
          recoveryTimeMinutes: 99999,
        },
        {
          key: 'db_1',
          label: 'Postgres',
          category: 'database',
          criticalityScore: 5,
        },
      ],
      edges: [
        { sourceKey: 'api_1', targetKey: 'api_1', dependencyType: 'sync' }, // self-loop stripped
        { sourceKey: 'api_1', targetKey: 'ghost_node', dependencyType: 'sync' }, // dangling stripped
        {
          sourceKey: 'api_1',
          targetKey: 'db_1',
          dependencyType: 'injected-type',
          propagationProbability: 500,
        },
        { sourceKey: 'api_1', targetKey: 'db_1', dependencyType: 'sync' }, // duplicate stripped
      ],
    });

    expect(proposal.projectName).toBe('evil()Core Mesh');
    expect(proposal.nodes).toHaveLength(2);
    expect(proposal.nodes[0].category).toBe('custom-component');
    expect(proposal.nodes[0].criticalityScore).toBe(5);
    expect(proposal.nodes[0].failureProbability).toBe(0);
    expect(proposal.nodes[0].recoveryTimeMinutes).toBe(1440);
    expect(proposal.edges).toHaveLength(1);
    expect(proposal.edges[0].dependencyType).toBe('sync');
    expect(proposal.edges[0].propagationProbability).toBe(100);

    const suggestions = sanitizeTopologySuggestions(
      {
        summary: 'Audit',
        missingDependencies: [
          { sourceId: 'api_1', targetId: 'db_1', label: 'SQL' },
          { sourceId: 'api_1', targetId: 'nonexistent', label: 'Fake' },
          { sourceId: 'api_1', targetId: 'api_1', label: 'SelfLoop' },
        ],
        suggestedScenarios: [
          { name: 'Valid', triggerNodeIds: ['api_1', 'ghost'], failureMode: 'invalid-mode', severity: 5 },
          { name: 'Empty', triggerNodeIds: ['ghost'], failureMode: 'partition', severity: 1 },
        ],
      },
      new Set(['api_1', 'db_1'])
    );

    expect(suggestions.missingDependencies).toHaveLength(1);
    expect(suggestions.suggestedScenarios).toHaveLength(1);
    expect(suggestions.suggestedScenarios[0].triggerNodeIds).toEqual(['api_1']);
    expect(suggestions.suggestedScenarios[0].failureMode).toBe('complete-outage');
    expect(suggestions.suggestedScenarios[0].severity).toBe(1);
  });

  it('blocks cross-site cookie refresh without trusted Origin or X-Requested-With header', async () => {
    const authServiceMock: any = {
      rotateRefreshToken: vi.fn(async () => ({
        accessToken: 'fresh-jwt',
        refreshToken: 'fresh-refresh',
        sessionId: 'sess-2',
        user: { id: 'u1', email: 'a@b.io', displayName: 'A', avatarColor: '#6366F1' },
        workspaces: [],
      })),
    };
    const controller = new AuthController(authServiceMock);
    const resMock: any = { cookie: vi.fn() };

    // Untrusted cross-site origin without X-Requested-With -> ForbiddenException
    await expect(
      controller.refresh(
        {},
        {
          cookies: { cr_refresh_token: 'cookie-tok' },
          headers: { origin: 'https://evil.example' },
          ip: '127.0.0.1',
        } as any,
        resMock
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authServiceMock.rotateRefreshToken).not.toHaveBeenCalled();

    // Legitimate X-Requested-With header -> allowed
    const ok = await controller.refresh(
      {},
      {
        cookies: { cr_refresh_token: 'cookie-tok' },
        headers: { 'x-requested-with': 'XMLHttpRequest' },
        ip: '127.0.0.1',
      } as any,
      resMock
    );
    expect(ok.accessToken).toBe('fresh-jwt');
    expect(authServiceMock.rotateRefreshToken).toHaveBeenCalledTimes(1);
  });

  it('caches and deduplicates public /health/ready dependency probes', async () => {
    const prismaMock: any = {
      $queryRaw: vi.fn(async () => [{ '?column?': 1 }]),
    };
    const controller = new HealthController(prismaMock);

    // Fire 3 concurrent calls; Prisma should only be queried once thanks to in-flight deduplication + TTL cache
    const [r1, r2, r3] = await Promise.all([
      controller.ready(),
      controller.ready(),
      controller.ready(),
    ]);
    expect(r1.timestamp).toBe(r2.timestamp);
    expect(r2.timestamp).toBe(r3.timestamp);
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
