import type {
  AiGraphProposal,
  AiSimulationExplanation,
  AiTopologySuggestions,
  GraphIntelligenceReport,
  Project,
  ProjectDomain,
  SimulationResult,
} from '../types';
import {
  ApiRequestError,
  apiRequest,
  getAccessToken,
  getApiBaseUrl,
} from './apiClient';

export interface AiStatusResponse {
  configured: boolean;
  model: string;
}

export class AiServiceError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
    this.code = code;
  }
}

function shouldUseProductionApi(): boolean {
  return Boolean(getApiBaseUrl() && getAccessToken());
}

async function requestJson<T>(
  previewPath: string,
  nestApiPath: string,
  init?: RequestInit
): Promise<T> {
  if (shouldUseProductionApi()) {
    try {
      return await apiRequest<T>(nestApiPath, init);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        throw new AiServiceError(err.message, err.statusCode, err.code);
      }
      throw new AiServiceError(
        'Could not reach the backend AI endpoint. Core deterministic simulation features remain fully operational.',
        0,
        'NETWORK_ERROR'
      );
    }
  }

  let response: Response;
  try {
    response = await fetch(previewPath, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new AiServiceError(
      'Could not reach the backend AI endpoint. Core deterministic simulation features remain fully operational.',
      0,
      'NETWORK_ERROR'
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const msg =
      typeof data.error === 'string'
        ? data.error
        : `AI request failed with status ${response.status}.`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new AiServiceError(msg, response.status, code);
  }

  return data as T;
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  return requestJson<AiStatusResponse>('/api/ai/status', '/ai/status');
}

export async function generateGraphProposal(
  prompt: string,
  domain: ProjectDomain
): Promise<AiGraphProposal> {
  const data = await requestJson<AiGraphProposal>(
    '/api/ai/generate-graph',
    '/ai/generate-graph',
    {
      method: 'POST',
      body: JSON.stringify({ prompt, domain }),
    }
  );

  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    throw new AiServiceError(
      'AI response failed structural validation.',
      422,
      'VALIDATION_ERROR'
    );
  }
  return data;
}

export async function analyzeSimulationWithAi(
  project: Project,
  result: SimulationResult
): Promise<AiSimulationExplanation> {
  const simulationContext = {
    scenarioName: result.scenarioName ?? result.config?.scenarioName,
    failureMode: result.config?.failureMode,
    mode: result.config?.mode,
    severity: result.config?.severity,
    summary: result.summary,
    metrics: result.metrics,
    topImpactedComponents: (result.nodeOutcomes ?? [])
      .filter((o) => o.peakStatus !== 'healthy' && o.peakStatus !== 'inactive')
      .slice(0, 12),
    sampleEvents: (result.events ?? []).slice(0, 18).map((e) => ({
      t: e.timeMinutes,
      type: e.type,
      node: e.nodeLabel,
      to: e.toStatus,
      message: e.message,
    })),
  };

  return requestJson<AiSimulationExplanation>(
    '/api/ai/analyze-simulation',
    '/ai/analyze-simulation',
    {
      method: 'POST',
      body: JSON.stringify({
        projectName: project.name,
        simulationContext,
      }),
    }
  );
}

export async function suggestTopologyImprovementsWithAi(
  project: Project,
  intelligence: GraphIntelligenceReport
): Promise<AiTopologySuggestions> {
  const graphContext = {
    projectName: project.name,
    domain: project.domain,
    nodes: project.nodes
      .filter((n) => n.type !== 'groupNode' && !n.data.isGroup)
      .map((n) => ({
        id: n.id,
        label: n.data.label,
        category: n.data.category,
        criticalityScore: n.data.criticalityScore,
        recoveryTimeMinutes: n.data.recoveryTimeMinutes,
      })),
    edges: project.edges.map((e) => ({
      source: e.source,
      target: e.target,
      label: e.label,
      dependencyType: e.data?.dependencyType,
      required: e.data?.required,
      propagationProbability: e.data?.propagationProbability,
    })),
    singlePointsOfFailure: intelligence.singlePointsOfFailure.map((s) => ({
      nodeId: s.nodeId,
      label: s.label,
      downstreamCount: s.downstreamCount,
    })),
    cycles: intelligence.cycles,
    isolatedNodeIds: intelligence.isolatedNodeIds,
  };

  return requestJson<AiTopologySuggestions>(
    '/api/ai/suggest-improvements',
    '/ai/suggest-improvements',
    {
      method: 'POST',
      body: JSON.stringify({ graphContext }),
    }
  );
}
