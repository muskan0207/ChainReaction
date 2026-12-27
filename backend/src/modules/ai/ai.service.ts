import { GoogleGenAI, Type } from '@google/genai';
import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { sanitizeText } from '../../common/sanitize.util';
import {
  AnalyzeSimulationAiDto,
  GenerateGraphAiDto,
  SuggestImprovementsAiDto,
} from './ai.dto';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const SUPPORTED_GEMINI_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

export function resolveBackendGeminiModel(envModel = process.env.GEMINI_MODEL): string {
  const candidate = envModel?.trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if (SUPPORTED_GEMINI_MODELS.has(candidate)) return candidate;
  return DEFAULT_GEMINI_MODEL;
}

const MAX_CONCURRENT_AI_CALLS = 4;

const VALID_CATEGORIES = new Set([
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

const VALID_DEP_TYPES = new Set([
  'sync',
  'async',
  'data',
  'physical',
  'operational',
]);

const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);

const VALID_FAILURE_MODES = new Set([
  'complete-outage',
  'degraded-latency',
  'capacity-drop',
  'partition',
]);

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function parseAiJson(raw: string | undefined): Record<string, unknown> {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new UnprocessableEntityException('AI model returned an empty response.');
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new UnprocessableEntityException(
      'AI model returned malformed JSON that failed schema validation.'
    );
  }
}

