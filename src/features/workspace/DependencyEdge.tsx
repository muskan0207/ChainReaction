import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { memo } from 'react';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import type { GraphEdgeData } from '../../types';
import { criticalityLevelToScore } from '../../utils/cn';

export type DependencyFlowEdge = Edge<GraphEdgeData, 'dependencyEdge'>;

function DependencyEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  label,
  markerEnd,
  data,
}: EdgeProps<DependencyFlowEdge>) {
  const curveStyle = useSettingsStore((s) => s.preferences.edgeCurveStyle);
  const highlightMode = useWorkspaceStore((s) => s.highlightMode);
  const isHighlightActive = highlightMode !== 'none';
  const isHighlighted = useWorkspaceStore((s) =>
    s.highlightMode !== 'none' ? s.highlightedEdgeIds.includes(id) : false
  );

  const simActive = useWorkspaceStore((s) => s.simulationOverlay.active);
  const isSimActiveEdge = useWorkspaceStore(
    (s) => s.simulationOverlay.active && s.simulationOverlay.activeEdgeIds.includes(id)
  );
  const isSimImpactedEdge = useWorkspaceStore(
    (s) => s.simulationOverlay.active && s.simulationOverlay.impactedEdgeIds.includes(id)
  );
  const reducedMotion = useWorkspaceStore((s) => s.simulationOverlay.reducedMotion);

  const pathParams = {
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  };

  const [edgePath, labelX, labelY] =
    curveStyle === 'straight'
      ? getStraightPath(pathParams)
      : curveStyle === 'bezier'
      ? getBezierPath(pathParams)
      : getSmoothStepPath({ ...pathParams, borderRadius: 10 });

  const strengthScore =
    data?.strengthScore ?? criticalityLevelToScore(data?.strength);
  const isOptional = data?.required === false;

  let stroke = strengthScore >= 5 ? '#6366F1' : '#64748B';
  if (simActive) {
    if (isSimActiveEdge) {
      stroke = '#EF4444';
    } else if (isSimImpactedEdge) {
      stroke = isOptional ? '#F59E0B' : '#EF4444';
    } else {
      stroke = '#475569';
    }
  } else if (isHighlighted) {
    if (highlightMode === 'cycle') stroke = '#EF4444';
    else if (highlightMode === 'downstream' || highlightMode === 'spof') stroke = '#F59E0B';
    else stroke = '#22D3EE';
  }
  if (selected && !simActive) {
    stroke = '#22D3EE';
  }

  const baseWidth = strengthScore >= 5 ? 2 : strengthScore >= 3 ? 1.5 : 1.2;
  const strokeWidth =
    isSimActiveEdge
      ? baseWidth + 1.4
      : isSimImpactedEdge || selected || isHighlighted
      ? baseWidth + 0.8
      : baseWidth;

  const opacity = simActive
    ? isSimActiveEdge || isSimImpactedEdge
      ? 1
      : 0.28
    : isHighlightActive && !isHighlighted && !selected
    ? 0.25
    : 1;

  const probText =
    typeof data?.propagationProbability === 'number'
      ? `${data.propagationProbability}%`
      : null;
  const textLabel = typeof label === 'string' && label.trim() ? label.trim() : null;
  const showTag = Boolean(
    textLabel || isOptional || isHighlighted || isSimActiveEdge || isSimImpactedEdge
  );

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={
          isSimActiveEdge && !reducedMotion ? 'cr-edge-propagating' : undefined
        }
        style={{
          stroke,
          strokeWidth,
          strokeDasharray:
            isSimActiveEdge && !reducedMotion
              ? undefined
              : isOptional
              ? '5 4'
              : undefined,
          opacity,
        }}
      />
      {showTag && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              opacity,
            }}
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-mono transition-colors ${
              isSimActiveEdge
                ? 'border-red-500 bg-red-950/95 text-red-100'
                : isSimImpactedEdge
                ? 'border-amber-500/80 bg-amber-950/90 text-amber-100'
                : selected
                ? 'border-[#22D3EE] bg-[#0B0D12] text-[#22D3EE]'
                : isHighlighted && highlightMode === 'cycle'
                ? 'border-red-500/80 bg-red-950/90 text-red-200'
                : 'border-slate-200 dark:border-[#242C3D] bg-white/95 dark:bg-[#131720]/95 text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            {textLabel && <span>{textLabel}</span>}
            {probText && (
              <span className="opacity-75">
                {textLabel ? `· ${probText}` : probText}
              </span>
            )}
            {isOptional && (
              <span className="text-amber-600 dark:text-amber-400">· Opt</span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const DependencyEdge = memo(DependencyEdgeComponent);
