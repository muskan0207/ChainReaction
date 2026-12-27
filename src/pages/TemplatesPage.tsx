import { ArrowRight, Eye, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { TopologyPreviewSvg } from '../components/TopologyPreviewSvg';
import { SYSTEM_TEMPLATES } from '../features/templates/templatesData';
import { useProjectStore } from '../stores/useProjectStore';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';
import type { ProjectDomain, SystemTemplate } from '../types';
import { CATEGORY_LABELS } from '../features/workspace/componentCatalog';
import { CRITICALITY_LABELS, DOMAIN_LABELS, normalizeNodeCategory } from '../utils/cn';

const TEMPLATE_DOMAINS: Array<{ value: 'all' | ProjectDomain; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'software', label: 'Software' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'supply-chain', label: 'Supply Chain' },
  { value: 'healthcare', label: 'Healthcare' },
  { value: 'education', label: 'Education' },
];

export function TemplatesPage() {
  const navigate = useNavigate();
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [search, setSearch] = useState('');
  const [domain, setDomain] = useState<'all' | ProjectDomain>('all');
  const [inspecting, setInspecting] = useState<SystemTemplate | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SYSTEM_TEMPLATES.filter((t) => {
      const matchesDomain = domain === 'all' || t.domain === domain;
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.useCase.toLowerCase().includes(q);
      return matchesDomain && matchesSearch;
    });
  }, [search, domain]);

  const handleUseTemplate = async (template: SystemTemplate) => {
    try {
      const project = await createFromTemplate(template.id);
      if (!project) return;
      pushToast({
        title: 'Project created from template',
        description: `Loaded "${project.name}" into the workspace.`,
        tone: 'success',
      });
      navigate(`/app/workspace/${project.id}`);
    } catch (err) {
      pushToast({
        title: 'Unable to create project',
        description: err instanceof Error ? err.message : 'Backend rejected template creation.',
        tone: 'danger',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-7 space-y-6">
      <div className="border-b border-slate-200 dark:border-[#1E2433] pb-6">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
          System Templates
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
          Six functional dependency architectures ready to inspect, clone into local storage, and customize in the graph workspace.
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-[#64748B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter blueprints..."
            aria-label="Filter templates"
            className="w-full rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] pl-8.5 pr-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:border-[#6366F1] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-1">
          {TEMPLATE_DOMAINS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDomain(opt.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                domain === opt.value
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No matching templates"
          description="Try clearing the search box or choosing another domain category."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDomain('all');
              }}
              className="rounded-lg border border-slate-200 dark:border-[#2C354A] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
            >
              Reset Filter
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((tpl) => {
            const criticalCount = tpl.nodes.filter(
              (n) => n.data.criticality === 'critical'
            ).length;
            return (
              <article
                key={tpl.id}
                className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 flex flex-col justify-between"
              >
                <div>
                  <TopologyPreviewSvg
                    nodes={tpl.nodes}
                    edges={tpl.edges}
                    className="h-36 w-full"
                  />

                  <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#64748B]">
                    <span>{DOMAIN_LABELS[tpl.domain]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {tpl.nodes.length} nodes
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {tpl.edges.length} edges
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {criticalCount} critical
                    </span>
                  </div>

                  <h2 className="mt-2 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {tpl.name}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#1E2433] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setInspecting(tpl)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Inspect Nodes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUseTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Use Template</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Inspect Template Topology Modal */}
      <Modal
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        title={inspecting?.name ?? ''}
        description={inspecting?.subtitle}
        maxWidthClass="max-w-2xl"
      >
        {inspecting && (
          <div className="space-y-4">
            <TopologyPreviewSvg
              nodes={inspecting.nodes}
              edges={inspecting.edges}
              className="h-44 w-full"
            />
            <p className="text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              {inspecting.useCase}
            </p>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1E2433]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] text-[11px] text-slate-500 dark:text-[#64748B]">
                    <th className="px-3 py-2 font-medium">Component</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Criticality</th>
                    <th className="px-3 py-2 font-medium">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
                  {inspecting.nodes.map((node) => (
                    <tr key={node.id}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-[#F1F5F9]">
                        {node.data.label}
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-[#94A3B8]">
                        {CATEGORY_LABELS[normalizeNodeCategory(node.data.category)] ?? node.data.category}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-[#CBD5E1]">
                        {CRITICALITY_LABELS[node.data.criticality]}
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-[#94A3B8]">
                        {node.data.owner ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg border border-slate-200 dark:border-[#2C354A] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspecting;
                  setInspecting(null);
                  handleUseTemplate(target);
                }}
                className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6]"
              >
                Create Project from Blueprint
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