export function sanitizeGraphProposal(raw: Record<string, unknown>) {
  const rawNodes = Array.isArray(raw.nodes) ? raw.nodes.slice(0, 18) : [];
  const validKeys = new Set<string>();
  const nodes: Array<{
    key: string;
    label: string;
    category: string;
    description: string;
    criticalityScore: number;
    failureProbability: number;
    recoveryTimeMinutes: number;
    operationalCostPerHour: number;
  }> = [];

  for (let i = 0; i < rawNodes.length; i += 1) {
    const item = rawNodes[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const rawKey = sanitizeText(item.key, 40, `comp_${i + 1}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    if (!rawKey || validKeys.has(rawKey)) continue;
    validKeys.add(rawKey);

    const cat = typeof item.category === 'string' && VALID_CATEGORIES.has(item.category)
      ? item.category
      : 'custom-component';

    nodes.push({
      key: rawKey,
      label: sanitizeText(item.label, 80, `Component ${i + 1}`),
      category: cat,
      description: sanitizeText(item.description, 260, ''),
      criticalityScore: Math.round(clampNumber(item.criticalityScore, 1, 5, 3)),
      failureProbability: Number(clampNumber(item.failureProbability, 0, 100, 3).toFixed(1)),
      recoveryTimeMinutes: Math.round(clampNumber(item.recoveryTimeMinutes, 1, 1440, 30)),
      operationalCostPerHour: Math.round(
        clampNumber(item.operationalCostPerHour, 0, 1_000_000, 250)
      ),
    });
  }

  const rawEdges = Array.isArray(raw.edges) ? raw.edges.slice(0, 60) : [];
  const seenPairs = new Set<string>();
  const edges: Array<{
    sourceKey: string;
    targetKey: string;
    label: string;
    dependencyType: string;
    strengthScore: number;
    propagationProbability: number;
    propagationDelayMinutes: number;
    required: boolean;
    description: string;
  }> = [];

  for (const rawEdge of rawEdges) {
    const e = rawEdge as Record<string, unknown> | null;
    if (!e || typeof e !== 'object') continue;
    const sourceKey = typeof e.sourceKey === 'string' ? e.sourceKey.trim() : '';
    const targetKey = typeof e.targetKey === 'string' ? e.targetKey.trim() : '';
    if (!validKeys.has(sourceKey) || !validKeys.has(targetKey)) continue;
    if (sourceKey === targetKey) continue;
    const pairKey = `${sourceKey}->${targetKey}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const dependencyType =
      typeof e.dependencyType === 'string' && VALID_DEP_TYPES.has(e.dependencyType)
        ? e.dependencyType
        : 'sync';

    edges.push({
      sourceKey,
      targetKey,
      label: sanitizeText(e.label, 60, 'Depends on'),
      dependencyType,
      strengthScore: Math.round(clampNumber(e.strengthScore, 1, 5, 3)),
      propagationProbability: Math.round(clampNumber(e.propagationProbability, 0, 100, 80)),
      propagationDelayMinutes: Math.round(clampNumber(e.propagationDelayMinutes, 0, 1440, 2)),
      required: e.required !== false,
      description: sanitizeText(e.description, 200, ''),
    });
  }

  const assumptions = Array.isArray(raw.assumptions)
    ? raw.assumptions
        .filter((a): a is string => typeof a === 'string')
        .slice(0, 8)
        .map((a) => sanitizeText(a, 240))
        .filter(Boolean)
    : [];

  return {
    projectName: sanitizeText(raw.projectName, 100, 'AI Proposed Architecture'),
    summary: sanitizeText(raw.summary, 400, 'Structured dependency graph proposal.'),
    assumptions,
    nodes,
    edges,
  };
}

export function sanitizeSimulationExplanation(raw: Record<string, unknown>) {
  const rootCauseHighlights = Array.isArray(raw.rootCauseHighlights)
    ? raw.rootCauseHighlights
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 8)
        .map((item) => sanitizeText(item, 280))
        .filter(Boolean)
    : [];

  const rawRecs = Array.isArray(raw.resilienceRecommendations)
    ? raw.resilienceRecommendations.slice(0, 8)
    : [];
  const resilienceRecommendations = rawRecs
    .filter((rec): rec is Record<string, unknown> => Boolean(rec && typeof rec === 'object'))
    .map((rec) => ({
      title: sanitizeText(rec.title, 100, 'Strengthen Dependency Resilience'),
      priority:
        typeof rec.priority === 'string' && VALID_PRIORITIES.has(rec.priority.toLowerCase())
          ? rec.priority.toLowerCase()
          : 'medium',
      rationale: sanitizeText(rec.rationale, 360, ''),
      targetComponent:
        typeof rec.targetComponent === 'string' && rec.targetComponent.trim()
          ? sanitizeText(rec.targetComponent, 100)
          : undefined,
    }));

  return {
    plainLanguageExplanation: sanitizeText(
      raw.plainLanguageExplanation,
      1200,
      'Simulation analysis completed.'
    ),
    executiveSummary: sanitizeText(
      raw.executiveSummary,
      600,
      'Review affected dependencies and prioritize mitigation for critical single points of failure.'
    ),
    rootCauseHighlights,
    resilienceRecommendations,
    caveatNote: sanitizeText(
      raw.caveatNote,
      360,
      'Based on user-configured graph probabilities and modeled recovery estimates.'
    ),
  };
}

export function sanitizeTopologySuggestions(
  raw: Record<string, unknown>,
  validNodeIds: Set<string>
) {
  const rawMissing = Array.isArray(raw.missingDependencies)
    ? raw.missingDependencies.slice(0, 12)
    : [];
  const seenPairs = new Set<string>();
  const missingDependencies = rawMissing
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => {
      const src = typeof item.sourceId === 'string' ? item.sourceId : '';
      const tgt = typeof item.targetId === 'string' ? item.targetId : '';
      if (!validNodeIds.has(src) || !validNodeIds.has(tgt) || src === tgt) return false;
      const pair = `${src}->${tgt}`;
      if (seenPairs.has(pair)) return false;
      seenPairs.add(pair);
      return true;
    })
    .map((item) => ({
      sourceId: String(item.sourceId),
      targetId: String(item.targetId),
      label: sanitizeText(item.label, 60, 'Depends on'),
      dependencyType:
        typeof item.dependencyType === 'string' && VALID_DEP_TYPES.has(item.dependencyType)
          ? item.dependencyType
          : 'sync',
      required: item.required !== false,
      propagationProbability: Math.round(clampNumber(item.propagationProbability, 0, 100, 75)),
      rationale: sanitizeText(item.rationale, 260, ''),
    }));

  const rawProtective = Array.isArray(raw.protectiveNodes)
    ? raw.protectiveNodes.slice(0, 8)
    : [];
  const protectiveNodes = rawProtective
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      label: sanitizeText(item.label, 80, 'Redundancy Layer'),
      category:
        typeof item.category === 'string' && VALID_CATEGORIES.has(item.category)
          ? item.category
          : 'infrastructure',
      description: sanitizeText(item.description, 260, ''),
      connectsToNodeIds: Array.isArray(item.connectsToNodeIds)
        ? item.connectsToNodeIds
            .filter((id): id is string => typeof id === 'string' && validNodeIds.has(id))
            .slice(0, 6)
        : [],
      rationale: sanitizeText(item.rationale, 260, ''),
    }));

  const rawScenarios = Array.isArray(raw.suggestedScenarios)
    ? raw.suggestedScenarios.slice(0, 8)
    : [];
  const suggestedScenarios = rawScenarios
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: sanitizeText(item.name, 90, 'Stress Scenario'),
      triggerNodeIds: Array.isArray(item.triggerNodeIds)
        ? item.triggerNodeIds
            .filter((id): id is string => typeof id === 'string' && validNodeIds.has(id))
            .slice(0, 5)
        : [],
      failureMode:
        typeof item.failureMode === 'string' && VALID_FAILURE_MODES.has(item.failureMode)
          ? item.failureMode
          : 'complete-outage',
      severity: Number(clampNumber(item.severity, 0.25, 1, 1).toFixed(2)),
      rationale: sanitizeText(item.rationale, 260, ''),
    }))
    .filter((item) => item.triggerNodeIds.length > 0);

  return {
    summary: sanitizeText(raw.summary, 400, 'Topology review completed.'),
    missingDependencies,
    protectiveNodes,
    suggestedScenarios,
  };
}

