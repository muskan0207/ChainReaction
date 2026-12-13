/**
 * Production HTTP client for the ChainReaction NestJS + PostgreSQL API.
 * Security: Access tokens are held strictly in JavaScript memory (never localStorage),
 * and refresh tokens are rotated via HttpOnly cookies with credentials: 'include'.
 */

export interface ApiErrorPayload {
  statusCode: number;
  code?: string;
  message: string | string[];
  details?: Record<string, unknown>;
}

export class ApiRequestError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(payload: ApiErrorPayload) {
    const msg = Array.isArray(payload.message)
      ? payload.message.join('; ')
      : payload.message || 'Request failed';
    super(msg);
    this.name = 'ApiRequestError';
    this.statusCode = payload.statusCode;
    this.code = payload.code || 'API_ERROR';
    this.details = payload.details;
  }
}

let inMemoryAccessToken: string | null = null;
let configuredBaseUrl: string = (
  import.meta.env.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

export function getApiBaseUrl(): string {
  return configuredBaseUrl;
}

export function setApiBaseUrl(url: string): void {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) {
    configuredBaseUrl = '';
    return;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend API URL must use http:// or https://.');
  }
  configuredBaseUrl = trimmed;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export interface BackendHealthStatus {
  reachable: boolean;
  status: 'ready' | 'degraded' | 'unreachable';
  database: 'ok' | 'unavailable' | 'unknown';
  redis: 'ok' | 'unavailable' | 'unknown';
  aiConfigured: boolean;
  checkedAt: string;
}

export async function probeBackendHealth(baseUrl = configuredBaseUrl): Promise<BackendHealthStatus> {
  const checkedAt = new Date().toISOString();
  if (!baseUrl) {
    return {
      reachable: false,
      status: 'unreachable',
      database: 'unknown',
      redis: 'unknown',
      aiConfigured: false,
      checkedAt,
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${baseUrl}/health/ready`, {
      method: 'GET',
      credentials: 'include',
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (!res.ok) {
      return {
        reachable: false,
        status: 'unreachable',
        database: 'unknown',
        redis: 'unknown',
        aiConfigured: false,
        checkedAt,
      };
    }

    const data = await res.json();
    return {
      reachable: true,
      status: data.status === 'ready' ? 'ready' : 'degraded',
      database: data.checks?.database === 'ok' ? 'ok' : 'unavailable',
      redis: data.checks?.redis === 'ok' ? 'ok' : 'unavailable',
      aiConfigured: Boolean(data.checks?.aiConfigured),
      checkedAt,
    };
  } catch {
    return {
      reachable: false,
      status: 'unreachable',
      database: 'unknown',
      redis: 'unknown',
      aiConfigured: false,
      checkedAt,
    };
  }
}

async function attemptTokenRefresh(): Promise<boolean> {
  if (!configuredBaseUrl) return false;
  try {
    const res = await fetch(`${configuredBaseUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      inMemoryAccessToken = null;
      return false;
    }
    const data = await res.json();
    if (typeof data.accessToken === 'string') {
      inMemoryAccessToken = data.accessToken;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  if (!configuredBaseUrl) {
    throw new ApiRequestError({
      statusCode: 503,
      code: 'BACKEND_NOT_CONFIGURED',
      message: 'NestJS backend URL is not configured. Running in Local Preview Adapter mode.',
    });
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const execute = () =>
    fetch(`${configuredBaseUrl}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });

  let response = await execute();

  if (response.status === 401 && !options.skipAuthRefresh) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed && inMemoryAccessToken) {
      headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
      response = await execute();
    }
  }

  if (!response.ok) {
    let payload: ApiErrorPayload = {
      statusCode: response.status,
      message: `API request failed (${response.status}).`,
    };
    try {
      const errJson = await response.json();
      payload = {
        statusCode: response.status,
        code: errJson.code,
        message: errJson.message || errJson.error || payload.message,
        details: errJson.details,
      };
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiRequestError(payload);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}
