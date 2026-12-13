import { create } from 'zustand';
import { apiRepository } from '../repositories/apiRepository';
import { activityRepository } from '../repositories/localStorageRepository';
import { ApiRequestError, getAccessToken, getApiBaseUrl } from '../services/apiClient';
import { normalizeProject } from '../services/graphValidation';
import { projectService } from '../services/projectService';
import type {
  ActivityEvent,
  GraphEdge,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
} from '../types';
import { useCollaborationStore } from './useCollaborationStore';
import { useSimulationStore } from './useSimulationStore';

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

interface ProjectStoreState {
  projects: Project[];
  activities: ActivityEvent[];
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  initialized: boolean;
  remoteWorkspaceId: string | null;
  syncingRemote: boolean;
  remoteSyncError: string | null;

  initialize: () => void;
  syncFromApiWorkspace: (workspaceId: string) => Promise<void>;
  restoreLocalWorkspace: () => void;
  createProject: (input: { name: string; description: string; domain: ProjectDomain }) => Project;
  createFromTemplate: (templateId: string, customName?: string) => Project | null;
  saveProjectGraph: (
    projectId: string,
    nodes: GraphNode[],
    edges: GraphEdge[],
    logActivity?: boolean
  ) => void;
  markUnsaved: () => void;
  updateProjectMetadata: (
    projectId: string,
    patch: { name?: string; description?: string; domain?: ProjectDomain }
  ) => Project | null;
  renameProject: (projectId: string, name: string, description?: string) => Project | null;
  duplicateProject: (projectId: string) => Project | null;
  deleteProject: (projectId: string) => boolean;

  listSnapshots: (projectId: string) => ProjectSnapshot[];
  createSnapshot: (
    projectId: string,
    name: string,
    description?: string,
    overrideGraph?: { nodes: GraphNode[]; edges: GraphEdge[] }
  ) => ProjectSnapshot | null;
  restoreSnapshot: (projectId: string, snapshotId: string) => Project | null;
  deleteSnapshot: (snapshotId: string, projectId?: string) => boolean;

  exportProjectJson: (projectId: string) => string | null;
  exportAllData: () => string;
  importAllData: (rawJson: string) => {
    importedCount: number;
    firstProjectId?: string;
    warnings: string[];
  };
  restoreStarterProjects: () => void;
  clearAllLocalData: () => void;
}

