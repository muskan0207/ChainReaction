import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../../components/Modal';
import { SYSTEM_TEMPLATES } from '../templates/templatesData';
import type { Project, ProjectDomain } from '../../types';
import { DOMAIN_LABELS } from '../../utils/cn';

const DOMAINS: ProjectDomain[] = [
  'software',
  'cloud',
  'infrastructure',
  'operations',
  'supply-chain',
  'healthcare',
  'education',
];

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreateBlank: (input: { name: string; description: string; domain: ProjectDomain }) => void;
  onCreateFromTemplate: (templateId: string, customName?: string) => void;
}

export function CreateProjectModal({
  open,
  onClose,
  onCreateBlank,
  onCreateFromTemplate,
}: CreateProjectModalProps) {
  const [mode, setMode] = useState<'blank' | 'template'>('blank');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [domain, setDomain] = useState<ProjectDomain>('software');
  const [templateId, setTemplateId] = useState(SYSTEM_TEMPLATES[0].id);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode('blank');
      setName('');
      setDescription('');
      setDomain('software');
      setTemplateId(SYSTEM_TEMPLATES[0].id);
      setError(null);
    }
  }, [open]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'blank') {
      if (!name.trim()) {
        setError('Please enter a project name.');
        return;
      }
      onCreateBlank({ name: name.trim(), description: description.trim(), domain });
      onClose();
      return;
    }

    onCreateFromTemplate(templateId, name.trim() || undefined);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Project"
      description="Start from a blank canvas or clone one of the built-in dependency blueprints."
    >
      <div className="mb-5 flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-1">
        <button
          type="button"
          onClick={() => {
            setMode('blank');
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            mode === 'blank'
              ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
              : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
          }`}
        >
          Blank Canvas
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('template');
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            mode === 'template'
              ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
              : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
          }`}
        >
          From Template
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'template' && (
          <div>
            <label
              htmlFor="cr-template-select"
              className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
            >
              System Blueprint
            </label>
            <select
              id="cr-template-select"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
            >
              {SYSTEM_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.nodes.length} nodes · {tpl.edges.length} edges)
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="cr-proj-name"
            className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
          >
            {mode === 'blank' ? 'Project Name' : 'Custom Name (optional)'}
          </label>
          <input
            id="cr-proj-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            placeholder={
              mode === 'blank'
                ? 'e.g. Core Payment Settlement Network'
                : 'Leave blank to use template name'
            }
            autoFocus
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:border-[#6366F1] focus:outline-none"
          />
          {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>

        {mode === 'blank' && (
          <>
            <div>
              <label
                htmlFor="cr-proj-domain"
                className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
              >
                System Domain
              </label>
              <select
                id="cr-proj-domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value as ProjectDomain)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {DOMAIN_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cr-proj-desc"
                className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
              >
                Description
              </label>
              <textarea
                id="cr-proj-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the scope of components and operational boundaries modeled in this graph."
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:border-[#6366F1] focus:outline-none resize-none"
              />
            </div>
          </>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap"
          >
            {mode === 'blank' ? 'Create & Open Workspace' : 'Clone Template'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface RenameProjectModalProps {
  project: Project | null;
  onClose: () => void;
  onRename: (projectId: string, name: string, description: string) => void;
}

export function RenameProjectModal({
  project,
  onClose,
  onRename,
}: RenameProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description);
      setError(null);
    }
  }, [project]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    if (!name.trim()) {
      setError('Project name cannot be empty.');
      return;
    }
    onRename(project.id, name.trim(), description.trim());
    onClose();
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Rename Project"
      description="Update the display name and summary for this dependency model."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="cr-rename-input"
            className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
          >
            Project Name
          </label>
          <input
            id="cr-rename-input"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            autoFocus
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          />
          {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>

        <div>
          <label
            htmlFor="cr-rename-desc"
            className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]"
          >
            Description
          </label>
          <textarea
            id="cr-rename-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-sm text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap"
          >
            Save Changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
