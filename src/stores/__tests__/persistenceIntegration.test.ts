// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRepository } from '../../repositories/apiRepository';
import { STORAGE_KEYS } from '../../repositories/localStorageRepository';
import { setAccessToken, setApiBaseUrl } from '../../services/apiClient';
import { useAuthStore } from '../useAuthStore';
import { useCollaborationStore } from '../useCollaborationStore';
import { useProjectStore } from '../useProjectStore';
import { useSimulationStore } from '../useSimulationStore';
import type { Project, ProjectSnapshot, Scenario, SimulationResult } from '../../types';

function makeProject(overrides: Partial<Project> = {}): Project {
  const now = '2026-12-01T12:00:00.000Z';
  return {
    id: overrides.id ?? 'srv-proj-1',
    name: overrides.name ?? 'Payment Core',
    description: overrides.description ?? 'Core checkout architecture',
    domain: overrides.domain ?? 'software',
    nodes: overrides.nodes ?? [
      {
        id: 'n1',
        type: 'systemNode',
        position: { x: 100, y: 100 },
        data: {
          label: 'API Gateway',
          category: 'api-service',
          health: 'healthy',
          criticality: 'critical',
          criticalityScore: 5,
          failureProbability: 5,
          recoveryTimeMinutes: 15,
          operationalCostPerHour: 500,
          description: 'Edge gateway',
          tags: [],
          customMetadata: {},
        },
      },
      {
        id: 'n2',
        type: 'systemNode',
        position: { x: 350, y: 100 },
        data: {
          label: 'Ledger DB',
          category: 'database',
          health: 'healthy',
          criticality: 'critical',
          criticalityScore: 5,
          failureProbability: 3,
          recoveryTimeMinutes: 30,
          operationalCostPerHour: 800,
          description: 'Primary ledger database',
          tags: [],
          customMetadata: {},
        },
      },
    ],
    edges: overrides.edges ?? [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        label: 'Depends on',
        data: {
          dependencyType: 'sync',
          strength: 'high',
          strengthScore: 5,
          propagationProbability: 90,
          propagationDelayMinutes: 2,
          required: true,
        },
      },
    ],
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    version: overrides.version ?? 1,
    templateId: overrides.templateId,
  };
}

function makeSnapshot(overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot {
  return {
    id: overrides.id ?? 'srv-snap-1',
    projectId: overrides.projectId ?? 'srv-proj-1',
    name: overrides.name ?? 'Pre-Migration',
    description: overrides.description ?? 'Baseline before refactor',
    createdAt: overrides.createdAt ?? '2026-12-02T12:00:00.000Z',
    nodeCount: overrides.nodeCount ?? 2,
    edgeCount: overrides.edgeCount ?? 1,
    nodes: overrides.nodes ?? makeProject().nodes,
    edges: overrides.edges ?? makeProject().edges,
  };
}

function makeScenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: overrides.id ?? 'srv-scen-1',
    projectId: overrides.projectId ?? 'srv-proj-1',
    name: overrides.name ?? 'Gateway Outage',
    description: overrides.description ?? 'Single node failure',
    triggerNodeIds: overrides.triggerNodeIds ?? ['n1'],
    failureMode: overrides.failureMode ?? 'complete-outage',
    severity: overrides.severity ?? 1,
    mode: overrides.mode ?? 'deterministic',
    seed: overrides.seed ?? 42,
    includeRecovery: overrides.includeRecovery ?? true,
    redundancyProtection: overrides.redundancyProtection ?? true,
    createdAt: overrides.createdAt ?? '2026-12-02T12:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-02T12:00:00.000Z',
  };
}

