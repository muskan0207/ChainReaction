import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const SUPPORTED_GEMINI_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

export function resolveGeminiModel(envModel = process.env.GEMINI_MODEL): string {
  const candidate = envModel?.trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if (SUPPORTED_GEMINI_MODELS.has(candidate)) return candidate;
  console.warn(
    `Unsupported GEMINI_MODEL "${candidate}". Falling back to "${DEFAULT_GEMINI_MODEL}".`
  );
  return DEFAULT_GEMINI_MODEL;
}

const GEMINI_MODEL = resolveGeminiModel();

const CANONICAL_CATEGORIES = new Set([
  'api-service',
  'database',
  'server',
  'auth-service',
  'cloud-service',
  'payment-gateway',
  'cache',
  'message-queue',
  'external-service',
  'human-resource',
  'supplier',
  'infrastructure',
  'custom-component',
]);

const VALID_DEPENDENCY_TYPES = new Set([
  'sync',
  'async',
  'data',
  'physical',
  'operational',
]);

const VALID_FAILURE_MODES = new Set([
  'complete-outage',
  'degraded-latency',
  'capacity-drop',
  'partition',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Bounded sliding-window rate limiters & concurrency guard for /api/ai/*
const rateBuckets = new Map<string, number[]>();
const globalTimestamps: number[] = [];
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_IP = 15;
const RATE_MAX_GLOBAL = 60;
const MAX_TRACKED_IPS = 5_000;
const MAX_CONCURRENT_AI_CALLS = 4;
let activeAiCalls = 0;

function pruneRateBuckets(now: number): void {
  for (const [key, list] of rateBuckets.entries()) {
    const fresh = list.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (fresh.length === 0) {
      rateBuckets.delete(key);
    } else if (fresh.length !== list.length) {
      rateBuckets.set(key, fresh);
    }
  }
  while (rateBuckets.size > MAX_TRACKED_IPS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    rateBuckets.delete(oldestKey);
  }
}

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isTrustedOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (typeof originHeader !== 'string' || !originHeader) {
    // Non-browser or same-origin requests without Origin still require X-Requested-With
    return true;
  }
  try {
    const originUrl = new URL(originHeader);
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '';
    const requestHost = forwardedHost || req.headers.host || '';
    if (requestHost && originUrl.host === requestHost) {
      return true;
    }
    const configuredOrigins = (process.env.CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && s !== '*');
    if (configuredOrigins.includes(originHeader)) {
      return true;
    }
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).origin === originUrl.origin) return true;
      } catch {
        // Ignore malformed APP_URL
      }
    }
    return false;
  } catch {
    return false;
  }
}

function requireAiAccess(req: Request, res: Response, next: NextFunction): void {
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith !== 'string' || xRequestedWith.toLowerCase() !== 'xmlhttprequest') {
    res.status(403).json({
      error: 'Cross-site AI request blocked: missing X-Requested-With header.',
      code: 'CSRF_BLOCKED',
    });
    return;
  }

  if (!isTrustedOrigin(req)) {
    res.status(403).json({
      error: 'Cross-origin AI request blocked.',
      code: 'ORIGIN_BLOCKED',
    });
    return;
  }

  const configuredToken = process.env.AI_ACCESS_TOKEN?.trim();
  if (configuredToken) {
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    if (!bearerToken || !constantTimeTokenMatch(bearerToken, configuredToken)) {
      res.status(401).json({
        error: 'Authentication required to use AI endpoints.',
        code: 'AI_UNAUTHORIZED',
      });
      return;
    }
    next();
    return;
  }

  // Fail closed in production unless AI_ACCESS_TOKEN or explicit ALLOW_PUBLIC_AI_PREVIEW=true is configured
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_PUBLIC_AI_PREVIEW !== 'true'
  ) {
    res.status(401).json({
      error:
        'AI preview endpoints are disabled in production without AI_ACCESS_TOKEN. Use the authenticated backend API (/api/v1/ai/*) or configure AI_ACCESS_TOKEN.',
      code: 'AI_AUTH_REQUIRED',
    });
    return;
  }

  next();
}

function aiRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  pruneRateBuckets(now);

  while (globalTimestamps.length > 0 && now - globalTimestamps[0] >= RATE_WINDOW_MS) {
    globalTimestamps.shift();
  }
  if (globalTimestamps.length >= RATE_MAX_GLOBAL) {
    res.status(429).json({
      error: 'Global AI request quota reached. Please wait a minute before trying again.',
      code: 'GLOBAL_RATE_LIMITED',
    });
    return;
  }

  const recent = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_PER_IP) {
    res.status(429).json({
      error: 'Too many AI requests. Please wait a minute before trying again.',
      code: 'RATE_LIMITED',
    });
    return;
  }

  if (activeAiCalls >= MAX_CONCURRENT_AI_CALLS) {
    res.status(429).json({
      error: 'AI analysis is currently busy. Please retry shortly.',
      code: 'AI_BUSY',
    });
    return;
  }

  recent.push(now);
  rateBuckets.set(ip, recent);
  globalTimestamps.push(now);
  activeAiCalls += 1;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      activeAiCalls = Math.max(0, activeAiCalls - 1);
    }
  };
  res.on('finish', release);
  res.on('close', release);
  next();
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, num));
}

function safeString(v: unknown, maxLen: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, maxLen);
}

async function generateJsonWithRetry<T>(
  ai: GoogleGenAI,
  params: {
    systemInstruction: string;
    contents: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<T> {
  let lastError: unknown;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Model returned an empty response.');
      }
      return JSON.parse(rawText) as T;
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const retryable = status === 429 || status === 503 || status === 500;
      if (retryable && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
        continue;
      }
      break;
    }
  }
  throw lastError;
}

function handleGeminiError(err: unknown, res: Response): void {
  const message =
    err instanceof Error ? err.message : 'Unexpected error communicating with Gemini.';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 500;

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    res.status(429).json({
      error:
        'Gemini rate limit or quota reached. Please wait briefly or check your Gemini API tier in Settings > Secrets.',
      code: 'RESOURCE_EXHAUSTED',
    });
    return;
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
    res.status(403).json({
      error:
        'Gemini credentials were rejected. Verify GEMINI_API_KEY in Settings > Secrets. All deterministic simulation tools remain available.',
      code: 'AUTH_ERROR',
    });
    return;
  }

  res.status(502).json({
    error: 'AI analysis could not be completed due to an upstream error. Deterministic simulation remains unaffected.',
    code: 'AI_UPSTREAM_ERROR',
  });
}

async function createServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' http://localhost:4000 http://127.0.0.1:4000 ws://localhost:4000 ws://127.0.0.1:4000 https: wss:;"
      );
    }
    next();
  });
  app.use('/api/ai', express.json({ limit: '64kb' }));
  app.use(express.json({ limit: '512kb' }));

  // 0. Preview Server Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'chainreaction-preview-gateway',
      persistenceAdapter: 'local-browser-preview',
      aiConfigured: Boolean(getGeminiClient()),
      timestamp: new Date().toISOString(),
    });
  });

  // 1. AI Configuration Status
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const client = getGeminiClient();
    const authRequired =
      Boolean(process.env.AI_ACCESS_TOKEN?.trim()) ||
      (isProd && process.env.ALLOW_PUBLIC_AI_PREVIEW !== 'true');
    res.json({
      configured: Boolean(client),
      authRequired,
      model: resolveGeminiModel(),
    });
  });

  // 2. Natural Language -> Validated Dependency Graph Proposal
  app.post('/api/ai/generate-graph', requireAiAccess, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI is not configured in this environment. Set GEMINI_API_KEY in Settings > Secrets to enable AI graph generation.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const prompt = safeString(req.body?.prompt, 2400);
    const domain = safeString(req.body?.domain, 40, 'software');
    if (prompt.length < 8) {
      res.status(400).json({
        error: 'Please provide a brief system description (at least 8 characters).',
      });
      return;
    }

    try {
      const schema = {
        type: Type.OBJECT,
        properties: {
          projectName: { type: Type.STRING },
          summary: { type: Type.STRING },
          assumptions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          nodes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                label: { type: Type.STRING },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
                criticalityScore: { type: Type.INTEGER },
                failureProbability: { type: Type.NUMBER },
                recoveryTimeMinutes: { type: Type.NUMBER },
                operationalCostPerHour: { type: Type.NUMBER },
                region: { type: Type.STRING },
              },
              required: ['key', 'label', 'category', 'description', 'criticalityScore'],
            },
          },
          edges: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceKey: { type: Type.STRING },
                targetKey: { type: Type.STRING },
                label: { type: Type.STRING },
                dependencyType: { type: Type.STRING },
                strengthScore: { type: Type.INTEGER },
                propagationProbability: { type: Type.NUMBER },
                propagationDelayMinutes: { type: Type.NUMBER },
                required: { type: Type.BOOLEAN },
                description: { type: Type.STRING },
              },
              required: ['sourceKey', 'targetKey', 'dependencyType', 'strengthScore', 'required'],
            },
          },
        },
        required: ['projectName', 'summary', 'nodes', 'edges'],
      };

      const raw = await generateJsonWithRetry<{
        projectName: string;
        summary: string;
        assumptions?: string[];
        nodes: Array<Record<string, unknown>>;
        edges: Array<Record<string, unknown>>;
      }>(ai, {
        systemInstruction:
          'You are a systems resilience architect for ChainReaction. Convert natural language architecture descriptions into a clean, realistic directed dependency graph. CRITICAL DIRECTION RULE: Edge sourceKey -> targetKey means targetKey DEPENDS ON sourceKey, and failures propagate FROM sourceKey TO targetKey (e.g. Database -> API Service -> Web Frontend). Use only these exact node categories: api-service, database, server, auth-service, cloud-service, payment-gateway, cache, message-queue, external-service, human-resource, supplier, infrastructure, custom-component. Use only these dependencyType values: sync, async, data, physical, operational. Generate 5 to 14 well-connected nodes with realistic user-estimated MTTR (minutes), failureProbability (1-40%), operationalCostPerHour (USD), and meaningful directed edges without self-loops or duplicates.',
        contents: `Domain hint: ${domain}\n\nSystem description:\n${prompt}`,
        responseSchema: schema,
      });

      // Strict server-side sanitization & validation
      const keySet = new Set<string>();
      const validatedNodes = (Array.isArray(raw.nodes) ? raw.nodes : [])
        .slice(0, 20)
        .map((n, idx) => {
          const rawKey = safeString(n.key, 60, `n_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
          const key = keySet.has(rawKey) ? `${rawKey}_${idx + 1}` : rawKey;
          keySet.add(key);
          const rawCat = safeString(n.category, 40, 'custom-component');
          const category = CANONICAL_CATEGORIES.has(rawCat) ? rawCat : 'custom-component';
          return {
            key,
            label: safeString(n.label, 80, `Component ${idx + 1}`),
            category,
            description: safeString(n.description, 260, 'Proposed architecture component.'),
            criticalityScore: Math.round(clamp(n.criticalityScore, 1, 5, 3)),
            failureProbability: Math.round(clamp(n.failureProbability, 0, 100, 8)),
            recoveryTimeMinutes: Math.round(clamp(n.recoveryTimeMinutes, 1, 1440, 30)),
            operationalCostPerHour: Math.round(clamp(n.operationalCostPerHour, 0, 1_000_000, 450)),
            region: safeString(n.region, 40, ''),
          };
        });

      const edgePairSet = new Set<string>();
      const validatedEdges = (Array.isArray(raw.edges) ? raw.edges : [])
        .slice(0, 45)
        .filter((e) => {
          const s = safeString(e.sourceKey, 60);
          const t = safeString(e.targetKey, 60);
          if (!keySet.has(s) || !keySet.has(t) || s === t) return false;
          const pair = `${s}->${t}`;
          if (edgePairSet.has(pair)) return false;
          edgePairSet.add(pair);
          return true;
        })
        .map((e) => {
          const rawDep = safeString(e.dependencyType, 30, 'sync');
          return {
            sourceKey: safeString(e.sourceKey, 60),
            targetKey: safeString(e.targetKey, 60),
            label: safeString(e.label, 60, 'Depends on'),
            dependencyType: VALID_DEPENDENCY_TYPES.has(rawDep) ? rawDep : 'sync',
            strengthScore: Math.round(clamp(e.strengthScore, 1, 5, 4)),
            propagationProbability: Math.round(clamp(e.propagationProbability, 0, 100, 80)),
            propagationDelayMinutes: Math.round(clamp(e.propagationDelayMinutes, 0, 240, 2)),
            required: e.required !== false,
            description: safeString(e.description, 240, ''),
          };
        });

      if (validatedNodes.length === 0) {
        res.status(422).json({
          error: 'Gemini could not produce a valid component graph from that prompt. Try adding more detail.',
        });
        return;
      }

      res.json({
        projectName: safeString(raw.projectName, 90, 'Proposed Dependency Architecture'),
        summary: safeString(raw.summary, 600, 'Structured dependency proposal ready for review.'),
        assumptions: Array.isArray(raw.assumptions)
          ? raw.assumptions.slice(0, 8).map((a) => safeString(a, 200)).filter(Boolean)
          : [],
        nodes: validatedNodes,
        edges: validatedEdges,
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 3. Explain Deterministic Simulation Results & Executive Summary
  app.post('/api/ai/analyze-simulation', requireAiAccess, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI is not configured in this environment. Deterministic simulation results remain fully available.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const projectName = safeString(req.body?.projectName, 120, 'System');
    const scenarioSummary = req.body?.simulationContext;
    if (!scenarioSummary || typeof scenarioSummary !== 'object') {
      res.status(400).json({ error: 'Missing simulationContext payload.' });
      return;
    }

    try {
      const schema = {
        type: Type.OBJECT,
        properties: {
          plainLanguageExplanation: { type: Type.STRING },
          executiveSummary: { type: Type.STRING },
          rootCauseHighlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          resilienceRecommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                priority: { type: Type.STRING },
                rationale: { type: Type.STRING },
                targetComponent: { type: Type.STRING },
              },
              required: ['title', 'priority', 'rationale'],
            },
          },
          caveatNote: { type: Type.STRING },
        },
        required: [
          'plainLanguageExplanation',
          'executiveSummary',
          'rootCauseHighlights',
          'resilienceRecommendations',
        ],
      };

      const raw = await generateJsonWithRetry<Record<string, unknown>>(ai, {
        systemInstruction:
          'You are a reliability engineering advisor explaining the output of ChainReaction’s deterministic cascading failure simulation engine. STRICT GROUNDING RULES: (1) Only reference numbers, component names, timelines, and resilience scores explicitly present in the input JSON. (2) NEVER invent new metrics or contradict calculated results. (3) Remind readers that cost, recovery, and probability metrics reflect user-configured model estimates rather than real-world telemetry. Keep explanations crisp, clear, and actionable.',
        contents: `Project: ${projectName}\n\nDeterministic Simulation Output JSON:\n${JSON.stringify(scenarioSummary).slice(0, 14000)}`,
        responseSchema: schema,
      });

      const recs = Array.isArray(raw.resilienceRecommendations)
        ? raw.resilienceRecommendations.slice(0, 8).map((r: Record<string, unknown>) => ({
            title: safeString(r.title, 100, 'Mitigation step'),
            priority: ['high', 'medium', 'low'].includes(safeString(r.priority, 20).toLowerCase())
              ? safeString(r.priority, 20).toLowerCase()
              : 'medium',
            rationale: safeString(r.rationale, 320, ''),
            targetComponent: safeString(r.targetComponent, 80, ''),
          }))
        : [];

      res.json({
        plainLanguageExplanation: safeString(raw.plainLanguageExplanation, 1400),
        executiveSummary: safeString(raw.executiveSummary, 1000),
        rootCauseHighlights: Array.isArray(raw.rootCauseHighlights)
          ? raw.rootCauseHighlights.slice(0, 8).map((h) => safeString(h, 240)).filter(Boolean)
          : [],
        resilienceRecommendations: recs,
        caveatNote: safeString(
          raw.caveatNote,
          300,
          'All metrics reflect the deterministic propagation model using user-defined component estimates.'
        ),
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 4. Identify Missing Dependencies, Resilience Changes & Structured Scenario Proposals
  app.post('/api/ai/suggest-improvements', requireAiAccess, aiRateLimit, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI is not configured in this environment. Set GEMINI_API_KEY in Settings > Secrets to enable AI architecture review.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const graphContext = req.body?.graphContext;
    if (!graphContext || typeof graphContext !== 'object' || !Array.isArray(graphContext.nodes)) {
      res.status(400).json({ error: 'Invalid graphContext payload.' });
      return;
    }

    const validNodeIds = new Set<string>(
      graphContext.nodes
        .map((n: { id?: unknown }) => (typeof n?.id === 'string' ? n.id : ''))
        .filter(Boolean)
    );

    try {
      const schema = {
        type: Type.OBJECT,
        properties: {
          architectureAssessment: { type: Type.STRING },
          missingDependencies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceId: { type: Type.STRING },
                targetId: { type: Type.STRING },
                label: { type: Type.STRING },
                dependencyType: { type: Type.STRING },
                required: { type: Type.BOOLEAN },
                propagationProbability: { type: Type.NUMBER },
                rationale: { type: Type.STRING },
              },
              required: ['sourceId', 'targetId', 'label', 'rationale'],
            },
          },
          proposedNodes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
                criticalityScore: { type: Type.INTEGER },
                connectToNodeId: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
              required: ['label', 'category', 'rationale'],
            },
          },
          scenarioProposals: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                triggerNodeIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                failureMode: { type: Type.STRING },
                severity: { type: Type.NUMBER },
              },
              required: ['name', 'description', 'triggerNodeIds', 'failureMode'],
            },
          },
        },
        required: [
          'architectureAssessment',
          'missingDependencies',
          'proposedNodes',
          'scenarioProposals',
        ],
      };

      const raw = await generateJsonWithRetry<Record<string, unknown>>(ai, {
        systemInstruction:
          'You are a systems architecture reviewer for ChainReaction. Inspect the provided directed dependency graph (sourceId -> targetId means targetId depends on sourceId). Identify: (1) plausible missing directed dependencies ONLY between existing node IDs, (2) up to 3 redundant/fallback or protective nodes (like cache, replica database, or circuit breaker) referencing existing node IDs in connectToNodeId where helpful, and (3) 2 to 4 realistic failure scenarios using ONLY existing node IDs in triggerNodeIds and failureMode in [complete-outage, degraded-latency, capacity-drop, partition]. Use exact canonical categories.',
        contents: `Current Topology & Deterministic Diagnostics:\n${JSON.stringify(graphContext).slice(0, 14000)}`,
        responseSchema: schema,
      });

      const missingDependencies = (
        Array.isArray(raw.missingDependencies) ? raw.missingDependencies : []
      )
        .slice(0, 8)
        .filter((d: Record<string, unknown>) => {
          const s = safeString(d.sourceId, 80);
          const t = safeString(d.targetId, 80);
          return validNodeIds.has(s) && validNodeIds.has(t) && s !== t;
        })
        .map((d: Record<string, unknown>) => {
          const rawDep = safeString(d.dependencyType, 30, 'sync');
          return {
            sourceId: safeString(d.sourceId, 80),
            targetId: safeString(d.targetId, 80),
            label: safeString(d.label, 60, 'Depends on'),
            dependencyType: VALID_DEPENDENCY_TYPES.has(rawDep) ? rawDep : 'sync',
            required: d.required !== false,
            propagationProbability: Math.round(clamp(d.propagationProbability, 10, 100, 75)),
            rationale: safeString(d.rationale, 280, ''),
          };
        });

      const proposedNodes = (Array.isArray(raw.proposedNodes) ? raw.proposedNodes : [])
        .slice(0, 5)
        .map((n: Record<string, unknown>) => {
          const rawCat = safeString(n.category, 40, 'custom-component');
          const connectTo = safeString(n.connectToNodeId, 80);
          return {
            label: safeString(n.label, 80, 'Redundant Service'),
            category: CANONICAL_CATEGORIES.has(rawCat) ? rawCat : 'custom-component',
            description: safeString(n.description, 240, 'Resilience enhancement node.'),
            criticalityScore: Math.round(clamp(n.criticalityScore, 1, 5, 3)),
            connectToNodeId: validNodeIds.has(connectTo) ? connectTo : undefined,
            rationale: safeString(n.rationale, 280, ''),
          };
        });

      const scenarioProposals = (
        Array.isArray(raw.scenarioProposals) ? raw.scenarioProposals : []
      )
        .slice(0, 5)
        .map((s: Record<string, unknown>) => {
          const triggers = (Array.isArray(s.triggerNodeIds) ? s.triggerNodeIds : [])
            .map((id) => safeString(id, 80))
            .filter((id) => validNodeIds.has(id));
          const rawMode = safeString(s.failureMode, 30, 'complete-outage');
          return {
            name: safeString(s.name, 90, 'Stress Scenario'),
            description: safeString(s.description, 280, ''),
            triggerNodeIds: triggers,
            failureMode: VALID_FAILURE_MODES.has(rawMode) ? rawMode : 'complete-outage',
            severity: Number(clamp(s.severity, 0.2, 1, 1).toFixed(2)),
          };
        })
        .filter((s) => s.triggerNodeIds.length > 0);

      res.json({
        architectureAssessment: safeString(raw.architectureAssessment, 900),
        missingDependencies,
        proposedNodes,
        scenarioProposals,
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // Mount Vite middleware in development or serve built dist/ in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application bundle not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChainReaction server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start ChainReaction server:', err);
  process.exit(1);
});
