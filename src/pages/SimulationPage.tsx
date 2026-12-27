import {
  ArrowRight,
  BookmarkPlus,
  Cpu,
  Dices,
  EyeOff,
  FileText,
  GitCompare,
  Info,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { computeGraphIntelligence } from '../engine/graphIntelligence';
import {
  RESILIENCE_SCORE_SPEC,
  runCascadingSimulation,
  SIMULATION_MODEL_ASSUMPTIONS,
} from '../engine/simulationEngine';
import { AiAssistantPanel } from '../features/ai/AiAssistantPanel';
import { MonteCarloPanel } from '../features/simulation/MonteCarloPanel';
import { SimulationReportPanel } from '../features/simulation/SimulationReportPanel';
import { SimulationTopologyCanvas } from '../features/simulation/SimulationTopologyCanvas';
import { WhatIfComparisonPanel } from '../features/simulation/WhatIfComparisonPanel';
import { useProjectStore } from '../stores/useProjectStore';
import { useSimulationStore } from '../stores/useSimulationStore';
import {
  useWorkspaceStore,
  type SimulationViewMode,
} from '../stores/useWorkspaceStore';
import type {
  AiSimulationExplanation,
  Scenario,
  SimulationConfig,
  SimulationExecutionMode,
  SimulationFailureMode,
  SimulationResult,
} from '../types';
import { cn } from '../utils/cn';

type StudioTab = 'scenario' | 'monte-carlo' | 'what-if' | 'reports';

const FAILURE_MODES: Array<{ value: SimulationFailureMode; label: string }> = [
  { value: 'complete-outage', label: 'Complete Outage (100% Unavailable)' },
  { value: 'degraded-latency', label: 'Degraded Latency (Tail Spike)' },
  { value: 'capacity-drop', label: 'Capacity Drop (Partial Saturation)' },
  { value: 'partition', label: 'Network Partition / Isolation' },
];

const SPEEDS = [0.5, 1, 2, 4];

export function SimulationPage() {
  const projects = useProjectStore((s) => s.projects);
  const createProject = useProjectStore((s) => s.createProject);
  const saveProjectGraph = useProjectStore((s) => s.saveProjectGraph);

  const scenarios = useSimulationStore((s) => s.scenarios);
  const activeRunFromStore = useSimulationStore((s) => s.activeRun);
  const activeRunSource = useSimulationStore((s) => s.activeRunSource);
  const simulationError = useSimulationStore((s) => s.simulationError);
  const clearSimulationErrors = useSimulationStore((s) => s.clearErrors);
  const syncProjectRunsFromApi = useSimulationStore((s) => s.syncProjectRunsFromApi);
  const executeSimulation = useSimulationStore((s) => s.executeSimulation);
  const saveScenario = useSimulationStore((s) => s.saveScenario);
  const deleteScenario = useSimulationStore((s) => s.deleteScenario);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [tab, setTab] = useState<StudioTab>('scenario');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    activeRunFromStore?.projectId ?? projects[0]?.id ?? ''
  );

  const selectedProject = useMemo(() => {
    if (!projects.length) return null;
    return projects.find((p) => p.id === selectedProjectId) ?? projects[0];
  }, [projects, selectedProjectId]);

  const systemNodes = useMemo(
    () =>
      (selectedProject?.nodes ?? []).filter(
        (n) => n.type !== 'groupNode' && !n.data.isGroup
      ),
    [selectedProject]
  );

  const intelligence = useMemo(
    () =>
      selectedProject
        ? computeGraphIntelligence(selectedProject.nodes, selectedProject.edges)
        : null,
    [selectedProject]
  );

  // Scenario configuration state
  const [scenarioName, setScenarioName] = useState('Primary Outage Cascade');
  const [triggerNodeIds, setTriggerNodeIds] = useState<string[]>(() =>
    systemNodes[0] ? [systemNodes[0].id] : []
  );
  const [failureMode, setFailureMode] =
    useState<SimulationFailureMode>('complete-outage');
  const [execMode, setExecMode] =
    useState<SimulationExecutionMode>('deterministic');
  const [seed, setSeed] = useState<number>(42);
  const [severity, setSeverity] = useState<number>(1.0);
  const [includeRecovery, setIncludeRecovery] = useState(true);
  const [redundancyProtection, setRedundancyProtection] = useState(true);

  // Active simulation & playback state
  const [result, setResult] = useState<SimulationResult | null>(() =>
    activeRunFromStore && activeRunFromStore.projectId === selectedProject?.id
      ? activeRunFromStore
      : null
  );
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [viewMode, setViewMode] = useState<SimulationViewMode>('playback');
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // AI drawer state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInitialTab, setAiInitialTab] = useState<'generate' | 'audit' | 'explain'>(
    'explain'
  );
  const [aiExplanation, setAiExplanation] =
    useState<AiSimulationExplanation | null>(null);

  // Sync valid triggers when project changes
  useEffect(() => {
    const valid = new Set(systemNodes.map((n) => n.id));
    setTriggerNodeIds((prev) => {
      const kept = prev.filter((id) => valid.has(id));
      if (kept.length > 0) return kept;
      return systemNodes[0] ? [systemNodes[0].id] : [];
    });
    if (result && result.projectId !== selectedProject?.id) {
      setResult(null);
      setFrameIndex(0);
      setIsPlaying(false);
      setAiExplanation(null);
    }
  }, [selectedProject?.id, systemNodes]);

  // Apply authoritative backend simulation results when signed in to backend mode
  useEffect(() => {
    if (
      activeRunSource === 'server' &&
      activeRunFromStore &&
      selectedProject &&
      activeRunFromStore.projectId === selectedProject.id
    ) {
      setResult(activeRunFromStore);
    }
  }, [activeRunFromStore, activeRunSource, selectedProject?.id]);

  // Refresh historical runs for the selected project when in backend mode
  useEffect(() => {
    if (selectedProject?.id) {
      void syncProjectRunsFromApi(selectedProject.id);
    }
  }, [selectedProject?.id, syncProjectRunsFromApi]);

  // Surface silent backend simulation persistence errors
  useEffect(() => {
    if (!simulationError) return;
    pushToast({
      title: 'Simulation persistence error',
      description: simulationError,
      tone: 'danger',
    });
    clearSimulationErrors();
  }, [simulationError, pushToast, clearSimulationErrors]);

  const currentConfig: SimulationConfig = useMemo(
    () => ({
      projectId: selectedProject?.id ?? '',
      scenarioName: scenarioName.trim() || 'Cascade Scenario',
      triggerNodeIds,
      failureMode,
      severity,
      mode: execMode,
      seed,
      includeRecovery,
      redundancyProtection,
    }),
    [
      execMode,
      failureMode,
      includeRecovery,
      redundancyProtection,
      scenarioName,
      seed,
      selectedProject?.id,
      severity,
      triggerNodeIds,
    ]
  );

  const frames = result?.frames ?? [];
  const events = result?.events ?? [];
  const totalFrames = frames.length;

  const activeFrame = useMemo(() => {
    if (!frames.length) return null;
    if (viewMode === 'before') return frames[0];
    if (viewMode === 'after') return frames[frames.length - 1];
    return frames[Math.min(frameIndex, frames.length - 1)];
  }, [frameIndex, frames, viewMode]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || !frames.length || viewMode !== 'playback') return;
    if (frameIndex >= frames.length - 1) {
      setIsPlaying(false);
      return;
    }
    const intervalMs = Math.max(150, Math.round(760 / speed));
    const timer = window.setTimeout(() => {
      setFrameIndex((i) => Math.min(frames.length - 1, i + 1));
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [frameIndex, frames.length, isPlaying, speed, viewMode]);

  const projectScenarios = useMemo(
    () =>
      selectedProject
        ? scenarios.filter((s) => s.projectId === selectedProject.id)
        : [],
    [scenarios, selectedProject]
  );

  // Compute live comparative metrics across all saved scenarios for this project
  const scenarioComparisons = useMemo(() => {
    if (!selectedProject) return [];
    return projectScenarios.map((sc) => {
      const sim = runCascadingSimulation(
        selectedProject.nodes,
        selectedProject.edges,
        {
          projectId: selectedProject.id,
          scenarioId: sc.id,
          scenarioName: sc.name,
          triggerNodeIds: sc.triggerNodeIds,
          failureMode: sc.failureMode,
          severity: sc.severity,
          mode: sc.mode ?? 'deterministic',
          seed: sc.seed ?? 42,
          includeRecovery: sc.includeRecovery !== false,
          redundancyProtection: sc.redundancyProtection !== false,
        },
        selectedProject.name
      );
      return { scenario: sc, sim };
    });
  }, [projectScenarios, selectedProject]);

  const handleRunSimulation = (overrideConfig?: Partial<SimulationConfig>) => {
    if (!selectedProject) return;
    const cfg: SimulationConfig = { ...currentConfig, ...overrideConfig };
    if (cfg.triggerNodeIds.length === 0) {
      pushToast({
        title: 'Select at least one starting failure node',
        tone: 'warning',
      });
      return;
    }

    const run = executeSimulation(selectedProject, cfg, true);
    setResult(run);
    setAiExplanation(null);
    setViewMode('playback');
    setFrameIndex(0);
    setIsPlaying(true);
    pushToast({
      title: 'Simulation complete',
      description: `${run.metrics?.totalAffectedComponents ?? 0}/${
        run.metrics?.totalComponents ?? 0
      } components affected · Resilience ${run.metrics?.resilience.score ?? 0}/100.`,
      tone: 'success',
    });
  };

  const handleSaveScenario = async () => {
    if (!selectedProject || triggerNodeIds.length === 0) return;
    try {
      const saved = await saveScenario(
        {
          projectId: selectedProject.id,
          name: scenarioName.trim() || 'Untitled Scenario',
          description: `${failureMode.replace('-', ' ')} (${execMode}, seed ${seed}, severity ${Math.round(
            severity * 100
          )}%).`,
          triggerNodeIds,
          failureMode,
          severity,
          mode: execMode,
          seed,
          includeRecovery,
          redundancyProtection,
        },
        selectedProject.name
      );
      pushToast({
        title: 'Scenario saved',
        description: `Saved "${saved.name}" to scenario comparison table.`,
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

  const handleLoadScenario = (sc: Scenario, autoRun = false) => {
    setScenarioName(sc.name);
    setTriggerNodeIds(sc.triggerNodeIds);
    setFailureMode(sc.failureMode);
    setSeverity(sc.severity);
    setExecMode(sc.mode ?? 'deterministic');
    setSeed(sc.seed ?? 42);
    setIncludeRecovery(sc.includeRecovery !== false);
    setRedundancyProtection(sc.redundancyProtection !== false);
    if (autoRun) {
      handleRunSimulation({
        scenarioId: sc.id,
        scenarioName: sc.name,
        triggerNodeIds: sc.triggerNodeIds,
        failureMode: sc.failureMode,
        severity: sc.severity,
        mode: sc.mode ?? 'deterministic',
        seed: sc.seed ?? 42,
        includeRecovery: sc.includeRecovery !== false,
        redundancyProtection: sc.redundancyProtection !== false,
      });
    }
  };

  const toggleTriggerNode = (nodeId: string) => {
    setTriggerNodeIds((prev) =>
      prev.includes(nodeId)
        ? prev.filter((id) => id !== nodeId)
        : [...prev, nodeId]
    );
  };

  if (!selectedProject) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-7">
        <EmptyState
          icon={<Cpu className="h-5 w-5" />}
          title="No projects available to simulate"
          description="Create a dependency topology in the Workspace or instantiate one of the six system templates to run cascading failure simulations."
          action={
            <Link
              to="/app/templates"
              className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6]"
            >
              Browse Templates
            </Link>
          }
        />
      </div>
    );
  }

  const previewStatuses =
    activeFrame?.nodeStatuses ??
    Object.fromEntries(
      systemNodes.map((n) => [
        n.id,
        triggerNodeIds.includes(n.id) ? ('failed' as const) : ('healthy' as const),
      ])
    );

  const currentEvt =
    activeFrame?.eventId ? events.find((e) => e.id === activeFrame.eventId) : null;

  return (
    <div className="mx-auto max-w-7xl px-6 py-7 space-y-6">
      {/* Header */}
      <div className="no-print border-b border-slate-200 dark:border-[#1E2433] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
            Cascade Simulation Studio
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Event-driven failure propagation, seeded Monte Carlo risk analysis, isolated What-If comparison, and exportable reports.
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <select
            value={selectedProject.id}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label="Target project"
            className="min-w-0 max-w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.nodes.filter((n) => n.type !== 'groupNode').length}N · {p.edges.length}E)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setAiInitialTab(result ? 'explain' : 'audit');
              setAiOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-1.5 text-xs font-medium text-[#0891B2] dark:text-[#22D3EE] hover:bg-slate-50 dark:hover:bg-[#1A202C] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Assistant</span>
          </button>

          <Link
            to={`/app/workspace/${selectedProject.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] whitespace-nowrap"
          >
            <span>Open in Workspace</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="no-print flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-1 w-fit">
        {(
          [
            { id: 'scenario', label: 'Scenario & Playback', icon: Cpu },
            { id: 'monte-carlo', label: 'Monte Carlo', icon: Dices },
            { id: 'what-if', label: 'What-If Comparison', icon: GitCompare },
            { id: 'reports', label: 'Reports & Export', icon: FileText },
          ] as Array<{ id: StudioTab; label: string; icon: typeof Cpu }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                tab === item.id
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SCENARIO & VISUAL PLAYBACK */}
      {tab === 'scenario' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Scenario Configuration */}
            <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Scenario Configuration
                </h2>
                <span className="font-mono text-[11px] text-slate-500">
                  A → B (B depends on A)
                </span>
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
                  Scenario Name
                </label>
                <input
                  type="text"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] focus:border-[#6366F1] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="font-medium text-slate-600 dark:text-[#94A3B8]">
                    Starting Failure Nodes ({triggerNodeIds.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setTriggerNodeIds([])}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                </div>
                <div className="mt-1.5 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] p-1.5 space-y-0.5">
                  {systemNodes.length === 0 ? (
                    <p className="p-2 text-[11px] text-slate-500">
                      This project has no components yet.
                    </p>
                  ) : (
                    systemNodes.map((n) => (
                      <label
                        key={n.id}
                        className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#131720] cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={triggerNodeIds.includes(n.id)}
                            onChange={() => toggleTriggerNode(n.id)}
                            className="rounded border-slate-300 text-[#6366F1]"
                          />
                          <span className="truncate text-slate-800 dark:text-[#E2E8F0]">
                            {n.data.label}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          C{n.data.criticalityScore ?? 3}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
                    Failure Condition
                  </label>
                  <select
                    value={failureMode}
                    onChange={(e) =>
                      setFailureMode(e.target.value as SimulationFailureMode)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9]"
                  >
                    {FAILURE_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
                    Execution Mode
                  </label>
                  <select
                    value={execMode}
                    onChange={(e) =>
                      setExecMode(e.target.value as SimulationExecutionMode)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9]"
                  >
                    <option value="deterministic">Deterministic</option>
                    <option value="probabilistic">Seeded Probabilistic</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-slate-600 dark:text-[#94A3B8]">
                      Severity
                    </label>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                      {Math.round(severity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.1}
                    value={severity}
                    onChange={(e) => setSeverity(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#6366F1]"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
                    PRNG Seed
                  </label>
                  <input
                    type="number"
                    value={seed}
                    onChange={(e) => setSeed(Number(e.target.value) || 1)}
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-2.5 py-1 font-mono text-xs text-slate-900 dark:text-[#F1F5F9]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={includeRecovery}
                    onChange={(e) => setIncludeRecovery(e.target.checked)}
                    className="rounded border-slate-300 text-[#6366F1]"
                  />
                  <span>Model MTTR recovery lifecycle (recovering → healthy)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={redundancyProtection}
                    onChange={(e) => setRedundancyProtection(e.target.checked)}
                    className="rounded border-slate-300 text-[#6366F1]"
                  />
                  <span>Enable redundant dependency / alternative path protection</span>
                </label>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-[#1E2433]">
                <button
                  type="button"
                  disabled={triggerNodeIds.length === 0}
                  onClick={() => handleRunSimulation()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Run Cascade Simulation</span>
                </button>
                <button
                  type="button"
                  disabled={triggerNodeIds.length === 0}
                  onClick={handleSaveScenario}
                  title="Save scenario for comparison"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] disabled:opacity-45"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                </button>
              </div>
            </section>

            {/* Right: Visual Playback Viewport & Timeline */}
            <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Visual Propagation Playback
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {result
                      ? result.summary
                      : 'Configure starting failures and run simulation to watch propagation waves step-by-step.'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReducedMotion((v) => !v)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px]',
                      reducedMotion
                        ? 'border-[#6366F1] bg-[#6366F1]/10 text-[#4F46E5] dark:text-[#A5B4FC]'
                        : 'border-slate-200 dark:border-[#242C3D] text-slate-500'
                    )}
                  >
                    <EyeOff className="h-3 w-3" />
                    <span>Reduced Motion</span>
                  </button>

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
                          'px-2 py-1 text-[11px] capitalize disabled:opacity-40',
                          viewMode === m
                            ? 'bg-[#6366F1] text-white'
                            : 'text-slate-600 dark:text-[#94A3B8]'
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <SimulationTopologyCanvas
                nodes={selectedProject.nodes}
                edges={selectedProject.edges}
                nodeStatuses={previewStatuses}
                activeEdgeIds={
                  viewMode === 'playback' ? activeFrame?.activeEdgeIds ?? [] : []
                }
                impactedEdgeIds={
                  viewMode === 'before' ? [] : activeFrame?.impactedEdgeIds ?? []
                }
                triggerNodeIds={triggerNodeIds}
                currentEventNodeId={
                  viewMode === 'playback' ? currentEvt?.nodeId ?? null : null
                }
                reducedMotion={reducedMotion}
                onSelectNode={toggleTriggerNode}
              />

              {/* Transport & Timeline Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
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
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#6366F1] text-white disabled:opacity-35 hover:bg-[#5558E6]"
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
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
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-[#242C3D] text-slate-700 dark:text-[#CBD5E1] disabled:opacity-35 hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>

                  <div className="ml-1 flex items-center rounded-md border border-slate-200 dark:border-[#242C3D] overflow-hidden">
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSpeed(s)}
                        className={cn(
                          'px-2 py-1 font-mono text-[10px]',
                          speed === s
                            ? 'bg-[#6366F1] text-white'
                            : 'text-slate-500 dark:text-[#94A3B8]'
                        )}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-1 min-w-[200px] items-center gap-2.5">
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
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
                    className="flex-1 accent-[#6366F1]"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {result ? `${frameIndex}/${Math.max(0, totalFrames - 1)}` : '—'}
                  </span>
                </div>
              </div>

              {currentEvt && (
                <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] px-3 py-2 text-xs text-slate-700 dark:text-[#CBD5E1]">
                  <span className="font-mono text-[11px] text-[#4F46E5] dark:text-[#22D3EE] mr-2">
                    [+{currentEvt.timeMinutes}m · Step {currentEvt.stepIndex}]
                  </span>
                  <span>{currentEvt.message}</span>
                </div>
              )}
            </section>
          </div>

          {/* Risk & Impact Analysis Strip */}
          {result?.metrics && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-px rounded-xl border border-slate-200 dark:border-[#1E2433] bg-slate-200 dark:bg-[#1E2433] overflow-hidden">
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Affected</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    {result.metrics.totalAffectedComponents}/{result.metrics.totalComponents}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">
                    {result.metrics.affectedPercentage}% blast radius
                  </p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Critical Hit</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {result.metrics.criticalComponentsAffected}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">C4–C5 tier</p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Est. Cost Impact</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    ${result.metrics.estimatedOperationalCostUsd.toLocaleString()}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">Model estimate</p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Recovery Time</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    {result.metrics.estimatedRecoveryDurationMinutes}m
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">MTTR horizon</p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Cascade Depth</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    {result.metrics.failurePropagationDepth}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">Max hops</p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Concentration</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    {result.metrics.dependencyConcentrationIndex}%
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">
                    {result.metrics.singlePointsOfFailure.length} SPOF
                  </p>
                </div>
                <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Resilience</p>
                    <button
                      type="button"
                      onClick={() => setShowFormulaInfo((v) => !v)}
                      title="Inspect resilience formula and assumptions"
                      className="text-slate-400 hover:text-[#6366F1]"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p
                    className={cn(
                      'mt-1 font-mono text-lg font-semibold tabular-nums',
                      result.metrics.resilience.score >= 75
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : result.metrics.resilience.score >= 50
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                    )}
                  >
                    {result.metrics.resilience.score}/100
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">Heuristic index</p>
                </div>
              </div>

              {showFormulaInfo && (
                <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-4 text-xs space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Resilience Score Formula &amp; Engine Assumptions
                  </p>
                  <p className="font-mono text-[11px] text-[#4F46E5] dark:text-[#22D3EE]">
                    {RESILIENCE_SCORE_SPEC.formula}
                  </p>
                  <p className="text-slate-600 dark:text-[#94A3B8]">
                    {RESILIENCE_SCORE_SPEC.limitations}
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {SIMULATION_MODEL_ASSUMPTIONS.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Chronological Event Log & Bottlenecks */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
                  <div className="border-b border-slate-200 dark:border-[#1E2433] px-4 py-3 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      Chronological Event Log ({events.length})
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Click any event to inspect frame
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2433]">
                    {events.map((evt) => (
                      <button
                        key={evt.id}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setViewMode('playback');
                          setFrameIndex(evt.stepIndex);
                        }}
                        className={cn(
                          'flex w-full items-start justify-between gap-3 px-4 py-2 text-left text-xs transition-colors',
                          activeFrame?.eventId === evt.id
                            ? 'bg-[#6366F1]/10 text-slate-900 dark:text-[#F1F5F9]'
                            : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-50 dark:hover:bg-[#171C28]'
                        )}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="font-mono text-[10px] tabular-nums text-slate-400 pt-0.5 w-10 shrink-0">
                            +{evt.timeMinutes}m
                          </span>
                          <span className="leading-snug">{evt.message}</span>
                        </div>
                        <span className="font-mono text-[10px] uppercase text-slate-400 shrink-0">
                          {evt.toStatus}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-4 space-y-3 text-xs">
                  <h3 className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Bottlenecks &amp; Single Points of Failure
                  </h3>
                  {result.metrics.bottlenecks.length === 0 &&
                  result.metrics.singlePointsOfFailure.length === 0 ? (
                    <p className="text-slate-500">
                      No structural bottlenecks or single points of failure triggered.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {result.metrics.bottlenecks.map((b) => (
                        <div
                          key={b.nodeId}
                          className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                              {b.label}
                            </span>
                            <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                              C{b.criticalityScore} · {b.propagationsCaused} cascades
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {b.reason}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* Saved Scenarios Comparison Table */}
          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
            <div className="border-b border-slate-200 dark:border-[#1E2433] px-5 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Saved Scenarios &amp; Side-by-Side Comparison ({scenarioComparisons.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Save multiple failure scenarios for &ldquo;{selectedProject.name}&rdquo; to compare blast radius, recovery duration, cost, and resilience score.
                </p>
              </div>
            </div>

            {scenarioComparisons.length === 0 ? (
              <p className="px-5 py-6 text-center text-xs text-slate-500 dark:text-[#64748B]">
                No saved scenarios yet. Configure a scenario above and click the Save button to compare multiple failure modes side by side.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1E2433] text-[11px] text-slate-500">
                      <th className="px-5 py-2.5 font-medium">Scenario</th>
                      <th className="px-4 py-2.5 font-medium">Mode</th>
                      <th className="px-4 py-2.5 text-right font-medium">Affected</th>
                      <th className="px-4 py-2.5 text-right font-medium">Recovery</th>
                      <th className="px-4 py-2.5 text-right font-medium">Est. Cost</th>
                      <th className="px-4 py-2.5 text-right font-medium">Resilience</th>
                      <th className="px-5 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
                    {scenarioComparisons.map(({ scenario, sim }) => (
                      <tr key={scenario.id} className="hover:bg-slate-50/70 dark:hover:bg-[#171C28]">
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                          {scenario.name}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                          {scenario.failureMode}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                          {sim.metrics?.totalAffectedComponents}/{sim.metrics?.totalComponents} (
                          {sim.metrics?.affectedPercentage}%)
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                          {sim.metrics?.estimatedRecoveryDurationMinutes}m
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                          ${sim.metrics?.estimatedOperationalCostUsd.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          {sim.metrics?.resilience.score}/100
                        </td>
                        <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleLoadScenario(scenario, true)}
                            className="font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline"
                          >
                            Run
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteScenario(scenario.id);
                                pushToast({ title: 'Scenario removed', tone: 'neutral' });
                              } catch (err) {
                                pushToast({
                                  title: 'Unable to delete scenario',
                                  description:
                                    err instanceof Error
                                      ? err.message
                                      : 'Persistence request failed.',
                                  tone: 'danger',
                                });
                              }
                            }}
                            aria-label="Delete scenario"
                            className="inline-flex align-middle text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: MONTE CARLO */}
      {tab === 'monte-carlo' && (
        <MonteCarloPanel
          project={selectedProject}
          triggerNodeIds={triggerNodeIds}
          failureMode={failureMode}
          severity={severity}
          includeRecovery={includeRecovery}
          redundancyProtection={redundancyProtection}
          onReplayWorstCaseSeed={(worstSeed) => {
            setExecMode('probabilistic');
            setSeed(worstSeed);
            setTab('scenario');
            handleRunSimulation({
              mode: 'probabilistic',
              seed: worstSeed,
              scenarioName: `${scenarioName} (Worst Seed ${worstSeed})`,
            });
          }}
        />
      )}

      {/* TAB 3: WHAT-IF COMPARISON */}
      {tab === 'what-if' && (
        <WhatIfComparisonPanel
          project={selectedProject}
          config={currentConfig}
        />
      )}

      {/* TAB 4: REPORTS & EXPORT */}
      {tab === 'reports' && (
        <SimulationReportPanel
          project={selectedProject}
          result={result}
          aiExplanation={aiExplanation}
        />
      )}

      {/* Gemini AI Assistant Drawer */}
      <AiAssistantPanel
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        project={selectedProject}
        intelligence={intelligence}
        simulationResult={result}
        initialTab={aiInitialTab}
        onExplanationReady={(exp) => setAiExplanation(exp)}
        onApproveNewProject={async (name, description, domain, newNodes, newEdges) => {
          try {
            const created = await createProject({ name, description, domain });
            const ok = await saveProjectGraph(created.id, newNodes, newEdges, true);
            if (!ok) {
              pushToast({
                title: 'Project created with save warning',
                description:
                  useProjectStore.getState().saveError ||
                  'Initial graph topology could not be saved.',
                tone: 'danger',
              });
            } else {
              pushToast({
                title: 'AI architecture created',
                description: `Created "${name}" and bound it to Simulation Studio.`,
                tone: 'success',
              });
            }
            setAiOpen(false);
            setSelectedProjectId(created.id);
          } catch (err) {
            pushToast({
              title: 'Unable to create AI project',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
        onApproveMergeGraph={async (addedNodes, addedEdges, summary) => {
          const existingPairs = new Set(
            selectedProject.edges.map((e) => `${e.source}->${e.target}`)
          );
          const dedupedEdges = addedEdges.filter(
            (e) => !existingPairs.has(`${e.source}->${e.target}`)
          );
          const ok = await saveProjectGraph(
            selectedProject.id,
            [...selectedProject.nodes, ...addedNodes],
            [...selectedProject.edges, ...dedupedEdges],
            true
          );
          if (!ok) {
            pushToast({
              title: 'Unable to apply changes',
              description:
                useProjectStore.getState().saveError || 'Failed to save merged graph.',
              tone: 'danger',
            });
            return;
          }
          pushToast({
            title: 'Approved changes applied',
            description: summary,
            tone: 'success',
          });
        }}
        onApproveScenarioProposal={(proposal) => {
          setScenarioName(proposal.name);
          setTriggerNodeIds(proposal.triggerNodeIds);
          setFailureMode(proposal.failureMode);
          setSeverity(proposal.severity);
          setAiOpen(false);
          setTab('scenario');
          handleRunSimulation({
            scenarioName: proposal.name,
            triggerNodeIds: proposal.triggerNodeIds,
            failureMode: proposal.failureMode,
            severity: proposal.severity,
          });
        }}
      />
    </div>
  );
}
