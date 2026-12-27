import { ArrowUpRight, BarChart3, Cpu, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { computePortfolioAnalytics } from '../services/analyticsService';
import { useProjectStore } from '../stores/useProjectStore';
import { useSimulationStore } from '../stores/useSimulationStore';
import { cn, DEPENDENCY_TYPE_LABELS, DOMAIN_LABELS } from '../utils/cn';

type AnalyticsTab = 'simulation' | 'portfolio';

export function AnalyticsPage() {
  const projects = useProjectStore((s) => s.projects);
  const runs = useSimulationStore((s) => s.runs);
  const deleteRun = useSimulationStore((s) => s.deleteRun);

  const [tab, setTab] = useState<AnalyticsTab>(() =>
    runs.length > 0 ? 'simulation' : 'portfolio'
  );
  const [selectedRunId, setSelectedRunId] = useState<string>(runs[0]?.id ?? '');

  const analytics = useMemo(() => computePortfolioAnalytics(projects), [projects]);

  const activeRun = useMemo(() => {
    if (runs.length === 0) return null;
    return runs.find((r) => r.id === selectedRunId) ?? runs[0];
  }, [runs, selectedRunId]);

  const dependencyDistribution = useMemo(() => {
    const counts = new Map<string, { type: string; label: string; required: number; optional: number }>();
    for (const p of projects) {
      for (const e of p.edges) {
        const depType = e.data?.dependencyType ?? 'sync';
        const existing = counts.get(depType) ?? {
          type: depType,
          label: DEPENDENCY_TYPE_LABELS[depType] ?? depType,
          required: 0,
          optional: 0,
        };
        if (e.data?.required === false) existing.optional++;
        else existing.required++;
        counts.set(depType, existing);
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.required + b.optional - (a.required + a.optional)
    );
  }, [projects]);

  const statusDistribution = useMemo(() => {
    if (!activeRun?.nodeOutcomes) return [];
    const counts = { healthy: 0, degraded: 0, failed: 0, recovering: 0, inactive: 0 };
    for (const o of activeRun.nodeOutcomes) {
      counts[o.peakStatus] = (counts[o.peakStatus] ?? 0) + 1;
    }
    return [
      { status: 'Healthy', count: counts.healthy, color: '#10B981' },
      { status: 'Degraded', count: counts.degraded, color: '#F59E0B' },
      { status: 'Failed', count: counts.failed, color: '#EF4444' },
      { status: 'Recovering', count: counts.recovering, color: '#0EA5E9' },
      { status: 'Inactive', count: counts.inactive, color: '#64748B' },
    ];
  }, [activeRun]);

  const recoveryTimelineData = useMemo(() => {
    if (!activeRun?.nodeOutcomes) return [];
    return activeRun.nodeOutcomes
      .filter((o) => o.downtimeMinutes > 0)
      .sort((a, b) => b.downtimeMinutes - a.downtimeMinutes)
      .slice(0, 10)
      .map((o) => ({
        name: o.label.length > 18 ? `${o.label.slice(0, 17)}…` : o.label,
        downtime: o.downtimeMinutes,
        cost: o.estimatedCostUsd,
      }));
  }, [activeRun]);

  const mostCriticalComponents = useMemo(() => {
    if (!activeRun?.nodeOutcomes) return [];
    return [...activeRun.nodeOutcomes]
      .sort(
        (a, b) =>
          b.criticalityScore * 1000 +
          b.estimatedCostUsd -
          (a.criticalityScore * 1000 + a.estimatedCostUsd)
      )
      .slice(0, 8);
  }, [activeRun]);

  // Risk Heatmap cells: Criticality (1-5) x Peak Impact State
  const heatmapGrid = useMemo(() => {
    const outcomes = activeRun?.nodeOutcomes ?? [];
    const tiers = [5, 4, 3, 2, 1];
    const states = ['failed', 'degraded', 'healthy', 'inactive'] as const;
    return tiers.map((tier) => ({
      tier,
      cells: states.map((state) => {
        const items = outcomes.filter(
          (o) => o.criticalityScore === tier && o.peakStatus === state
        );
        return { state, count: items.length, labels: items.map((i) => i.label) };
      }),
    }));
  }, [activeRun]);

  const scenarioComparisonChart = useMemo(() => {
    return runs.slice(0, 8).map((r) => ({
      name:
        (r.scenarioName ?? 'Run').length > 16
          ? `${(r.scenarioName ?? 'Run').slice(0, 15)}…`
          : r.scenarioName ?? 'Run',
      affectedPct: r.metrics?.affectedPercentage ?? 0,
      resilience: r.metrics?.resilience.score ?? 0,
      recovery: r.metrics?.estimatedRecoveryDurationMinutes ?? 0,
    }));
  }, [runs]);

  if (projects.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-7 space-y-6">
        <div className="border-b border-slate-200 dark:border-[#1E2433] pb-6">
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
            Dependency &amp; Simulation Analytics
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Structural and simulation metrics computed strictly from your persisted local project graphs and executed runs.
          </p>
        </div>

        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No project data to analyze"
          description="Analytics strictly reflects your actual saved topologies and simulation runs. Create a project or load a system template to inspect real metrics."
          action={
            <Link
              to="/app/templates"
              className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors"
            >
              Browse System Templates
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-7 space-y-7">
      {/* Header & Tabs */}
      <div className="border-b border-slate-200 dark:border-[#1E2433] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
            Dependency &amp; Simulation Analytics
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            All charts reflect your {analytics.totalProjects} persisted{' '}
            {analytics.totalProjects === 1 ? 'project' : 'projects'} and {runs.length} recorded simulation{' '}
            {runs.length === 1 ? 'run' : 'runs'}.
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('simulation')}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              tab === 'simulation'
                ? 'bg-[#6366F1] text-white'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
            )}
          >
            Simulation Analytics ({runs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('portfolio')}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              tab === 'portfolio'
                ? 'bg-[#6366F1] text-white'
                : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
            )}
          >
            Portfolio Structure
          </button>
        </div>
      </div>

      {/* TAB 1: ADVANCED SIMULATION ANALYTICS */}
      {tab === 'simulation' && (
        <div className="space-y-6">
          {runs.length === 0 || !activeRun ? (
            <EmptyState
              icon={<Cpu className="h-5 w-5" />}
              title="No simulation runs recorded yet"
              description="Run a cascading failure simulation in the Workspace or Simulation Studio to populate failure progression curves, risk heatmaps, recovery timelines, and scenario comparisons."
              action={
                <Link
                  to="/app/simulation"
                  className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6]"
                >
                  Open Simulation Studio
                </Link>
              }
            />
          ) : (
            <>
              {/* Active Run Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] px-5 py-3.5 text-xs">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                  <span className="font-medium text-slate-600 dark:text-[#94A3B8] shrink-0">
                    Inspecting Run:
                  </span>
                  <select
                    value={activeRun.id}
                    onChange={(e) => setSelectedRunId(e.target.value)}
                    aria-label="Select historical simulation run"
                    className="min-w-0 max-w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#0B0D12] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-[#F1F5F9]"
                  >
                    {runs.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.projectName ?? 'Project'}
                        {r.projectVersion ? ` (v${r.projectVersion})` : ''} —{' '}
                        {r.scenarioName ?? 'Simulation'} (
                        {new Date(r.executedAt).toLocaleTimeString()})
                      </option>
                    ))}
                  </select>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {activeRun.projectVersion ? `Graph v${activeRun.projectVersion} · ` : ''}
                  Resilience {activeRun.metrics?.resilience.score ?? 0}/100 · Affected{' '}
                  {activeRun.metrics?.affectedPercentage ?? 0}% · Est. Cost $
                  {(activeRun.metrics?.estimatedOperationalCostUsd ?? 0).toLocaleString()}
                </span>
              </div>

              {/* Row 1: Failure Progression + Component Status Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Failure Progression Over Time
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Component state counts across simulation minutes (failed, degraded, recovering).
                  </p>
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={activeRun.timeline ?? []}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                        <XAxis dataKey="timeMinutes" unit="m" tick={{ fontSize: 11, fill: '#94A3B8' }} />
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
                        <Area type="monotone" dataKey="failedCount" name="Failed" stackId="1" stroke="#EF4444" fill="#EF4444" fillOpacity={0.35} />
                        <Area type="monotone" dataKey="degradedCount" name="Degraded" stackId="1" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.3} />
                        <Area type="monotone" dataKey="recoveringCount" name="Recovering" stackId="1" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.25} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Peak Component Status Distribution
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Worst state reached per component during the selected simulation run.
                  </p>
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={statusDistribution}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <YAxis type="category" dataKey="status" width={74} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#131720',
                            border: '1px solid #2C354A',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#F1F5F9',
                          }}
                        />
                        <Bar dataKey="count" name="Components" radius={[0, 4, 4, 0]}>
                          {statusDistribution.map((entry) => (
                            <Cell key={entry.status} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Row 2: Risk Heatmap + Recovery Timeline */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      Component Risk Heatmap
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                      Criticality tier (C1–C5) cross-tabulated against peak simulation impact.
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="text-[11px] text-slate-500">
                          <th className="py-1.5 text-left font-medium">Criticality</th>
                          <th className="py-1.5 text-center font-medium">Failed</th>
                          <th className="py-1.5 text-center font-medium">Degraded</th>
                          <th className="py-1.5 text-center font-medium">Healthy</th>
                          <th className="py-1.5 text-center font-medium">Inactive</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
                        {heatmapGrid.map((row) => (
                          <tr key={row.tier}>
                            <td className="py-2 font-mono font-medium text-slate-700 dark:text-[#CBD5E1]">
                              Tier C{row.tier}
                            </td>
                            {row.cells.map((cell) => {
                              const tone =
                                cell.count === 0
                                  ? 'bg-slate-50 dark:bg-[#0B0D12] text-slate-400'
                                  : cell.state === 'failed'
                                  ? row.tier >= 4
                                    ? 'bg-red-600/85 text-white'
                                    : 'bg-red-500/35 text-red-900 dark:text-red-200'
                                  : cell.state === 'degraded'
                                  ? 'bg-amber-500/35 text-amber-900 dark:text-amber-200'
                                  : cell.state === 'healthy'
                                  ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-200/70 dark:bg-[#1E2433] text-slate-600 dark:text-slate-300';
                              return (
                                <td key={cell.state} className="p-1">
                                  <div
                                    title={cell.labels.join(', ') || 'None'}
                                    className={cn(
                                      'rounded-md py-2 text-center font-mono font-semibold tabular-nums',
                                      tone
                                    )}
                                  >
                                    {cell.count}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Component Recovery &amp; Downtime Timeline (min)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Estimated outage/degraded duration per impacted component based on configured MTTR.
                  </p>
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={recoveryTimelineData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" horizontal={false} />
                        <XAxis type="number" unit="m" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#131720',
                            border: '1px solid #2C354A',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#F1F5F9',
                          }}
                        />
                        <Bar dataKey="downtime" name="Downtime (min)" fill="#0EA5E9" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Row 3: Scenario Comparison + Dependency Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Scenario Comparison (Affected % vs Resilience Score)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Compares your most recent executed scenarios across projects.
                  </p>
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={scenarioComparisonChart}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#131720',
                            border: '1px solid #2C354A',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#F1F5F9',
                          }}
                        />
                        <Bar dataKey="resilience" name="Resilience Score" fill="#10B981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="affectedPct" name="Affected %" fill="#EF4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Dependency Distribution (Required vs Optional)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Breakdown of all directed dependencies by category across your projects.
                  </p>
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={dependencyDistribution}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                        <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#94A3B8' }} />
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
                        <Bar dataKey="required" name="Required" stackId="a" fill="#6366F1" />
                        <Bar dataKey="optional" name="Optional" stackId="a" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Row 4: Most Critical Components + Historical Runs Table */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
                  <div className="border-b border-slate-200 dark:border-[#1E2433] px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      Most Critical Components
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-[#1E2433] text-xs">
                    {mostCriticalComponents.map((c) => (
                      <div key={c.nodeId} className="flex items-center justify-between px-5 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-[#F1F5F9]">
                            {c.label}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            C{c.criticalityScore} · Peak {c.peakStatus} · {c.downtimeMinutes}m downtime
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1] shrink-0">
                          ${c.estimatedCostUsd.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
                  <div className="border-b border-slate-200 dark:border-[#1E2433] px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      Historical Simulation Results ({runs.length})
                    </h2>
                  </div>
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-[#1E2433] text-[11px] text-slate-500">
                          <th className="px-4 py-2 font-medium">Scenario</th>
                          <th className="px-3 py-2 text-right font-medium">Affected</th>
                          <th className="px-3 py-2 text-right font-medium">Cost</th>
                          <th className="px-3 py-2 text-right font-medium">Resilience</th>
                          <th className="px-4 py-2 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
                        {runs.map((r) => (
                          <tr
                            key={r.id}
                            className={cn(
                              'hover:bg-slate-50/70 dark:hover:bg-[#171C28]',
                              r.id === activeRun.id && 'bg-[#6366F1]/8'
                            )}
                          >
                            <td className="px-4 py-2.5">
                              <button
                                type="button"
                                onClick={() => setSelectedRunId(r.id)}
                                className="text-left font-medium text-slate-900 dark:text-[#F1F5F9] hover:text-[#6366F1]"
                              >
                                {r.scenarioName ?? 'Simulation'}
                              </button>
                              <p className="text-[10px] text-slate-400">
                                {r.projectName}
                                {r.projectVersion ? ` · v${r.projectVersion}` : ''} ·{' '}
                                {new Date(r.executedAt).toLocaleString()}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                              {r.metrics?.affectedPercentage ?? 0}%
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                              ${(r.metrics?.estimatedOperationalCostUsd ?? 0).toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F1F5F9]">
                              {r.metrics?.resilience.score ?? 0}/100
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => deleteRun(r.id)}
                                aria-label="Delete simulation run"
                                className="text-slate-400 hover:text-red-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: PORTFOLIO STRUCTURAL ANALYTICS (Preserved Phase 1/2) */}
      {tab === 'portfolio' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-px rounded-xl border border-slate-200 dark:border-[#1E2433] bg-slate-200 dark:bg-[#1E2433] overflow-hidden">
            <div className="bg-white dark:bg-[#131720] px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Total Components</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {analytics.totalNodes}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Total Dependencies</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {analytics.totalEdges}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Avg Node Degree</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {analytics.avgDegreeAcrossPortfolio}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Isolated Nodes</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {analytics.totalIsolatedNodes}
              </p>
            </div>
            <div className="bg-white dark:bg-[#131720] px-5 py-4">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Detected Cycles</p>
              <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {analytics.totalCycles}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Components &amp; Dependencies by Project
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                  Actual node and directed edge counts across saved workspaces.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.perProjectComparison}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148, 163, 184, 0.16)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                      contentStyle={{
                        backgroundColor: '#131720',
                        border: '1px solid #2C354A',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                    />
                    <Bar dataKey="nodes" name="Components" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="edges" name="Dependencies" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Component Health Distribution
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                  Aggregated baseline health states assigned across all graph nodes.
                </p>

                <div className="mt-4 h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.healthBreakdown}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148, 163, 184, 0.14)"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#94A3B8' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={64}
                        tick={{ fontSize: 11, fill: '#94A3B8' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                        contentStyle={{
                          backgroundColor: '#131720',
                          border: '1px solid #2C354A',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#F1F5F9',
                        }}
                      />
                      <Bar dataKey="count" name="Nodes" radius={[0, 4, 4, 0]}>
                        {analytics.healthBreakdown.map((entry) => (
                          <Cell key={entry.health} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1E2433] grid grid-cols-4 gap-2 text-center">
                {analytics.criticalityBreakdown.map((item) => (
                  <div key={item.level}>
                    <p className="text-[11px] text-slate-500 dark:text-[#64748B]">{item.label}</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                      {item.count}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Component Categories Across Portfolio
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {analytics.categoryBreakdown.map((item) => {
                const pct =
                  analytics.totalNodes > 0
                    ? Math.round((item.count / analytics.totalNodes) * 100)
                    : 0;
                return (
                  <div key={item.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-[#CBD5E1] truncate">
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-[#94A3B8]">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1A202C] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#6366F1]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
            <div className="border-b border-slate-200 dark:border-[#1E2433] px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Per-Project Structural Dependency Audit
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#1E2433] text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
                    <th className="px-5 py-2.5">Project</th>
                    <th className="px-4 py-2.5">Domain</th>
                    <th className="px-4 py-2.5 text-right">Nodes</th>
                    <th className="px-4 py-2.5 text-right">Edges</th>
                    <th className="px-4 py-2.5 text-right">Avg Degree</th>
                    <th className="px-4 py-2.5 text-right">Max Fan-In</th>
                    <th className="px-4 py-2.5 text-right">Cycles</th>
                    <th className="px-4 py-2.5">Primary Hub</th>
                    <th className="px-5 py-2.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433] text-xs">
                  {analytics.projectMetrics.map((m) => (
                    <tr
                      key={m.projectId}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#171C28] transition-colors"
                    >
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                        {m.projectName}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                        {DOMAIN_LABELS[m.domain] ?? m.domain}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {m.nodeCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {m.edgeCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {m.avgDegree}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {m.maxFanIn}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {m.cycleCount}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-[#CBD5E1] max-w-[180px] truncate">
                        {m.topDependencyNodeLabel ?? '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link
                          to={`/app/workspace/${m.projectId}`}
                          className="inline-flex items-center gap-1 font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
