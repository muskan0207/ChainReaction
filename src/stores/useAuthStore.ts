import { create } from 'zustand';
import {
  apiRepository,
  type WorkspaceMemberRecord,
  type WorkspaceRole,
  type WorkspaceSummary,
} from '../repositories/apiRepository';
import {
  apiRequest,
  getApiBaseUrl,
  probeBackendHealth,
  setAccessToken,
  setApiBaseUrl,
  type BackendHealthStatus,
} from '../services/apiClient';
import { useCollaborationStore } from './useCollaborationStore';
import { useProjectStore } from './useProjectStore';
import { useSimulationStore } from './useSimulationStore';

export interface AuthUserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
}

export interface UserSessionRecord {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface AuthResponse {
  accessToken: string;
  sessionId: string;
  user: AuthUserProfile;
  workspaces: WorkspaceSummary[];
}

interface AuthStoreState {
  persistenceMode: 'local' | 'api';
  apiBaseUrl: string;
  health: BackendHealthStatus | null;
  checkingHealth: boolean;

  user: AuthUserProfile | null;
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  members: WorkspaceMemberRecord[];
  sessions: UserSessionRecord[];
  authLoading: boolean;
  authError: string | null;

  configureBackendUrl: (url: string) => Promise<BackendHealthStatus>;
  switchToLocalMode: () => void;
  checkBackendHealth: () => Promise<BackendHealthStatus>;
  restoreSession: () => Promise<boolean>;
  register: (input: {
    email: string;
    password: string;
    displayName: string;
    workspaceName?: string;
  }) => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setActiveWorkspace: (workspaceId: string) => Promise<void>;
  refreshWorkspaceMembers: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  getActiveRole: () => WorkspaceRole | null;
}

let authEpoch = 0;

function resetSessionDataToLocal(): void {
  authEpoch += 1;
  useCollaborationStore.getState().disconnect();
  useProjectStore.getState().restoreLocalWorkspace();
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  persistenceMode: getApiBaseUrl() ? 'api' : 'local',
  apiBaseUrl: getApiBaseUrl(),
  health: null,
  checkingHealth: false,

  user: null,
  workspaces: [],
  activeWorkspaceId: null,
  members: [],
  sessions: [],
  authLoading: false,
  authError: null,

  configureBackendUrl: async (url) => {
    setApiBaseUrl(url);
    const clean = getApiBaseUrl();
    set({ apiBaseUrl: clean, checkingHealth: true, authError: null });
    if (!clean) {
      setAccessToken(null);
      set({
        persistenceMode: 'local',
        health: null,
        checkingHealth: false,
        user: null,
        workspaces: [],
        activeWorkspaceId: null,
        members: [],
        sessions: [],
      });
      resetSessionDataToLocal();
      return probeBackendHealth('');
    }

    const health = await probeBackendHealth(clean);
    set({
      health,
      checkingHealth: false,
      persistenceMode: health.reachable ? 'api' : 'local',
    });
    return health;
  },

  switchToLocalMode: () => {
    setAccessToken(null);
    setApiBaseUrl('');
    set({
      persistenceMode: 'local',
      apiBaseUrl: '',
      health: null,
      user: null,
      workspaces: [],
      activeWorkspaceId: null,
      members: [],
      sessions: [],
      authError: null,
    });
    resetSessionDataToLocal();
  },

  checkBackendHealth: async () => {
    const url = get().apiBaseUrl;
    set({ checkingHealth: true });
    const health = await probeBackendHealth(url);
    set({
      health,
      checkingHealth: false,
      persistenceMode: url && health.reachable ? 'api' : 'local',
    });
    return health;
  },

  restoreSession: async () => {
    if (!get().apiBaseUrl) return false;
    const epoch = ++authEpoch;
    try {
      const data = await apiRequest<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({}),
        skipAuthRefresh: true,
      });
      if (epoch !== authEpoch) return false;

      setAccessToken(data.accessToken);
      const firstWs = data.workspaces[0]?.id ?? null;
      useCollaborationStore.getState().disconnect();
      set({
        persistenceMode: 'api',
        user: data.user,
        workspaces: data.workspaces,
        activeWorkspaceId: firstWs,
        members: [],
        sessions: [],
      });
      if (firstWs) {
        await Promise.all([
          get().refreshWorkspaceMembers(),
          useProjectStore.getState().syncFromApiWorkspace(firstWs),
        ]);
      } else {
        useSimulationStore.getState().resetForRemoteWorkspace('');
        useProjectStore.setState({
          projects: [],
          activities: [],
          snapshotsByProject: {},
          remoteWorkspaceId: null,
          saveStatus: 'saved',
          saveError: null,
        });
      }
      return true;
    } catch {
      return false;
    }
  },

  register: async (input) => {
    const epoch = ++authEpoch;
    set({ authLoading: true, authError: null });
    try {
      const data = await apiRequest<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
        skipAuthRefresh: true,
      });
      if (epoch !== authEpoch) return;

      setAccessToken(data.accessToken);
      const firstWs = data.workspaces[0]?.id ?? null;
      useCollaborationStore.getState().disconnect();
      set({
        persistenceMode: 'api',
        user: data.user,
        workspaces: data.workspaces,
        activeWorkspaceId: firstWs,
        members: [],
        sessions: [],
        authLoading: false,
      });
      await Promise.all([
        get().refreshWorkspaceMembers(),
        get().refreshSessions(),
        firstWs
          ? useProjectStore.getState().syncFromApiWorkspace(firstWs)
          : Promise.resolve(),
      ]);
    } catch (err) {
      if (epoch === authEpoch) {
        set({
          authLoading: false,
          authError: err instanceof Error ? err.message : 'Registration failed.',
        });
      }
      throw err;
    }
  },

  login: async (input) => {
    const epoch = ++authEpoch;
    set({ authLoading: true, authError: null });
    try {
      const data = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
        skipAuthRefresh: true,
      });
      if (epoch !== authEpoch) return;

      setAccessToken(data.accessToken);
      const firstWs = data.workspaces[0]?.id ?? null;
      useCollaborationStore.getState().disconnect();
      set({
        persistenceMode: 'api',
        user: data.user,
        workspaces: data.workspaces,
        activeWorkspaceId: firstWs,
        members: [],
        sessions: [],
        authLoading: false,
      });
      await Promise.all([
        get().refreshWorkspaceMembers(),
        get().refreshSessions(),
        firstWs
          ? useProjectStore.getState().syncFromApiWorkspace(firstWs)
          : Promise.resolve(),
      ]);
    } catch (err) {
      if (epoch === authEpoch) {
        set({
          authLoading: false,
          authError: err instanceof Error ? err.message : 'Sign-in failed.',
        });
      }
      throw err;
    }
  },

  logout: async () => {
    try {
      if (get().user) {
        await apiRequest('/auth/logout', { method: 'POST', skipAuthRefresh: true });
      }
    } finally {
      setAccessToken(null);
      set({
        user: null,
        workspaces: [],
        activeWorkspaceId: null,
        members: [],
        sessions: [],
        authError: null,
      });
      resetSessionDataToLocal();
    }
  },

  logoutAll: async () => {
    try {
      if (get().user) {
        await apiRequest('/auth/logout-all', { method: 'POST', skipAuthRefresh: true });
      }
    } finally {
      setAccessToken(null);
      set({
        user: null,
        workspaces: [],
        activeWorkspaceId: null,
        members: [],
        sessions: [],
        authError: null,
      });
      resetSessionDataToLocal();
    }
  },

  setActiveWorkspace: async (workspaceId) => {
    if (!workspaceId) return;
    authEpoch += 1;
    useCollaborationStore.getState().disconnect();
    set({ activeWorkspaceId: workspaceId, members: [] });
    await Promise.all([
      get().refreshWorkspaceMembers(),
      useProjectStore.getState().syncFromApiWorkspace(workspaceId),
    ]);
  },

  refreshWorkspaceMembers: async () => {
    const wsId = get().activeWorkspaceId;
    const userId = get().user?.id;
    if (!wsId || !userId) return;
    const epoch = authEpoch;
    try {
      const members = await apiRepository.listMembers(wsId);
      if (
        epoch !== authEpoch ||
        get().activeWorkspaceId !== wsId ||
        get().user?.id !== userId
      ) {
        return;
      }
      set({ members });
    } catch {
      // Non-blocking secondary panel refresh
    }
  },

  refreshSessions: async () => {
    const userId = get().user?.id;
    if (!userId) return;
    const epoch = authEpoch;
    try {
      const sessions = await apiRequest<UserSessionRecord[]>('/users/me/sessions');
      if (epoch !== authEpoch || get().user?.id !== userId) return;
      set({ sessions });
    } catch {
      // Non-blocking secondary panel refresh
    }
  },

  revokeSession: async (sessionId) => {
    const isCurrent = get().sessions.some((s) => s.id === sessionId && s.isCurrent);
    await apiRequest(`/users/me/sessions/${sessionId}`, { method: 'DELETE' });
    if (isCurrent) {
      setAccessToken(null);
      set({
        user: null,
        workspaces: [],
        activeWorkspaceId: null,
        members: [],
        sessions: [],
        authError: null,
      });
      resetSessionDataToLocal();
      return;
    }
    await get().refreshSessions();
  },

  getActiveRole: () => {
    const { workspaces, activeWorkspaceId } = get();
    return workspaces.find((w) => w.id === activeWorkspaceId)?.role ?? null;
  },
}));
