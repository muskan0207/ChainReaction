interface WorkspaceStatusBarProps {
  nodeCount: number;
  edgeCount: number;
  warningCount: number;
  zoomLevel: number;
  snapToGrid: boolean;
  selectionLabel: string | null;
  highlightLabel: string | null;
  onClearHighlight: () => void;
}

export function WorkspaceStatusBar({
  nodeCount,
  edgeCount,
  warningCount,
  zoomLevel,
  snapToGrid,
  selectionLabel,
  highlightLabel,
  onClearHighlight,
}: WorkspaceStatusBarProps) {
  return (
    <footer className="flex h-8 shrink-0 items-center justify-between gap-2 sm:gap-4 border-t border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] px-3 sm:px-4 text-[11px] text-slate-500 dark:text-[#64748B] overflow-hidden">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 overflow-hidden whitespace-nowrap">
        <span className="font-mono tabular-nums shrink-0">
          {nodeCount} <span className="hidden sm:inline">{nodeCount === 1 ? 'component' : 'components'}</span>
          <span className="sm:hidden">nodes</span>
        </span>
        <span aria-hidden="true" className="shrink-0">·</span>
        <span className="font-mono tabular-nums shrink-0">
          {edgeCount} <span className="hidden sm:inline">{edgeCount === 1 ? 'dependency' : 'dependencies'}</span>
          <span className="sm:hidden">edges</span>
        </span>
        {warningCount > 0 && (
          <>
            <span aria-hidden="true" className="hidden sm:inline shrink-0">·</span>
            <span className="hidden sm:inline font-mono tabular-nums shrink-0 text-amber-600 dark:text-amber-400">
              {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
            </span>
          </>
        )}
        {selectionLabel && (
          <>
            <span aria-hidden="true" className="hidden md:inline shrink-0">·</span>
            <span className="hidden md:inline truncate text-slate-700 dark:text-[#CBD5E1]">
              {selectionLabel}
            </span>
          </>
        )}
        {highlightLabel && (
          <>
            <span aria-hidden="true" className="shrink-0">·</span>
            <button
              type="button"
              onClick={onClearHighlight}
              className="truncate text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap"
            >
              Clear ({highlightLabel})
            </button>
          </>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0 font-mono tabular-nums whitespace-nowrap">
        <span className="hidden lg:inline">A → B: B depends on A</span>
        <span className="hidden lg:inline" aria-hidden="true">·</span>
        <span className="hidden sm:inline">Snap: {snapToGrid ? 'On' : 'Off'}</span>
        <span className="hidden sm:inline" aria-hidden="true">·</span>
        <span>{Math.round(zoomLevel * 100)}%</span>
      </div>
    </footer>
  );
}