@Injectable()
export class AiService {
  private activeCalls = 0;

  private getClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return null;
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }

  private getModel(): string {
    return resolveBackendGeminiModel();
  }

  private async runWithConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
    if (this.activeCalls >= MAX_CONCURRENT_AI_CALLS) {
      throw new ServiceUnavailableException(
        'AI service is currently busy. Please retry shortly.'
      );
    }
    this.activeCalls += 1;
    try {
      return await fn();
    } finally {
      this.activeCalls = Math.max(0, this.activeCalls - 1);
    }
  }

  getStatus() {
    return {
      configured: Boolean(this.getClient()),
      model: this.getModel(),
    };
  }

  async generateGraphProposal(dto: GenerateGraphAiDto) {
    const ai = this.getClient();
    if (!ai) {
      throw new ServiceUnavailableException(
        'Gemini AI is not configured on the server. Core simulation tools remain fully operational.'
      );
    }

    try {
      const response = await this.runWithConcurrencyLimit(() =>
        ai.models.generateContent({
          model: this.getModel(),
          contents: `Domain: ${sanitizeText(dto.domain, 40, 'software')}\n\nDescription:\n${sanitizeText(dto.prompt, 2400)}`,
        config: {
          systemInstruction:
            'You are a systems resilience architect for ChainReaction. Return a directed dependency graph where sourceKey -> targetKey means targetKey depends on sourceKey. Use canonical categories only and output clean JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectName: { type: Type.STRING },
              summary: { type: Type.STRING },
              assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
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
          },
        },
      })
      );

      const parsed = parseAiJson(response.text);
      return sanitizeGraphProposal(parsed);
    } catch (err) {
      if (
        err instanceof UnprocessableEntityException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      throw new BadGatewayException(
        'AI graph generation failed upstream. Deterministic modeling tools remain unaffected.'
      );
    }
  }

  async analyzeSimulation(dto: AnalyzeSimulationAiDto) {
    const ai = this.getClient();
    if (!ai) {
      throw new ServiceUnavailableException(
        'Gemini AI is not configured on the server. Deterministic simulation outputs remain available.'
      );
    }

    try {
      const response = await this.runWithConcurrencyLimit(() =>
        ai.models.generateContent({
          model: this.getModel(),
          contents: `Project: ${sanitizeText(dto.projectName, 120)}\n\nSimulation Output:\n${JSON.stringify(dto.simulationContext).slice(0, 14000)}`,
        config: {
          systemInstruction:
            'Explain the deterministic ChainReaction simulation output in clear, grounded engineering language. Never invent numbers not present in the input JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              plainLanguageExplanation: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              rootCauseHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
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
          },
        },
      })
      );

      const parsed = parseAiJson(response.text);
      return sanitizeSimulationExplanation(parsed);
    } catch (err) {
      if (
        err instanceof UnprocessableEntityException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      throw new BadGatewayException(
        'AI simulation analysis failed upstream. Deterministic metrics and reports remain available.'
      );
    }
  }

  async suggestImprovements(dto: SuggestImprovementsAiDto) {
    const ai = this.getClient();
    if (!ai) {
      throw new ServiceUnavailableException(
        'Gemini AI is not configured on the server.'
      );
    }

    const rawNodes = Array.isArray(dto.graphContext?.nodes)
      ? (dto.graphContext.nodes as Array<{ id?: unknown }>)
      : [];
    const validNodeIds = new Set(
      rawNodes
        .map((n) => (typeof n?.id === 'string' ? n.id : ''))
        .filter(Boolean)
    );

    try {
      const response = await this.runWithConcurrencyLimit(() =>
        ai.models.generateContent({
          model: this.getModel(),
          contents: JSON.stringify(dto.graphContext).slice(0, 14000),
          config: {
            systemInstruction:
              'Review the ChainReaction dependency topology and propose missing dependencies between existing nodes, protective/redundant nodes, and failure stress scenarios.',
            responseMimeType: 'application/json',
          },
        })
      );

      const parsed = parseAiJson(response.text);
      return sanitizeTopologySuggestions(parsed, validNodeIds);
    } catch (err) {
      if (
        err instanceof UnprocessableEntityException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      throw new BadGatewayException(
        'AI topology audit failed upstream. Graph intelligence analysis remains available.'
      );
    }
  }
}
