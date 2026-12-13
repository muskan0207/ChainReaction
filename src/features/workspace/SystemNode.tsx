import {
  Handle,
  NodeResizer,
  Position,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { memo } from 'react';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import type {
  ComponentHealth,
  GraphNodeData,
  SimulationNodeStatus,
} from '../../types';
import { cn, criticalityLevelToScore, HEALTH_LABELS } from '../../utils/cn';
import {
  getCatalogItemForCategory,
  getIconForCategory,
} from './componentCatalog';

export type SystemFlowNode = Node<GraphNodeData, 'systemNode'>;

const HEALTH_STYLES: Record<
  ComponentHealth,
  { dot: string; text: string; border: string }
> = {
  healthy: {
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-slate-200 dark:border-[#242C3D]',
  },
  warning: {
    dot: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-400/80 dark:border-amber-500/50',
  },
  failed: {
    dot: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
    border: 'border-red-500/85 dark:border-red-500/65',
  },
};

const SIM_STATUS_STYLES: Record<
  SimulationNodeStatus,
  { label: string; dot: string; text: string; border: string; surface: string }
> = {
  healthy: {
    label: 'Healthy',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-500/55 dark:border-emerald-500/45',
    surface: 'bg-white dark:bg-[#131720]',
  },
  degraded: {
    label: 'Degraded',
    dot: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-500 dark:border-amber-400/80',
    surface: 'bg-amber-50/70 dark:bg-amber-950/25',
  },
  failed: {
    label: 'Failed',
    dot: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
    border: 'border-red-500 dark:border-red-500',
    surface: 'bg-red-50/80 dark:bg-red-950/35',
  },
  recovering: {
    label: 'Recovering',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    border: 'border-sky-500 dark:border-sky-400/85',
    surface: 'bg-sky-50/75 dark:bg-sky-950/30',
  },
  inactive: {
    label: 'Inactive',
    dot: 'bg-slate-400 dark:bg-slate-500',
    text: 'text-slate-500 dark:text-slate-400',
    border: 'border-slate-300/70 dark:border-[#242C3D]',
    surface: 'bg-slate-100/80 dark:bg-[#10131B]',
  },
};

function SystemNodeComponent({ id, data, selected }: NodeProps<SystemFlowNode>) {
  // Fine-grained Zustand subscriptions avoid unnecessary rerenders
  const isHighlightActive = useWorkspaceStore((s) => s.highlightMode !== 'none');
  const highlightMode = useWorkspaceStore((s) => s.highlightMode);
  const isHighlighted = useWorkspaceStore((s) =>
    s.highlightMode !== 'none' ? s.highlightedNodeIds.includes(id) : false
  );

  const simActive = useWorkspaceStore((s) => s.simulationOverlay.active);
  const simStatus = useWorkspaceStore((s) =>
    s.simulationOverlay.active ? s.simulationOverlay.nodeStatuses[id] : undefined
  );
  const isCurrentEventNode = useWorkspaceStore(
    (s) => s.simulationOverlay.active && s.simulationOverlay.currentEventNodeId === id
  );
  const isTriggerNode = useWorkspaceStore(
    (s) => s.simulationOverlay.active && s.simulationOverlay.triggerNodeIds.includes(id)
  );
  const reducedMotion = useWorkspaceStore((s) => s.simulationOverlay.reducedMotion);

  const catalogItem = getCatalogItemForCategory(data.category);
  const Icon = getIconForCategory(data.category);
  const healthStyle = HEALTH_STYLES[data.health] ?? HEALTH_STYLES.healthy;
  const simStyle = simActive && simStatus ? SIM_STATUS_STYLES[simStatus] : null;
  const criticalityScore =
    data.criticalityScore ?? criticalityLevelToScore(data.criticality);

  const highlightRing = isHighlighted
    ? highlightMode === 'cycle'
      ? 'border-red-500 ring-2 ring-red-500/30'
      : highlightMode === 'spof' || highlightMode === 'downstream'
      ? 'border-amber-500 ring-2 ring-amber-500/30'
      : 'border-[#22D3EE] ring-2 ring-[#22D3EE]/30'
    : null;

  const activeSimRing = isCurrentEventNode
    ? simStatus === 'failed'
      ? 'ring-2 ring-red-500/50'
      : simStatus === 'degraded'
      ? 'ring-2 ring-amber-500/50'
      : simStatus === 'recovering'
      ? 'ring-2 ring-sky-500/50'
      : 'ring-2 ring-emerald-500/45'
    : null;

  const dimmed =
    (isHighlightActive && !isHighlighted) ||
    (simActive && simStatus === 'inactive');
  const tags = Array.isArray(data.tags) ? data.tags.slice(0, 2) : [];

  return (
    <div
      className={cn(
        'relative min-w-[220px] min-h-[92px] h-full w-full rounded-lg border px-3.5 py-2.5 flex flex-col justify-between',
        reducedMotion ? 'transition-none' : 'transition-colors duration-200',
        simStyle ? simStyle.surface : 'bg-white dark:bg-[#131720]',
        selected && !simActive
          ? 'border-[#6366F1] ring-2 ring-[#6366F1]/25 shadow-sm'
          : simStyle
          ? cn(simStyle.border, activeSimRing)
          : highlightRing ?? healthStyle.border,
        dimmed && 'opacity-45'
      )}
    >
      <NodeResizer
        isVisible={Boolean(selected && !simActive)}
        minWidth={220}
        minHeight={92}
        maxWidth={440}
        maxHeight={240}
        lineClassName="!border-[#6366F1]/50"
        handleClassName="!h-2 !w-2 !rounded-xs !border !border-white !bg-[#6366F1]"
      />

      <Handle
        type="target"
        position={Position.Left}
        title="Upstream dependencies connect here (A → B means B depends on A)"
        aria-label="Incoming dependency handle"
      />

      {/* Top row: distinct category icon + label + criticality score */}
      <div className="flex items-start gap-2.5 min-w-0">
        <div
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200/80 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12]"
          style={{ color: catalogItem.accentColor }}
        >
          <Icon className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <p className="truncate text-[13px] font-semibold leading-snug text-slate-900 dark:text-[#F1F5F9]">
              {data.label}
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              {isTriggerNode && (
                <span
                  className="font-mono text-[9px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400"
                  title="Fault origin trigger component"
                >
                  Origin
                </span>
              )}
              <span
                className={cn(
                  'font-mono text-[10px] font-medium tabular-nums',
                  criticalityScore >= 5
                    ? 'text-red-600 dark:text-red-400'
                    : criticalityScore === 4
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-[#64748B]'
                )}
                title={`Criticality ${criticalityScore} of 5`}
              >
                C{criticalityScore}
              </span>
            </div>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#64748B]">
            {catalogItem.label}
            {data.region ? ` · ${data.region}` : ''}
          </p>
        </div>
      </div>

      {/* Bottom status & operational telemetry strip */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-[#1E2433] pt-2 text-[11px]">
        {simStyle ? (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 font-medium shrink-0',
              simStyle.text
            )}
          >
            <span
              className={cn('h-1.5 w-1.5 rounded-full', simStyle.dot)}
              aria-hidden="true"
            />
            <span>{simStyle.label}</span>
          </span>
        ) : (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 font-medium shrink-0',
              healthStyle.text
            )}
          >
            <span
              className={cn('h-1.5 w-1.5 rounded-full', healthStyle.dot)}
              aria-hidden="true"
            />
            <span>{HEALTH_LABELS[data.health]}</span>
          </span>
        )}

        <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#64748B] truncate">
          {typeof data.failureProbability === 'number' && (
            <span title="Configured failure probability">
              P:{data.failureProbability}%
            </span>
          )}
          {typeof data.recoveryTimeMinutes === 'number' && (
            <>
              <span aria-hidden="true">·</span>
              <span title="Estimated recovery time">
                {data.recoveryTimeMinutes}m
              </span>
            </>
          )}
        </div>
      </div>

      {tags.length > 0 && (
        <p className="mt-1 truncate text-[10px] text-slate-400 dark:text-[#64748B]">
          {tags.join(' · ')}
        </p>
      )}

      <Handle
        type="source"
        position={Position.Right}
        title="Drag to connect downstream dependents (A → B)"
        aria-label="Outgoing dependency handle"
      />
    </div>
  );
}

export const SystemNode = memo(SystemNodeComponent);
