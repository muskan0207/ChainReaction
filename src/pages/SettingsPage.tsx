import {
  Download,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { getLocalStorageUsageBytes } from '../repositories/localStorageRepository';
import { validateImportFileSize } from '../services/graphValidation';
import { useProjectStore } from '../stores/useProjectStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';
import type { ComponentHealth, EdgeCurveStyle, ThemeMode } from '../types';
import { formatBytes } from '../utils/formatDate';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Moon }> = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SettingsPage() {
  const preferences = useSettingsStore((s) => s.preferences);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const updatePreferences = useSettingsStore((s) => s.updatePreferences);
  const resetPreferences = useSettingsStore((s) => s.resetPreferences);

  const projects = useProjectStore((s) => s.projects);
  const activities = useProjectStore((s) => s.activities);
  const exportAllData = useProjectStore((s) => s.exportAllData);
  const importAllData = useProjectStore((s) => s.importAllData);
  const restoreStarterProjects = useProjectStore((s) => s.restoreStarterProjects);
  const clearAllLocalData = useProjectStore((s) => s.clearAllLocalData);
  const remoteWorkspaceId = useProjectStore((s) => s.remoteWorkspaceId);
  const isBackendMode = Boolean(remoteWorkspaceId);

  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const storageBytes = getLocalStorageUsageBytes();

  const handleExportAll = async () => {
    try {
      const json = await exportAllData();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chainreaction-workspace-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({
        title: 'Workspace exported',
        description: isBackendMode
          ? `Downloaded authoritative database backup containing ${projects.length} projects.`
          : `Downloaded backup containing ${projects.length} projects.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export workspace data.',
        tone: 'danger',
      });
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      validateImportFileSize(file);
      const text = await file.text();
      const { importedCount, warnings } = await importAllData(text);
      pushToast({
        title: 'Backup imported',
        description:
          warnings.length > 0
            ? `Added ${importedCount} project${importedCount === 1 ? '' : 's'} (${warnings.length} warning${warnings.length === 1 ? '' : 's'}).`
            : isBackendMode
            ? `Added ${importedCount} project${importedCount === 1 ? '' : 's'} into the workspace database.`
            : `Added ${importedCount} project${importedCount === 1 ? '' : 's'} into local storage.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : 'Unable to parse JSON file.',
        tone: 'danger',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRestoreStarters = () => {
    restoreStarterProjects();
    pushToast({
      title: 'Starter projects restored',
      description: 'Added sample E-Commerce and Supply Chain topologies.',
      tone: 'success',
    });
  };

  const handleClearData = () => {
    clearAllLocalData();
    setConfirmClearOpen(false);
    pushToast({
      title: 'Local data cleared',
      description: 'All projects and activity history were removed.',
      tone: 'warning',
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-7 space-y-8">
      <div className="border-b border-slate-200 dark:border-[#1E2433] pb-6">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
          Settings
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
          Configure visual theme, graph editor defaults, and local repository persistence.
        </p>
      </div>

      {/* Appearance / Theme */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Appearance
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Switch between ChainReaction&apos;s deep charcoal dark theme, crisp light theme, or OS preference.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-md">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = preferences.theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#6366F1] bg-[#6366F1]/10 text-[#4F46E5] dark:text-[#A5B4FC]'
                    : 'border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Editor Preferences */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Graph Editor Preferences
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Customize canvas snapping, edge routing geometry, mini-map visibility, and auto-save behavior.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetPreferences();
              pushToast({
                title: 'Preferences reset',
                description: 'Restored default editor settings.',
                tone: 'neutral',
              });
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#1E2433]">
          <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
            <div>
              <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9]">
                Auto-Save Graph Changes
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                Automatically write node moves, property edits, and new connections to local storage.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.autoSave}
              onChange={(e) => updatePreferences({ autoSave: e.target.checked })}
              aria-label="Toggle auto-save"
              className="h-4 w-4 accent-[#6366F1] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9]">
                Snap Components to Grid
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                Align dragged nodes to uniform pixel intervals for cleaner schematics.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.snapToGrid}
              onChange={(e) => updatePreferences({ snapToGrid: e.target.checked })}
              aria-label="Toggle snap to grid"
              className="h-4 w-4 accent-[#6366F1] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <p className="text-xs font-medium text-slate-900 dark:text-[#F1F5F9]">
                Show Canvas Mini-Map
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                Display an interactive overview navigator in the bottom-right corner of the editor.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.showMiniMap}
              onChange={(e) => updatePreferences({ showMiniMap: e.target.checked })}
              aria-label="Toggle mini-map"
              className="h-4 w-4 accent-[#6366F1] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                Grid Spacing
              </label>
              <select
                value={preferences.gridSize}
                onChange={(e) =>
                  updatePreferences({ gridSize: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              >
                <option value={12}>12 px (Fine)</option>
                <option value={16}>16 px (Standard)</option>
                <option value={24}>24 px (Spacious)</option>
                <option value={32}>32 px (Coarse)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                Dependency Edge Geometry
              </label>
              <select
                value={preferences.edgeCurveStyle}
                onChange={(e) =>
                  updatePreferences({
                    edgeCurveStyle: e.target.value as EdgeCurveStyle,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              >
                <option value="smoothstep">Orthogonal Smooth Step</option>
                <option value="bezier">Curved Bezier</option>
                <option value="straight">Direct Straight</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                Default New Node Health
              </label>
              <select
                value={preferences.defaultNodeHealth}
                onChange={(e) =>
                  updatePreferences({
                    defaultNodeHealth: e.target.value as ComponentHealth,
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              >
                <option value="healthy">Healthy</option>
                <option value="warning">Warning</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Local Data Management */}
      <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Local Data &amp; Repository Adapter
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Preview mode persists topologies locally via the browser repository adapter. Connect the NestJS + PostgreSQL backend on the Team &amp; Access page for multi-user workspaces and Socket.IO sync.
            </p>
          </div>
          <Link
            to="/app/team"
            className="rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/10 px-3 py-1.5 text-xs font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#6366F1]/20 whitespace-nowrap"
          >
            Backend &amp; Team Access
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-4">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-[#64748B]">Stored Projects</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {projects.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-[#64748B]">Activity Events</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {activities.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-[#64748B]">Local Storage Used</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {formatBytes(storageBytes)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export All JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleRestoreStarters}
            disabled={isBackendMode}
            title={isBackendMode ? 'Starter project restoration is available in Local Preview Mode only' : undefined}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restore Starter Projects</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={isBackendMode}
            title={isBackendMode ? 'Switch to Local Preview Mode to clear browser storage' : undefined}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Local Data</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear All Local Data"
        description="This removes every locally saved project and clears the activity log in this browser. Export a JSON backup first if you want to keep your topologies."
        confirmLabel="Clear Everything"
        destructive
        onConfirm={handleClearData}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
