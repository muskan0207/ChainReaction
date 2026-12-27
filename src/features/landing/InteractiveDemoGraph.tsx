import { ArrowRight, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDownstreamImpact } from '../../engine/graphAnalyzer';
import type { GraphEdge, GraphNode } from '../../types';
import { useProjectStore } from '../../stores/useProjectStore';

const DEMO_NODES: GraphNode[] = [
  {
    id: 'd-dns',
    type: 'systemNode',
    position: { x: 75, y: 150 },
    data: {
      label: 'Global DNS & Edge',
      category: 'network',
      health: 'healthy',
      criticality: 'critical',
      description: 'Routes all customer requests and API traffic.',
    },
  },
  {
    id: 'd-gw',
    type: 'systemNode',
    position: { x: 265, y: 150 },
    data: {
      label: 'API Gateway',
      category: 'gateway',
      health: 'healthy',
      criticality: 'critical',
      description: 'Authenticates and dispatches requests to domain services.',
    },
  },
  {
    id: 'd-auth',
    type: 'systemNode',
    position: { x: 465, y: 58 },
    data: {
      label: 'Identity Service',
      category: 'service',
      health: 'healthy',
      criticality: 'critical',
      description: 'Token verification and tenant access checks.',
    },
  },
  {
    id: 'd-checkout',
    type: 'systemNode',
    position: { x: 465, y: 150 },
    data: {
      label: 'Checkout Engine',
      category: 'service',
      health: 'healthy',
      criticality: 'critical',
      description: 'Validates cart state and orchestrates order commits.',
    },
  },
  {
    id: 'd-catalog',
    type: 'systemNode',
    position: { x: 465, y: 242 },
    data: {
      label: 'Inventory Service',
      category: 'service',
      health: 'healthy',
      criticality: 'high',
      description: 'Tracks warehouse availability and stock locks.',
    },
  },
  {
    id: 'd-payments',
    type: 'systemNode',
    position: { x: 685, y: 80 },
    data: {
      label: 'Payment Settlement',
      category: 'external',
      health: 'healthy',
      criticality: 'critical',
      description: 'External card authorization and capture gateway.',
    },
  },
  {
    id: 'd-ledger',
    type: 'systemNode',
    position: { x: 685, y: 175 },
    data: {
      label: 'Orders Ledger DB',
      category: 'database',
      health: 'healthy',
      criticality: 'critical',
      description: 'Transactional PostgreSQL primary cluster.',
    },
  },
  {
    id: 'd-fulfill',
    type: 'systemNode',
    position: { x: 685, y: 262 },
    data: {
      label: 'Fulfillment Dispatch',
      category: 'logistics',
      health: 'healthy',
      criticality: 'medium',
      description: 'Publishes pick-and-pack labels to regional depots.',
    },
  },
];

const DEMO_EDGES: GraphEdge[] = [
  { id: 'de1', source: 'd-dns', target: 'd-gw', label: 'TLS' },
  { id: 'de2', source: 'd-gw', target: 'd-auth', label: 'JWT' },
  { id: 'de3', source: 'd-gw', target: 'd-checkout', label: 'RPC' },
  { id: 'de4', source: 'd-gw', target: 'd-catalog', label: 'REST' },
  { id: 'de5', source: 'd-auth', target: 'd-checkout', label: 'Session' },
  { id: 'de6', source: 'd-checkout', target: 'd-payments', label: 'Charge' },
  { id: 'de7', source: 'd-checkout', target: 'd-ledger', label: 'Commit' },
  { id: 'de8', source: 'd-catalog', target: 'd-ledger', label: 'Lock SKU' },
  { id: 'de9', source: 'd-ledger', target: 'd-fulfill', label: 'Event' },
];

