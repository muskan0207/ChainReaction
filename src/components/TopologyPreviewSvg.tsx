import type { GraphEdge, GraphNode } from '../types';

interface TopologyPreviewSvgProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  className?: string;
}

/**
 * Renders a crisp, deterministic miniature schematic directly from
 * a project's actual GraphNode coordinates and GraphEdge links.
 */
export function TopologyPreviewSvg({
  nodes,
  edges,
  className = 'h-32 w-full',
}: TopologyPreviewSvgProps) {
  if (nodes.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] text-xs text-slate-400 dark:text-[#64748B] ${className}`}
      >
        Empty canvas
      </div>
    );
  }

  const padding = 28;
  const width = 320;
  const height = 132;

  const xs = nodes.map((n) => n.position.x);
  const ys = nodes.map((n) => n.position.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);

  const mapPoint = (x: number, y: number) => ({
    cx:
      nodes.length === 1
        ? width / 2
        : padding + ((x - minX) / spanX) * (width - padding * 2),
    cy:
      nodes.length === 1
        ? height / 2
        : padding + ((y - minY) / spanY) * (height - padding * 2),
  });

  const posMap = new Map<string, { cx: number; cy: number }>();
  for (const node of nodes) {
    posMap.set(node.id, mapPoint(node.position.x, node.position.y));
  }

  const healthFill = (health: string) => {
    if (health === 'failed') return '#EF4444';
    if (health === 'warning') return '#F59E0B';
    return '#10B981';
  };

  return (
    <div
      className={`overflow-hidden rounded-lg border border-slate-200/80 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] ${className}`}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="cr-mini-grid"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx="1"
              cy="1"
              r="0.7"
              className="fill-slate-300/70 dark:fill-[#252D3F]"
            />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#cr-mini-grid)" />

        {edges.map((edge) => {
          const s = posMap.get(edge.source);
          const t = posMap.get(edge.target);
          if (!s || !t) return null;
          const midX = (s.cx + t.cx) / 2;
          return (
            <path
              key={edge.id}
              d={`M ${s.cx} ${s.cy} C ${midX} ${s.cy}, ${midX} ${t.cy}, ${t.cx} ${t.cy}`}
              fill="none"
              className="stroke-slate-300 dark:stroke-[#2D374E]"
              strokeWidth="1.4"
              strokeDasharray={edge.animated ? '3 3' : undefined}
            />
          );
        })}

        {nodes.map((node) => {
          const p = posMap.get(node.id)!;
          return (
            <g key={node.id} transform={`translate(${p.cx}, ${p.cy})`}>
              <rect
                x="-13"
                y="-7.5"
                width="26"
                height="15"
                rx="3.5"
                className="fill-white dark:fill-[#131720] stroke-slate-300 dark:stroke-[#2C354A]"
                strokeWidth="1.1"
              />
              <circle
                cx="-7.5"
                cy="0"
                r="2.1"
                fill={healthFill(node.data.health)}
              />
              <rect
                x="-2.5"
                y="-1.4"
                width="11"
                height="2.8"
                rx="1"
                className="fill-slate-400/70 dark:fill-[#64748B]/70"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
