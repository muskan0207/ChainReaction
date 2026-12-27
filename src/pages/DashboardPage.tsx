import {
  ArrowRight,
  Clock,
  Copy,
  Edit3,
  FolderGit2,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { TopologyPreviewSvg } from '../components/TopologyPreviewSvg';
import {
  CreateProjectModal,
  RenameProjectModal,
} from '../features/dashboard/ProjectModals';
import { SYSTEM_TEMPLATES } from '../features/templates/templatesData';
import { computePortfolioAnalytics } from '../services/analyticsService';
import { useProjectStore } from '../stores/useProjectStore';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';
import type { Project, ProjectDomain } from '../types';
import { DOMAIN_LABELS } from '../utils/cn';
import { formatRelativeTime } from '../utils/formatDate';

const FILTER_DOMAINS: Array<{ value: 'all' | ProjectDomain; label: string }> = [
  { value: 'all', label: 'All Domains' },
  { value: 'software', label: 'Software' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'supply-chain', label: 'Supply Chain' },
  { value: 'healthcare', label: 'Healthcare' },
  { value: 'education', label: 'Education' },
  { value: 'operations', label: 'Operations' },
  { value: 'infrastructure', label: 'Infrastructure' },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const projects = useProjectStore((s) => s.projects);
  const activities = useProjectStore((s) => s.activities);
  const createProject = useProjectStore((s) => s.createProject);
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);
  const renameProject = useProjectStore((s) => s.renameProject);
  const duplicateProject = useProjectStore((s) => s.duplicateProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const remoteWorkspaceId = useProjectStore((s) => s.remoteWorkspaceId);
  const remoteSyncError = useProjectStore((s) => s.remoteSyncError);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const isBackendMode = Boolean(remoteWorkspaceId);

  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<'all' | ProjectDomain>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [createOpen, setCreateOpen] = useState(false);
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);

  const stats = useMemo(() => computePortfolioAnalytics(projects), [projects]);

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesDomain = domainFilter === 'all' || p.domain === domainFilter;
      const matchesQuery =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        (DOMAIN_LABELS[p.domain] ?? p.domain).toLowerCase().includes(query);
      return matchesDomain && matchesQuery;
    });
  }, [projects, search, domainFilter]);

  const handleCreateBlank = async (input: {
    name: string;
    description: string;
    domain: ProjectDomain;
  }) => {
    try {
      const project = await createProject(input);
      pushToast({
        title: 'Project created',
        description: `"${project.name}" is ready in the graph workspace.`,
        tone: 'success',
      });
      navigate(`/app/workspace/${project.id}`);
    } catch (err) {
      pushToast({
        title: 'Unable to create project',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleCreateTemplate = async (templateId: string, customName?: string) => {
    try {
      const project = await createFromTemplate(templateId, customName);
      if (!project) return;
      pushToast({
        title: 'Template cloned',
        description: `Created "${project.name}" (${project.nodes.length} components).`,
        tone: 'success',
      });
      navigate(`/app/workspace/${project.id}`);
    } catch (err) {
      pushToast({
        title: 'Unable to clone template',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleDuplicate = async (project: Project) => {
    try {
      const copy = await duplicateProject(project.id);
      if (copy) {
        pushToast({
          title: 'Project duplicated',
          description: `Created "${copy.name}".`,
          tone: 'neutral',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Unable to duplicate project',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleRename = async (projectId: string, name: string, description: string) => {
    try {
      const updated = await renameProject(projectId, name, description);
      if (updated) {
        pushToast({
          title: 'Project renamed',
          description: `Updated to "${updated.name}".`,
          tone: 'success',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Unable to rename project',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProject) return;
    const target = deletingProject;
    setDeletingProject(null);
    try {
      const deleted = await deleteProject(target.id);
      if (!deleted) {
        pushToast({
          title: 'Project not deleted',
          description: `"${target.name}" could not be removed.`,
          tone: 'danger',
        });
        return;
      }
      pushToast({
        title: 'Project deleted',
        description: isBackendMode
          ? `"${target.name}" was removed from the workspace database.`
          : `"${target.name}" was removed from local storage.`,
        tone: 'warning',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to delete project',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-7 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[#1E2433] pb-6">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
            Workspace Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Manage system topologies, clone reference blueprints, and monitor real portfolio structure.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/app/templates"
            className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap shrink-0"
          >
            Browse Templates
          </Link>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {remoteSyncError && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300"
        >
          Unable to load workspace projects from backend: {remoteSyncError}
        </div>
      )}

      {/* Real Computed Statistics Strip */}
      <section aria-label="Portfolio statistics">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-xl border border-slate-200 dark:border-[#1E2433] bg-slate-200 dark:bg-[#1E2433] overflow-hidden">
          <div className="bg-white dark:bg-[#131720] px-5 py-4">
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Total Projects</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {stats.totalProjects}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#64748B]">
              {stats.domainBreakdown.length}{' '}
              {stats.domainBreakdown.length === 1 ? 'domain' : 'domains'} represented
            </p>
          </div>

          <div className="bg-white dark:bg-[#131720] px-5 py-4">
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Mapped Components</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {stats.totalNodes}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#64748B] font-mono tabular-nums">
              {stats.avgNodesPerProject} avg per project
            </p>
          </div>

          <div className="bg-white dark:bg-[#131720] px-5 py-4">
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Dependency Links</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {stats.totalEdges}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#64748B] font-mono tabular-nums">
              {stats.avgDegreeAcrossPortfolio} avg connections / node
            </p>
          </div>

          <div className="bg-white dark:bg-[#131720] px-5 py-4">
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Critical Components</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {stats.totalCriticalNodes}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#64748B] font-mono tabular-nums">
              {stats.healthBreakdown[1].count} warning · {stats.healthBreakdown[2].count} failed
            </p>
          </div>
        </div>
      </section>

      {/* Main Content Split: Projects + Activity Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Projects Section */}
        <section className="xl:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-[#64748B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects by name or domain..."
                aria-label="Search projects"
                className="w-full rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] pl-8.5 pr-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value as 'all' | ProjectDomain)}
                aria-label="Filter by domain"
                className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] px-3 py-2 text-xs text-slate-700 dark:text-[#CBD5E1] focus:border-[#6366F1] focus:outline-none"
              >
                {FILTER_DOMAINS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  title="Grid view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-slate-100 dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9]'
                      : 'text-slate-400 hover:text-slate-700 dark:text-[#64748B] dark:hover:text-[#CBD5E1]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  title="List view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'list'
                      ? 'bg-slate-100 dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9]'
                      : 'text-slate-400 hover:text-slate-700 dark:text-[#64748B] dark:hover:text-[#CBD5E1]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {projects.length === 0 ? (
            <EmptyState
              icon={<FolderGit2 className="h-5 w-5" />}
              title="No dependency projects yet"
              description="Create a blank system topology or instantiate one of the six curated domain templates to get started."
              action={
                <>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors"
                  >
                    Create First Project
                  </button>
                  <Link
                    to="/app/templates"
                    className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
                  >
                    Explore Templates
                  </Link>
                </>
              }
            />
          ) : filteredProjects.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No matching projects"
              description="No projects match your current search term and domain filter."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDomainFilter('all');
                  }}
                  className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
                >
                  Clear Filters
                </button>
              }
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProjects.map((project) => (
                <article
                  key={project.id}
                  className="group rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-4 flex flex-col justify-between hover:border-slate-300 dark:hover:border-[#2C354A] transition-colors"
                >
                  <div>
                    <Link
                      to={`/app/workspace/${project.id}`}
                      className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] rounded-lg"
                    >
                      <TopologyPreviewSvg
                        nodes={project.nodes}
                        edges={project.edges}
                        className="h-32 w-full"
                      />
                    </Link>

                    <div className="mt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/app/workspace/${project.id}`}
                          className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9] hover:text-[#6366F1] dark:hover:text-[#A5B4FC] transition-colors truncate"
                        >
                          {project.name}
                        </Link>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                        {project.description || 'Custom system dependency graph.'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E2433] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#64748B] truncate">
                      <span>{DOMAIN_LABELS[project.domain] ?? project.domain}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {project.nodes.length}n / {project.edges.length}e
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(project.updatedAt)}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRenamingProject(project)}
                        title="Rename project"
                        aria-label={`Rename ${project.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:text-[#64748B] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(project)}
                        title="Duplicate project"
                        aria-label={`Duplicate ${project.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:text-[#64748B] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingProject(project)}
                        title="Delete project"
                        aria-label={`Delete ${project.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-[#64748B] dark:hover:bg-red-500/10 dark:hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#1E2433] text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
                    <th className="px-4 py-2.5">Project</th>
                    <th className="px-4 py-2.5">Domain</th>
                    <th className="px-4 py-2.5 text-right">Nodes</th>
                    <th className="px-4 py-2.5 text-right">Edges</th>
                    <th className="px-4 py-2.5 text-right">Updated</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433] text-xs">
                  {filteredProjects.map((project) => (
                    <tr
                      key={project.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#171C28] transition-colors"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                        <Link
                          to={`/app/workspace/${project.id}`}
                          className="hover:text-[#6366F1] dark:hover:text-[#A5B4FC]"
                        >
                          {project.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                        {DOMAIN_LABELS[project.domain] ?? project.domain}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {project.nodes.length}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {project.edges.length}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                        {formatRelativeTime(project.updatedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setRenamingProject(project)}
                            aria-label={`Rename ${project.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(project)}
                            aria-label={`Duplicate ${project.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingProject(project)}
                            aria-label={`Delete ${project.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Quick-Start Project Templates */}
          <div className="pt-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Quick-Start Blueprints
              </h2>
              <Link
                to="/app/templates"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline"
              >
                <span>All 6 templates</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SYSTEM_TEMPLATES.slice(0, 3).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleCreateTemplate(tpl.id)}
                  className="text-left rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-4 hover:border-[#6366F1]/60 transition-colors"
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {tpl.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                    {tpl.subtitle}
                  </p>
                  <p className="mt-3 text-[11px] font-mono tabular-nums text-[#4F46E5] dark:text-[#22D3EE]">
                    {tpl.nodes.length} nodes · {tpl.edges.length} edges
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Recent Local Activity Column */}
        <aside className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#1E2433] pb-3.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Recent Local Activity
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-[#64748B]">
              {activities.length} {activities.length === 1 ? 'event' : 'events'}
            </span>
          </div>

          {activities.length === 0 ? (
            <div className="py-10 text-center">
              <Clock className="mx-auto h-5 w-5 text-slate-400 dark:text-[#64748B]" />
              <p className="mt-3 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                No recorded actions yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-[#64748B]">
                Create, duplicate, rename, or save a project to populate your real local audit trail.
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-[#1E2433]">
              {activities.slice(0, 12).map((act) => (
                <li key={act.id} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9] truncate">
                        {act.projectName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        {act.details}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400 dark:text-[#64748B]">
                      {formatRelativeTime(act.timestamp)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {/* Modals */}
      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreateBlank={handleCreateBlank}
        onCreateFromTemplate={handleCreateTemplate}
      />

      <RenameProjectModal
        project={renamingProject}
        onClose={() => setRenamingProject(null)}
        onRename={handleRename}
      />

      <ConfirmDialog
        open={Boolean(deletingProject)}
        title="Delete Project"
        description={
          deletingProject
            ? isBackendMode
              ? `Permanently delete "${deletingProject.name}" and its ${deletingProject.nodes.length} mapped components from the workspace database? This action cannot be undone.`
              : `Permanently delete "${deletingProject.name}" and its ${deletingProject.nodes.length} mapped components from local storage? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Project"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingProject(null)}
      />
    </div>
  );
}