describe('Frontend/backend persistence integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    setApiBaseUrl('http://localhost:4000/api/v1');
    setAccessToken('in-memory-jwt');
    useCollaborationStore.getState().disconnect();
    useAuthStore.setState({
      persistenceMode: 'api',
      apiBaseUrl: 'http://localhost:4000/api/v1',
      user: {
        id: 'user-1',
        email: 'dev@example.com',
        displayName: 'Dev User',
        avatarColor: '#6366F1',
      },
      workspaces: [{ id: 'ws-a', name: 'Workspace A', slug: 'ws-a', role: 'OWNER' }],
      activeWorkspaceId: 'ws-a',
      members: [],
      sessions: [],
      authError: null,
    });
    useProjectStore.setState({
      projects: [],
      activities: [],
      snapshotsByProject: {},
      snapshotsLoading: false,
      snapshotsError: null,
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: null,
      initialized: false,
      remoteWorkspaceId: 'ws-a',
      syncingRemote: false,
      remoteSyncError: null,
    });
    useSimulationStore.getState().resetForRemoteWorkspace('ws-a');
  });

  it('creates, clones, and duplicates projects using persistent backend IDs without writing LocalStorage', async () => {
    const serverBlank = makeProject({ id: 'uuid-blank-1', name: 'Checkout API', version: 1 });
    const serverTpl = makeProject({ id: 'uuid-tpl-1', name: 'Cloned Blueprint', version: 1 });
    const serverCopy = makeProject({ id: 'uuid-copy-1', name: 'Checkout API (Copy)', version: 1 });

    const createSpy = vi
      .spyOn(apiRepository, 'createProject')
      .mockResolvedValueOnce(serverBlank)
      .mockResolvedValueOnce(serverTpl);
    const dupSpy = vi
      .spyOn(apiRepository, 'duplicateProject')
      .mockResolvedValueOnce(serverCopy);

    const created = await useProjectStore.getState().createProject({
      name: 'Checkout API',
      description: 'desc',
      domain: 'software',
    });
    expect(created.id).toBe('uuid-blank-1');
    expect(created.id.startsWith('proj_')).toBe(false);

    const cloned = await useProjectStore
      .getState()
      .createFromTemplate('tpl-ecommerce-infra', 'Cloned Blueprint');
    expect(cloned?.id).toBe('uuid-tpl-1');

    const duplicated = await useProjectStore.getState().duplicateProject('uuid-blank-1');
    expect(duplicated?.id).toBe('uuid-copy-1');
    expect(duplicated?.id.startsWith('pending_')).toBe(false);

    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(dupSpy).toHaveBeenCalledWith('uuid-blank-1');
    expect(window.localStorage.getItem(STORAGE_KEYS.PROJECTS)).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEYS.ACTIVITY)).toBeNull();
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual([
      'uuid-copy-1',
      'uuid-tpl-1',
      'uuid-blank-1',
    ]);
  });

  it('handles snapshot CRUD against backend DB records and flushes live graph edits first', async () => {
    const proj = makeProject({ id: 'srv-proj-1', version: 2 });
    useProjectStore.setState({ projects: [proj], remoteWorkspaceId: 'ws-a' });

    const snap = makeSnapshot({ id: 'db-snap-99', projectId: 'srv-proj-1' });
    const callOrder: string[] = [];

    const saveGraphSpy = vi
      .spyOn(apiRepository, 'saveProjectGraph')
      .mockImplementation(async (_id, expectedVersion, nodes, edges) => {
        callOrder.push(`saveGraph:v${expectedVersion}`);
        return {
          projectId: 'srv-proj-1',
          version: expectedVersion + 1,
          updatedAt: '2026-12-03T00:00:00.000Z',
          nodes,
          edges,
        };
      });
    const createSnapSpy = vi
      .spyOn(apiRepository, 'createSnapshot')
      .mockImplementation(async () => {
        callOrder.push('createSnapshot');
        return snap;
      });
    const listSnapSpy = vi
      .spyOn(apiRepository, 'listSnapshots')
      .mockResolvedValue([snap]);
    const restoreSnapSpy = vi
      .spyOn(apiRepository, 'restoreSnapshot')
      .mockResolvedValue({
        projectId: 'srv-proj-1',
        version: 4,
        updatedAt: '2026-12-04T00:00:00.000Z',
        nodes: proj.nodes,
        edges: proj.edges,
      });
    const deleteSnapSpy = vi
      .spyOn(apiRepository, 'deleteSnapshot')
      .mockResolvedValue({ deleted: true });

    const createdSnap = await useProjectStore
      .getState()
      .createSnapshot('srv-proj-1', 'Pre-Migration', 'note', {
        nodes: proj.nodes,
        edges: proj.edges,
      });
    expect(callOrder).toEqual(['saveGraph:v2', 'createSnapshot']);
    expect(createdSnap?.id).toBe('db-snap-99');
    expect(saveGraphSpy).toHaveBeenCalledTimes(1);
    expect(createSnapSpy).toHaveBeenCalledTimes(1);

    const listed = await useProjectStore.getState().loadSnapshots('srv-proj-1');
    expect(listSnapSpy).toHaveBeenCalledWith('srv-proj-1');
    expect(listed.map((s) => s.id)).toEqual(['db-snap-99']);

    const restored = await useProjectStore
      .getState()
      .restoreSnapshot('srv-proj-1', 'db-snap-99');
    expect(restoreSnapSpy).toHaveBeenCalledWith('srv-proj-1', 'db-snap-99');
    expect(restored?.version).toBe(4);
    expect(useProjectStore.getState().projects[0].version).toBe(4);

    const deleted = await useProjectStore
      .getState()
      .deleteSnapshot('db-snap-99', 'srv-proj-1');
    expect(deleted).toBe(true);
    expect(deleteSnapSpy).toHaveBeenCalledWith('srv-proj-1', 'db-snap-99');
    expect(useProjectStore.getState().listSnapshots('srv-proj-1')).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEYS.SNAPSHOTS)).toBeNull();
  });

  it('exports authoritative backend project JSON and workspace backup instead of stale LocalStorage', async () => {
    // Plant stale LocalStorage data that must NEVER be exported in backend mode.
    window.localStorage.setItem(
      STORAGE_KEYS.PROJECTS,
      JSON.stringify([makeProject({ id: 'stale-local', name: 'STALE LOCAL' })])
    );

    const serverProj = makeProject({ id: 'srv-proj-1', name: 'AUTHORITATIVE DB', version: 7 });
    const serverSnap = makeSnapshot({ id: 'db-snap-1', name: 'DB Checkpoint' });

    vi.spyOn(apiRepository, 'exportProjectV2').mockResolvedValue({
      schemaVersion: 2,
      exportedAt: '2026-12-05T00:00:00.000Z',
      application: 'ChainReaction',
      project: serverProj,
      snapshots: [serverSnap],
    });
    vi.spyOn(apiRepository, 'listProjects').mockResolvedValue([serverProj]);

    const singleJson = await useProjectStore.getState().exportProjectJson('srv-proj-1');
    const singleParsed = JSON.parse(singleJson!);
    expect(singleParsed.project.name).toBe('AUTHORITATIVE DB');
    expect(singleParsed.snapshots[0].id).toBe('db-snap-1');

    const allJson = await useProjectStore.getState().exportAllData();
    const allParsed = JSON.parse(allJson);
    expect(allParsed.projects).toHaveLength(1);
    expect(allParsed.projects[0].id).toBe('srv-proj-1');
    expect(allParsed.projects[0].name).toBe('AUTHORITATIVE DB');
  });

  it('serializes concurrent saveProjectGraph calls with advancing versions and preserves newer edits', async () => {
    const proj = makeProject({ id: 'srv-proj-1', version: 1 });
    useProjectStore.setState({ projects: [proj], remoteWorkspaceId: 'ws-a' });

    let resolveFirst!: (value: {
      projectId: string;
      version: number;
      updatedAt: string;
      nodes: Project['nodes'];
      edges: Project['edges'];
    }) => void;
    const seenVersions: number[] = [];

    vi.spyOn(apiRepository, 'saveProjectGraph').mockImplementation(
      (_id, expectedVersion, nodes, edges) => {
        seenVersions.push(expectedVersion);
        if (seenVersions.length === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return Promise.resolve({
          projectId: 'srv-proj-1',
          version: expectedVersion + 1,
          updatedAt: '2026-12-06T00:00:02.000Z',
          nodes,
          edges,
        });
      }
    );

    const nodesV1 = proj.nodes.map((n) =>
      n.id === 'n1' ? { ...n, data: { ...n.data, label: 'Edit 1' } } : n
    );
    const nodesV2 = proj.nodes.map((n) =>
      n.id === 'n1' ? { ...n, data: { ...n.data, label: 'Edit 2 (Newest)' } } : n
    );

    const p1 = useProjectStore.getState().saveProjectGraph('srv-proj-1', nodesV1, proj.edges);
    const p2 = useProjectStore.getState().saveProjectGraph('srv-proj-1', nodesV2, proj.edges);

    // Resolve first save: store must advance to v2 and immediately save Edit 2 with expectedVersion=2.
    resolveFirst({
      projectId: 'srv-proj-1',
      version: 2,
      updatedAt: '2026-12-06T00:00:01.000Z',
      nodes: nodesV1,
      edges: proj.edges,
    });

    const [ok1, ok2] = await Promise.all([p1, p2]);
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(seenVersions).toEqual([1, 2]);
    expect(useProjectStore.getState().projects[0].version).toBe(3);
    expect(useProjectStore.getState().projects[0].nodes[0].data.label).toBe(
      'Edit 2 (Newest)'
    );
    expect(useProjectStore.getState().saveStatus).toBe('saved');
    expect(useProjectStore.getState().saveError).toBeNull();
  });

  it('surfaces save errors and rolls back failed optimistic metadata updates', async () => {
    const proj = makeProject({ id: 'srv-proj-1', name: 'Original Name', version: 2 });
    useProjectStore.setState({ projects: [proj], remoteWorkspaceId: 'ws-a' });

    vi.spyOn(apiRepository, 'updateProjectMetadata').mockRejectedValueOnce(
      new Error('Forbidden: Viewer cannot rename project')
    );

    await expect(
      useProjectStore.getState().renameProject('srv-proj-1', 'Unauthorized Name')
    ).rejects.toThrow('Forbidden: Viewer cannot rename project');

    expect(useProjectStore.getState().projects[0].name).toBe('Original Name');
    expect(useProjectStore.getState().saveStatus).toBe('error');
    expect(useProjectStore.getState().saveError).toContain('Forbidden');
  });

  it('reconciles backend scenario UUIDs, prevents duplicate saves, and clears stale scenarios when empty', async () => {
    const createdScenario = makeScenario({ id: 'db-uuid-scen-1', name: 'Gateway Outage' });
    const createSpy = vi
      .spyOn(apiRepository, 'createScenario')
      .mockResolvedValueOnce(createdScenario);
    const deleteSpy = vi
      .spyOn(apiRepository, 'deleteScenario')
      .mockResolvedValueOnce({ deleted: true });

    const saved = await useSimulationStore.getState().saveScenario(
      {
        projectId: 'srv-proj-1',
        name: 'Gateway Outage',
        description: 'Single node failure',
        triggerNodeIds: ['n1'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'deterministic',
        seed: 42,
        includeRecovery: true,
        redundancyProtection: true,
      },
      'Payment Core'
    );
    expect(saved.id).toBe('db-uuid-scen-1');
    expect(window.localStorage.getItem(STORAGE_KEYS.SCENARIOS)).toBeNull();

    // Re-saving the exact same persisted scenario ID must be idempotent (no duplicate POST).
    const resaved = await useSimulationStore.getState().saveScenario(
      {
        id: 'db-uuid-scen-1',
        projectId: 'srv-proj-1',
        name: 'Gateway Outage',
        description: 'Single node failure',
        triggerNodeIds: ['n1'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'deterministic',
        seed: 42,
        includeRecovery: true,
        redundancyProtection: true,
      },
      'Payment Core'
    );
    expect(resaved.id).toBe('db-uuid-scen-1');
    expect(createSpy).toHaveBeenCalledTimes(1);

    // Syncing a project with 0 backend scenarios must CLEAR old scenarios rather than leaking them.
    vi.spyOn(apiRepository, 'listScenarios').mockResolvedValueOnce([]);
    vi.spyOn(apiRepository, 'listSimulationRuns').mockResolvedValueOnce([]);
    await useSimulationStore.getState().syncScenariosFromApi(['srv-proj-2']);
    expect(useSimulationStore.getState().scenarios).toEqual([]);

    // Put back db-uuid-scen-1 and verify delete passes the real DB UUID.
    useSimulationStore.setState({ scenarios: [createdScenario] });
    await useSimulationStore.getState().deleteScenario('db-uuid-scen-1');
    expect(deleteSpy).toHaveBeenCalledWith('srv-proj-1', 'db-uuid-scen-1');
  });

  it('omits non-persisted scenarioId on backend simulation run and preserves projectVersion', async () => {
    const proj = makeProject({ id: 'srv-proj-1', version: 5 });
    const serverRun: SimulationResult = {
      id: 'srv-run-1',
      scenarioId: '',
      projectId: 'srv-proj-1',
      projectName: 'Payment Core',
      projectVersion: 5,
      scenarioName: 'Test Run',
      executedAt: '2026-12-07T00:00:00.000Z',
      status: 'completed',
      affectedNodeIds: ['n1', 'n2'],
      cascadeDepth: 1,
      steps: [],
      summary: 'Authoritative run',
    };

    const runSpy = vi
      .spyOn(apiRepository, 'runAuthoritativeSimulation')
      .mockResolvedValueOnce(serverRun);

    useSimulationStore.getState().executeSimulation(
      proj,
      {
        projectId: 'srv-proj-1',
        scenarioId: 'stale-local-scen-id',
        scenarioName: 'Test Run',
        triggerNodeIds: ['n1'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'deterministic',
        seed: 42,
        includeRecovery: true,
        redundancyProtection: true,
      },
      true
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(runSpy).toHaveBeenCalledWith(
      'srv-proj-1',
      expect.objectContaining({ scenarioId: undefined })
    );
    expect(useSimulationStore.getState().activeRun?.id).toBe('srv-run-1');
    expect(useSimulationStore.getState().activeRun?.projectVersion).toBe(5);
    expect(useSimulationStore.getState().activeRunSource).toBe('server');
    expect(window.localStorage.getItem(STORAGE_KEYS.SIMULATION_RUNS)).toBeNull();
  });

  it('isolates workspaces and ignores stale responses when switching workspaces rapidly', async () => {
    let resolveWsA!: (projects: Project[]) => void;
    const wsAProj = makeProject({ id: 'proj-from-ws-a', name: 'Secret WS A' });
    const wsBProj = makeProject({ id: 'proj-from-ws-b', name: 'WS B Project' });

    vi.spyOn(apiRepository, 'listProjects').mockImplementation((wsId) => {
      if (wsId === 'ws-a') {
        return new Promise((resolve) => {
          resolveWsA = resolve;
        });
      }
      return Promise.resolve([wsBProj]);
    });
    vi.spyOn(apiRepository, 'listWorkspaceActivity').mockResolvedValue([]);
    vi.spyOn(apiRepository, 'listScenarios').mockResolvedValue([]);
    vi.spyOn(apiRepository, 'listSimulationRuns').mockResolvedValue([]);

    // Start syncing Workspace A (slow), then immediately switch to Workspace B (fast).
    const syncA = useProjectStore.getState().syncFromApiWorkspace('ws-a');
    const syncB = useProjectStore.getState().syncFromApiWorkspace('ws-b');

    await syncB;
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual(['proj-from-ws-b']);

    // Late Workspace A response must be discarded so Workspace A data never leaks into Workspace B.
    resolveWsA([wsAProj]);
    await syncA;
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual(['proj-from-ws-b']);
    expect(useProjectStore.getState().remoteWorkspaceId).toBe('ws-b');
  });

  it('keeps local preview mode strictly in LocalStorage and isolates it on switchToLocalMode', async () => {
    useProjectStore.setState({
      projects: [makeProject({ id: 'remote-only', name: 'Remote Only' })],
      remoteWorkspaceId: 'ws-a',
    });
    useSimulationStore.setState({
      scenarios: [makeScenario({ id: 'remote-scen', projectId: 'remote-only' })],
    });

    useAuthStore.getState().switchToLocalMode();

    expect(useProjectStore.getState().remoteWorkspaceId).toBeNull();
    expect(
      useProjectStore.getState().projects.some((p) => p.id === 'remote-only')
    ).toBe(false);
    expect(
      useSimulationStore.getState().scenarios.some((s) => s.id === 'remote-scen')
    ).toBe(false);
    expect(useSimulationStore.getState().persistenceMode).toBe('local');

    const localProj = await useProjectStore.getState().createProject({
      name: 'Local Preview Graph',
      description: 'Stored locally',
      domain: 'software',
    });
    expect(localProj.id.startsWith('proj_')).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEYS.PROJECTS)).toContain(
      'Local Preview Graph'
    );
  });
});
