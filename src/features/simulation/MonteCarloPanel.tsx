import { Dices, Loader2, Play, RotateCcw, Server, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  MAX_MONTE_CARLO_ITERATIONS,
  MIN_MONTE_CARLO_ITERATIONS,
  runMonteCarloAsync,
} from '../../engine/monteCarlo';
import { apiRepository } from '../../repositories/apiRepository';
import { useAuthStore } from '../../stores/useAuthStore';
import { useSimulationStore } from '../../stores/useSimulationStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import type {
  MonteCarloResult,
  Project,
  SimulationFailureMode,
} from '../../types';

interface MonteCarloPanelProps {
  project: Project;
  triggerNodeIds: string[];
  failureMode: SimulationFailureMode;
  severity: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
  onReplayWorstCaseSeed: (seed: number) => void;
}

export function MonteCarloPanel({
  project,
  triggerNodeIds,
  failureMode,
  severity,
  includeRecovery,
  redundancyProtection,
  onReplayWorstCaseSeed,
}: MonteCarloPanelProps) {
  const cachedResult = useSimulationStore(
    (s) => s.monteCarloResults[project.id] ?? null
  );
  const saveMonteCarloResult = useSimulationStore((s) => s.saveMonteCarloResult);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const persistenceMode = useAuthStore((s) => s.persistenceMode);
  const authUser = useAuthStore((s) => s.user);
  const canUseServerQueue = persistenceMode === 'api' && Boolean(authUser);

  const [iterations, setIterations] = useState(100);
  const [baseSeed, setBaseSeed] = useState(1001);
  const [executionTarget, setExecutionTarget] = useState<'worker' | 'queue'>('worker');
  const [running, setRunning] = useState(false);
  const [activeJobRunId, setActiveJobRunId] = useState<string | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 100 });
  const [result, setResult] = useState<MonteCarloResult | null>(cachedResult);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!canUseServerQueue && executionTarget === 'queue') {
      setExecutionTarget('worker');
    }
  }, [canUseServerQueue, executionTarget]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  const activeResult = result?.projectId === project.id ? result : cachedResult;

  const handleCancelServerJob = async () => {
    if (!activeJobRunId) return;
    if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    try {
      await apiRepository.cancelSimulationJob(project.id, activeJobRunId);
      pushToast({
        title: 'Background job cancelled',
        description: 'Stopped queued Monte Carlo job on the server.',
        tone: 'warning',
      });
    } catch {
      // Handled gracefully
    } finally {
      setActiveJobRunId(null);
      setRunning(false);
    }
  };

  const handleRun = async () => {
    if (triggerNodeIds.length === 0) {
      pushToast({
        title: 'Select at least one trigger node',
        description: 'Pick starting failure components in the Scenario tab first.',
        tone: 'warning',
      });
      return;
    }

    const safeIterations = Math.max(
      MIN_MONTE_CARLO_ITERATIONS,
      Math.min(MAX_MONTE_CARLO_ITERATIONS, iterations)
    );
    setRunning(true);
    setProgress({ completed: 0, total: safeIterations });

    if (canUseServerQueue && executionTarget === 'queue') {
      try {
        const submission = await apiRepository.submitMonteCarloJob(project.id, {
          projectId: project.id,
          scenarioName: `Monte Carlo (${safeIterations} trials)`,
          triggerNodeIds,
          failureMode,
          severity,
          mode: 'probabilistic',
          seed: baseSeed,
          includeRecovery,
          redundancyProtection,
          iterations: safeIterations,
        });
        setActiveJobRunId(submission.runId);

        const pollJob = async () => {
          try {
            const status = await apiRepository.getSimulationJobStatus(
              project.id,
              submission.runId
            );
            setProgress({
              completed: Math.round((status.progress / 100) * safeIterations),
              total: safeIterations,
            });

            if (status.status === 'COMPLETED') {
              const mc = status.monteCarloJson as MonteCarloResult | undefined;
              if (mc && typeof mc === 'object') {
                setResult(mc);
                saveMonteCarloResult(project.id, mc);
              }
              setActiveJobRunId(null);
              setRunning(false);
              pushToast({
                title: 'Server Monte Carlo job completed',
                description: status.summary || `Completed ${safeIterations} queued trials.`,
                tone: 'success',
              });
              return;
            }

            if (status.status === 'FAILED' || status.status === 'CANCELLED') {
              setActiveJobRunId(null);
              setRunning(false);
              pushToast({
                title:
                  status.status === 'CANCELLED'
                    ? 'Background job cancelled'
                    : 'Background job failed',
                description: status.errorMessage || 'Server job did not complete.',
                tone: 'danger',
              });
              return;
            }

            pollTimerRef.current = window.setTimeout(pollJob, 700);
          } catch (err) {
            setActiveJobRunId(null);
            setRunning(false);
            pushToast({
              title: 'Job status polling interrupted',
              description: err instanceof Error ? err.message : 'Unable to reach API.',
              tone: 'danger',
            });
          }
        };

        pollTimerRef.current = window.setTimeout(pollJob, 500);
      } catch (err) {
        setRunning(false);
        pushToast({
          title: 'Failed to enqueue server job',
          description: err instanceof Error ? err.message : 'Unable to submit BullMQ job.',
          tone: 'danger',
        });
      }
      return;
    }

    try {
      const mc = await runMonteCarloAsync(
        project.nodes,
        project.edges,
        project.id,
        project.name,
        {
          iterations: safeIterations,
          baseSeed,
          triggerNodeIds,
          failureMode,
          severity,
          includeRecovery,
          redundancyProtection,
        },
        (completed, total) => setProgress({ completed, total })
      );
      setResult(mc);
      saveMonteCarloResult(project.id, mc);
      pushToast({
        title: 'Monte Carlo analysis completed',
        description: `Ran ${mc.iterationsCompleted} seeded simulations (avg ${mc.averageAffectedCount} affected).`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Monte Carlo execution error',
        description: err instanceof Error ? err.message : 'Unable to complete run.',
        tone: 'danger',
      });
    } finally {
      setRunning(false);
    }
  };

  const riskColor = (tier?: MonteCarloResult['estimatedRiskTier']) => {
    if (tier === 'Severe' || tier === 'High') return 'text-red-600 dark:text-red-400';
    if (tier === 'Elevated' || tier === 'Moderate') return 'text-amber-600 dark:text-amber-400';
    return 'text-emerald-600 dark:text-emerald-400';
  };

  return (
    <div className="space-y-6">
      {/* Control Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9] flex items-center gap-2">
              <Dices className="h-4 w-4 text-[#6366F1]" />
              <span>Seeded Monte Carlo Cascade Analysis</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Executes repeated seeded probabilistic simulations off the main thread using your graph&apos;s edge propagation probabilities and recovery estimates.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canUseServerQueue && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#242C3D] p-0.5 text-[11px]">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setExecutionTarget('worker')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    executionTarget === 'worker'
                      ? 'bg-[#6366F1] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8]'
                  }`}
                >
                  Local Worker
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setExecutionTarget('queue')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    executionTarget === 'queue'
                      ? 'bg-[#6366F1] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8]'
                  }`}
                >
                  <Server className="h-3 w-3" />
                  <span>Server Queue</span>
                </button>
              </div>
            )}

            {running && activeJobRunId ? (
              <button
                type="button"
                onClick={handleCancelServerJob}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
              >
                <Square className="h-3 w-3" />
                <span>Cancel Job</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={running || triggerNodeIds.length === 0}
                onClick={handleRun}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-45 whitespace-nowrap"
              >
                {running ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>
                  {running
                    ? executionTarget === 'queue'
                      ? 'Queued on Server…'
                      : 'Running Worker…'
                    : 'Run Monte Carlo'}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-[#1E2433] text-xs">
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
              Iterations ({MIN_MONTE_CARLO_ITERATIONS}–{MAX_MONTE_CARLO_ITERATIONS})
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type="range"
                min={MIN_MONTE_CARLO_ITERATIONS}
                max={MAX_MONTE_CARLO_ITERATIONS}
                step={10}
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value))}
                className="flex-1 accent-[#6366F1]"
              />
              <span className="font-mono tabular-nums w-10 text-right text-slate-900 dark:text-[#F1F5F9]">
                {iterations}
              </span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#94A3B8]">
              Base Seed (Reproducible)
            </label>
            <input
              type="number"
              value={baseSeed}
              onChange={(e) => setBaseSeed(Number(e.target.value) || 1)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-[#F1F5F9]"
            />
          </div>

          <div className="flex flex-col justify-end">
            <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
              Bound scenario: <span className="font-medium text-slate-700 dark:text-[#CBD5E1]">{triggerNodeIds.length}</span> trigger{triggerNodeIds.length === 1 ? '' : 's'} ·{' '}
              <span className="font-mono">{failureMode}</span> ·{' '}
              <span className="font-mono">{Math.round(severity * 100)}%</span> severity
            </p>
          </div>
        </div>

        {running && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>
                {executionTarget === 'queue'
                  ? 'Executing background BullMQ job on NestJS worker…'
                  : 'Running probabilistic trials in Web Worker…'}
              </span>
              <span>
                {progress.completed} / {progress.total}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1A202C] overflow-hidden">
              <div
                className="h-full bg-[#6366F1] transition-all duration-150"
                style={{
                  width: `${Math.round((progress.completed / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {activeResult && (
        <>
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-px rounded-xl border border-slate-200 dark:border-[#1E2433] bg-slate-200 dark:bg-[#1E2433] overflow-hidden">
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Affected</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {activeResult.averageAffectedCount}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Median / P95</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {activeResult.medianAffectedCount} / {activeResult.p95AffectedCount}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Worst Observed</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-600 dark:text-red-400">
                {activeResult.worstAffectedCount}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Est. Cost</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                ${activeResult.averageCostUsd.toLocaleString()}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Resilience</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {activeResult.averageResilienceScore}/100
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-4 py-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Estimated Risk</p>
              <p className={`mt-1 text-lg font-semibold ${riskColor(activeResult.estimatedRiskTier)}`}>
                {activeResult.estimatedRiskTier}
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Outcome Distribution */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Outcome Distribution
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Frequency of total affected components across {activeResult.iterationsCompleted} trials.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReplayWorstCaseSeed(activeResult.worstCaseSeed)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] shrink-0"
                  title={`Load seed ${activeResult.worstCaseSeed} into Scenario Playback`}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Replay Worst Seed</span>
                </button>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeResult.outcomeDistribution}
                    margin={{ top: 8, right: 10, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                    <XAxis dataKey="rangeLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#131720',
                        border: '1px solid #2C354A',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                    />
                    <Bar dataKey="runCount" name="Trials" fill="#6366F1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
                Worst-case seed <span className="font-mono">{activeResult.worstCaseSeed}</span> impacted{' '}
                <span className="font-mono">{activeResult.worstAffectedCount}</span> components (${activeResult.worstCaseCostUsd.toLocaleString()} est. cost).
              </p>
            </section>

            {/* Component Failure Frequency */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Component Failure &amp; Impact Frequency (%)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                  Share of Monte Carlo trials in which each component failed or degraded.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeResult.nodeFrequencies.slice(0, 10)}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} unit="%" />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={130}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#131720',
                        border: '1px solid #2C354A',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                    />
                    <Bar dataKey="affectedFrequencyPct" name="Affected %" radius={[0, 4, 4, 0]}>
                      {activeResult.nodeFrequencies.slice(0, 10).map((entry) => (
                        <Cell
                          key={entry.nodeId}
                          fill={
                            entry.failureFrequencyPct >= 70
                              ? '#EF4444'
                              : entry.affectedFrequencyPct >= 40
                              ? '#F59E0B'
                              : '#22D3EE'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
