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
    <footer className="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118] px-4 text-[11px] text-slate-500 dark:text-[#64748B]">
      <div className="flex items-center gap-3 min-w-0 truncate">
        <span className="font-mono tabular-nums">
          {nodeCount} {nodeCount === 1 ? 'component' : 'components'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          {edgeCount} {edgeCount === 1 ? 'dependency' : 'dependencies'}
        </span>
        {warningCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
            </span>
          </>
        )}
        {selectionLabel && (
          <>
            <span aria-hidden="true">·</span>
            <span className="truncate text-slate-700 dark:text-[#CBD5E1]">
              {selectionLabel}
            </span>
          </>
        )}
        {highlightLabel && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onClearHighlight}
              className="text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap"
            >
              Clear highlight ({highlightLabel})
            </button>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
        <span className="hidden sm:inline">A → B: B depends on A</span>
        <span className="hidden sm:inline" aria-hidden="true">·</span>
        <span>Snap: {snapToGrid ? 'On' : 'Off'}</span>
        <span aria-hidden="true">·</span>
        <span>{Math.round(zoomLevel * 100)}%</span>
      </div>
    </footer>
  );
}
