import {
  ArrowUpRight,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  useSimulationStore,
} from '../../stores/useSimulationStore';
import {
  useWorkspaceStore,
  type SimulationViewMode,
} from '../../stores/useWorkspaceStore';
import type {
  GraphEdge,
  GraphNode,
  Project,
  SimulationExecutionMode,
  SimulationFailureMode,
  SimulationResult,
} from '../../types';
import { cn } from '../../utils/cn';

interface WorkspaceSimulationDockProps {
  project: Project;
  nodes: GraphNode[];
  edges: GraphEdge[];
  onClose: () => void;
  onFocusNode: (nodeId: string) => void;
}

const FAILURE_MODES: Array<{ value: SimulationFailureMode; label: string }> = [
  { value: 'complete-outage', label: 'Complete Outage' },
  { value: 'degraded-latency', label: 'Degraded Latency' },
  { value: 'capacity-drop', label: 'Capacity Drop' },
  { value: 'partition', label: 'Network Partition' },
];

const SPEEDS = [0.5, 1, 2, 4];

export function WorkspaceSimulationDock({
  project,
  nodes,
  edges,
  onClose,
  onFocusNode,
}: WorkspaceSimulationDockProps) {
  const systemNodes = useMemo(
    () => nodes.filter((n) => n.type !== 'groupNode' && !n.data.isGroup),
    [nodes]
  );

  const executeSimulation = useSimulationStore((s) => s.executeSimulation);
  const saveScenario = useSimulationStore((s) => s.saveScenario);
  const setSimulationOverlay = useWorkspaceStore((s) => s.setSimulationOverlay);
  const resetSimulationOverlay = useWorkspaceStore((s) => s.resetSimulationOverlay);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [triggerIds, setTriggerIds] = useState<string[]>(() =>
    systemNodes[0] ? [systemNodes[0].id] : []
  );
  const [failureMode, setFailureMode] =
    useState<SimulationFailureMode>('complete-outage');
  const [execMode, setExecMode] =
    useState<SimulationExecutionMode>('deterministic');
  const [seed, setSeed] = useState<number>(42);
  const [severity, setSeverity] = useState<number>(1);
  const [includeRecovery, setIncludeRecovery] = useState(true);
  const [redundancyProtection, setRedundancyProtection] = useState(true);

  const [result, setResult] = useState<SimulationResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [viewMode, setViewMode] = useState<SimulationViewMode>('playback');
  const [showLog, setShowLog] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Keep triggerIds valid if project switches or nodes are deleted
  useEffect(() => {
    const validIds = new Set(systemNodes.map((n) => n.id));
    setTriggerIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return systemNodes[0] ? [systemNodes[0].id] : [];
    });
  }, [systemNodes]);

  // Clean up canvas overlay on unmount
  useEffect(() => {
    return () => {
      resetSimulationOverlay();
    };
  }, [resetSimulationOverlay]);

  const frames = result?.frames ?? [];
  const events = result?.events ?? [];
  const totalFrames = frames.length;

  const activeFrame = useMemo(() => {
    if (!frames.length) return null;
    if (viewMode === 'before') return frames[0];
    if (viewMode === 'after') return frames[frames.length - 1];
    return frames[Math.min(frameIndex, frames.length - 1)];
  }, [frameIndex, frames, viewMode]);

  // Sync overlay into React Flow canvas
  useEffect(() => {
    if (!result || !activeFrame) {
      setSimulationOverlay({
        active: true,
        viewMode,
        nodeStatuses: Object.fromEntries(
          systemNodes.map((n) => [
            n.id,
            triggerIds.includes(n.id) ? 'failed' : 'healthy',
          ])
        ),
        activeEdgeIds: [],
        impactedEdgeIds: [],
        currentEventNodeId: triggerIds[0] ?? null,
        triggerNodeIds: triggerIds,
        reducedMotion,
      });
      return;
    }

    const currentEvt =
      activeFrame.eventId
        ? events.find((e) => e.id === activeFrame.eventId)
        : null;

    setSimulationOverlay({
      active: true,
      viewMode,
      nodeStatuses: activeFrame.nodeStatuses,
      activeEdgeIds: viewMode === 'playback' ? activeFrame.activeEdgeIds : [],
      impactedEdgeIds: viewMode === 'before' ? [] : activeFrame.impactedEdgeIds,
      currentEventNodeId:
        viewMode === 'playback' ? currentEvt?.nodeId ?? null : null,
      triggerNodeIds: triggerIds,
      reducedMotion,
    });
  }, [
    activeFrame,
    events,
    reducedMotion,
    result,
    setSimulationOverlay,
    systemNodes,
    triggerIds,
    viewMode,
  ]);

  // Playback timer loop
  useEffect(() => {
    if (!isPlaying || !frames.length || viewMode !== 'playback') return;
    if (frameIndex >= frames.length - 1) {
      setIsPlaying(false);
      return;
    }
    const intervalMs = Math.max(160, Math.round(780 / speed));
    const timer = window.setTimeout(() => {
      setFrameIndex((idx) => Math.min(frames.length - 1, idx + 1));
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [frameIndex, frames.length, isPlaying, speed, viewMode]);

  const handleRun = () => {
    if (triggerIds.length === 0) {
      pushToast({
        title: 'Select a starting failure component',
        description: 'Pick at least one component to inject a failure.',
        tone: 'warning',
      });
      return;
    }
    const liveProject: Project = { ...project, nodes, edges };
    const triggerNames = triggerIds
      .map((id) => systemNodes.find((n) => n.id === id)?.data.label ?? id)
      .slice(0, 2)
      .join(' + ');

    const run = executeSimulation(
      liveProject,
      {
        projectId: project.id,
        scenarioName: `${triggerNames} (${failureMode.replace('-', ' ')})`,
        triggerNodeIds: triggerIds,
        failureMode,
        severity,
        mode: execMode,
        seed,
        includeRecovery,
        redundancyProtection,
      },
      true
    );
    setResult(run);
    setViewMode('playback');
    setFrameIndex(0);
    setIsPlaying(true);
  };

  const handleSaveScenario = async () => {
    if (triggerIds.length === 0) return;
    const triggerNames = triggerIds
      .map((id) => systemNodes.find((n) => n.id === id)?.data.label ?? id)
      .slice(0, 2)
      .join(' + ');
    try {
      const saved = await saveScenario(
        {
          projectId: project.id,
          name: `${triggerNames} — ${failureMode.replace('-', ' ')}`,
          description: `Workspace scenario (${execMode}, seed ${seed}, severity ${Math.round(
            severity * 100
          )}%).`,
          triggerNodeIds: triggerIds,
          failureMode,
          severity,
          mode: execMode,
          seed,
          includeRecovery,
          redundancyProtection,
        },
        project.name
      );
      pushToast({
        title: 'Scenario saved',
        description: `Saved "${saved.name}" for comparison and reporting.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to save scenario',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const toggleTrigger = (id: string) => {
    setTriggerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const currentEvent =
    activeFrame?.eventId ? events.find((e) => e.id === activeFrame.eventId) : null;

  return (
    <div className="shrink-0 border-t border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0E1118] text-xs z-20">
      {/* Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-[#1E2433]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-[#F1F5F9]">
            <Zap className="h-3.5 w-3.5 text-[#6366F1]" />
            <span>Live Simulation</span>
          </span>

          {/* Trigger multi-selector dropdown via details */}
          <details className="relative">
            <summary className="list-none cursor-pointer rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-[#CBD5E1] hover:border-[#6366F1]">
              Triggers: <span className="font-mono tabular-nums">{triggerIds.length}</span>
            </summary>
            <div className="absolute bottom-9 left-0 z-40 w-64 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-2 shadow-xl space-y-1">
              <p className="text-[10px] font-medium text-slate-500 dark:text-[#64748B] px-1 pb-1">
                Select one or more starting failure nodes
              </p>
              {systemNodes.map((n) => (
                <label
                  key={n.id}
                  className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-[#1A202C] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={triggerIds.includes(n.id)}
                    onChange={() => toggleTrigger(n.id)}
                    className="rounded border-slate-300 text-[#6366F1] focus:ring-[#6366F1]"
                  />
                  <span className="truncate text-slate-800 dark:text-[#E2E8F0]">
                    {n.data.label}
                  </span>
                </label>
              ))}
            </div>
          </details>

          <select
            value={failureMode}
            onChange={(e) => setFailureMode(e.target.value as SimulationFailureMode)}
            aria-label="Failure mode"
            className="rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2 py-1 text-[11px] text-slate-700 dark:text-[#CBD5E1] focus:border-[#6366F1] focus:outline-none"
          >
            {FAILURE_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={execMode}
            onChange={(e) => setExecMode(e.target.value as SimulationExecutionMode)}
            aria-label="Execution mode"
            className="rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2 py-1 text-[11px] text-slate-700 dark:text-[#CBD5E1] focus:border-[#6366F1] focus:outline-none"
          >
            <option value="deterministic">Deterministic</option>
            <option value="probabilistic">Seeded Probabilistic</option>
          </select>

          {execMode === 'probabilistic' && (
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
              <span>Seed</span>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 1)}
                className="w-14 rounded-md border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-1.5 py-0.5 font-mono text-[11px] text-slate-900 dark:text-[#F1F5F9]"
              />
            </label>
          )}

          <label className="hidden xl:inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <span>Sev</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.1}
              value={severity}
              onChange={(e) => setSeverity(Number(e.target.value))}
              className="w-14 accent-[#6366F1]"
            />
            <span className="font-mono tabular-nums w-7">
              {Math.round(severity * 100)}%
            </span>
          </label>

          <label className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={includeRecovery}
              onChange={(e) => setIncludeRecovery(e.target.checked)}
              className="rounded border-slate-300 text-[#6366F1]"
            />
            <span>Recovery</span>
          </label>

          <label className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={redundancyProtection}
              onChange={(e) => setRedundancyProtection(e.target.checked)}
              className="rounded border-slate-300 text-[#6366F1]"
            />
            <span>Redundancy</span>
          </label>

          <button
            type="button"
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#6366F1] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#5558E6] transition-colors"
          >
            <Play className="h-3 w-3" />
            <span>Run</span>
          </button>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setReducedMotion((v) => !v)}
            title="Toggle reduced motion for simulation playback"
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors',
              reducedMotion
                ? 'border-[#6366F1] bg-[#6366F1]/12 text-[#4F46E5] dark:text-[#A5B4FC]'
                : 'border-slate-200 dark:border-[#242C3D] text-slate-500 dark:text-[#94A3B8]'
            )}
          >
            <EyeOff className="h-3 w-3" />
            <span className="hidden sm:inline">Reduced Motion</span>
          </button>

          <button
            type="button"
            onClick={handleSaveScenario}
            title="Save current configuration as a reusable scenario"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-1 text-[11px] text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
          >
            <BookmarkPlus className="h-3 w-3" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <Link
            to="/app/simulation"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-1 text-[11px] font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
          >
            <span>Studio</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit simulation mode"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Playback Timeline & Counters */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
        {/* Transport buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!result || frameIndex <= 0}
            onClick={() => {
              setIsPlaying(false);
              setViewMode('playback');
              setFrameIndex((i) => Math.max(0, i - 1));
            }}
            aria-label="Step backward"
            title="Step backward"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!result}
            onClick={() => {
              if (!result) return;
              setViewMode('playback');
              if (frameIndex >= totalFrames - 1) setFrameIndex(0);
              setIsPlaying((p) => !p);
            }}
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
            title={isPlaying ? 'Pause' : 'Play / Resume'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#6366F1] text-white disabled:opacity-35 hover:bg-[#5558E6]"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            disabled={!result || frameIndex >= totalFrames - 1}
            onClick={() => {
              setIsPlaying(false);
              setViewMode('playback');
              setFrameIndex((i) => Math.min(totalFrames - 1, i + 1));
            }}
            aria-label="Step forward"
            title="Step forward"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!result}
            onClick={() => {
              setIsPlaying(false);
              setViewMode('playback');
              setFrameIndex(0);
            }}
            aria-label="Reset playback"
            title="Reset to t=0"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {/* Speed selector */}
          <div className="ml-1 flex items-center rounded-md border border-slate-200 dark:border-[#242C3D] overflow-hidden">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={cn(
                  'px-1.5 py-1 font-mono text-[10px] transition-colors',
                  speed === s
                    ? 'bg-[#6366F1] text-white'
                    : 'text-slate-500 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#1A202C]'
                )}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {/* Scrubber */}
        <div className="flex flex-1 min-w-[200px] items-center gap-2.5">
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
            t={activeFrame?.timeMinutes ?? 0}m
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalFrames - 1)}
            value={
              viewMode === 'before'
                ? 0
                : viewMode === 'after'
                ? Math.max(0, totalFrames - 1)
                : frameIndex
            }
            disabled={!result}
            onChange={(e) => {
              setIsPlaying(false);
              setViewMode('playback');
              setFrameIndex(Number(e.target.value));
            }}
            aria-label="Simulation timeline scrubber"
            className="flex-1 accent-[#6366F1]"
          />
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
            {result ? `${frameIndex}/${Math.max(0, totalFrames - 1)}` : 'Ready'}
          </span>
        </div>

        {/* Before / Playback / After Toggle */}
        <div className="flex items-center rounded-md border border-slate-200 dark:border-[#242C3D] overflow-hidden">
          {(['before', 'playback', 'after'] as SimulationViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              disabled={!result}
              onClick={() => {
                setIsPlaying(false);
                setViewMode(m);
              }}
              className={cn(
                'px-2 py-1 text-[11px] capitalize transition-colors disabled:opacity-40',
                viewMode === m
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#1A202C]'
              )}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Live Status Legend & Counts */}
        <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400" title="Healthy">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {activeFrame?.healthyCount ?? systemNodes.length}
          </span>
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400" title="Degraded">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            {activeFrame?.degradedCount ?? 0}
          </span>
          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400" title="Failed">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            {activeFrame?.failedCount ?? 0}
          </span>
          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400" title="Recovering">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
            {activeFrame?.recoveringCount ?? 0}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400" title="Inactive / Isolated">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
            {activeFrame?.inactiveCount ?? 0}
          </span>

          {result?.metrics && (
            <span className="border-l border-slate-200 dark:border-[#242C3D] pl-2.5 text-slate-700 dark:text-[#CBD5E1]">
              Resilience {result.metrics.resilience.score}/100
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-0.5 text-[11px] font-sans text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
          >
            <span>Events ({events.length})</span>
            {showLog ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronUp className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>

      {/* Active Event Caption */}
      {currentEvent && (
        <div className="px-3 pb-2 text-[11px] text-slate-600 dark:text-[#94A3B8] truncate">
          <span className="font-mono text-slate-400 dark:text-[#64748B] mr-2">
            [t={currentEvent.timeMinutes}m · step {currentEvent.stepIndex}]
          </span>
          <span>{currentEvent.message}</span>
        </div>
      )}

      {/* Expandable Chronological Event Log */}
      {showLog && (
        <div className="max-h-44 overflow-y-auto border-t border-slate-200 dark:border-[#1E2433] bg-slate-50/70 dark:bg-[#0B0D12] divide-y divide-slate-100 dark:divide-[#1E2433]">
          {events.length === 0 ? (
            <p className="px-3 py-4 text-center text-[11px] text-slate-500 dark:text-[#64748B]">
              Run a simulation to inspect chronological failure and recovery events.
            </p>
          ) : (
            events.map((evt) => {
              const isSelected = activeFrame?.eventId === evt.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setViewMode('playback');
                    setFrameIndex(evt.stepIndex);
                    onFocusNode(evt.nodeId);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[11px] transition-colors',
                    isSelected
                      ? 'bg-[#6366F1]/12 text-slate-900 dark:text-[#F1F5F9]'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#131720]'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0 w-10">
                      +{evt.timeMinutes}m
                    </span>
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full shrink-0',
                        evt.toStatus === 'failed'
                          ? 'bg-red-500'
                          : evt.toStatus === 'degraded'
                          ? 'bg-amber-500'
                          : evt.toStatus === 'recovering'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                      )}
                    />
                    <span className="truncate">{evt.message}</span>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-slate-400 shrink-0">
                    {evt.toStatus}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
