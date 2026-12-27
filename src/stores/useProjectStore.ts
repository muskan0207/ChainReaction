import { create } from 'zustand';
import { SYSTEM_TEMPLATES } from '../features/templates/templatesData';
import { apiRepository } from '../repositories/apiRepository';
import { activityRepository } from '../repositories/localStorageRepository';
import { ApiRequestError, getAccessToken, getApiBaseUrl } from '../services/apiClient';
import {
  CURRENT_EXPORT_SCHEMA_VERSION,
  normalizeGraphEdge,
  normalizeGraphNode,
  normalizeProject,
  parseAndValidateImport,
} from '../services/graphValidation';
import { projectService } from '../services/projectService';
import type {
  ActivityEvent,
  GraphEdge,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
  SystemTemplate,
} from '../types';
import { createId } from '../utils/id';
import { useCollaborationStore } from './useCollaborationStore';
import { useSimulationStore } from './useSimulationStore';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

interface ProjectStoreState {
  projects: Project[];
  activities: ActivityEvent[];
  snapshotsByProject: Record<string, ProjectSnapshot[]>;
  snapshotsLoading: boolean;
  snapshotsError: string | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: string | null;
  initialized: boolean;
  remoteWorkspaceId: string | null;
  syncingRemote: boolean;
  remoteSyncError: string | null;

  initialize: () => void;
  syncFromApiWorkspace: (workspaceId: string) => Promise<void>;
  restoreLocalWorkspace: () => void;
  clearErrors: () => void;

  createProject: (input: {
    name: string;
    description: string;
    domain: ProjectDomain;
  }) => Promise<Project>;
  createFromTemplate: (
    templateId: string,
    customName?: string
  ) => Promise<Project | null>;
  saveProjectGraph: (
    projectId: string,
    nodes: GraphNode[],
    edges: GraphEdge[],
    logActivity?: boolean
  ) => Promise<boolean>;
  markUnsaved: () => void;
  updateProjectMetadata: (
    projectId: string,
    patch: { name?: string; description?: string; domain?: ProjectDomain }
  ) => Promise<Project | null>;
  renameProject: (
    projectId: string,
    name: string,
    description?: string
  ) => Promise<Project | null>;
  duplicateProject: (projectId: string) => Promise<Project | null>;
  deleteProject: (projectId: string) => Promise<boolean>;

  listSnapshots: (projectId: string) => ProjectSnapshot[];
  loadSnapshots: (projectId: string) => Promise<ProjectSnapshot[]>;
  createSnapshot: (
    projectId: string,
    name: string,
    description?: string,
    overrideGraph?: { nodes: GraphNode[]; edges: GraphEdge[] }
  ) => Promise<ProjectSnapshot | null>;
  restoreSnapshot: (projectId: string, snapshotId: string) => Promise<Project | null>;
  deleteSnapshot: (snapshotId: string, projectId?: string) => Promise<boolean>;

  exportProjectJson: (projectId: string) => Promise<string | null>;
  exportAllData: () => Promise<string>;
  importAllData: (rawJson: string) => Promise<{
    importedCount: number;
    firstProjectId?: string;
    warnings: string[];
  }>;
  restoreStarterProjects: () => void;
  clearAllLocalData: () => void;
}

function isRemoteApiActive(remoteWorkspaceId: string | null): boolean {
  return Boolean(remoteWorkspaceId && getApiBaseUrl() && getAccessToken());
}

function buildInitialBlankNodes(domain: ProjectDomain): GraphNode[] {
  return [
    normalizeGraphNode({
      id: createId('node'),
      type: 'systemNode',
      position: { x: 260, y: 180 },
      data: {
        label: 'Primary Entry Component',
        category: domain === 'supply-chain' ? 'supplier' : 'api-service',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        failureProbability: 1.5,
        recoveryTimeMinutes: 15,
        operationalCostPerHour: 240,
        description:
          'Starting component. Drag additional nodes from the Component Library and draw directed edges.',
        tags: ['entry-point'],
        customMetadata: {},
      },
    }),
  ];
}

