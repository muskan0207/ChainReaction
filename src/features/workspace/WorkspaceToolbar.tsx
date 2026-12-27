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
  MoreHorizontal,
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
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LayoutDirection } from '../../engine/autoLayout';
import type { SaveStatus } from '../../stores/useProjectStore';
import type { Project } from '../../types';

interface WorkspaceToolbarProps {
  project: Project;
  allProjects: Project[];
  saveStatus: SaveStatus;
  saveError?: string | null;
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

type ToolbarMenu = 'layout' | 'export' | 'overflow' | null;

export function WorkspaceToolbar({
  project,
  allProjects,
  saveStatus,
  saveError,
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
  const [openMenu, setOpenMenu] = useState<ToolbarMenu>(null);
  const [toolbarWidth, setToolbarWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const headerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = Math.round(el.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setToolbarWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      }
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const commitName = () => {
    setEditingName(false);
    if (draftName.trim() && draftName.trim() !== project.name) {
      onRenameProject(draftName.trim());
    } else {
      setDraftName(project.name);
    }
  };

  // Container-width responsive tiers — mathematically budgeted so Left zone
  // always retains >= 150px for the truncated project title with zero overlap,
  // regardless of viewport size or AppShell sidebar collapse state.
  const showSaveLabel = toolbarWidth >= 460;
  const showCoreActions = toolbarWidth >= 540; // Undo, Redo, Search, Simulate (icon), FitView
  const showAnalysisAndLayout = toolbarWidth >= 720; // Layout, Health, Simulate label
  const showExtendedTools = toolbarWidth >= 920; // Layout label, Group, AI, Export menu
  const showViewAndStatus = toolbarWidth >= 1120; // Save status, Health label, Zoom/Snap/MiniMap
  const showSecondaryRight = toolbarWidth >= 1320; // AI label, Snapshots, Shortcuts
  const showProjectSwitcher = toolbarWidth >= 1480 && allProjects.length > 1;

  const hasOverflowItems =
    !showCoreActions ||
    !showAnalysisAndLayout ||
    !showExtendedTools ||
    !showViewAndStatus ||
    !showSecondaryRight ||
    (allProjects.length > 1 && !showProjectSwitcher);

  const iconBtn =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] disabled:opacity-35 disabled:pointer-events-none transition-colors';

  const menuRowBtn =
    'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C] disabled:opacity-40 disabled:pointer-events-none transition-colors';

  return (
    <header
      ref={headerRef}
      className="relative z-30 flex h-13 w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] px-3"
    >
      {/* Left Zone: Library toggle, truncated project title, optional switcher & save status */}
      <div className="flex flex-1 min-w-0 items-center gap-2 overflow-hidden">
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
            aria-label="Rename project"
            className="h-8 min-w-[96px] flex-1 max-w-[220px] rounded-md border border-[#6366F1] bg-slate-50 dark:bg-[#0B0D12] px-2 text-xs font-semibold text-slate-900 dark:text-[#F1F5F9] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(project.name);
              setEditingName(true);
            }}
            title={`${project.name} — Click to rename`}
            className="h-8 min-w-0 max-w-[240px] truncate rounded-md px-2 text-left text-xs font-semibold leading-8 text-slate-900 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1A202C] transition-colors"
          >
            {project.name}
          </button>
        )}

        {showProjectSwitcher && (
          <select
            value={project.id}
            onChange={(e) => onSelectProject(e.target.value)}
            aria-label="Switch active project"
            title={`Active project: ${project.name}`}
            className="h-8 w-[152px] shrink-0 truncate rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] px-2 text-[11px] text-slate-600 dark:text-[#94A3B8] focus:border-[#6366F1] focus:outline-none"
          >
            {allProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}

        {showViewAndStatus && (
          <span
            title={saveStatus === 'error' ? saveError || 'Save failed — click Save to retry' : undefined}
            className="inline-flex h-8 shrink-0 items-center gap-1 text-[11px] leading-none text-slate-500 dark:text-[#64748B] whitespace-nowrap"
          >
            {saveStatus === 'saved' ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                <span>Saved</span>
              </>
            ) : saveStatus === 'saving' ? (
              <span>Saving…</span>
            ) : saveStatus === 'error' ? (
              <span className="font-medium text-red-600 dark:text-red-400">Save failed</span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">Unsaved</span>
            )}
          </span>
        )}
      </div>

      {/* Center Zone: History, Search, Layout, Group, Analysis, Canvas View */}
      {showCoreActions && (
        <div className="flex shrink-0 items-center gap-1">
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

          <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-[#1E2433]" />

          <button
            type="button"
            onClick={onOpenSearch}
            title="Search & focus component (Cmd/Ctrl + K)"
            aria-label="Search components"
            className={iconBtn}
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          {showAnalysisAndLayout && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'layout' ? null : 'layout'))}
                title="Automatic graph layout (Dagre)"
                aria-expanded={openMenu === 'layout'}
                aria-haspopup="menu"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs leading-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <GitFork className="h-3.5 w-3.5 shrink-0" />
                {showExtendedTools && <span>Layout</span>}
                <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
              </button>

              {openMenu === 'layout' && (
                <div
                  role="menu"
                  className="absolute right-0 top-10 z-50 w-44 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onAutoLayout('LR');
                      setOpenMenu(null);
                    }}
                    className={menuRowBtn}
                  >
                    <span>Left to Right</span>
                    <span className="font-mono text-[10px] text-slate-400">LR</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onAutoLayout('TB');
                      setOpenMenu(null);
                    }}
                    className={menuRowBtn}
                  >
                    <span>Top to Bottom</span>
                    <span className="font-mono text-[10px] text-slate-400">TB</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {showExtendedTools && (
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
          )}

          {showAnalysisAndLayout && (
            <button
              type="button"
              onClick={onToggleIntelligence}
              title="Toggle Graph Intelligence diagnostics"
              aria-label="Toggle graph health"
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium leading-none transition-colors whitespace-nowrap ${
                intelligenceOpen
                  ? 'bg-[#6366F1]/14 text-[#4F46E5] dark:bg-[#6366F1]/22 dark:text-[#A5B4FC]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Activity className="h-3.5 w-3.5 shrink-0" />
              {showViewAndStatus && <span>Health</span>}
              {warningCount > 0 && (
                <span className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-400">
                  ({warningCount})
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSimulation}
            title="Toggle Live Cascade Simulation Playback"
            aria-label="Toggle simulation"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md text-xs font-medium leading-none transition-colors whitespace-nowrap ${
              showAnalysisAndLayout ? 'px-2.5' : 'w-8 justify-center'
            } ${
              simulationOpen
                ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-400'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
            }`}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" />
            {showAnalysisAndLayout && <span>Simulate</span>}
          </button>

          {showExtendedTools && (
            <button
              type="button"
              onClick={onToggleAi}
              title="Open Gemini Architecture Assistant"
              aria-label="Toggle AI assistant"
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md text-xs font-medium leading-none transition-colors whitespace-nowrap ${
                showSecondaryRight ? 'px-2' : 'w-8 justify-center'
              } ${
                aiOpen
                  ? 'bg-[#22D3EE]/15 text-[#0891B2] dark:bg-[#22D3EE]/18 dark:text-[#22D3EE]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              {showSecondaryRight && <span>AI</span>}
            </button>
          )}

          <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-[#1E2433]" />

          {showViewAndStatus && (
            <>
              <button
                type="button"
                onClick={onZoomOut}
                title="Zoom out"
                aria-label="Zoom out"
                className={iconBtn}
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                title="Zoom in"
                aria-label="Zoom in"
                className={iconBtn}
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onFitView}
            title="Fit graph to view"
            aria-label="Fit to view"
            className={iconBtn}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          {showViewAndStatus && (
            <>
              <button
                type="button"
                onClick={onToggleSnap}
                title="Toggle snap to grid"
                aria-label="Toggle snap to grid"
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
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
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
                  showMiniMap
                    ? 'bg-[#6366F1]/12 text-[#4F46E5] dark:bg-[#6366F1]/20 dark:text-[#A5B4FC]'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]'
                }`}
              >
                <Map className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Right Zone: Snapshots, Export, Shortcuts, Save, Overflow Menu, Inspector */}
      <div className="flex shrink-0 items-center gap-1.5">
        {showSecondaryRight && (
          <button
            type="button"
            onClick={onOpenSnapshots}
            title="Named project snapshots"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 text-xs font-medium leading-none text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5 shrink-0" />
            <span>Snapshots</span>
          </button>
        )}

        {showExtendedTools && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
              title="Import or export graph"
              aria-expanded={openMenu === 'export'}
              aria-haspopup="menu"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 text-xs font-medium leading-none text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Export</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
            </button>

            {openMenu === 'export' && (
              <div
                role="menu"
                className="absolute right-0 top-10 z-50 w-52 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportJson();
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-[#6366F1]" />
                  <span>Export JSON (Schema v2)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportPng();
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                >
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#22D3EE]" />
                  <span>Export Canvas PNG</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportSvg();
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                >
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>Export Canvas SVG</span>
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTriggerImportJson();
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span>Import Project JSON</span>
                </button>
              </div>
            )}
          </div>
        )}

        {showSecondaryRight && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            className={iconBtn}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onSaveNow}
          title={
            saveStatus === 'error'
              ? saveError || 'Save failed — Retry save (Cmd/Ctrl + S)'
              : saveStatus === 'unsaved'
              ? 'Unsaved changes — Save now (Cmd/Ctrl + S)'
              : 'Save now (Cmd/Ctrl + S)'
          }
          aria-label="Save project"
          className={`relative inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#6366F1] text-xs font-medium leading-none text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap ${
            showSaveLabel ? 'px-3' : 'w-8'
          }`}
        >
          <Save className="h-3.5 w-3.5 shrink-0" />
          {showSaveLabel && <span>Save</span>}
          {!showViewAndStatus && (saveStatus === 'unsaved' || saveStatus === 'error') && (
            <span
              aria-hidden="true"
              className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#0E1118] ${
                saveStatus === 'error' ? 'bg-red-500' : 'bg-amber-400'
              }`}
            />
          )}
        </button>

        {/* Responsive Overflow Menu: holds lower-priority controls whenever space is constrained */}
        {hasOverflowItems && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'overflow' ? null : 'overflow'))}
              title="More workspace actions"
              aria-label="More workspace actions"
              aria-expanded={openMenu === 'overflow'}
              aria-haspopup="menu"
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                openMenu === 'overflow'
                  ? 'border-[#6366F1]/50 bg-[#6366F1]/12 text-[#4F46E5] dark:text-[#A5B4FC]'
                  : 'border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {openMenu === 'overflow' && (
              <div
                role="menu"
                aria-label="More workspace actions"
                className="absolute right-0 top-10 z-50 w-64 max-w-[calc(100vw-24px)] max-h-[75vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1.5 shadow-xl space-y-1"
              >
                {/* Project Switcher & Save Status when hidden from bar */}
                {((allProjects.length > 1 && !showProjectSwitcher) || !showViewAndStatus) && (
                  <div className="space-y-1.5 px-1.5 py-1">
                    {!showViewAndStatus && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        <span>Sync Status</span>
                        <span
                          title={saveStatus === 'error' ? saveError || undefined : undefined}
                          className="inline-flex items-center gap-1 font-medium"
                        >
                          {saveStatus === 'saved' ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                            </>
                          ) : saveStatus === 'saving' ? (
                            <span>Saving…</span>
                          ) : saveStatus === 'error' ? (
                            <span className="text-red-600 dark:text-red-400">Save failed</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">Unsaved</span>
                          )}
                        </span>
                      </div>
                    )}
                    {allProjects.length > 1 && !showProjectSwitcher && (
                      <div className="space-y-1">
                        <label
                          htmlFor="overflow-project-select"
                          className="block text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#64748B]"
                        >
                          Switch Project
                        </label>
                        <select
                          id="overflow-project-select"
                          value={project.id}
                          onChange={(e) => {
                            onSelectProject(e.target.value);
                            setOpenMenu(null);
                          }}
                          className="h-8 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 text-xs text-slate-700 dark:text-[#E2E8F0] focus:border-[#6366F1] focus:outline-none"
                        >
                          {allProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Editing & History */}
                {(!showCoreActions || !showAnalysisAndLayout || !showExtendedTools) && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
                    <div className="px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#64748B]">
                      Graph &amp; Layout
                    </div>
                    {!showCoreActions && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={!canUndo}
                          onClick={() => {
                            onUndo();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Undo2 className="h-3.5 w-3.5" />
                            Undo
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">⌘Z</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={!canRedo}
                          onClick={() => {
                            onRedo();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Redo2 className="h-3.5 w-3.5" />
                            Redo
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">⇧⌘Z</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onOpenSearch();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Search className="h-3.5 w-3.5" />
                            Search Components
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">⌘K</span>
                        </button>
                      </>
                    )}
                    {!showAnalysisAndLayout && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onAutoLayout('LR');
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <GitFork className="h-3.5 w-3.5" />
                            Auto Layout (Left → Right)
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">LR</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onAutoLayout('TB');
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <GitFork className="h-3.5 w-3.5" />
                            Auto Layout (Top → Bottom)
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">TB</span>
                        </button>
                      </>
                    )}
                    {!showExtendedTools && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!canGroup}
                        onClick={() => {
                          onGroupSelected();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <FolderPlus className="h-3.5 w-3.5" />
                          Group Selected Nodes
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">⌘G</span>
                      </button>
                    )}
                  </>
                )}

                {/* Intelligence, Simulation & AI */}
                {(!showCoreActions || !showAnalysisAndLayout || !showExtendedTools) && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
                    <div className="px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#64748B]">
                      Intelligence &amp; Simulation
                    </div>
                    {!showAnalysisAndLayout && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onToggleIntelligence();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Activity className="h-3.5 w-3.5 text-[#6366F1]" />
                          Graph Health
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-slate-400">
                          {warningCount > 0 ? `${warningCount} warn` : intelligenceOpen ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                    {!showCoreActions && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onToggleSimulation();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Zap className="h-3.5 w-3.5 text-red-500" />
                          Live Cascade Simulation
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {simulationOpen ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                    {!showExtendedTools && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onToggleAi();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
                          Gemini AI Assistant
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {aiOpen ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {/* Canvas View Controls */}
                {!showViewAndStatus && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
                    <div className="px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#64748B]">
                      Canvas View
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onZoomIn();
                        setOpenMenu(null);
                      }}
                      className={menuRowBtn}
                    >
                      <span className="inline-flex items-center gap-2">
                        <ZoomIn className="h-3.5 w-3.5" />
                        Zoom In
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onZoomOut();
                        setOpenMenu(null);
                      }}
                      className={menuRowBtn}
                    >
                      <span className="inline-flex items-center gap-2">
                        <ZoomOut className="h-3.5 w-3.5" />
                        Zoom Out
                      </span>
                    </button>
                    {!showCoreActions && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onFitView();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Maximize2 className="h-3.5 w-3.5" />
                          Fit Graph to View
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleSnap();
                        setOpenMenu(null);
                      }}
                      className={menuRowBtn}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Grid className="h-3.5 w-3.5" />
                        Snap to Grid
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {snapToGrid ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleMiniMap();
                        setOpenMenu(null);
                      }}
                      className={menuRowBtn}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Map className="h-3.5 w-3.5" />
                        Canvas Mini-Map
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {showMiniMap ? 'On' : 'Off'}
                      </span>
                    </button>
                  </>
                )}

                {/* Snapshots, Export/Import, Shortcuts */}
                {(!showSecondaryRight || !showExtendedTools) && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
                    <div className="px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#64748B]">
                      Project &amp; Export
                    </div>
                    {!showSecondaryRight && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onOpenSnapshots();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Camera className="h-3.5 w-3.5" />
                          Project Snapshots
                        </span>
                      </button>
                    )}
                    {!showExtendedTools && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onExportJson();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Download className="h-3.5 w-3.5 text-[#6366F1]" />
                            Export JSON (Schema v2)
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onExportPng();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <ImageIcon className="h-3.5 w-3.5 text-[#22D3EE]" />
                            Export Canvas PNG
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onExportSvg();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <ImageIcon className="h-3.5 w-3.5 text-emerald-500" />
                            Export Canvas SVG
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onTriggerImportJson();
                            setOpenMenu(null);
                          }}
                          className={menuRowBtn}
                        >
                          <span className="inline-flex items-center gap-2">
                            <Upload className="h-3.5 w-3.5 text-slate-500" />
                            Import Project JSON
                          </span>
                        </button>
                      </>
                    )}
                    {!showSecondaryRight && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onOpenShortcuts();
                          setOpenMenu(null);
                        }}
                        className={menuRowBtn}
                      >
                        <span className="inline-flex items-center gap-2">
                          <HelpCircle className="h-3.5 w-3.5" />
                          Keyboard Shortcuts
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">?</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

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
