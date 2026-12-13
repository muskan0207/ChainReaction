import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  Download,
  FolderPlus,
  GitFork,
  Grid,
  HelpCircle,
  Image as ImageIcon,
  Map,
  Maximize2,
  PanelLeft,
  PanelRight,
  Redo2,
  Save,
  Search,
  Sparkles,
  Undo2,
  Upload,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LayoutDirection } from '../../engine/autoLayout';
import type { SaveStatus } from '../../stores/useProjectStore';
import type { Project } from '../../types';

interface WorkspaceToolbarProps {
  project: Project;
  allProjects: Project[];
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  canGroup: boolean;
  warningCount: number;
  intelligenceOpen: boolean;
  simulationOpen: boolean;
  aiOpen: boolean;
  snapToGrid: boolean;
  showMiniMap: boolean;
  showLibrary: boolean;
  showInspector: boolean;
  onSelectProject: (projectId: string) => void;
  onRenameProject: (nextName: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSearch: () => void;
  onAutoLayout: (direction: LayoutDirection) => void;
  onGroupSelected: () => void;
  onToggleIntelligence: () => void;
  onToggleSimulation: () => void;
  onToggleAi: () => void;
  onOpenSnapshots: () => void;
  onOpenShortcuts: () => void;
  onSaveNow: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onToggleSnap: () => void;
  onToggleMiniMap: () => void;
  onToggleLibrary: () => void;
  onToggleInspector: () => void;
  onExportJson: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onTriggerImportJson: () => void;
}

export function WorkspaceToolbar({
  project,
  allProjects,
  saveStatus,
  canUndo,
  canRedo,
  canGroup,
  warningCount,
  intelligenceOpen,
  simulationOpen,
  aiOpen,
  snapToGrid,
  showMiniMap,
  showLibrary,
  showInspector,
  onSelectProject,
  onRenameProject,
  onUndo,
  onRedo,
  onOpenSearch,
  onAutoLayout,
  onGroupSelected,
  onToggleIntelligence,
  onToggleSimulation,
  onToggleAi,
  onOpenSnapshots,
  onOpenShortcuts,
  onSaveNow,
  onZoomIn,
  onZoomOut,
  onFitView,
  onToggleSnap,
  onToggleMiniMap,
  onToggleLibrary,
  onToggleInspector,
  onExportJson,
  onExportPng,
  onExportSvg,
  onTriggerImportJson,
}: WorkspaceToolbarProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(project.name);
  const [openMenu, setOpenMenu] = useState<'layout' | 'export' | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  const commitName = () => {
    setEditingName(false);
    if (draftName.trim() && draftName.trim() !== project.name) {
      onRenameProject(draftName.trim());
    } else {
      setDraftName(project.name);
    }
  };

  const iconBtn =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] disabled:opacity-35 disabled:pointer-events-none transition-colors';

