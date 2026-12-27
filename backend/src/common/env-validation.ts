/**
 * Startup environment validation for the ChainReaction NestJS backend.
 * Rejects missing, weak, or placeholder secrets and insecure defaults in production.
 */

const PLACEHOLDER_PATTERNS = [
  /change[_-]?me/i,
  /local[_-]?dev/i,
  /replace[_-]?in[_-]?production/i,
  /my[_-]?secret/i,
  /example/i,
  /placeholder/i,
];

export function isWeakOrPlaceholderSecret(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(trimmed));
}

export function validateBackendEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const errors: string[] = [];
  const isProd = env.NODE_ENV === 'production';

  const port = Number(env.PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be a valid TCP port between 1 and 65535.');
  }

  const dbUrl = env.DATABASE_URL?.trim();
  if (dbUrl) {
    try {
      const parsed = new URL(dbUrl);
      if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
        errors.push('DATABASE_URL must use the postgresql:// or postgres:// protocol.');
      }
      if (isProd && env.DB_ALLOW_INSECURE_SSL !== 'true') {
        const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
        if (!sslMode || sslMode === 'disable' || sslMode === 'allow' || sslMode === 'prefer') {
          errors.push(
            'Production DATABASE_URL must enforce TLS (e.g. sslmode=require or verify-full). Set DB_ALLOW_INSECURE_SSL=true only for isolated private networks.'
          );
        }
      }
    } catch {
      errors.push('DATABASE_URL is not a valid URL.');
    }
  } else if (isProd && env.SKIP_DB_CONNECT !== 'true') {
    errors.push('DATABASE_URL is required in production.');
  }

  if (isProd) {
    const accessSecret = env.JWT_ACCESS_SECRET?.trim();
    const refreshSecret = env.JWT_REFRESH_SECRET?.trim();

    if (isWeakOrPlaceholderSecret(accessSecret)) {
      errors.push(
        'JWT_ACCESS_SECRET must be set to a unique random secret (at least 32 characters, no placeholder defaults) in production.'
      );
    }
    if (isWeakOrPlaceholderSecret(refreshSecret)) {
      errors.push(
        'JWT_REFRESH_SECRET must be set to a unique random secret (at least 32 characters, no placeholder defaults) in production.'
      );
    }
    if (accessSecret && refreshSecret && accessSecret === refreshSecret) {
      errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production.');
    }

    const corsRaw = env.CORS_ORIGINS?.trim() || '';
    const origins = corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (origins.length === 0) {
      errors.push('CORS_ORIGINS must list explicit trusted origin(s) in production.');
    } else if (origins.some((o) => o === '*')) {
      errors.push('CORS_ORIGINS must not contain wildcard "*" when credentials are enabled.');
    }

    if (env.DISABLE_REDIS_QUEUE !== 'true' && env.REDIS_ALLOW_NO_AUTH !== 'true') {
      if (!env.REDIS_PASSWORD?.trim()) {
        errors.push(
          'REDIS_PASSWORD is required in production when Redis queues are enabled. Set REDIS_ALLOW_NO_AUTH=true only for isolated private networks.'
        );
      }
    }
  }

  return errors;
}

export function assertValidBackendEnv(env: NodeJS.ProcessEnv = process.env): void {
  const errors = validateBackendEnv(env);
  if (errors.length > 0) {
    throw new Error(
      `Invalid backend environment configuration:\n- ${errors.join('\n- ')}`
    );
  }
}
