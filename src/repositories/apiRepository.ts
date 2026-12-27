import type {
  ActivityEvent,
  GraphEdge,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
  Scenario,
  SimulationConfig,
  SimulationResult,
} from '../types';
import { apiRequest } from '../services/apiClient';

export type WorkspaceRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description?: string;
  role: WorkspaceRole;
  projectCount?: number;
  memberCount?: number;
}

export interface WorkspaceMemberRecord {
  id: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  email: string;
  displayName: string;
  avatarColor: string;
}

export interface BackgroundJobSubmission {
  runId: string;
  jobId: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  progress: number;
}

export interface BackgroundJobStatus {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  progress: number;
  summary: string;
  monteCarloJson?: unknown;
  errorMessage?: string | null;
}

/**
 * API-backed repository adapter targeting the NestJS + PostgreSQL + BullMQ backend.
 * Keeps the exact same domain shapes as the LocalStorage adapter so the frontend
 * switches cleanly between Local Preview and Production Backend persistence.
 */
export const apiRepository = {
  // --- Workspaces & Members ---
  listWorkspaces(): Promise<WorkspaceSummary[]> {
    return apiRequest<WorkspaceSummary[]>('/workspaces');
  },

  createWorkspace(input: { name: string; description?: string }): Promise<WorkspaceSummary> {
    return apiRequest<WorkspaceSummary>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  listMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
    return apiRequest<WorkspaceMemberRecord[]>(`/workspaces/${workspaceId}/members`);
  },

  inviteMember(workspaceId: string, input: { email: string; role: WorkspaceRole }) {
    return apiRequest<{
      id: string;
      email: string;
      role: WorkspaceRole;
      expiresAt: string;
      invitationToken: string;
    }>(`/workspaces/${workspaceId}/invitations`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  acceptInvitation(token: string) {
    return apiRequest<{ workspaceId: string; workspaceName: string; role: WorkspaceRole }>(
      '/workspaces/invitations/accept',
      {
        method: 'POST',
        body: JSON.stringify({ token }),
      }
    );
  },

  updateMemberRole(workspaceId: string, userId: string, role: WorkspaceRole) {
    return apiRequest(`/workspaces/${workspaceId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  removeMember(workspaceId: string, userId: string) {
    return apiRequest(`/workspaces/${workspaceId}/members/${userId}`, {
      method: 'DELETE',
    });
  },

  listWorkspaceActivity(workspaceId: string): Promise<ActivityEvent[]> {
    return apiRequest<ActivityEvent[]>(`/workspaces/${workspaceId}/activity`);
  },

  // --- Projects & Graphs ---
  listProjects(workspaceId: string): Promise<Project[]> {
    return apiRequest<Project[]>(`/workspaces/${workspaceId}/projects`);
  },

  getProject(projectId: string): Promise<Project> {
    return apiRequest<Project>(`/projects/${projectId}`);
  },

  createProject(
    workspaceId: string,
    input: {
      name: string;
      description?: string;
      domain: ProjectDomain;
      templateId?: string;
      nodes?: GraphNode[];
      edges?: GraphEdge[];
    }
  ): Promise<Project> {
    return apiRequest<Project>(`/workspaces/${workspaceId}/projects`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateProjectMetadata(
    projectId: string,
    patch: { name?: string; description?: string; domain?: ProjectDomain }
  ): Promise<Project> {
    return apiRequest<Project>(`/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  duplicateProject(projectId: string): Promise<Project> {
    return apiRequest<Project>(`/projects/${projectId}/duplicate`, {
      method: 'POST',
    });
  },

  exportProjectV2(projectId: string): Promise<{
    schemaVersion: number;
    exportedAt: string;
    application: string;
    project: Project;
    snapshots: ProjectSnapshot[];
  }> {
    return apiRequest(`/projects/${projectId}/export`);
  },

  deleteProject(projectId: string): Promise<{ deleted: boolean; id?: string }> {
    return apiRequest<{ deleted: boolean; id?: string }>(`/projects/${projectId}`, {
      method: 'DELETE',
    });
  },

  saveProjectGraph(
    projectId: string,
    expectedVersion: number,
    nodes: GraphNode[],
    edges: GraphEdge[]
  ): Promise<{ projectId: string; version: number; updatedAt: string; nodes: GraphNode[]; edges: GraphEdge[] }> {
    return apiRequest(`/projects/${projectId}/graph`, {
      method: 'PUT',
      body: JSON.stringify({ expectedVersion, nodes, edges }),
    });
  },

  // --- Snapshots ---
  listSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    return apiRequest<ProjectSnapshot[]>(`/projects/${projectId}/snapshots`);
  },

  createSnapshot(projectId: string, input: { name: string; description?: string }): Promise<ProjectSnapshot> {
    return apiRequest<ProjectSnapshot>(`/projects/${projectId}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        ...(input.description !== undefined ? { description: input.description } : {}),
      }),
    });
  },

  restoreSnapshot(
    projectId: string,
    snapshotId: string
  ): Promise<{ projectId: string; version: number; updatedAt: string; nodes: GraphNode[]; edges: GraphEdge[] }> {
    return apiRequest(`/projects/${projectId}/snapshots/${snapshotId}/restore`, {
      method: 'POST',
    });
  },

  deleteSnapshot(projectId: string, snapshotId: string): Promise<{ deleted: boolean }> {
    return apiRequest(`/projects/${projectId}/snapshots/${snapshotId}`, {
      method: 'DELETE',
    });
  },

  // --- Scenarios & Simulations (including BullMQ background jobs) ---
  listScenarios(projectId: string): Promise<Scenario[]> {
    return apiRequest<Scenario[]>(`/projects/${projectId}/scenarios`);
  },

  createScenario(
    projectId: string,
    input: Omit<Scenario, 'id' | 'projectId' | 'createdAt' | 'updatedAt'>
  ): Promise<Scenario> {
    return apiRequest<Scenario>(`/projects/${projectId}/scenarios`, {
      method: 'POST',
      body: JSON.stringify({
        name: input.name,
        description: input.description,
        triggerNodeIds: input.triggerNodeIds,
        failureMode: input.failureMode,
        severity: input.severity,
        mode: input.mode ?? 'deterministic',
        seed: input.seed ?? 42,
        includeRecovery: input.includeRecovery !== false,
        redundancyProtection: input.redundancyProtection !== false,
      }),
    });
  },

  deleteScenario(projectId: string, scenarioId: string): Promise<{ deleted: boolean }> {
    return apiRequest(`/projects/${projectId}/scenarios/${scenarioId}`, {
      method: 'DELETE',
    });
  },

  async listSimulationRuns(projectId: string): Promise<SimulationResult[]> {
    const rawList = await apiRequest<Array<Record<string, unknown>>>(
      `/projects/${projectId}/simulations`
    );
    if (!Array.isArray(rawList)) return [];
    return rawList.map((raw) => normalizeSimulationRunResponse(raw, projectId));
  },

  async runAuthoritativeSimulation(
    projectId: string,
    config: SimulationConfig
  ): Promise<SimulationResult> {
    const dtoPayload: Record<string, unknown> = {
      scenarioName: config.scenarioName,
      triggerNodeIds: config.triggerNodeIds,
      failureMode: config.failureMode,
      severity: config.severity,
      mode: config.mode ?? 'deterministic',
      seed: config.seed ?? 42,
      includeRecovery: config.includeRecovery !== false,
      redundancyProtection: config.redundancyProtection !== false,
    };
    if (config.scenarioId) {
      dtoPayload.scenarioId = config.scenarioId;
    }

    const raw = await apiRequest<Record<string, unknown>>(
      `/projects/${projectId}/simulations/run`,
      {
        method: 'POST',
        body: JSON.stringify(dtoPayload),
      }
    );

    return normalizeSimulationRunResponse(raw, projectId, config);
  },

  submitMonteCarloJob(
    projectId: string,
    payload: SimulationConfig & { iterations: number }
  ): Promise<BackgroundJobSubmission> {
    const dtoPayload: Record<string, unknown> = {
      scenarioName: payload.scenarioName,
      triggerNodeIds: payload.triggerNodeIds,
      failureMode: payload.failureMode,
      severity: payload.severity,
      mode: payload.mode ?? 'probabilistic',
      seed: payload.seed ?? 42,
      includeRecovery: payload.includeRecovery !== false,
      redundancyProtection: payload.redundancyProtection !== false,
      iterations: payload.iterations,
    };
    if (payload.scenarioId) {
      dtoPayload.scenarioId = payload.scenarioId;
    }
    return apiRequest<BackgroundJobSubmission>(`/projects/${projectId}/simulations/jobs`, {
      method: 'POST',
      body: JSON.stringify(dtoPayload),
    });
  },

  getSimulationJobStatus(projectId: string, runId: string): Promise<BackgroundJobStatus> {
    return apiRequest<BackgroundJobStatus>(`/projects/${projectId}/simulations/jobs/${runId}`);
  },

  cancelSimulationJob(projectId: string, runId: string) {
    return apiRequest<{ runId: string; status: string; cancelled: boolean }>(
      `/projects/${projectId}/simulations/jobs/${runId}`,
      { method: 'DELETE' }
    );
  },
};

function normalizeSimulationRunResponse(
  raw: Record<string, unknown>,
  fallbackProjectId: string,
  fallbackConfig?: SimulationConfig
): SimulationResult {
  const rawStatus = String(raw.status ?? 'completed').toLowerCase();
  const status: SimulationResult['status'] =
    rawStatus === 'failed'
      ? 'failed'
      : rawStatus === 'planned'
      ? 'planned'
      : 'completed';

  const configObj = (raw.config ?? raw.configJson ?? fallbackConfig) as
    | (SimulationConfig & { projectVersion?: number })
    | undefined;
  const projectVersion =
    typeof raw.projectVersion === 'number'
      ? raw.projectVersion
      : typeof configObj?.projectVersion === 'number'
      ? configObj.projectVersion
      : undefined;

  return {
    id: String(raw.id),
    scenarioId: String(raw.scenarioId ?? fallbackConfig?.scenarioId ?? ''),
    projectId: String(raw.projectId ?? fallbackProjectId),
    projectName:
      typeof raw.projectName === 'string' ? raw.projectName : undefined,
    projectVersion,
    scenarioName:
      typeof raw.scenarioName === 'string'
        ? raw.scenarioName
        : fallbackConfig?.scenarioName,
    executedAt:
      typeof raw.executedAt === 'string'
        ? raw.executedAt
        : new Date().toISOString(),
    status,
    config: configObj,
    affectedNodeIds: Array.isArray(raw.affectedNodeIds)
      ? (raw.affectedNodeIds as string[])
      : [],
    cascadeDepth: Number(raw.cascadeDepth ?? 0),
    steps: Array.isArray(raw.steps)
      ? (raw.steps as SimulationResult['steps'])
      : [],
    events: Array.isArray(raw.events)
      ? (raw.events as SimulationResult['events'])
      : undefined,
    frames: Array.isArray(raw.frames)
      ? (raw.frames as SimulationResult['frames'])
      : undefined,
    timeline: (raw.timeline ??
      raw.timelineJson) as SimulationResult['timeline'],
    nodeOutcomes: (raw.nodeOutcomes ??
      raw.nodeOutcomesJson) as SimulationResult['nodeOutcomes'],
    metrics: (raw.metrics ?? raw.metricsJson) as SimulationResult['metrics'],
    assumptions: Array.isArray(raw.assumptions)
      ? (raw.assumptions as string[])
      : undefined,
    truncatedBySafetyLimit: Boolean(raw.truncatedBySafetyLimit),
    summary: String(raw.summary ?? ''),
  };
}
