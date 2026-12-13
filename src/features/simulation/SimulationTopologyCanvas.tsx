import { useMemo } from 'react';
import type {
  GraphEdge,
  GraphNode,
  SimulationNodeStatus,
} from '../../types';

interface SimulationTopologyCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeStatuses: Record<string, SimulationNodeStatus>;
  activeEdgeIds: string[];
  impactedEdgeIds: string[];
  triggerNodeIds: string[];
  currentEventNodeId?: string | null;
  reducedMotion?: boolean;
  onSelectNode?: (nodeId: string) => void;
}

const STATUS_COLORS: Record<
  SimulationNodeStatus,
  { fill: string; stroke: string; text: string; dot: string }
> = {
  healthy: {
    fill: '#0F1A17',
    stroke: '#10B981',
    text: '#D1FAE5',
    dot: '#10B981',
  },
  degraded: {
    fill: '#241B0D',
    stroke: '#F59E0B',
    text: '#FEF3C7',
    dot: '#F59E0B',
  },
  failed: {
    fill: '#261014',
    stroke: '#EF4444',
    text: '#FEE2E2',
    dot: '#EF4444',
  },
  recovering: {
    fill: '#0D1E2E',
    stroke: '#0EA5E9',
    text: '#E0F2FE',
    dot: '#0EA5E9',
  },
  inactive: {
    fill: '#141720',
    stroke: '#475569',
    text: '#94A3B8',
    dot: '#64748B',
  },
};

export function SimulationTopologyCanvas({
  nodes,
  edges,
  nodeStatuses,
  activeEdgeIds,
  impactedEdgeIds,
  triggerNodeIds,
  currentEventNodeId,
  reducedMotion = false,
  onSelectNode,
}: SimulationTopologyCanvasProps) {
  const systemNodes = useMemo(
    () => nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup),
    [nodes]
  );

  const layout = useMemo(() => {
    if (systemNodes.length === 0) {
      return {
        viewBox: '0 0 800 320',
        positions: new Map<string, { x: number; y: number }>(),
      };
    }

    // Resolve absolute coordinates if any node sits inside a group container
    const groupMap = new Map(
      nodes
        .filter((n) => n.type === 'groupNode' || n.data.isGroup)
        .map((g) => [g.id, g.position])
    );

    const positions = new Map<string, { x: number; y: number }>();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const n of systemNodes) {
      const parentOffset = n.parentId ? groupMap.get(n.parentId) : undefined;
      const x = n.position.x + (parentOffset?.x ?? 0);
      const y = n.position.y + (parentOffset?.y ?? 0);
      positions.set(n.id, { x, y });
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + 170);
      maxY = Math.max(maxY, y + 60);
    }

    const pad = 42;
    const width = Math.max(420, maxX - minX + pad * 2);
    const height = Math.max(240, maxY - minY + pad * 2);
    return {
      viewBox: `${minX - pad} ${minY - pad} ${width} ${height}`,
      positions,
    };
  }, [nodes, systemNodes]);

  const activeSet = useMemo(() => new Set(activeEdgeIds), [activeEdgeIds]);
  const impactedSet = useMemo(() => new Set(impactedEdgeIds), [impactedEdgeIds]);
  const triggerSet = useMemo(() => new Set(triggerNodeIds), [triggerNodeIds]);

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-slate-200 dark:border-[#1E2433] bg-[#0B0D12]">
      <svg
        viewBox={layout.viewBox}
        className="h-[340px] w-full select-none"
        role="img"
        aria-label="Interactive cascading failure simulation topology"
      >
        <defs>
          <marker
            id="sim-arrow-default"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569" />
          </marker>
          <marker
            id="sim-arrow-active"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#EF4444" />
          </marker>
          <marker
            id="sim-arrow-impacted"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#F59E0B" />
          </marker>
        </defs>

        {/* Directed Edges */}
        {edges.map((edge) => {
          const src = layout.positions.get(edge.source);
          const tgt = layout.positions.get(edge.target);
          if (!src || !tgt) return null;

          const x1 = src.x + 156;
          const y1 = src.y + 26;
          const x2 = tgt.x;
          const y2 = tgt.y + 26;
          const midX = (x1 + x2) / 2;
          const path = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

          const isActive = activeSet.has(edge.id);
          const isImpacted = impactedSet.has(edge.id);
          const isOptional = edge.data?.required === false;

          const stroke = isActive
            ? '#EF4444'
            : isImpacted
            ? isOptional
              ? '#F59E0B'
              : '#EF4444'
            : '#334155';

          return (
            <path
              key={edge.id}
              d={path}
              fill="none"
              stroke={stroke}
              strokeWidth={isActive ? 2.8 : isImpacted ? 2.1 : 1.3}
              strokeOpacity={isActive || isImpacted ? 0.95 : 0.45}
              strokeDasharray={
                isActive && !reducedMotion
                  ? undefined
                  : isOptional
                  ? '5 4'
                  : undefined
              }
              className={
                isActive && !reducedMotion ? 'cr-edge-propagating' : undefined
              }
              markerEnd={
                isActive
                  ? 'url(#sim-arrow-active)'
                  : isImpacted
                  ? 'url(#sim-arrow-impacted)'
                  : 'url(#sim-arrow-default)'
              }
            />
          );
        })}

        {/* System Component Nodes */}
        {systemNodes.map((node) => {
          const pos = layout.positions.get(node.id);
          if (!pos) return null;
          const status = nodeStatuses[node.id] ?? 'healthy';
          const palette = STATUS_COLORS[status];
          const isTrigger = triggerSet.has(node.id);
          const isCurrent = currentEventNodeId === node.id;

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              onClick={() => onSelectNode?.(node.id)}
              style={{ cursor: onSelectNode ? 'pointer' : 'default' }}
              opacity={status === 'inactive' ? 0.55 : 1}
            >
              {isCurrent && (
                <rect
                  x={-4}
                  y={-4}
                  width={164}
                  height={60}
                  rx={10}
                  fill="none"
                  stroke={palette.stroke}
                  strokeWidth={2}
                  strokeOpacity={0.65}
                />
              )}
              <rect
                width={156}
                height={52}
                rx={7}
                fill={palette.fill}
                stroke={palette.stroke}
                strokeWidth={isTrigger ? 2 : 1.3}
              />
              <circle cx={13} cy={17} r={3.5} fill={palette.dot} />
              <text
                x={23}
                y={20}
                fill={palette.text}
                fontSize={11}
                fontWeight={600}
                fontFamily="var(--font-sans)"
              >
                {node.data.label.length > 18
                  ? `${node.data.label.slice(0, 17)}…`
                  : node.data.label}
              </text>
              <text
                x={13}
                y={39}
                fill="#94A3B8"
                fontSize={9.5}
                fontFamily="var(--font-mono)"
              >
                {status.toUpperCase()}
                {isTrigger ? ' · ORIGIN' : ''}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Bottom Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2433] bg-[#0E1118] px-3 py-1.5 text-[11px] text-[#94A3B8]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Healthy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Degraded
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-red-500" /> Failed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> Recovering
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-500" /> Inactive
          </span>
        </div>
        <span className="font-mono text-[10px] text-[#64748B]">
          Click any node to toggle starting trigger
        </span>
      </div>
    </div>
  );
}
