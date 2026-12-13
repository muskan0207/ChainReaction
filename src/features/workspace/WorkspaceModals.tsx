import {
  Camera,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import type {
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
} from '../../types';
import { DOMAIN_LABELS } from '../../utils/cn';
import { formatRelativeTime } from '../../utils/formatDate';
import { getCatalogItemForCategory } from './componentCatalog';

const SHORTCUTS = [
  { keys: 'Cmd / Ctrl + Z', action: 'Undo last graph change' },
  { keys: 'Cmd / Ctrl + Shift + Z', action: 'Redo undone graph change' },
  { keys: 'Cmd / Ctrl + C', action: 'Copy selected components & internal edges' },
  { keys: 'Cmd / Ctrl + V', action: 'Paste copied components onto canvas' },
  { keys: 'Cmd / Ctrl + D', action: 'Duplicate selected components' },
  { keys: 'Cmd / Ctrl + G', action: 'Group 2+ selected components' },
  { keys: 'Cmd / Ctrl + Shift + G', action: 'Ungroup selected container' },
  { keys: 'Cmd / Ctrl + K', action: 'Search and focus a component node' },
  { keys: 'Cmd / Ctrl + S', action: 'Save project immediately' },
  { keys: 'Shift + Drag', action: 'Box-select multiple components' },
  { keys: 'Delete / Backspace', action: 'Delete selected nodes & connected edges' },
  { keys: '?', action: 'Open keyboard shortcuts reference' },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      description="Precision shortcuts for fast visual dependency editing."
      maxWidthClass="max-w-lg"
    >
      <div className="divide-y divide-slate-100 dark:divide-[#1E2433]">
        {SHORTCUTS.map((s) => (
          <div
            key={s.keys}
            className="flex items-center justify-between gap-4 py-2.5 text-xs"
          >
            <span className="text-slate-600 dark:text-[#94A3B8]">{s.action}</span>
            <kbd className="rounded border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-0.5 font-mono text-[11px] text-slate-800 dark:text-[#E2E8F0] whitespace-nowrap shrink-0">
              {s.keys}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function ProjectSnapshotsModal({
  open,
  projectName,
  snapshots,
  onClose,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: {
  open: boolean;
  projectName: string;
  snapshots: ProjectSnapshot[];
  onClose: () => void;
  onCreateSnapshot: (name: string, description: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
    }
  }, [open]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCreateSnapshot(name.trim() || `Checkpoint ${snapshots.length + 1}`, description.trim());
    setName('');
    setDescription('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Project Snapshots"
      description={`Save named topology checkpoints for "${projectName}" and restore them at any time.`}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-[#1E2433]">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Snapshot name (e.g. Pre-Failover Refactor)"
            className="sm:col-span-5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional note..."
            className="sm:col-span-4 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          />
          <button
            type="submit"
            className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#6366F1] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Save Snapshot</span>
          </button>
        </div>
      </form>

      <div className="mt-4 max-h-72 overflow-y-auto space-y-2">
        {snapshots.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-[#64748B]">
            No snapshots saved for this project yet. Create a checkpoint above before making major structural changes.
          </p>
        ) : (
          snapshots.map((snap) => (
            <div
              key={snap.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] px-3.5 py-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                  {snap.name}
                </p>
                {snap.description && (
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                    {snap.description}
                  </p>
                )}
                <p className="mt-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#64748B]">
                  {snap.nodeCount} components · {snap.edgeCount} dependencies ·{' '}
                  {formatRelativeTime(snap.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestoreSnapshot(snap.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:border-[#6366F1] hover:text-[#6366F1] transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSnapshot(snap.id)}
                  aria-label={`Delete snapshot ${snap.name}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}

const DOMAINS: ProjectDomain[] = [
  'software',
  'cloud',
  'infrastructure',
  'operations',
  'supply-chain',
  'healthcare',
  'education',
];

export function ProjectMetadataModal({
  open,
  project,
  onClose,
  onSave,
}: {
  open: boolean;
  project: Project;
  onClose: () => void;
  onSave: (patch: { name: string; description: string; domain: ProjectDomain }) => void;
}) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [domain, setDomain] = useState<ProjectDomain>(project.domain);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(project.name);
      setDescription(project.description);
      setDomain(project.domain);
      setError(null);
    }
  }, [open, project]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name cannot be empty.');
      return;
    }
    onSave({ name: name.trim(), description: description.trim(), domain });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Project Metadata"
      description="Edit the name, operational domain, and summary of this system graph."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
            Project Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          />
          {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
            Operational Domain
          </label>
          <select
            value={domain}
            onChange={(e) => setDomain(e.target.value as ProjectDomain)}
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          >
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_LABELS[d]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
            Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-[#2C354A] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6]"
          >
            Save Metadata
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NodeSearchPalette({
  open,
  nodes,
  onClose,
  onSelectNode,
}: {
  open: boolean;
  nodes: GraphNode[];
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes.filter((n) => {
      if (!q) return true;
      const cat = getCatalogItemForCategory(n.data.category).label.toLowerCase();
      const tags = (n.data.tags ?? []).join(' ').toLowerCase();
      return (
        n.data.label.toLowerCase().includes(q) ||
        cat.includes(q) ||
        tags.includes(q) ||
        (n.data.owner ?? '').toLowerCase().includes(q)
      );
    });
  }, [nodes, query]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Search & Focus Component"
      description="Jump directly to any component or group in this graph."
      maxWidthClass="max-w-md"
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by name, category, owner, or tag..."
          autoFocus
          className="w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
        />
      </div>

      <div className="mt-3 max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2433]">
        {matches.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-[#64748B]">
            No matching components found.
          </p>
        ) : (
          matches.map((node) => {
            const cat = getCatalogItemForCategory(node.data.category);
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => {
                  onSelectNode(node.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 py-2.5 px-2 text-left hover:bg-slate-50 dark:hover:bg-[#1A202C] rounded-md transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9] truncate">
                    {node.data.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#64748B] truncate">
                    {node.type === 'groupNode' ? 'Group Container' : cat.label}
                    {node.data.owner ? ` · ${node.data.owner}` : ''}
                  </p>
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  Focus →
                </span>
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}

export function WorkspaceOnboardingBanner({
  onDismiss,
  onOpenShortcuts,
}: {
  onDismiss: () => void;
  onOpenShortcuts: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 dark:border-[#1E2433] bg-slate-100/80 dark:bg-[#131720] px-3 sm:px-4 py-2 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-[#94A3B8]">
        <span className="font-semibold text-slate-900 dark:text-[#F1F5F9] whitespace-nowrap">
          Quick Editor Guide
        </span>
        <span className="truncate">Drag from library to add components</span>
        <span aria-hidden="true" className="hidden md:inline">·</span>
        <span className="hidden md:inline">Connect handles A → B (B depends on A)</span>
        <span aria-hidden="true" className="hidden xl:inline">·</span>
        <span className="hidden xl:inline">Shift + Drag for box selection · Right-click for context menu</span>
      </div>
      <div className="flex items-center gap-3 shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline"
        >
          Shortcuts (?)
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss quick editor guide"
          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-[#F1F5F9]"
        >
          <X className="h-3.5 w-3.5" />
          <span>Dismiss</span>
        </button>
      </div>
    </div>
  );
}
