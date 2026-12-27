import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import Redis from 'ioredis';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.service';

interface ReadinessSnapshot {
  status: 'ready' | 'degraded';
  checks: {
    database: 'ok' | 'unavailable';
    redis: 'ok' | 'unavailable';
    aiConfigured: boolean;
  };
  timestamp: string;
}

const READINESS_CACHE_TTL_MS = 5_000;

@ApiTags('Health')
@Controller('health')
export class HealthController {
  private cachedReadiness: { snapshot: ReadinessSnapshot; expiresAt: number } | null =
    null;
  private inFlightReadiness: Promise<ReadinessSnapshot> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe for ChainReaction API' })
  live() {
    return {
      status: 'ok',
      service: 'chainreaction-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking PostgreSQL and Redis connectivity' })
  async ready(): Promise<ReadinessSnapshot> {
    const now = Date.now();
    if (this.cachedReadiness && this.cachedReadiness.expiresAt > now) {
      return this.cachedReadiness.snapshot;
    }

    if (!this.inFlightReadiness) {
      this.inFlightReadiness = this.probeDependencies()
        .then((snapshot) => {
          this.cachedReadiness = {
            snapshot,
            expiresAt: Date.now() + READINESS_CACHE_TTL_MS,
          };
          return snapshot;
        })
        .finally(() => {
          this.inFlightReadiness = null;
        });
    }

    return this.inFlightReadiness;
  }

  private async probeDependencies(): Promise<ReadinessSnapshot> {
    let database: 'ok' | 'unavailable' = 'ok';
    let redis: 'ok' | 'unavailable' = 'ok';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'unavailable';
    }

    const redisClient = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: Number(process.env.REDIS_PORT || 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
      connectTimeout: 1500,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    redisClient.on('error', () => {
      // Connection errors are handled by the try/catch below
    });

    try {
      await redisClient.connect();
      await redisClient.ping();
    } catch {
      redis = 'unavailable';
    } finally {
      redisClient.disconnect();
    }

    const healthy = database === 'ok' && redis === 'ok';
    return {
      status: healthy ? 'ready' : 'degraded',
      checks: {
        database,
        redis,
        aiConfigured: Boolean(
          process.env.GEMINI_API_KEY &&
            process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ),
      },
      timestamp: new Date().toISOString(),
    };
  }
}