function isRemoteApiActive(remoteWorkspaceId: string | null): boolean {
  return Boolean(remoteWorkspaceId && getApiBaseUrl() && getAccessToken());
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  projects: [],
  activities: [],
  saveStatus: 'saved',
  lastSavedAt: null,
  initialized: false,
  remoteWorkspaceId: null,
  syncingRemote: false,
  remoteSyncError: null,

  initialize: () => {
    const projects = projectService.ensureInitialSeed();
    const activities = activityRepository.findAll();
    set({
      projects,
      activities,
      initialized: true,
      saveStatus: 'saved',
      lastSavedAt: projects[0]?.updatedAt ?? null,
    });
  },

  syncFromApiWorkspace: async (workspaceId) => {
    if (!workspaceId || !getApiBaseUrl() || !getAccessToken()) return;
    set({ syncingRemote: true, remoteSyncError: null, remoteWorkspaceId: workspaceId });
    try {
      const [remoteProjects, remoteActivities] = await Promise.all([
        apiRepository.listProjects(workspaceId),
        apiRepository.listWorkspaceActivity(workspaceId).catch(() => [] as ActivityEvent[]),
      ]);
      const normalized = remoteProjects.map(normalizeProject);
      set({
        projects: normalized,
        activities: remoteActivities,
        initialized: true,
        syncingRemote: false,
        saveStatus: 'saved',
        lastSavedAt: normalized[0]?.updatedAt ?? null,
      });
      void useSimulationStore
        .getState()
        .syncScenariosFromApi(normalized.map((p) => p.id));
    } catch (err) {
      set({
        syncingRemote: false,
        remoteSyncError:
          err instanceof Error ? err.message : 'Unable to load workspace projects from API.',
      });
    }
  },

  restoreLocalWorkspace: () => {
    const projects = projectService.ensureInitialSeed();
    const activities = activityRepository.findAll();
    useCollaborationStore.getState().clearConflict();
    set({
      projects,
      activities,
      remoteWorkspaceId: null,
      syncingRemote: false,
      remoteSyncError: null,
      saveStatus: 'saved',
      lastSavedAt: projects[0]?.updatedAt ?? null,
    });
  },

  createProject: (input) => {
    const { remoteWorkspaceId } = get();
    const { project } = projectService.createBlankProject(input);

    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      set((state) => ({
        projects: [project, ...state.projects],
        saveStatus: 'saving',
        lastSavedAt: project.updatedAt,
      }));
      void apiRepository
        .createProject(remoteWorkspaceId, {
          name: project.name,
          description: project.description,
          domain: project.domain,
          nodes: project.nodes,
          edges: project.edges,
        })
        .then((created) => {
          const normalized = normalizeProject(created);
          set((state) => ({
            projects: state.projects.map((p) => (p.id === project.id ? normalized : p)),
            saveStatus: 'saved',
            lastSavedAt: normalized.updatedAt,
          }));
        })
        .catch(() => {
          set({ saveStatus: 'unsaved' });
        });
      return project;
    }

    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      lastSavedAt: project.updatedAt,
    });
    return project;
  },

  createFromTemplate: (templateId, customName) => {
    const { remoteWorkspaceId } = get();
    const res = projectService.createFromTemplate(templateId, customName);
    if (!res) return null;

    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      const localProj = res.project;
      set((state) => ({
        projects: [localProj, ...state.projects],
        saveStatus: 'saving',
        lastSavedAt: localProj.updatedAt,
      }));
      void apiRepository
        .createProject(remoteWorkspaceId, {
          name: localProj.name,
          description: localProj.description,
          domain: localProj.domain,
          templateId: localProj.templateId,
          nodes: localProj.nodes,
          edges: localProj.edges,
        })
        .then((created) => {
          const normalized = normalizeProject(created);
          set((state) => ({
            projects: state.projects.map((p) => (p.id === localProj.id ? normalized : p)),
            saveStatus: 'saved',
            lastSavedAt: normalized.updatedAt,
          }));
        })
        .catch(() => {
          set({ saveStatus: 'unsaved' });
        });
      return localProj;
    }

    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  saveProjectGraph: (projectId, nodes, edges, logActivity = false) => {
    const { remoteWorkspaceId, projects } = get();
    set({ saveStatus: 'saving' });

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existing = projects.find((p) => p.id === projectId);
      if (!existing) {
        set({ saveStatus: 'unsaved' });
        return;
      }

      const optimisticUpdatedAt = new Date().toISOString();
      set((state) => ({
        projects: state.projects.map((p) =>
          p.id === projectId
            ? { ...p, nodes, edges, updatedAt: optimisticUpdatedAt }
            : p
        ),
      }));

      void apiRepository
        .saveProjectGraph(projectId, existing.version, nodes, edges)
        .then((saved) => {
          useCollaborationStore.getState().clearConflict();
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
            lastSavedAt: saved.updatedAt,
          }));
        })
        .catch((err) => {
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
          set({ saveStatus: 'unsaved' });
        });
      return;
    }

    const res = projectService.updateProjectGraph(projectId, nodes, edges, logActivity);
    if (!res) {
      set({ saveStatus: 'unsaved' });
      return;
    }
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      lastSavedAt: res.project.updatedAt,
    });
  },

  markUnsaved: () => set({ saveStatus: 'unsaved' }),

  updateProjectMetadata: (projectId, patch) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existing = projects.find((p) => p.id === projectId);
      if (!existing) return null;
      const optimistic: Project = {
        ...existing,
        name: patch.name?.trim() || existing.name,
        description: patch.description ?? existing.description,
        domain: patch.domain ?? existing.domain,
        updatedAt: new Date().toISOString(),
      };
      set((state) => ({
        projects: state.projects.map((p) => (p.id === projectId ? optimistic : p)),
        saveStatus: 'saving',
      }));
      void apiRepository
        .updateProjectMetadata(projectId, patch)
        .then((updated) => {
          const normalized = normalizeProject(updated);
          set((state) => ({
            projects: state.projects.map((p) => (p.id === projectId ? normalized : p)),
            saveStatus: 'saved',
            lastSavedAt: normalized.updatedAt,
          }));
        })
        .catch(() => set({ saveStatus: 'unsaved' }));
      return optimistic;
    }

    const res = projectService.updateProjectMetadata(projectId, patch);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  renameProject: (projectId, name, description) => {
    return get().updateProjectMetadata(projectId, { name, description });
  },

  duplicateProject: (projectId) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const source = projects.find((p) => p.id === projectId);
      if (!source) return null;
      const tempCopy: Project = {
        ...source,
        id: `pending_${Date.now()}`,
        name: `${source.name} (Copy)`,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      set((state) => ({ projects: [tempCopy, ...state.projects] }));
      void apiRepository
        .duplicateProject(projectId)
        .then((created) => {
          const normalized = normalizeProject(created);
          set((state) => ({
            projects: state.projects.map((p) => (p.id === tempCopy.id ? normalized : p)),
          }));
        })
        .catch(() => {
          set((state) => ({
            projects: state.projects.filter((p) => p.id !== tempCopy.id),
          }));
        });
      return tempCopy;
    }

    const res = projectService.duplicateProject(projectId);
    if (!res) return null;
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
    });
    return res.project;
  },

  deleteProject: (projectId) => {
    const { remoteWorkspaceId, projects } = get();

    if (isRemoteApiActive(remoteWorkspaceId)) {
      const existed = projects.some((p) => p.id === projectId);
      if (!existed) return false;
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== projectId),
      }));
      useSimulationStore.getState().clearProjectSimulations(projectId);
      void apiRepository.deleteProject(projectId).catch(() => {
        if (remoteWorkspaceId) {
          void get().syncFromApiWorkspace(remoteWorkspaceId);
        }
      });
      return true;
    }

    const res = projectService.deleteProject(projectId);
    if (!res.deleted) return false;
    useSimulationStore.getState().clearProjectSimulations(projectId);
    set({
      projects: projectService.listProjects(),
      activities: activityRepository.findAll(),
    });
    return true;
  },

  listSnapshots: (projectId) => projectService.listSnapshots(projectId),

  createSnapshot: (projectId, name, description, overrideGraph) => {
    const { remoteWorkspaceId } = get();
    const res = projectService.createSnapshot(
      projectId,
      name,
      description,
      overrideGraph
    );
    if (isRemoteApiActive(remoteWorkspaceId)) {
      void apiRepository.createSnapshot(projectId, { name, description }).catch(() => {
        // Local snapshot remains available if offline
      });
    }
    if (!res) return null;
    set({ activities: activityRepository.findAll() });
    return res.snapshot;
  },

  restoreSnapshot: (projectId, snapshotId) => {
    const { remoteWorkspaceId } = get();
    const res = projectService.restoreSnapshot(projectId, snapshotId);
    if (isRemoteApiActive(remoteWorkspaceId)) {
      void apiRepository
        .restoreSnapshot(projectId, snapshotId)
        .then(() => {
          if (remoteWorkspaceId) {
            void get().syncFromApiWorkspace(remoteWorkspaceId);
          }
        })
        .catch(() => {
          // Handled gracefully
        });
    }
    if (!res) return null;
    set({
      projects: isRemoteApiActive(remoteWorkspaceId)
        ? get().projects.map((p) => (p.id === projectId ? res.project : p))
        : projectService.listProjects(),
      activities: activityRepository.findAll(),
      saveStatus: 'saved',
      lastSavedAt: res.project.updatedAt,
    });
    return res.project;
  },

  deleteSnapshot: (snapshotId, projectId) => {
    const { remoteWorkspaceId } = get();
    if (isRemoteApiActive(remoteWorkspaceId) && projectId) {
      void apiRepository.deleteSnapshot(projectId, snapshotId).catch(() => {
        // Handled gracefully
      });
    }
    return projectService.deleteSnapshot(snapshotId);
  },

  exportProjectJson: (projectId) => {
    const res = projectService.exportSingleProject(projectId);
    if (!res) return null;
    set({ activities: activityRepository.findAll() });
    return res.json;
  },

  exportAllData: () => {
    const { json } = projectService.exportWorkspacePayload();
    set({ activities: activityRepository.findAll() });
    return json;
  },

  importAllData: (rawJson) => {
    const { importedCount, importedProjects, projects, warnings } =
      projectService.importWorkspacePayload(rawJson);
    const { remoteWorkspaceId } = get();
    if (isRemoteApiActive(remoteWorkspaceId) && remoteWorkspaceId) {
      for (const imported of importedProjects) {
        void apiRepository
          .createProject(remoteWorkspaceId, {
            name: imported.name,
            description: imported.description,
            domain: imported.domain,
            nodes: imported.nodes,
            edges: imported.edges,
          })
          .then(() => get().syncFromApiWorkspace(remoteWorkspaceId))
          .catch(() => {
            // Keep imported project locally if API rejects
          });
      }
    }
    set({
      projects: isRemoteApiActive(remoteWorkspaceId)
        ? [...importedProjects, ...get().projects]
        : projects,
      activities: activityRepository.findAll(),
    });
    return {
      importedCount,
      firstProjectId: importedProjects[0]?.id,
      warnings,
    };
  },

  restoreStarterProjects: () => {
    const { projects } = projectService.restoreStarterProjects();
    set({
      projects,
      activities: activityRepository.findAll(),
    });
  },

  clearAllLocalData: () => {
    projectService.clearAllLocalData();
    useSimulationStore.getState().hydrate();
    useSimulationStore.getState().setActiveRun(null);
    set({
      projects: [],
      activities: [],
      saveStatus: 'saved',
      lastSavedAt: null,
    });
  },
}));