function buildTemplateGraph(template: SystemTemplate): {
  nodes: GraphNode[];
  edges: GraphEdge[];
} {
  const idMap = new Map<string, string>();
  const nodes: GraphNode[] = template.nodes.map((node) => {
    const nextId = createId('node');
    idMap.set(node.id, nextId);
    return normalizeGraphNode({
      ...node,
      id: nextId,
      position: { ...node.position },
      data: {
        ...node.data,
        tags: node.data.tags ? [...node.data.tags] : undefined,
        customMetadata: node.data.customMetadata
          ? { ...node.data.customMetadata }
          : undefined,
      },
    });
  });

  const edges: GraphEdge[] = template.edges
    .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
    .map((edge) =>
      normalizeGraphEdge({
        ...edge,
        id: createId('edge'),
        source: idMap.get(edge.source)!,
        target: idMap.get(edge.target)!,
        data: edge.data ? { ...edge.data } : undefined,
      })
    );

  return { nodes, edges };
}

interface QueuedGraphSave {
  nodes: GraphNode[];
  edges: GraphEdge[];
  logActivity: boolean;
  resolvers: Array<(ok: boolean) => void>;
}

let workspaceEpoch = 0;
const saveInFlight = new Map<string, boolean>();
const saveQueued = new Map<string, QueuedGraphSave>();

