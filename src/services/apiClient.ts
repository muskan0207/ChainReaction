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
let tokenGeneration = 0;
let inFlightRefresh: Promise<boolean> | null = null;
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
    tokenGeneration += 1;
    inMemoryAccessToken = null;
    inFlightRefresh = null;
    return;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend API URL must use http:// or https://.');
  }
  if (trimmed !== configuredBaseUrl) {
    tokenGeneration += 1;
    inFlightRefresh = null;
  }
  configuredBaseUrl = trimmed;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  tokenGeneration += 1;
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

async function performTokenRefresh(): Promise<boolean> {
  if (!configuredBaseUrl) return false;
  const startGen = tokenGeneration;
  const startBaseUrl = configuredBaseUrl;
  try {
    const res = await fetch(`${startBaseUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({}),
    });
    // Discard stale refresh results if user logged out, switched accounts, or changed backend URL
    if (startGen !== tokenGeneration || startBaseUrl !== configuredBaseUrl) {
      return false;
    }
    if (!res.ok) {
      inMemoryAccessToken = null;
      return false;
    }
    const data = await res.json();
    if (startGen !== tokenGeneration || startBaseUrl !== configuredBaseUrl) {
      return false;
    }
    if (typeof data.accessToken === 'string' && data.accessToken.length > 0) {
      inMemoryAccessToken = data.accessToken;
      return true;
    }
    inMemoryAccessToken = null;
    return false;
  } catch {
    return false;
  }
}

export function attemptTokenRefresh(): Promise<boolean> {
  if (!configuredBaseUrl) return Promise.resolve(false);
  if (!inFlightRefresh) {
    const currentRefresh = performTokenRefresh().finally(() => {
      if (inFlightRefresh === currentRefresh) {
        inFlightRefresh = null;
      }
    });
    inFlightRefresh = currentRefresh;
  }
  return inFlightRefresh;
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
  const sentToken = inMemoryAccessToken;
  if (sentToken) {
    headers.set('Authorization', `Bearer ${sentToken}`);
  }

  const execute = () =>
    fetch(`${configuredBaseUrl}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });

  let response = await execute();

  if (response.status === 401 && !options.skipAuthRefresh) {
    // If another concurrent request already rotated the access token since we sent this request,
    // retry directly with the fresh token instead of issuing another refresh.
    const alreadyRotated =
      Boolean(inMemoryAccessToken) && inMemoryAccessToken !== sentToken;
    const refreshed = alreadyRotated ? true : await attemptTokenRefresh();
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
