import {
  ArrowDownRight,
  ArrowUpLeft,
  Copy,
  Edit3,
  FolderPlus,
  Plus,
  Trash2,
  Ungroup,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  findDownstreamDependents,
  findUpstreamDependencies,
} from '../../engine/graphIntelligence';
import type {
  ComponentHealth,
  CriticalityScore,
  DependencyType,
  GraphEdge,
  GraphIntelligenceReport,
  GraphNode,
  NodeCategory,
  Project,
} from '../../types';
import {
  criticalityLevelToScore,
  DEPENDENCY_TYPE_LABELS,
  DOMAIN_LABELS,
  HEALTH_LABELS,
  normalizeNodeCategory,
  scoreToCriticalityLevel,
} from '../../utils/cn';
import { COMPONENT_CATALOG } from './componentCatalog';

interface PropertiesInspectorProps {
  project: Project;
  nodes: GraphNode[];
  edges: GraphEdge[];
  intelligence: GraphIntelligenceReport;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  onUpdateNode: (nodeId: string, patch: Partial<GraphNode['data']>) => void;
  onDuplicateNodes: (nodeIds: string[]) => void;
  onDeleteSelection: () => void;
  onGroupSelected: () => void;
  onUngroupNode: (groupId: string) => void;
  onUpdateEdge: (
    edgeId: string,
    patch: {
      label?: string;
      animated?: boolean;
      dependencyType?: DependencyType;
      strengthScore?: CriticalityScore;
      propagationProbability?: number;
      propagationDelayMinutes?: number;
      required?: boolean;
      description?: string;
    }
  ) => void;
  onDeleteEdge: (edgeId: string) => void;
  onHighlightUpstream: (nodeId: string) => void;
  onHighlightDownstream: (nodeId: string) => void;
  onOpenProjectMetadata: () => void;
}

const SCORES: CriticalityScore[] = [1, 2, 3, 4, 5];

