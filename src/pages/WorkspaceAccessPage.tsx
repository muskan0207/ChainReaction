import {
  CheckCircle2,
  KeyRound,
  LogOut,
  RefreshCw,
  Server,
  Shield,
  Terminal,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRepository, type WorkspaceRole } from '../repositories/apiRepository';
import { useAuthStore } from '../stores/useAuthStore';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';
import { formatRelativeTime } from '../utils/formatDate';

export function WorkspaceAccessPage() {
  const persistenceMode = useAuthStore((s) => s.persistenceMode);
  const apiBaseUrl = useAuthStore((s) => s.apiBaseUrl);
  const health = useAuthStore((s) => s.health);
  const checkingHealth = useAuthStore((s) => s.checkingHealth);
  const user = useAuthStore((s) => s.user);
  const workspaces = useAuthStore((s) => s.workspaces);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const members = useAuthStore((s) => s.members);
  const sessions = useAuthStore((s) => s.sessions);
  const authLoading = useAuthStore((s) => s.authLoading);
  const authError = useAuthStore((s) => s.authError);

  const configureBackendUrl = useAuthStore((s) => s.configureBackendUrl);
  const switchToLocalMode = useAuthStore((s) => s.switchToLocalMode);
  const checkBackendHealth = useAuthStore((s) => s.checkBackendHealth);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const logout = useAuthStore((s) => s.logout);
  const logoutAll = useAuthStore((s) => s.logoutAll);
  const setActiveWorkspace = useAuthStore((s) => s.setActiveWorkspace);
  const refreshWorkspaceMembers = useAuthStore((s) => s.refreshWorkspaceMembers);
  const refreshSessions = useAuthStore((s) => s.refreshSessions);
  const revokeSession = useAuthStore((s) => s.revokeSession);
  const activeRole = useAuthStore((s) => s.getActiveRole());

  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [urlInput, setUrlInput] = useState(apiBaseUrl || 'http://localhost:4000/api/v1');
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('EDITOR');
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [acceptToken, setAcceptToken] = useState('');

  useEffect(() => {
    if (apiBaseUrl && !health) {
      void checkBackendHealth();
    }
  }, [apiBaseUrl, health, checkBackendHealth]);

  useEffect(() => {
    if (user) {
      void refreshSessions();
      void refreshWorkspaceMembers();
    }
  }, [user, refreshSessions, refreshWorkspaceMembers]);

  const handleConnectBackend = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await configureBackendUrl(urlInput);
      if (res.reachable) {
        pushToast({
          title: 'NestJS backend connected',
          description: `PostgreSQL: ${res.database}, Redis: ${res.redis}.`,
          tone: 'success',
        });
      } else {
        pushToast({
          title: 'Backend unreachable',
          description: 'Staying on Local Browser Adapter until the NestJS API responds.',
          tone: 'warning',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Invalid backend URL',
        description: err instanceof Error ? err.message : 'Enter a valid http(s) URL.',
        tone: 'danger',
      });
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (authTab === 'login') {
        await login({ email, password });
        pushToast({ title: 'Signed in', description: `Welcome back, ${email}.`, tone: 'success' });
      } else {
        await register({
          email,
          password,
          displayName,
          workspaceName: workspaceName.trim() || undefined,
        });
        pushToast({
          title: 'Account created',
          description: 'Your personal workspace was provisioned in PostgreSQL.',
          tone: 'success',
        });
      }
      setPassword('');
    } catch {
      // Handled by authError banner
    }
  };

  const handleInviteMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId) return;
    try {
      const res = await apiRepository.inviteMember(activeWorkspaceId, {
        email: inviteEmail,
        role: inviteRole,
      });
      setIssuedToken(res.invitationToken);
      setInviteEmail('');
      pushToast({
        title: 'Invitation issued',
        description: `Share the one-time token with ${res.email}.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Invitation failed',
        description: err instanceof Error ? err.message : 'Unable to create invitation.',
        tone: 'danger',
      });
    }
  };

  const handleAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRepository.acceptInvitation(acceptToken.trim());
      setAcceptToken('');
      pushToast({
        title: 'Workspace joined',
        description: `Joined "${res.workspaceName}" as ${res.role}.`,
        tone: 'success',
      });
      await refreshWorkspaceMembers();
    } catch (err) {
      pushToast({
        title: 'Unable to accept invitation',
        description: err instanceof Error ? err.message : 'Invalid or expired token.',
        tone: 'danger',
      });
    }
  };

  const handleRoleChange = async (memberUserId: string, role: WorkspaceRole) => {
    if (!activeWorkspaceId) return;
    try {
      await apiRepository.updateMemberRole(activeWorkspaceId, memberUserId, role);
      await refreshWorkspaceMembers();
      pushToast({ title: 'Role updated', description: `Member role set to ${role}.`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Role update failed',
        description: err instanceof Error ? err.message : 'Unable to update member role.',
        tone: 'danger',
      });
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!activeWorkspaceId) return;
    try {
      await apiRepository.removeMember(activeWorkspaceId, memberUserId);
      await refreshWorkspaceMembers();
      pushToast({ title: 'Member removed', tone: 'neutral' });
    } catch (err) {
      pushToast({
        title: 'Removal failed',
        description: err instanceof Error ? err.message : 'Unable to remove member.',
        tone: 'danger',
      });
    }
  };

  const isBackendConnected = persistenceMode === 'api' && Boolean(health?.reachable);

  return (
    <div className="mx-auto max-w-5xl px-6 py-7 space-y-7">
      <div className="border-b border-slate-200 dark:border-[#1E2433] pb-5">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
          Team, Access &amp; Backend Persistence
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
          Connect the NestJS + PostgreSQL + Redis backend for multi-user workspaces, RBAC, BullMQ jobs, and Socket.IO live collaboration, or continue locally with the browser repository adapter.
        </p>
      </div>

      {/* Persistence Adapter & Backend Health Card */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#6366F1]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Active Persistence Adapter
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              {isBackendConnected
                ? `Connected to NestJS API (${apiBaseUrl}) backed by PostgreSQL & Prisma ORM.`
                : 'Running in Local Browser Adapter mode (LocalStorage). No remote database is currently connected.'}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
              isBackendConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {isBackendConnected ? 'NestJS API Connected' : 'Local Preview Adapter'}
          </span>
        </div>

        <form onSubmit={handleConnectBackend} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="http://localhost:4000/api/v1"
            aria-label="NestJS Backend API URL"
            className="flex-1 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 font-mono text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          />
          <button
            type="submit"
            disabled={checkingHealth}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E3] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            <span>{checkingHealth ? 'Probing...' : 'Test & Connect API'}</span>
          </button>
          {apiBaseUrl && (
            <button
              type="button"
              onClick={() => {
                switchToLocalMode();
                pushToast({
                  title: 'Switched to Local Adapter',
                  description: 'All projects remain available in browser LocalStorage.',
                  tone: 'neutral',
                });
              }}
              className="rounded-lg border border-slate-200 dark:border-[#2C354A] px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] whitespace-nowrap"
            >
              Use Local Mode
            </button>
          )}
        </form>

        {health && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-3.5 text-xs">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">PostgreSQL</p>
              <p className="mt-0.5 font-mono font-medium text-slate-900 dark:text-[#F1F5F9]">
                {health.database}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">Redis / BullMQ</p>
              <p className="mt-0.5 font-mono font-medium text-slate-900 dark:text-[#F1F5F9]">
                {health.redis}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">API Readiness</p>
              <p className="mt-0.5 font-mono font-medium text-slate-900 dark:text-[#F1F5F9]">
                {health.status}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Local Setup Instructions when Backend is Not Connected */}
      {!isBackendConnected && (
        <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#22D3EE]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Launch Full-Stack NestJS + PostgreSQL + Redis Locally
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            This preview runtime executes the frontend SPA and Gemini proxy without a local PostgreSQL or Redis container. The complete production backend (NestJS, Prisma ORM, JWT refresh rotation, Socket.IO collaboration, BullMQ workers, and Swagger docs) lives in the repository&apos;s <span className="font-mono text-slate-900 dark:text-[#F1F5F9]">/backend</span> directory.
          </p>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
{`# 1. Start PostgreSQL 16, Redis 7, NestJS API (:4000), and Frontend (:3000)
docker compose up --build

# 2. Inspect Swagger / OpenAPI documentation
open http://localhost:4000/api/docs`}
          </pre>
        </section>
      )}

      {/* Auth Forms when Backend Connected but Signed Out */}
      {isBackendConnected && !user && (
        <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 max-w-lg space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-[#1E2433] pb-3">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                authTab === 'login'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('register')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                authTab === 'register'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            {authTab === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                    Display Name
                  </label>
                  <input
                    required
                    minLength={2}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Maya Lin"
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                    Initial Workspace Name (Optional)
                  </label>
                  <input
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Platform Reliability"
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="architect@company.io"
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                Password {authTab === 'register' && '(min 10 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={authTab === 'register' ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E3] disabled:opacity-60"
            >
              {authLoading
                ? 'Authenticating...'
                : authTab === 'login'
                ? 'Sign In'
                : 'Create Account & Workspace'}
            </button>
          </form>
        </section>
      )}

      {/* Authenticated Account, Workspaces, RBAC Members & Active Sessions */}
      {isBackendConnected && user && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-semibold text-white"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  {user.displayName}
                </p>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {user.email} · Active Role:{' '}
                  <span className="font-mono font-semibold text-[#6366F1]">
                    {activeRole ?? 'NONE'}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2C354A] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
              <button
                type="button"
                onClick={() => void logoutAll()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
              >
                Revoke All Sessions
              </button>
            </div>
          </section>

          {/* Workspaces & Members */}
          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#6366F1]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Shared Workspaces &amp; Role-Based Access
                </h2>
              </div>

              <select
                value={activeWorkspaceId || ''}
                onChange={(e) => void setActiveWorkspace(e.target.value)}
                aria-label="Select active workspace"
                className="rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.role})
                  </option>
                ))}
              </select>
            </div>

            {activeRole === 'OWNER' && (
              <form onSubmit={handleInviteMember} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite teammate by email..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                  className="rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9]"
                >
                  <option value="EDITOR">Editor</option>
                  <option value="VIEWER">Viewer</option>
                  <option value="OWNER">Owner</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5558E3]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Issue Invite
                </button>
              </form>
            )}

            {issuedToken && (
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-700 dark:text-indigo-300 space-y-1">
                <p className="font-medium">One-time Invitation Token (shown once):</p>
                <p className="font-mono break-all select-all">{issuedToken}</p>
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-[#1E2433]">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                      {m.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#64748B]">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeRole === 'OWNER' ? (
                      <>
                        <select
                          value={m.role}
                          onChange={(e) =>
                            void handleRoleChange(m.userId, e.target.value as WorkspaceRole)
                          }
                          aria-label={`Change role for ${m.displayName}`}
                          className="rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1 text-[11px] text-slate-900 dark:text-[#F1F5F9]"
                        >
                          <option value="OWNER">OWNER</option>
                          <option value="EDITOR">EDITOR</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                        {m.userId !== user.id && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m.userId)}
                            aria-label={`Remove ${m.displayName}`}
                            className="p-1 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="font-mono text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                        {m.role}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAcceptInvite} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2433]">
              <input
                value={acceptToken}
                onChange={(e) => setAcceptToken(e.target.value)}
                placeholder="Have an invitation token? Paste it here to join..."
                className="flex-1 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-[#F1F5F9]"
              />
              <button
                type="submit"
                disabled={!acceptToken.trim()}
                className="rounded-lg border border-slate-200 dark:border-[#2C354A] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] disabled:opacity-50"
              >
                Join Workspace
              </button>
            </form>
          </section>

          {/* Active Sessions */}
          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#22D3EE]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Active Sessions ({sessions.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-[#1E2433]">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="min-w-0 pr-4">
                    <p className="truncate font-medium text-slate-900 dark:text-[#F1F5F9]">
                      {s.userAgent || 'API Client Session'}{' '}
                      {s.isCurrent && (
                        <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500">
                          Current
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                      IP {s.ipAddress || 'local'} · Active {formatRelativeTime(s.lastUsedAt)}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void revokeSession(s.id)}
                      className="rounded-md border border-red-500/30 px-2.5 py-1 text-[11px] text-red-500 hover:bg-red-500/10"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Security Guarantee Footer */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0E1118] p-4 flex items-start gap-3 text-xs text-slate-600 dark:text-[#94A3B8]">
        <Shield className="h-4 w-4 shrink-0 text-[#6366F1] mt-0.5" />
        <p>
          Access tokens are kept strictly in browser memory (never persisted in LocalStorage). Refresh tokens rotate automatically via HttpOnly cookies with server-side reuse detection and workspace-level RBAC on every API and WebSocket operation.
        </p>
      </section>
    </div>
  );
}