  return (
    <header
      ref={menuContainerRef}
      className="relative z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] px-3"
    >
      {/* Left Zone: Library toggle, project name, switcher, save status */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onToggleLibrary}
          title={showLibrary ? 'Hide component library' : 'Show component library'}
          aria-label="Toggle component library"
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
            showLibrary
              ? 'border-slate-200 dark:border-[#242C3D] bg-slate-100 dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9]'
              : 'border-transparent text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        {editingName ? (
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(project.name);
                setEditingName(false);
              }
            }}
            autoFocus
            className="w-48 rounded-md border border-[#6366F1] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1 text-xs font-semibold text-slate-900 dark:text-[#F1F5F9] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(project.name);
              setEditingName(true);
            }}
            title="Click to rename project"
            className="max-w-[180px] truncate rounded-md px-2 py-1 text-xs font-semibold text-slate-900 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1A202C] transition-colors text-left"
          >
            {project.name}
          </button>
        )}

        {allProjects.length > 1 && (
          <select
            value={project.id}
            onChange={(e) => onSelectProject(e.target.value)}
            aria-label="Switch active project"
            className="hidden xl:block max-w-[140px] rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] px-2 py-1 text-[11px] text-slate-600 dark:text-[#94A3B8] focus:border-[#6366F1] focus:outline-none"
          >
            {allProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}

        <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#64748B] whitespace-nowrap shrink-0">
          {saveStatus === 'saved' ? (
            <>
              <Check className="h-3 w-3 text-emerald-500" />
              <span>Saved</span>
            </>
          ) : saveStatus === 'saving' ? (
            <span>Saving…</span>
          ) : (
            <span className="text-amber-600 dark:text-amber-400">Unsaved</span>
          )}
        </span>
      </div>

      {/* Center Zone: History, Search, Layout, Group, Intelligence, View Controls */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Cmd/Ctrl + Z)"
          aria-label="Undo"
          className={iconBtn}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Cmd/Ctrl + Shift + Z)"
          aria-label="Redo"
          className={iconBtn}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-[#1E2433]" />

        <button
          type="button"
          onClick={onOpenSearch}
          title="Search & focus component (Cmd/Ctrl + K)"
          aria-label="Search components"
          className={iconBtn}
        >
          <Search className="h-3.5 w-3.5" />
        </button>

        {/* Auto Layout Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'layout' ? null : 'layout'))}
            title="Automatic graph layout (Dagre)"
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <GitFork className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Layout</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>

          {openMenu === 'layout' && (
            <div className="absolute left-0 top-9 z-50 w-44 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  onAutoLayout('LR');
                  setOpenMenu(null);
                }}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <span>Left to Right</span>
                <span className="font-mono text-[10px] text-slate-400">LR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAutoLayout('TB');
                  setOpenMenu(null);
                }}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <span>Top to Bottom</span>
                <span className="font-mono text-[10px] text-slate-400">TB</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onGroupSelected}
          disabled={!canGroup}
          title="Group selected nodes (Cmd/Ctrl + G)"
          aria-label="Group selected nodes"
          className={iconBtn}
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleIntelligence}
          title="Toggle Graph Intelligence diagnostics"
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
            intelligenceOpen
              ? 'bg-[#6366F1]/14 text-[#4F46E5] dark:bg-[#6366F1]/22 dark:text-[#A5B4FC]'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Health</span>
          {warningCount > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-400">
              ({warningCount})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleSimulation}
          title="Toggle Live Cascade Simulation Playback"
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
            simulationOpen
              ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-400'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Simulate</span>
        </button>

        <button
          type="button"
          onClick={onToggleAi}
          title="Open Gemini Architecture Assistant"
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
            aiOpen
              ? 'bg-[#22D3EE]/15 text-[#0891B2] dark:bg-[#22D3EE]/18 dark:text-[#22D3EE]'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">AI</span>
        </button>

        <div className="mx-1 hidden sm:block h-4 w-px bg-slate-200 dark:bg-[#1E2433]" />

        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className={`hidden sm:inline-flex ${iconBtn}`}
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className={`hidden sm:inline-flex ${iconBtn}`}
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onFitView}
          title="Fit graph to view"
          aria-label="Fit to view"
          className={iconBtn}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleSnap}
          title="Toggle snap to grid"
          aria-label="Toggle snap to grid"
          className={`hidden md:inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
            snapToGrid
              ? 'bg-[#6366F1]/12 text-[#4F46E5] dark:bg-[#6366F1]/20 dark:text-[#A5B4FC]'
              : 'text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]'
          }`}
        >
          <Grid className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleMiniMap}
          title="Toggle mini-map"
          aria-label="Toggle mini-map"
          className={`hidden md:inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
            showMiniMap
              ? 'bg-[#6366F1]/12 text-[#4F46E5] dark:bg-[#6366F1]/20 dark:text-[#A5B4FC]'
              : 'text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]'
          }`}
        >
          <Map className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right Zone: Snapshots, Export/Import Menu, Shortcuts, Save, Inspector */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSnapshots}
          title="Named project snapshots"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
        >
          <Camera className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Snapshots</span>
        </button>

        {/* Export / Import dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
            title="Import or export graph"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>

          {openMenu === 'export' && (
            <div className="absolute right-0 top-9 z-50 w-48 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  onExportJson();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <Download className="h-3.5 w-3.5 text-[#6366F1]" />
                <span>Export JSON (Schema v2)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPng();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span>Export Canvas PNG</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportSvg();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-emerald-500" />
                <span>Export Canvas SVG</span>
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
              <button
                type="button"
                onClick={() => {
                  onTriggerImportJson();
                  setOpenMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
              >
                <Upload className="h-3.5 w-3.5 text-slate-500" />
                <span>Import Project JSON</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          className={`hidden sm:inline-flex ${iconBtn}`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onSaveNow}
          title="Save now (Cmd/Ctrl + S)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#6366F1] px-3 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap"
        >
          <Save className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>

        <button
          type="button"
          onClick={onToggleInspector}
          title={showInspector ? 'Hide properties inspector' : 'Show properties inspector'}
          aria-label="Toggle properties inspector"
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
            showInspector
              ? 'border-slate-200 dark:border-[#242C3D] bg-slate-100 dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9]'
              : 'border-transparent text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
