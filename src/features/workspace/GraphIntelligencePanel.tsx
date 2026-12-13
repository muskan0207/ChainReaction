import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  GraphHealthWarning,
  GraphIntelligenceReport,
  GraphNode,
} from '../../types';
import type { CanvasHighlightMode } from '../../stores/useWorkspaceStore';

interface GraphIntelligencePanelProps {
  open: boolean;
  report: GraphIntelligenceReport;
  nodes: GraphNode[];
  activeHighlightLabel: string | null;
  onHighlightWarning: (warning: GraphHealthWarning) => void;
  onFocusNode: (nodeId: string, highlightMode?: CanvasHighlightMode) => void;
  onClearHighlight: () => void;
  onClose: () => void;
}

export function GraphIntelligencePanel({
  open,
  report,
  nodes,
  activeHighlightLabel,
  onHighlightWarning,
  onFocusNode,
  onClearHighlight,
  onClose,
}: GraphIntelligencePanelProps) {
  if (!open) return null;

  const labelById = new Map(nodes.map((n) => [n.id, n.data.label]));

  return (
    <div className="absolute left-3 top-3 z-20 w-[340px] max-w-[calc(100%-1.5rem)] max-h-[calc(100%-1.5rem)] flex flex-col rounded-xl border border-slate-200 dark:border-[#242C3D] bg-white/95 dark:bg-[#131720]/95 backdrop-blur-md shadow-xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2433] px-4 py-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Graph Intelligence Engine
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
            Deterministic structural analysis · Click any finding to highlight
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close graph intelligence panel"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {activeHighlightLabel && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1E2433] bg-[#6366F1]/10 px-4 py-2 text-[11px]">
          <span className="truncate font-medium text-[#4F46E5] dark:text-[#A5B4FC]">
            Highlighting: {activeHighlightLabel}
          </span>
          <button
            type="button"
            onClick={onClearHighlight}
            className="shrink-0 font-medium text-slate-600 dark:text-[#CBD5E1] hover:underline"
          >
            Clear
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Health Warnings */}
        <div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#64748B] mb-2">
            Health Warnings ({report.warnings.length})
          </p>
          {report.warnings.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>No structural warnings detected in this topology.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {report.warnings.map((w) => {
                const Icon =
                  w.severity === 'critical'
                    ? ShieldAlert
                    : w.severity === 'warning'
                    ? AlertTriangle
                    : Info;
                const iconClass =
                  w.severity === 'critical'
                    ? 'text-red-500'
                    : w.severity === 'warning'
                    ? 'text-amber-500'
                    : 'text-[#22D3EE]';

                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onHighlightWarning(w)}
                    className="w-full text-left rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-3 hover:border-[#6366F1] transition-colors"
                  >
                    <div className="flex items-start gap-2">
                      <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconClass}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          {w.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                          {w.description}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Single Points of Failure */}
        {report.singlePointsOfFailure.length > 0 && (
          <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-[#64748B] mb-2">
              Single Points of Failure
            </p>
            <div className="space-y-1.5">
              {report.singlePointsOfFailure.slice(0, 5).map((spof) => (
                <button
                  key={spof.nodeId}
                  type="button"
                  onClick={() => onFocusNode(spof.nodeId, 'spof')}
                  className="w-full text-left rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 hover:border-amber-500 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900 dark:text-[#F1F5F9] truncate">
                      {spof.label}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                      {spof.downstreamCount} downstream
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#64748B]">
                    {spof.reason}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Topological Order or Strongly Connected Components */}
        <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
              {report.topologicalSort.isAcyclic
                ? 'Topological Dependency Order (DAG)'
                : 'Strongly Connected Components'}
            </span>
            <GitBranch className="h-3.5 w-3.5 text-slate-400" />
          </div>

          {report.topologicalSort.isAcyclic ? (
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600 dark:text-[#94A3B8]">
              {report.topologicalSort.order.slice(0, 12).map((id, idx) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onFocusNode(id)}
                  className="hover:text-[#6366F1] dark:hover:text-[#22D3EE] transition-colors"
                >
                  <span className="font-mono text-[10px] text-slate-400 mr-0.5">
                    {idx + 1}.
                  </span>
                  <span>{labelById.get(id) ?? id}</span>
                  {idx < Math.min(report.topologicalSort.order.length, 12) - 1 && (
                    <span className="mx-1 text-slate-400">→</span>
                  )}
                </button>
              ))}
              {report.topologicalSort.order.length > 12 && (
                <span className="text-[10px] text-slate-400">
                  +{report.topologicalSort.order.length - 12} more
                </span>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {report.nonTrivialSccs.map((scc, idx) => (
                <div
                  key={idx}
                  className="rounded-md border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-500/10 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300"
                >
                  Cycle Cluster #{idx + 1}:{' '}
                  {scc.map((id) => labelById.get(id) ?? id).join(' ↔ ')}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