export function InteractiveDemoGraph() {
  const navigate = useNavigate();
  const projects = useProjectStore((s) => s.projects);
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);

  const [selectedId, setSelectedId] = useState<string>('d-gw');
  const [inspectMode, setInspectMode] = useState<'fault' | 'trace'>('fault');

  const impact = useMemo(
    () => getDownstreamImpact(DEMO_NODES, DEMO_EDGES, selectedId),
    [selectedId]
  );

  const selectedNode = DEMO_NODES.find((n) => n.id === selectedId)!;
  const maxDepth = Math.max(0, ...Object.values(impact.depthMap));

  const nodePos = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const n of DEMO_NODES) map.set(n.id, n.position);
    return map;
  }, []);

  const handleOpenTemplate = async () => {
    if (projects.length > 0) {
      navigate(`/app/workspace/${projects[0].id}`);
      return;
    }
    try {
      const created = await createFromTemplate('tpl-ecommerce-infra');
      if (created) {
        navigate(`/app/workspace/${created.id}`);
      } else {
        navigate('/app');
      }
    } catch {
      navigate('/app');
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
      {/* Demo top control strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#1E2433] px-4 py-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-[#94A3B8]">
          <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
            Interactive Dependency Topology
          </span>
          <span aria-hidden="true">·</span>
          <span>Click any component to trace downstream reach</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-0.5">
            <button
              type="button"
              onClick={() => setInspectMode('fault')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                inspectMode === 'fault'
                  ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                  : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              }`}
            >
              Impact Preview
            </button>
            <button
              type="button"
              onClick={() => setInspectMode('trace')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                inspectMode === 'trace'
                  ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                  : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              }`}
            >
              Dependency Path
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSelectedId('d-gw')}
            aria-label="Reset demo selection"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#1E2433] text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* SVG Graph Canvas */}
      <div className="relative bg-slate-50/70 dark:bg-[#0B0D12] px-2 py-4 overflow-x-auto">
        <svg
          viewBox="0 0 820 315"
          className="mx-auto w-full min-w-[640px] max-w-[820px] h-auto select-none"
          role="img"
          aria-label="Interactive dependency graph demonstration"
        >
          <defs>
            <pattern
              id="landing-dot-grid"
              width="20"
              height="20"
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx="1"
                cy="1"
                r="0.85"
                className="fill-slate-300/80 dark:fill-[#1F2738]"
              />
            </pattern>
            <marker
              id="arrow-neutral"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" className="fill-slate-400 dark:fill-[#3B4760]" />
            </marker>
            <marker
              id="arrow-impact"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path
                d="M 0 1 L 10 5 L 0 9 z"
                fill={inspectMode === 'fault' ? '#EF4444' : '#22D3EE'}
              />
            </marker>
          </defs>

          <rect width="820" height="315" fill="url(#landing-dot-grid)" />

          {/* Edges */}
          {DEMO_EDGES.map((edge) => {
            const s = nodePos.get(edge.source)!;
            const t = nodePos.get(edge.target)!;
            const sx = s.x + 74;
            const sy = s.y;
            const tx = t.x - 74;
            const ty = t.y;
            const cx = (sx + tx) / 2;

            const isAffected = impact.affectedEdgeIds.includes(edge.id);
            const activeStroke =
              inspectMode === 'fault' ? '#EF4444' : '#22D3EE';

            return (
              <g key={edge.id}>
                <path
                  d={`M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ty}, ${tx} ${ty}`}
                  fill="none"
                  stroke={isAffected ? activeStroke : undefined}
                  className={
                    isAffected
                      ? 'transition-all duration-200'
                      : 'stroke-slate-300 dark:stroke-[#2A3347] transition-all duration-200'
                  }
                  strokeWidth={isAffected ? 2 : 1.35}
                  strokeDasharray={isAffected ? '5 4' : undefined}
                  markerEnd={isAffected ? 'url(#arrow-impact)' : 'url(#arrow-neutral)'}
                />
              </g>
            );
          })}

          {/* Nodes */}
          {DEMO_NODES.map((node) => {
            const isSelected = node.id === selectedId;
            const isDirect = impact.directIds.includes(node.id);
            const isCascading = impact.cascadingIds.includes(node.id);
            const depth = impact.depthMap[node.id];

            let statusColor = '#10B981';
            let statusLabel = 'Healthy';
            let borderStroke: string | undefined;

            if (isSelected) {
              statusColor = inspectMode === 'fault' ? '#EF4444' : '#6366F1';
              statusLabel = inspectMode === 'fault' ? 'Origin Fault' : 'Selected';
              borderStroke = statusColor;
            } else if (isDirect) {
              statusColor = inspectMode === 'fault' ? '#F59E0B' : '#22D3EE';
              statusLabel = inspectMode === 'fault' ? 'Direct Impact' : 'Hop 1';
              borderStroke = statusColor;
            } else if (isCascading) {
              statusColor = inspectMode === 'fault' ? '#EF4444' : '#6366F1';
              statusLabel = inspectMode === 'fault' ? `Cascade · Hop ${depth}` : `Hop ${depth}`;
              borderStroke = statusColor;
            }

            return (
              <g
                key={node.id}
                transform={`translate(${node.position.x - 74}, ${node.position.y - 27})`}
                onClick={() => setSelectedId(node.id)}
                className="cursor-pointer group"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(node.id);
                  }
                }}
              >
                <rect
                  width="148"
                  height="54"
                  rx="8"
                  stroke={borderStroke}
                  strokeWidth={borderStroke ? 1.6 : 1}
                  className={
                    borderStroke
                      ? 'fill-white dark:fill-[#151A26] transition-colors'
                      : 'fill-white dark:fill-[#131720] stroke-slate-200 dark:stroke-[#252D3F] group-hover:stroke-slate-400 dark:group-hover:stroke-[#3B4760] transition-colors'
                  }
                />
                <circle cx="14" cy="18" r="3.5" fill={statusColor} />
                <text
                  x="24"
                  y="21"
                  fontSize="11"
                  fontWeight="600"
                  className="fill-slate-900 dark:fill-[#F1F5F9]"
                >
                  {node.data.label}
                </text>
                <text
                  x="14"
                  y="39"
                  fontSize="9.5"
                  className="fill-slate-500 dark:fill-[#94A3B8] font-mono"
                >
                  {statusLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Real-time computed traversal telemetry footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div>
            <span className="text-slate-500 dark:text-[#64748B]">Selected</span>
            <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F1F5F9]">
              {selectedNode.data.label}
            </p>
          </div>
          <div className="h-6 w-px bg-slate-200 dark:bg-[#1E2433] hidden sm:block" />
          <div>
            <span className="text-slate-500 dark:text-[#64748B]">Direct Dependents</span>
            <p className="mt-0.5 font-mono tabular-nums font-medium text-amber-600 dark:text-amber-400">
              {impact.directIds.length}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-[#64748B]">Cascading Downstream</span>
            <p className="mt-0.5 font-mono tabular-nums font-medium text-red-600 dark:text-red-400">
              {impact.cascadingIds.length}
            </p>
          </div>
          <div>
            <span className="text-slate-500 dark:text-[#64748B]">Propagation Depth</span>
            <p className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-[#F1F5F9]">
              {maxDepth} {maxDepth === 1 ? 'hop' : 'hops'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenTemplate}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap shrink-0"
        >
          <span>Open full graph in editor</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
