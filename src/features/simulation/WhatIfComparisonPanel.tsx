import {
  Check,
  GitCompare,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { compareWhatIfArchitectures } from '../../engine/simulationEngine';
import { normalizeGraphEdge, normalizeGraphNode } from '../../services/graphValidation';
import { useProjectStore } from '../../stores/useProjectStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import type {
  GraphEdge,
  GraphNode,
  Project,
  SimulationConfig,
} from '../../types';
import { cn } from '../../utils/cn';
import { createId } from '../../utils/id';

interface WhatIfComparisonPanelProps {
  project: Project;
  config: SimulationConfig;
}

export function WhatIfComparisonPanel({
  project,
  config,
}: WhatIfComparisonPanelProps) {
  const saveProjectGraph = useProjectStore((s) => s.saveProjectGraph);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  // Isolated sandbox copy — NEVER modifies original project unless explicitly approved!
  const [sandboxNodes, setSandboxNodes] = useState<GraphNode[]>(() =>
    project.nodes.map((n) => ({ ...n, data: { ...n.data } }))
  );
  const [sandboxEdges, setSandboxEdges] = useState<GraphEdge[]>(() =>
    project.edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined }))
  );
  const [modLog, setModLog] = useState<string[]>([]);

  const [selectedTargetNodeId, setSelectedTargetNodeId] = useState<string>(
    project.nodes.find((n) => n.type !== 'groupNode')?.id ?? ''
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>(
    project.edges[0]?.id ?? ''
  );

  // Reset sandbox cleanly when active project switches
  useEffect(() => {
    setSandboxNodes(project.nodes.map((n) => ({ ...n, data: { ...n.data } })));
    setSandboxEdges(
      project.edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined }))
    );
    setModLog([]);
    setSelectedTargetNodeId(
      project.nodes.find((n) => n.type !== 'groupNode')?.id ?? ''
    );
    setSelectedEdgeId(project.edges[0]?.id ?? '');
  }, [project.id, project.version]);

  const systemSandboxNodes = useMemo(
    () => sandboxNodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup),
    [sandboxNodes]
  );

  const comparison = useMemo(
    () =>
      compareWhatIfArchitectures(
        project.nodes,
        project.edges,
        sandboxNodes,
        sandboxEdges,
        config,
        project.name,
        modLog
      ),
    [config, modLog, project.edges, project.name, project.nodes, sandboxEdges, sandboxNodes]
  );

  const handleAddRedundantPeer = () => {
    const target = systemSandboxNodes.find((n) => n.id === selectedTargetNodeId);
    if (!target) return;

    // Find downstream edges from target to replicate redundancy on its dependents
    const outgoingFromTarget = sandboxEdges.filter((e) => e.source === target.id);
    const replicaId = createId('node');
    const replica = normalizeGraphNode({
      id: replicaId,
      type: 'systemNode',
      position: { x: target.position.x, y: target.position.y + 130 },
      data: {
        ...target.data,
        label: `${target.data.label} (Replica)`,
        health: 'healthy',
        description: `Redundant failover replica for ${target.data.label}.`,
        tags: [...(target.data.tags ?? []), 'failover'],
      },
    });

    const replicaEdges: GraphEdge[] = outgoingFromTarget.map((e) =>
      normalizeGraphEdge({
        id: createId('edge'),
        source: replicaId,
        target: e.target,
        type: 'dependencyEdge',
        label: e.label ? `${e.label} (Failover)` : 'Failover',
        data: {
          dependencyType: e.data?.dependencyType ?? 'sync',
          strength: e.data?.strength ?? 'high',
          strengthScore: e.data?.strengthScore ?? 3,
          propagationProbability: Math.max(
            20,
            Math.round((e.data?.propagationProbability ?? 80) * 0.6)
          ),
          propagationDelayMinutes: e.data?.propagationDelayMinutes ?? 1,
          required: e.data?.required !== false,
          description: `Redundant alternative path alongside ${target.data.label}.`,
        },
      })
    );

    setSandboxNodes((prev) => [...prev, replica]);
    setSandboxEdges((prev) => [...prev, ...replicaEdges]);
    setModLog((prev) => [
      ...prev,
      `Added redundant failover replica for "${target.data.label}" serving ${replicaEdges.length} downstream link(s).`,
    ]);
  };

  const handleHalveMttr = () => {
    const target = systemSandboxNodes.find((n) => n.id === selectedTargetNodeId);
    if (!target) return;
    const oldMttr = target.data.recoveryTimeMinutes ?? 30;
    const nextMttr = Math.max(2, Math.round(oldMttr / 2));
    setSandboxNodes((prev) =>
      prev.map((n) =>
        n.id === target.id
          ? { ...n, data: { ...n.data, recoveryTimeMinutes: nextMttr } }
          : n
      )
    );
    setModLog((prev) => [
      ...prev,
      `Reduced "${target.data.label}" estimated MTTR from ${oldMttr}m to ${nextMttr}m.`,
    ]);
  };

  const handleMakeEdgeOptional = () => {
    const edge = sandboxEdges.find((e) => e.id === selectedEdgeId);
    if (!edge) return;
    const srcLabel =
      sandboxNodes.find((n) => n.id === edge.source)?.data.label ?? edge.source;
    const tgtLabel =
      sandboxNodes.find((n) => n.id === edge.target)?.data.label ?? edge.target;
    setSandboxEdges((prev) =>
      prev.map((e) =>
        e.id === edge.id
          ? {
              ...e,
              data: {
                ...(e.data ?? { dependencyType: 'sync', strength: 'medium' }),
                required: false,
                strengthScore: 2,
                strength: 'medium',
                propagationProbability: Math.min(
                  45,
                  e.data?.propagationProbability ?? 45
                ),
              },
            }
          : e
      )
    );
    setModLog((prev) => [
      ...prev,
      `Converted "${srcLabel} → ${tgtLabel}" to optional/circuit-broken dependency (p ≤ 45%).`,
    ]);
  };

  const handleRemoveEdge = () => {
    const edge = sandboxEdges.find((e) => e.id === selectedEdgeId);
    if (!edge) return;
    const srcLabel =
      sandboxNodes.find((n) => n.id === edge.source)?.data.label ?? edge.source;
    const tgtLabel =
      sandboxNodes.find((n) => n.id === edge.target)?.data.label ?? edge.target;
    setSandboxEdges((prev) => prev.filter((e) => e.id !== edge.id));
    setModLog((prev) => [
      ...prev,
      `Decoupled dependency "${srcLabel} → ${tgtLabel}".`,
    ]);
  };

  const handleResetSandbox = () => {
    setSandboxNodes(project.nodes.map((n) => ({ ...n, data: { ...n.data } })));
    setSandboxEdges(
      project.edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined }))
    );
    setModLog([]);
  };

  const handleApproveAndApply = async () => {
    const ok = await saveProjectGraph(project.id, sandboxNodes, sandboxEdges, true);
    if (!ok) {
      pushToast({
        title: 'Unable to apply What-If changes',
        description:
          useProjectStore.getState().saveError || 'Failed to save proposed architecture.',
        tone: 'danger',
      });
      return;
    }
    setModLog([]);
    pushToast({
      title: 'What-If architecture promoted',
      description: `Applied proposed changes to "${project.name}".`,
      tone: 'success',
    });
  };

  const orig = comparison.originalResult.metrics!;
  const prop = comparison.proposedResult.metrics!;

  const formatDelta = (value: number, goodWhenNegative: boolean, suffix = '') => {
    if (value === 0) return <span className="text-slate-500">No change</span>;
    const isGood = goodWhenNegative ? value < 0 : value > 0;
    const sign = value > 0 ? '+' : '';
    return (
      <span
        className={cn(
          'font-mono tabular-nums font-medium',
          isGood
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-red-600 dark:text-red-400'
        )}
      >
        {sign}
        {value.toLocaleString()}
        {suffix}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9] flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-[#6366F1]" />
              <span>What-If Architectural Sandbox</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Test mitigations on an isolated copy of &ldquo;{project.name}&rdquo; using the exact same scenario &amp; seed. Your saved project is never altered unless you click Approve &amp; Apply.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={modLog.length === 0}
              onClick={handleResetSandbox}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#1A202C]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Sandbox</span>
            </button>
            <button
              type="button"
              disabled={modLog.length === 0}
              onClick={handleApproveAndApply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 hover:bg-[#5558E6]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Approve &amp; Apply to Project</span>
            </button>
          </div>
        </div>

        {/* Sandbox Modification Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-[#1E2433] text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-3.5 space-y-3">
            <p className="font-medium text-slate-800 dark:text-[#E2E8F0]">
              Component Mitigations
            </p>
            <select
              value={selectedTargetNodeId}
              onChange={(e) => setSelectedTargetNodeId(e.target.value)}
              className="w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9]"
            >
              {systemSandboxNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.data.label} (MTTR {n.data.recoveryTimeMinutes ?? 30}m)
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAddRedundantPeer}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:border-[#6366F1]"
              >
                <Plus className="h-3.5 w-3.5 text-[#6366F1]" />
                <span>Add Failover Replica</span>
              </button>
              <button
                type="button"
                onClick={handleHalveMttr}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:border-[#6366F1]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                <span>Halve Recovery Time (MTTR)</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-3.5 space-y-3">
            <p className="font-medium text-slate-800 dark:text-[#E2E8F0]">
              Dependency Mitigations
            </p>
            <select
              value={selectedEdgeId}
              onChange={(e) => setSelectedEdgeId(e.target.value)}
              className="w-full rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9]"
            >
              {sandboxEdges.map((e) => {
                const s =
                  sandboxNodes.find((n) => n.id === e.source)?.data.label ?? e.source;
                const t =
                  sandboxNodes.find((n) => n.id === e.target)?.data.label ?? e.target;
                return (
                  <option key={e.id} value={e.id}>
                    {s} → {t} ({e.data?.required === false ? 'Optional' : 'Required'}, p=
                    {e.data?.propagationProbability ?? 80}%)
                  </option>
                );
              })}
            </select>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!selectedEdgeId}
                onClick={handleMakeEdgeOptional}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:border-[#6366F1] disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span>Add Circuit Breaker (Optional)</span>
              </button>
              <button
                type="button"
                disabled={!selectedEdgeId}
                onClick={handleRemoveEdge}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:border-red-500 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Decouple Link</span>
              </button>
            </div>
          </div>
        </div>

        {modLog.length > 0 && (
          <div className="rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/5 px-3.5 py-2.5 space-y-1 text-xs">
            <p className="font-medium text-slate-900 dark:text-[#F1F5F9]">
              Staged Sandbox Modifications ({modLog.length})
            </p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-[#94A3B8]">
              {modLog.map((entry, idx) => (
                <li key={idx}>{entry}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Side-by-side Delta Comparison Table */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-[#1E2433] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Original vs Proposed Architecture Comparison
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#1E2433] text-[11px] text-slate-500 dark:text-[#64748B]">
                <th className="px-5 py-2.5 font-medium">Metric</th>
                <th className="px-4 py-2.5 text-right font-medium">Original Architecture</th>
                <th className="px-4 py-2.5 text-right font-medium">Proposed Architecture</th>
                <th className="px-5 py-2.5 text-right font-medium">Impact Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                  Affected Components
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {orig.totalAffectedComponents} / {orig.totalComponents} ({orig.affectedPercentage}%)
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {prop.totalAffectedComponents} / {prop.totalComponents} ({prop.affectedPercentage}%)
                </td>
                <td className="px-5 py-3 text-right">
                  {formatDelta(comparison.affectedDelta, true, ' nodes')}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                  Heuristic Resilience Score
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {orig.resilience.score} / 100
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {prop.resilience.score} / 100
                </td>
                <td className="px-5 py-3 text-right">
                  {formatDelta(comparison.resilienceDelta, false, ' pts')}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                  Estimated Recovery Time
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {orig.estimatedRecoveryDurationMinutes} min
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {prop.estimatedRecoveryDurationMinutes} min
                </td>
                <td className="px-5 py-3 text-right">
                  {formatDelta(comparison.recoveryMinutesDelta, true, ' min')}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                  Estimated Operational Impact
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  ${orig.estimatedOperationalCostUsd.toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  ${prop.estimatedOperationalCostUsd.toLocaleString()}
                </td>
                <td className="px-5 py-3 text-right">
                  {formatDelta(comparison.costDeltaUsd, true, ' USD')}
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                  Critical Components Affected
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {orig.criticalComponentsAffected}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                  {prop.criticalComponentsAffected}
                </td>
                <td className="px-5 py-3 text-right">
                  {formatDelta(
                    prop.criticalComponentsAffected - orig.criticalComponentsAffected,
                    true
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