function resetSaveCoordinators(): void {
  saveInFlight.clear();
  for (const q of saveQueued.values()) {
    for (const resolve of q.resolvers) resolve(false);
  }
  saveQueued.clear();
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  projects: [],
  activities: [],
  snapshotsByProject: {},
  snapshotsLoading: false,
  snapshotsError: null,
  saveStatus: 'saved',
  saveError: null,
  lastSavedAt: null,
  initialized: false,
  remoteWorkspaceId: null,
  syncingRemote: false,
  remoteSyncError: null,

  initialize: () => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) return;
    const projects = projectService.ensureInitialSeed();
    const activities = activityRepository.findAll();
    set({
      projects,
      activities,
      snapshotsByProject: {},
      snapshotsError: null,
      initialized: true,
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: projects[0]?.updatedAt ?? null,
    });
  },

  clearErrors: () =>
    set({ saveError: null, remoteSyncError: null, snapshotsError: null }),

  syncFromApiWorkspace: async (workspaceId) => {
    if (!workspaceId || !getApiBaseUrl() || !getAccessToken()) return;
    const epoch = ++workspaceEpoch;
    resetSaveCoordinators();
    useCollaborationStore.getState().clearConflict();
    useSimulationStore.getState().resetForRemoteWorkspace(workspaceId);

    // Clear previous workspace/user data immediately so nothing leaks while loading.
    set({
      projects: [],
      activities: [],
      snapshotsByProject: {},
      snapshotsLoading: false,
      snapshotsError: null,
      syncingRemote: true,
      remoteSyncError: null,
      remoteWorkspaceId: workspaceId,
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: null,
    });

    try {
      const [remoteProjects, remoteActivities] = await Promise.all([
        apiRepository.listProjects(workspaceId),
        apiRepository.listWorkspaceActivity(workspaceId).catch(() => [] as ActivityEvent[]),
      ]);

      if (epoch !== workspaceEpoch) return;

      const normalized = remoteProjects.map(normalizeProject);

      set({
        projects: normalized,
        activities: remoteActivities,
        initialized: true,
        syncingRemote: false,
        saveStatus: 'saved',
        saveError: null,
        lastSavedAt: normalized[0]?.updatedAt ?? null,
      });

      await useSimulationStore
        .getState()
        .syncScenariosFromApi(normalized.map((p) => p.id));
    } catch (err) {
      if (epoch !== workspaceEpoch) return;
      set({
        syncingRemote: false,
        initialized: true,
        remoteSyncError:
          err instanceof Error
            ? err.message
            : 'Unable to load workspace projects from API.',
      });
    }
  },

  restoreLocalWorkspace: () => {
    workspaceEpoch += 1;
    resetSaveCoordinators();
    useCollaborationStore.getState().clearConflict();
    useSimulationStore.getState().hydrateLocalWorkspace();

    const projects = projectService.ensureInitialSeed();
    const activities = activityRepository.findAll();
    set({
      projects,
      activities,
      snapshotsByProject: {},
      snapshotsLoading: false,
      snapshotsError: null,
      remoteWorkspaceId: null,
      syncingRemote: false,
      remoteSyncError: null,
      saveStatus: 'saved',
      saveError: null,
      initialized: true,
      lastSavedAt: projects[0]?.updatedAt ?? null,
    });
  },

  createProject: async (input) => {
    const { remoteWorkspaceId } = get();

    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      const epoch = workspaceEpoch;
      const initialNodes = buildInitialBlankNodes(input.domain);
      set({ saveStatus: 'saving', saveError: null });
      try {
        const created = await apiRepository.createProject(remoteWorkspaceId, {
          name: input.name.trim() || 'Untitled System',
          description: input.description.trim() || 'Custom dependency model.',
          domain: input.domain,
          nodes: initialNodes,
          edges: [],
        });
        const normalized = normalizeProject(created);
        if (epoch === workspaceEpoch) {
          set((state) => ({
            projects: [
              normalized,
              ...state.projects.filter((p) => p.id !== normalized.id),
            ],
            saveStatus: 'saved',
            saveError: null,
            lastSavedAt: normalized.updatedAt,
          }));
        }
        return normalized;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to create project on backend.';
        if (epoch === workspaceEpoch) {
          set({ saveStatus: 'error', saveError: msg });
        }
        throw err;
      }
    }

    const { project } = projectService.createBlankProject(input);
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: project.updatedAt,
    });
    return project;
  },

  createFromTemplate: async (templateId, customName) => {
    const { remoteWorkspaceId } = get();
    const template = SYSTEM_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return null;

    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      const epoch = workspaceEpoch;
      const { nodes, edges } = buildTemplateGraph(template);
      set({ saveStatus: 'saving', saveError: null });
      try {
        const created = await apiRepository.createProject(remoteWorkspaceId, {
          name: customName?.trim() || template.name,
          description: template.description,
          domain: template.domain,
          templateId: template.id,
          nodes,
          edges,
        });
        const normalized = normalizeProject(created);
        if (epoch === workspaceEpoch) {
          set((state) => ({
            projects: [
              normalized,
              ...state.projects.filter((p) => p.id !== normalized.id),
            ],
            saveStatus: 'saved',
            saveError: null,
            lastSavedAt: normalized.updatedAt,
          }));
        }
        return normalized;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to create project from template on backend.';
        if (epoch === workspaceEpoch) {
          set({ saveStatus: 'error', saveError: msg });
        }
        throw err;
      }
    }

    const res = projectService.createFromTemplate(templateId, customName);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  saveProjectGraph: async (projectId, nodes, edges, logActivity = false) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existing = projects.find((p) => p.id === projectId);
      if (!existing) {
        set({ saveStatus: 'error', saveError: 'Project not found in active workspace.' });
        return false;
      }

      const epoch = workspaceEpoch;
      const optimisticUpdatedAt = new Date().toISOString();

      // Update in-memory graph immediately so UI stays responsive.
      set((state) => ({
        projects: state.projects.map((p) =>
          p.id === projectId
            ? { ...p, nodes, edges, updatedAt: optimisticUpdatedAt }
            : p
        ),
        saveStatus: 'saving',
        saveError: null,
      }));

      // Serialize concurrent saves per project so every request sends the latest server version
      // and stale responses never overwrite newer edits or clear 'saving' prematurely.
      if (saveInFlight.get(projectId)) {
        return new Promise<boolean>((resolve) => {
          const currentQueue = saveQueued.get(projectId);
          if (currentQueue) {
            currentQueue.nodes = nodes;
            currentQueue.edges = edges;
            currentQueue.logActivity = currentQueue.logActivity || logActivity;
            currentQueue.resolvers.push(resolve);
          } else {
            saveQueued.set(projectId, {
              nodes,
              edges,
              logActivity,
              resolvers: [resolve],
            });
          }
        });
      }

      const runSaveLoop = async (
        initialNodes: GraphNode[],
        initialEdges: GraphEdge[]
      ): Promise<boolean> => {
        saveInFlight.set(projectId, true);
        let curNodes = initialNodes;
        let curEdges = initialEdges;
        let curResolvers: Array<(ok: boolean) => void> = [];
        let lastOk = false;
        let currentExpectedVersion = existing.version;

        try {
          while (true) {
            if (epoch !== workspaceEpoch) {
              for (const resolve of curResolvers) resolve(false);
              return false;
            }

            const saved = await apiRepository.saveProjectGraph(
              projectId,
              currentExpectedVersion,
              curNodes,
              curEdges
            );

            if (epoch !== workspaceEpoch) {
              for (const resolve of curResolvers) resolve(false);
              return false;
            }

            currentExpectedVersion = saved.version;
            useCollaborationStore.getState().clearConflict();
            lastOk = true;

            const nextQueued = saveQueued.get(projectId);
            if (nextQueued) {
              // Newer edits are already queued: keep them intact on the project and only bump version.
              set((state) => ({
                projects: state.projects.map((p) =>
                  p.id === projectId
                    ? { ...p, version: saved.version, updatedAt: saved.updatedAt }
                    : p
                ),
                saveStatus: 'saving',
                saveError: null,
              }));
              for (const resolve of curResolvers) resolve(true);
              saveQueued.delete(projectId);
              curNodes = nextQueued.nodes;
              curEdges = nextQueued.edges;
              curResolvers = nextQueued.resolvers;
              continue;
            }

            // No newer edits pending: commit authoritative server graph and mark saved.
            set((state) => ({
              projects: state.projects.map((p) =>
                p.id === projectId
                  ? normalizeProject({
                      ...p,
                      version: saved.version,
                      updatedAt: saved.updatedAt,
                      nodes: saved.nodes,
                      edges: saved.edges,
                    })
                  : p
              ),
              saveStatus: 'saved',
              saveError: null,
              lastSavedAt: saved.updatedAt,
            }));
            for (const resolve of curResolvers) resolve(true);
            return lastOk;
          }
        } catch (err) {
          if (epoch === workspaceEpoch) {
            if (err instanceof ApiRequestError && err.statusCode === 409) {
              const latest = err.details?.latestGraph as
                | { version: number; nodes: GraphNode[]; edges: GraphEdge[] }
                | undefined;
              if (latest) {
                useCollaborationStore.getState().setConflict({
                  projectId,
                  message: err.message,
                  latestGraph: latest,
                });
              }
            }
            const msg =
              err instanceof Error
                ? err.message
                : 'Unable to save topology changes to backend.';
            set({ saveStatus: 'error', saveError: msg });
          }

          const remainingQueue = saveQueued.get(projectId);
          saveQueued.delete(projectId);
          for (const resolve of curResolvers) resolve(false);
          if (remainingQueue) {
            for (const resolve of remainingQueue.resolvers) resolve(false);
          }
          return false;
        } finally {
          if (epoch === workspaceEpoch) {
            saveInFlight.delete(projectId);
          }
        }
      };

      return runSaveLoop(nodes, edges);
    }

    // Local preview mode
    set({ saveStatus: 'saving', saveError: null });
    const res = projectService.updateProjectGraph(projectId, nodes, edges, logActivity);
    if (!res) {
      set({ saveStatus: 'error', saveError: 'Unable to save project to local storage.' });
      return false;
    }
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: res.project.updatedAt,
    });
    return true;
  },

  markUnsaved: () =>
    set((state) =>
      state.saveStatus === 'error'
        ? { saveStatus: 'unsaved' }
        : { saveStatus: 'unsaved', saveError: null }
    ),

  updateProjectMetadata: async (projectId, patch) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existing = projects.find((p) => p.id === projectId);
      if (!existing) return null;

      const epoch = workspaceEpoch;
      const previousMeta = {
        name: existing.name,
        description: existing.description,
        domain: existing.domain,
      };
      const optimistic: Project = {
        ...existing,
        name: patch.name?.trim() || existing.name,
        description:
          patch.description !== undefined
            ? patch.description.trim()
            : existing.description,
        domain: patch.domain ?? existing.domain,
        updatedAt: new Date().toISOString(),
      };

      set((state) => ({
        projects: state.projects.map((p) => (p.id === projectId ? optimistic : p)),
        saveStatus: 'saving',
        saveError: null,
      }));

      try {
        const updated = await apiRepository.updateProjectMetadata(projectId, patch);
        const normalized = normalizeProject(updated);
        if (epoch === workspaceEpoch) {
          set((state) => ({
            projects: state.projects.map((p) =>
              p.id === projectId
                ? {
                    ...p,
                    name: normalized.name,
                    description: normalized.description,
                    domain: normalized.domain,
                    updatedAt: normalized.updatedAt,
                    version: Math.max(p.version, normalized.version),
                  }
                : p
            ),
            saveStatus: saveInFlight.get(projectId) ? 'saving' : 'saved',
            saveError: null,
            lastSavedAt: normalized.updatedAt,
          }));
        }
        return normalized;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to update project metadata.';
        if (epoch === workspaceEpoch) {
          // Roll back metadata while preserving any in-memory graph edits.
          set((state) => ({
            projects: state.projects.map((p) =>
              p.id === projectId ? { ...p, ...previousMeta } : p
            ),
            saveStatus: 'error',
            saveError: msg,
          }));
        }
        throw err;
      }
    }

    const res = projectService.updateProjectMetadata(projectId, patch);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  renameProject: (projectId, name, description) => {
    return get().updateProjectMetadata(projectId, { name, description });
  },

  duplicateProject: async (projectId) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const source = projects.find((p) => p.id === projectId);
      if (!source) return null;
      const epoch = workspaceEpoch;
      set({ saveStatus: 'saving', saveError: null });
      try {
        const created = await apiRepository.duplicateProject(projectId);
        const normalized = normalizeProject(created);
        if (epoch === workspaceEpoch) {
          set((state) => ({
            projects: [
              normalized,
              ...state.projects.filter((p) => p.id !== normalized.id),
            ],
            saveStatus: 'saved',
            saveError: null,
            lastSavedAt: normalized.updatedAt,
          }));
        }
        return normalized;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to duplicate project.';
        if (epoch === workspaceEpoch) {
          set({ saveStatus: 'error', saveError: msg });
        }
        throw err;
      }
    }

    const res = projectService.duplicateProject(projectId);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
    });
    return res.project;
  },

  deleteProject: async (projectId) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existed = projects.some((p) => p.id === projectId);
      if (!existed) return false;
      const epoch = workspaceEpoch;
      set({ saveError: null });
      try {
        await apiRepository.deleteProject(projectId);
        if (epoch !== workspaceEpoch) return false;
        saveInFlight.delete(projectId);
        saveQueued.delete(projectId);
        useSimulationStore.getState().clearProjectSimulations(projectId);
        set((state) => {
          const nextSnaps = { ...state.snapshotsByProject };
          delete nextSnaps[projectId];
          return {
            projects: state.projects.filter((p) => p.id !== projectId),
            snapshotsByProject: nextSnaps,
            saveError: null,
          };
        });
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to delete project.';
        if (epoch === workspaceEpoch) {
          set({ saveError: msg });
        }
        throw err;
      }
    }

    const res = projectService.deleteProject(projectId);
    if (!res.deleted) return false;
    useSimulationStore.getState().clearProjectSimulations(projectId);
    set((state) => {
      const nextSnaps = { ...state.snapshotsByProject };
      delete nextSnaps[projectId];
      return {
        projects: projectService.listProjects(),
        activities: activityRepository.findAll(),
        snapshotsByProject: nextSnaps,
      };
    });
    return true;
  },

  listSnapshots: (projectId) => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) {
      return get().snapshotsByProject[projectId] ?? [];
    }
    return projectService.listSnapshots(projectId);
  },

  loadSnapshots: async (projectId) => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) {
      const epoch = workspaceEpoch;
      set({ snapshotsLoading: true, snapshotsError: null });
      try {
        const list = await apiRepository.listSnapshots(projectId);
        if (epoch !== workspaceEpoch) return [];
        set((state) => ({
          snapshotsByProject: {
            ...state.snapshotsByProject,
            [projectId]: list,
          },
          snapshotsLoading: false,
          snapshotsError: null,
        }));
        return list;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load snapshots from backend.';
        if (epoch === workspaceEpoch) {
          set({ snapshotsLoading: false, snapshotsError: msg });
        }
        throw err;
      }
    }

    const localList = projectService.listSnapshots(projectId);
    set((state) => ({
      snapshotsByProject: {
        ...state.snapshotsByProject,
        [projectId]: localList,
      },
      snapshotsLoading: false,
      snapshotsError: null,
    }));
    return localList;
  },

  createSnapshot: async (projectId, name, description, overrideGraph) => {
    const { remoteWorkspaceId } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const epoch = workspaceEpoch;
      set({ snapshotsError: null });
      try {
        // Persist live canvas edits first so the server snapshot matches what the user sees.
        if (overrideGraph) {
          const savedOk = await get().saveProjectGraph(
            projectId,
            overrideGraph.nodes,
            overrideGraph.edges,
            false
          );
          if (!savedOk) {
            throw new Error(
              get().saveError || 'Save latest graph changes before creating a snapshot.'
            );
          }
        }
        const created = await apiRepository.createSnapshot(projectId, {
          name,
          description,
        });
        if (epoch === workspaceEpoch) {
          set((state) => ({
            snapshotsByProject: {
              ...state.snapshotsByProject,
              [projectId]: [
                created,
                ...(state.snapshotsByProject[projectId] ?? []).filter(
                  (s) => s.id !== created.id
                ),
              ],
            },
            snapshotsError: null,
          }));
        }
        return created;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to create snapshot.';
        if (epoch === workspaceEpoch) {
          set({ snapshotsError: msg });
        }
        throw err;
      }
    }

    const res = projectService.createSnapshot(
      projectId,
      name,
      description,
      overrideGraph
    );
    if (!res) return null;
    set((state) => ({
      activities: activityRepository.findAll(),
      snapshotsByProject: {
        ...state.snapshotsByProject,
        [projectId]: projectService.listSnapshots(projectId),
      },
    }));
    return res.snapshot;
  },

  restoreSnapshot: async (projectId, snapshotId) => {
    const { remoteWorkspaceId } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const epoch = workspaceEpoch;
      set({ snapshotsError: null, saveStatus: 'saving', saveError: null });
      try {
        const restored = await apiRepository.restoreSnapshot(projectId, snapshotId);
        if (epoch !== workspaceEpoch) return null;

        useCollaborationStore.getState().clearConflict();

        let restoredProject: Project | null = null;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== projectId) return p;
            restoredProject = normalizeProject({
              ...p,
              version: restored.version,
              updatedAt: restored.updatedAt,
              nodes: restored.nodes,
              edges: restored.edges,
            });
            return restoredProject;
          }),
          saveStatus: 'saved',
          saveError: null,
          snapshotsError: null,
          lastSavedAt: restored.updatedAt,
        }));
        return restoredProject;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to restore snapshot.';
        if (epoch === workspaceEpoch) {
          set({ saveStatus: 'error', saveError: msg, snapshotsError: msg });
        }
        throw err;
      }
    }

    const res = projectService.restoreSnapshot(projectId, snapshotId);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  deleteSnapshot: async (snapshotId, projectId) => {
    const { remoteWorkspaceId } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      if (!projectId) {
        throw new Error('Project ID is required to delete a backend snapshot.');
      }
      const epoch = workspaceEpoch;
      set({ snapshotsError: null });
      try {
        await apiRepository.deleteSnapshot(projectId, snapshotId);
        if (epoch !== workspaceEpoch) return false;
        set((state) => ({
          snapshotsByProject: {
            ...state.snapshotsByProject,
            [projectId]: (state.snapshotsByProject[projectId] ?? []).filter(
              (s) => s.id !== snapshotId
            ),
          },
          snapshotsError: null,
        }));
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to delete snapshot.';
        if (epoch === workspaceEpoch) {
          set({ snapshotsError: msg });
        }
        throw err;
      }
    }

    const deleted = projectService.deleteSnapshot(snapshotId);
    if (projectId) {
      set((state) => ({
        snapshotsByProject: {
          ...state.snapshotsByProject,
          [projectId]: projectService.listSnapshots(projectId),
        },
      }));
    }
    return deleted;
  },

  exportProjectJson: async (projectId) => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) {
      const payload = await apiRepository.exportProjectV2(projectId);
      return JSON.stringify(payload, null, 2);
    }

    const res = projectService.exportSingleProject(projectId);
    if (!res) return null;
    set({ activities: activityRepository.findAll() });
    return res.json;
  },

  exportAllData: async () => {
    const { remoteWorkspaceId } = get();
    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      const remoteProjects = await apiRepository.listProjects(remoteWorkspaceId);
      const normalized = remoteProjects.map(normalizeProject);
      const payload = {
        schemaVersion: CURRENT_EXPORT_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        application: 'ChainReaction',
        workspaceId: remoteWorkspaceId,
        projects: normalized,
      };
      return JSON.stringify(payload, null, 2);
    }

    const { json } = projectService.exportWorkspacePayload();
    set({ activities: activityRepository.findAll() });
    return json;
  },

  importAllData: async (rawJson) => {
    const { remoteWorkspaceId } = get();
    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      const { projects: incoming, warnings } = parseAndValidateImport(rawJson);
      const epoch = workspaceEpoch;
      const createdProjects: Project[] = [];
      set({ saveStatus: 'saving', saveError: null });

      try {
        for (const imported of incoming) {
          const created = await apiRepository.createProject(remoteWorkspaceId, {
            name: imported.name,
            description: imported.description,
            domain: imported.domain,
            nodes: imported.nodes,
            edges: imported.edges,
          });
          const normalized = normalizeProject(created);
          createdProjects.push(normalized);
        }

        if (epoch === workspaceEpoch) {
          set((state) => ({
            projects: [...createdProjects, ...state.projects],
            saveStatus: 'saved',
            saveError: null,
            lastSavedAt: createdProjects[0]?.updatedAt ?? state.lastSavedAt,
          }));
        }

        return {
          importedCount: createdProjects.length,
          firstProjectId: createdProjects[0]?.id,
          warnings,
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to import projects into backend workspace.';
        if (epoch === workspaceEpoch) {
          if (createdProjects.length > 0) {
            set((state) => ({
              projects: [...createdProjects, ...state.projects],
              saveStatus: 'error',
              saveError: msg,
            }));
          } else {
            set({ saveStatus: 'error', saveError: msg });
          }
        }
        throw err;
      }
    }

    const { importedCount, importedProjects, projects, warnings } =
      projectService.importWorkspacePayload(rawJson);
    set({
      projects,
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      saveError: null,
    });
    return {
      importedCount,
      firstProjectId: importedProjects[0]?.id,
      warnings,
    };
  },

  restoreStarterProjects: () => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) return;
    const { projects } = projectService.restoreStarterProjects();
    set({
      projects,
      activities: activityRepository.findAll(),
    });
  },

  clearAllLocalData: () => {
    if (isRemoteApiActive(get().remoteWorkspaceId)) return;
    projectService.clearAllLocalData();
    useSimulationStore.getState().hydrateLocalWorkspace();
    set({
      projects: [],
      activities: [],
      snapshotsByProject: {},
      snapshotsError: null,
      saveStatus: 'saved',
      saveError: null,
      lastSavedAt: null,
    });
  },
}));
