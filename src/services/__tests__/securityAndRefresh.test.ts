// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  getAccessToken,
  setAccessToken,
  setApiBaseUrl,
} from '../apiClient';
import { parseAndValidateImport } from '../graphValidation';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Frontend Security & Refresh Concurrency', () => {
  beforeEach(() => {
    setApiBaseUrl('http://localhost:4000/api/v1');
    setAccessToken('expired-access-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
    setApiBaseUrl('');
  });

  it('coordinates concurrent 401 responses into a single-flight token refresh', async () => {
    let refreshCalls = 0;
    let resolveRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      resolveRefresh = resolve;
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get('Authorization');

      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await refreshGate;
        return makeJsonResponse({ accessToken: 'fresh-access-token' }, 200);
      }

      if (auth === 'Bearer expired-access-token') {
        return makeJsonResponse({ message: 'Expired' }, 401);
      }
      if (auth === 'Bearer fresh-access-token') {
        return makeJsonResponse({ ok: true, url }, 200);
      }
      return makeJsonResponse({ message: 'Unauthorized' }, 401);
    });

    const p1 = apiRequest<{ ok: boolean; url: string }>('/workspaces/ws-1/projects');
    const p2 = apiRequest<{ ok: boolean; url: string }>('/users/me');
    const p3 = apiRequest<{ ok: boolean; url: string }>('/workspaces/ws-1/members');

    // Give all three initial requests time to receive 401 and enter refresh
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 15));

    resolveRefresh();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    expect(refreshCalls).toBe(1);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(true);
    expect(getAccessToken()).toBe('fresh-access-token');
    expect(fetchMock).toHaveBeenCalled();
  });

  it('discards an in-flight token refresh if the user logs out before it resolves', async () => {
    let resolveRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      resolveRefresh = resolve;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        await refreshGate;
        return makeJsonResponse({ accessToken: 'zombie-token' }, 200);
      }
      return makeJsonResponse({ message: 'Expired' }, 401);
    });

    const requestPromise = apiRequest('/users/me').catch(() => 'failed-as-expected');
    await new Promise((r) => setTimeout(r, 15));

    // User logs out while refresh is still in flight
    setAccessToken(null);
    resolveRefresh();

    await requestPromise;
    expect(getAccessToken()).toBeNull();
  });

  it('sanitizes imported JSON against prototype pollution, dangerous URI schemes, and oversized fields', () => {
    const metadata: Record<string, string> = {};
    for (let i = 0; i < 40; i += 1) {
      metadata[`key_${i}`] = `value_${i}`;
    }
    metadata.badJs = 'javascript:alert(1)';
    metadata.badData = 'data:text/html,<script>alert(1)</script>';
    metadata.safeRegion = 'us-east-1';

    const payload = `{"schemaVersion":2,"project":{"name":"Imported","domain":"software","nodes":[{"id":"n1","position":{"x":10,"y":20},"data":{"label":"${'A'.repeat(200)}","category":"database","description":"${'D'.repeat(800)}","customMetadata":${JSON.stringify(metadata)}}},{"id":"n2","position":{"x":100,"y":20},"data":{"label":"API","category":"api-service"}}],"edges":[{"id":"e1","source":"n1","target":"n2","label":"${'L'.repeat(150)}"}],"__proto__":{"polluted":true}}}`;

    const parsed = parseAndValidateImport(payload);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(parsed.projects).toHaveLength(1);
    const node = parsed.projects[0].nodes[0];
    expect(node.data.label.length).toBe(120);
    expect(node.data.description.length).toBe(500);
    expect(Object.keys(node.data.customMetadata ?? {}).length).toBeLessThanOrEqual(30);
    expect(node.data.customMetadata?.badJs).toBeUndefined();
    expect(node.data.customMetadata?.badData).toBeUndefined();
    expect(parsed.projects[0].edges[0].label?.length).toBe(80);
  });

  it('rejects oversized JSON import strings exceeding 2 MB', () => {
    const huge = `{"name":"x","pad":"${'a'.repeat(2 * 1024 * 1024 + 10)}"}`;
    expect(() => parseAndValidateImport(huge)).toThrow(/2 MB/i);
  });
});