export function PropertiesInspector({
  project,
  nodes,
  edges,
  intelligence,
  selectedNodeIds,
  selectedEdgeIds,
  onUpdateNode,
  onDuplicateNodes,
  onDeleteSelection,
  onGroupSelected,
  onUngroupNode,
  onUpdateEdge,
  onDeleteEdge,
  onHighlightUpstream,
  onHighlightDownstream,
  onOpenProjectMetadata,
}: PropertiesInspectorProps) {
  const [newTag, setNewTag] = useState('');
  const [metaKey, setMetaKey] = useState('');
  const [metaValue, setMetaValue] = useState('');

  const selectedNode = useMemo(() => {
    if (selectedNodeIds.length !== 1) return null;
    return nodes.find((n) => n.id === selectedNodeIds[0]) ?? null;
  }, [nodes, selectedNodeIds]);

  const selectedEdge = useMemo(() => {
    if (selectedNodeIds.length > 0 || selectedEdgeIds.length !== 1) return null;
    return edges.find((e) => e.id === selectedEdgeIds[0]) ?? null;
  }, [edges, selectedNodeIds.length, selectedEdgeIds]);

  const isMultiNodeSelection = selectedNodeIds.length > 1;
  const isGroupSelected = Boolean(
    selectedNode && (selectedNode.type === 'groupNode' || selectedNode.data.isGroup)
  );

  const nodeDiagnostics = useMemo(() => {
    if (!selectedNode || isGroupSelected) return null;
    const deg = intelligence.degrees[selectedNode.id] ?? {
      inDegree: 0,
      outDegree: 0,
      totalDegree: 0,
    };
    const upstream = findUpstreamDependencies(nodes, edges, selectedNode.id);
    const downstream = findDownstreamDependents(nodes, edges, selectedNode.id);
    const isInCycle = intelligence.cyclicNodeIds.includes(selectedNode.id);
    const isSpof = intelligence.singlePointsOfFailure.some(
      (s) => s.nodeId === selectedNode.id
    );
    return {
      ...deg,
      upstreamCount: upstream.allIds.length,
      downstreamCount: downstream.allIds.length,
      isInCycle,
      isSpof,
    };
  }, [selectedNode, isGroupSelected, intelligence, nodes, edges]);

  const groupChildCount = useMemo(() => {
    if (!selectedNode || !isGroupSelected) return 0;
    return nodes.filter((n) => n.parentId === selectedNode.id).length;
  }, [nodes, selectedNode, isGroupSelected]);

  const handleAddTag = () => {
    if (!selectedNode) return;
    const trimmed = newTag.trim();
    if (!trimmed) return;
    const existing = selectedNode.data.tags ?? [];
    if (!existing.includes(trimmed)) {
      onUpdateNode(selectedNode.id, { tags: [...existing, trimmed] });
    }
    setNewTag('');
  };

  const handleRemoveTag = (tag: string) => {
    if (!selectedNode) return;
    const existing = selectedNode.data.tags ?? [];
    onUpdateNode(selectedNode.id, { tags: existing.filter((t) => t !== tag) });
  };

  const handleAddMetadata = () => {
    if (!selectedNode) return;
    const key = metaKey.trim();
    if (!key) return;
    const current = selectedNode.data.customMetadata ?? {};
    onUpdateNode(selectedNode.id, {
      customMetadata: { ...current, [key]: metaValue.trim() },
    });
    setMetaKey('');
    setMetaValue('');
  };

  const handleRemoveMetadata = (key: string) => {
    if (!selectedNode) return;
    const next = { ...(selectedNode.data.customMetadata ?? {}) };
    delete next[key];
    onUpdateNode(selectedNode.id, { customMetadata: next });
  };

  const clampPercent = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.min(100, Math.max(0, n));
  };

  const clampNonNegative = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, n);
  };

  return (
    <aside className="flex h-full w-[312px] max-w-[88vw] shrink-0 flex-col border-l border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118]">
      <div className="border-b border-slate-200 dark:border-[#1E2433] px-4 py-3">
        <h2 className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
          {isMultiNodeSelection
            ? `${selectedNodeIds.length} Components Selected`
            : isGroupSelected
            ? 'Group Properties'
            : selectedNode
            ? 'Component Properties'
            : selectedEdge
            ? 'Dependency Properties'
            : 'Topology Overview'}
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#64748B]">
          {isMultiNodeSelection
            ? 'Apply batch actions to selected nodes'
            : isGroupSelected
            ? 'Manage visual subsystem container'
            : selectedNode
            ? 'Changes sync immediately with undo history'
            : selectedEdge
            ? 'A → B means B depends on A'
            : 'Select a component or dependency edge'}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {isMultiNodeSelection ? (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
              {selectedNodeIds.length} items selected on the canvas. Group them into a resizable subsystem container, duplicate them, or remove them together.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onGroupSelected}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#6366F1] px-3 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Group Selected Nodes</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicateNodes(selectedNodeIds)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Duplicate Selection</span>
              </button>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Selection</span>
              </button>
            </div>
          </div>
        ) : isGroupSelected && selectedNode ? (
          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Group Name
              </label>
              <input
                type="text"
                value={selectedNode.data.label}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, { label: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            <div className="rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] px-3 py-2.5 text-xs flex items-center justify-between">
              <span className="text-slate-600 dark:text-[#94A3B8]">Grouped components</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {groupChildCount}
              </span>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#1E2433]">
              <button
                type="button"
                onClick={() => onUngroupNode(selectedNode.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
              >
                <Ungroup className="h-3.5 w-3.5" />
                <span>Ungroup Components</span>
              </button>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Group</span>
              </button>
            </div>
          </div>
        ) : selectedNode ? (
          <div className="space-y-4">
            {/* Name & ID */}
            <div>
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Name
                </label>
                <span className="font-mono text-[10px] text-slate-400 dark:text-[#64748B]">
                  {selectedNode.id}
                </span>
              </div>
              <input
                type="text"
                value={selectedNode.data.label}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, { label: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              />
              {!selectedNode.data.label.trim() && (
                <p className="mt-1 text-[10px] text-red-500">Component name is recommended.</p>
              )}
            </div>

            {/* Category & Status */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Category
                </label>
                <select
                  value={normalizeNodeCategory(selectedNode.data.category)}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      category: e.target.value as NodeCategory,
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                >
                  {COMPONENT_CATALOG.map((item) => (
                    <option key={item.category} value={item.category}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Status
                </label>
                <select
                  value={selectedNode.data.health}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      health: e.target.value as ComponentHealth,
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                >
                  {(['healthy', 'warning', 'failed'] as ComponentHealth[]).map((h) => (
                    <option key={h} value={h}>
                      {HEALTH_LABELS[h]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Criticality Score 1 to 5 */}
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-600 dark:text-[#94A3B8]">
                  Criticality Score (1–5)
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-[#64748B]">
                  Level{' '}
                  {selectedNode.data.criticalityScore ??
                    criticalityLevelToScore(selectedNode.data.criticality)}
                  /5
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-5 gap-1">
                {SCORES.map((score) => {
                  const currentScore =
                    selectedNode.data.criticalityScore ??
                    criticalityLevelToScore(selectedNode.data.criticality);
                  const active = currentScore === score;
                  return (
                    <button
                      key={score}
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          criticalityScore: score,
                          criticality: scoreToCriticalityLevel(score),
                        })
                      }
                      className={`rounded-md border py-1.5 font-mono text-xs tabular-nums transition-colors ${
                        active
                          ? 'border-[#6366F1] bg-[#6366F1] text-white font-semibold'
                          : 'border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                      }`}
                    >
                      {score}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Operational Parameters */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  className="block text-[10px] font-medium text-slate-600 dark:text-[#94A3B8] truncate"
                  title="Configured Failure Probability (%)"
                >
                  Fail Prob (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={selectedNode.data.failureProbability ?? 2}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      failureProbability: clampPercent(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>

              <div>
                <label
                  className="block text-[10px] font-medium text-slate-600 dark:text-[#94A3B8] truncate"
                  title="Estimated Recovery Time (minutes)"
                >
                  Recovery (m)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5}
                  value={selectedNode.data.recoveryTimeMinutes ?? 30}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      recoveryTimeMinutes: clampNonNegative(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>

              <div>
                <label
                  className="block text-[10px] font-medium text-slate-600 dark:text-[#94A3B8] truncate"
                  title="Estimated Operational Cost ($/hr)"
                >
                  Cost ($/hr)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={selectedNode.data.operationalCostPerHour ?? 150}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      operationalCostPerHour: clampNonNegative(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Description
              </label>
              <textarea
                rows={2}
                value={selectedNode.data.description}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, { description: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none resize-none"
              />
            </div>

            {/* Owner & Region */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Owner
                </label>
                <input
                  type="text"
                  value={selectedNode.data.owner ?? ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, { owner: e.target.value })
                  }
                  placeholder="Team or lead"
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Region
                </label>
                <input
                  type="text"
                  value={selectedNode.data.region ?? ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, { region: e.target.value })
                  }
                  placeholder="us-east-1"
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
            </div>

            {/* Tags */}
            <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Tags
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="Add tag (e.g. pci, tier-0)"
                  className="flex-1 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  aria-label="Add tag"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {(selectedNode.data.tags ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(selectedNode.data.tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2 py-0.5 text-[11px] text-slate-700 dark:text-[#CBD5E1]"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="text-slate-400 hover:text-slate-900 dark:hover:text-[#F1F5F9]"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Custom Metadata Key-Value Pairs */}
            <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Custom Metadata
              </label>
              <div className="mt-1.5 grid grid-cols-12 gap-1.5">
                <input
                  type="text"
                  value={metaKey}
                  onChange={(e) => setMetaKey(e.target.value)}
                  placeholder="Key"
                  className="col-span-5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
                <input
                  type="text"
                  value={metaValue}
                  onChange={(e) => setMetaValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMetadata();
                    }
                  }}
                  placeholder="Value"
                  className="col-span-5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2 py-1 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddMetadata}
                  aria-label="Add metadata entry"
                  className="col-span-2 inline-flex h-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {Object.entries(selectedNode.data.customMetadata ?? {}).length > 0 && (
                <div className="mt-2 space-y-1">
                  {Object.entries(selectedNode.data.customMetadata ?? {}).map(
                    ([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] px-2 py-1 text-[11px]"
                      >
                        <span className="font-mono text-slate-500 dark:text-[#94A3B8] truncate">
                          {k}:{' '}
                          <span className="text-slate-900 dark:text-[#F1F5F9]">{v}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveMetadata(k)}
                          aria-label={`Remove ${k}`}
                          className="text-slate-400 hover:text-red-500 shrink-0"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Graph Intelligence Diagnostics for this node */}
            {nodeDiagnostics && (
              <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
                    Dependency Intelligence
                  </span>
                  {(nodeDiagnostics.isInCycle || nodeDiagnostics.isSpof) && (
                    <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                      {nodeDiagnostics.isInCycle ? 'In Cycle' : 'SPOF Risk'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onHighlightUpstream(selectedNode.id)}
                    className="flex items-center justify-between rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2.5 py-2 hover:border-[#22D3EE] transition-colors text-left"
                    title="Highlight all upstream dependencies this component relies on"
                  >
                    <div>
                      <span className="block text-[10px] text-slate-500 dark:text-[#64748B]">
                        Upstream
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                        {nodeDiagnostics.upstreamCount}
                      </span>
                    </div>
                    <ArrowUpLeft className="h-3.5 w-3.5 text-[#22D3EE]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onHighlightDownstream(selectedNode.id)}
                    className="flex items-center justify-between rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2.5 py-2 hover:border-amber-500 transition-colors text-left"
                    title="Highlight all downstream dependents affected if this component fails"
                  >
                    <div>
                      <span className="block text-[10px] text-slate-500 dark:text-[#64748B]">
                        Downstream
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                        {nodeDiagnostics.downstreamCount}
                      </span>
                    </div>
                    <ArrowDownRight className="h-3.5 w-3.5 text-amber-500" />
                  </button>
                </div>
              </div>
            )}

            {/* Node Actions */}
            <div className="flex items-center gap-2 border-t border-slate-200 dark:border-[#1E2433] pt-3.5">
              <button
                type="button"
                onClick={() => onDuplicateNodes([selectedNode.id])}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        ) : selectedEdge ? (
          <div className="space-y-4">
            {/* Consistent Direction Contract */}
            <div className="rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] p-3 text-xs">
              <p className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                {nodes.find((n) => n.id === selectedEdge.source)?.data.label ??
                  selectedEdge.source}
                {' → '}
                {nodes.find((n) => n.id === selectedEdge.target)?.data.label ??
                  selectedEdge.target}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-[#64748B]">
                Target depends on Source. Failures propagate in arrow direction.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Label
              </label>
              <input
                type="text"
                value={selectedEdge.label ?? ''}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, { label: e.target.value })
                }
                placeholder="e.g. gRPC, SQL Read, Power Feed"
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Dependency Category
              </label>
              <select
                value={selectedEdge.data?.dependencyType ?? 'sync'}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, {
                    dependencyType: e.target.value as DependencyType,
                  })
                }
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
              >
                {(['sync', 'async', 'data', 'physical', 'operational'] as DependencyType[]).map(
                  (t) => (
                    <option key={t} value={t}>
                      {DEPENDENCY_TYPE_LABELS[t]}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* Dependency Strength 1-5 */}
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-600 dark:text-[#94A3B8]">
                  Dependency Strength (1–5)
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-[#64748B]">
                  {selectedEdge.data?.strengthScore ??
                    criticalityLevelToScore(selectedEdge.data?.strength)}
                  /5
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-5 gap-1">
                {SCORES.map((score) => {
                  const current =
                    selectedEdge.data?.strengthScore ??
                    criticalityLevelToScore(selectedEdge.data?.strength);
                  return (
                    <button
                      key={score}
                      type="button"
                      onClick={() =>
                        onUpdateEdge(selectedEdge.id, { strengthScore: score })
                      }
                      className={`rounded-md border py-1.5 font-mono text-xs tabular-nums transition-colors ${
                        current === score
                          ? 'border-[#6366F1] bg-[#6366F1] text-white font-semibold'
                          : 'border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      {score}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Propagation Prob (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={selectedEdge.data?.propagationProbability ?? 85}
                  onChange={(e) =>
                    onUpdateEdge(selectedEdge.id, {
                      propagationProbability: clampPercent(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                  Delay (minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={selectedEdge.data?.propagationDelayMinutes ?? 0}
                  onChange={(e) =>
                    onUpdateEdge(selectedEdge.id, {
                      propagationDelayMinutes: clampNonNegative(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>
            </div>

            {/* Required vs Optional */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-1">
              <button
                type="button"
                onClick={() => onUpdateEdge(selectedEdge.id, { required: true })}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  selectedEdge.data?.required !== false
                    ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                    : 'text-slate-500 dark:text-[#94A3B8]'
                }`}
              >
                Required
              </button>
              <button
                type="button"
                onClick={() => onUpdateEdge(selectedEdge.id, { required: false })}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  selectedEdge.data?.required === false
                    ? 'bg-white dark:bg-[#1A202C] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                    : 'text-slate-500 dark:text-[#94A3B8]'
                }`}
              >
                Optional
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] px-3 py-2 text-xs cursor-pointer">
              <span className="text-slate-700 dark:text-[#CBD5E1]">Animated flow indicator</span>
              <input
                type="checkbox"
                checked={Boolean(selectedEdge.animated)}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, { animated: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#6366F1]"
              />
            </label>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Description
              </label>
              <textarea
                rows={2}
                value={selectedEdge.data?.description ?? ''}
                onChange={(e) =>
                  onUpdateEdge(selectedEdge.id, { description: e.target.value })
                }
                placeholder="Explain failure behavior or SLA expectation across this edge."
                className="mt-1 w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none resize-none"
              />
            </div>

            <div className="border-t border-slate-200 dark:border-[#1E2433] pt-3.5">
              <button
                type="button"
                onClick={() => onDeleteEdge(selectedEdge.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove Dependency</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                    Active Project
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {project.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenProjectMetadata}
                  title="Edit project metadata"
                  aria-label="Edit project metadata"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A202C] dark:hover:text-[#F1F5F9]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                {project.description || 'No description set.'}
              </p>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-[#64748B]">
                {DOMAIN_LABELS[project.domain] ?? project.domain} · v{project.version}
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-[#1E2433] pt-4 space-y-2 text-xs">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
                Graph Intelligence Snapshot
              </p>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Components</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                  {intelligence.nodeCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Dependencies</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                  {intelligence.edgeCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Directed Cycles</span>
                <span
                  className={`font-mono tabular-nums ${
                    intelligence.cyclicNodeIds.length > 0
                      ? 'text-red-500 font-semibold'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {intelligence.cycles.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Single Points of Failure</span>
                <span
                  className={`font-mono tabular-nums ${
                    intelligence.singlePointsOfFailure.length > 0
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-900 dark:text-[#F1F5F9]'
                  }`}
                >
                  {intelligence.singlePointsOfFailure.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Subgraphs</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                  {intelligence.disconnectedSubgraphCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-[#94A3B8]">Topological Order</span>
                <span className="font-mono text-[11px] text-slate-700 dark:text-[#CBD5E1]">
                  {intelligence.topologicalSort.isAcyclic ? 'Valid DAG' : 'Blocked (Cycle)'}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-[#1E2433] pt-4 text-[11px] leading-relaxed text-slate-500 dark:text-[#64748B]">
              Edge rule: <span className="font-mono text-slate-700 dark:text-[#CBD5E1]">A → B</span> means B depends on A, and failures propagate from A to B. Right-click anywhere on the canvas for quick actions.
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
