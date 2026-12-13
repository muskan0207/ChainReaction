import { Download, FileSpreadsheet, FileText, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  RESILIENCE_SCORE_SPEC,
  SIMULATION_MODEL_ASSUMPTIONS,
} from '../../engine/simulationEngine';
import {
  downloadSimulationCsv,
  downloadSimulationPdf,
} from '../../services/reportExportService';
import type {
  AiSimulationExplanation,
  Project,
  SimulationResult,
} from '../../types';
import { DOMAIN_LABELS } from '../../utils/cn';

interface SimulationReportPanelProps {
  project: Project;
  result: SimulationResult | null;
  aiExplanation?: AiSimulationExplanation | null;
}

export function SimulationReportPanel({
  project,
  result,
  aiExplanation,
}: SimulationReportPanelProps) {
  const [exportingPdf, setExportingPdf] = useState(false);

  if (!result || !result.metrics) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-10 text-center space-y-2">
        <FileText className="mx-auto h-6 w-6 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
          No simulation executed yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
          Run a simulation in the Scenario &amp; Playback tab to generate a printable report, PDF document, and CSV dataset.
        </p>
      </div>
    );
  }

  const m = result.metrics;
  const timeline = result.timeline ?? [];
  const outcomes = (result.nodeOutcomes ?? []).sort(
    (a, b) => b.estimatedCostUsd - a.estimatedCostUsd
  );

  return (
    <div className="space-y-5">
      {/* Export Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Exportable Simulation Report
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Print-friendly summary, formatted PDF document, and spreadsheet-safe CSV export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0B0D12] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Report</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={async () => {
              setExportingPdf(true);
              try {
                await downloadSimulationPdf(project, result, aiExplanation);
              } finally {
                setExportingPdf(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{exportingPdf ? 'Building PDF…' : 'Export PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadSimulationCsv(project, result)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0B0D12] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Printable Report Surface */}
      <article className="print-report-surface rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 sm:p-8 space-y-8">
        {/* Report Title Block */}
        <header className="border-b border-slate-200 dark:border-[#1E2433] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#4F46E5] dark:text-[#22D3EE]">
              ChainReaction Simulation Report
            </p>
            <h1 className="mt-1 text-xl font-semibold text-slate-900 dark:text-[#F1F5F9]">
              {project.name} — {result.scenarioName ?? 'Cascade Scenario'}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Domain: {DOMAIN_LABELS[project.domain] ?? project.domain}
              {result.projectVersion ? ` · Graph v${result.projectVersion}` : ''} · Executed{' '}
              {new Date(result.executedAt).toLocaleString()} · Mode:{' '}
              {result.config?.mode ?? 'deterministic'} (seed {result.config?.seed ?? 42})
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Heuristic Resilience Score
            </p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
              {m.resilience.score}
              <span className="text-sm font-normal text-slate-400"> / 100</span>
            </p>
          </div>
        </header>

        {/* Executive & Impact Summary */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            1. Simulation Outcomes &amp; Impact Analysis
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-[#CBD5E1]">
            {aiExplanation?.executiveSummary ?? result.summary}
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] p-3.5">
              <p className="text-slate-500">Affected Components</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {m.totalAffectedComponents}/{m.totalComponents} ({m.affectedPercentage}%)
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] p-3.5">
              <p className="text-slate-500">Critical Affected</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">
                {m.criticalComponentsAffected}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] p-3.5">
              <p className="text-slate-500">Est. Recovery Duration</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {m.estimatedRecoveryDurationMinutes} min
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] p-3.5">
              <p className="text-slate-500">Est. Operational Cost</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                ${m.estimatedOperationalCostUsd.toLocaleString()}
              </p>
            </div>
          </div>
        </section>

        {/* Chart: Progression */}
        {timeline.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              2. Failure Progression &amp; Recovery Curve
            </h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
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
        )}

        {/* Per-Component Impact Table */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            3. Component-Level Impact Table
          </h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#1E2433]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] text-[11px] text-slate-500">
                  <th className="px-3.5 py-2 font-medium">Component</th>
                  <th className="px-3 py-2 font-medium">Peak State</th>
                  <th className="px-3 py-2 font-medium">Final State</th>
                  <th className="px-3 py-2 text-right font-medium">Depth</th>
                  <th className="px-3 py-2 text-right font-medium">Downtime</th>
                  <th className="px-3.5 py-2 text-right font-medium">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E2433]">
                {outcomes.map((o) => (
                  <tr key={o.nodeId}>
                    <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-[#F1F5F9]">
                      {o.label}
                      {o.isTrigger ? ' (Origin)' : ''}
                    </td>
                    <td className="px-3 py-2 font-mono uppercase text-[11px] text-slate-600 dark:text-[#CBD5E1]">
                      {o.peakStatus}
                    </td>
                    <td className="px-3 py-2 font-mono uppercase text-[11px] text-slate-500">
                      {o.finalStatus}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#CBD5E1]">
                      {o.maxDepth}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#CBD5E1]">
                      {o.downtimeMinutes}m
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                      ${o.estimatedCostUsd.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recommendations */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            4. Improvement Recommendations &amp; Bottlenecks
          </h2>
          {aiExplanation && aiExplanation.resilienceRecommendations.length > 0 ? (
            <ul className="space-y-2 text-xs text-slate-600 dark:text-[#CBD5E1]">
              {aiExplanation.resilienceRecommendations.map((rec, i) => (
                <li key={i} className="rounded-lg border border-slate-200 dark:border-[#1E2433] p-3">
                  <span className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    [{rec.priority.toUpperCase()}] {rec.title}:{' '}
                  </span>
                  <span>{rec.rationale}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 dark:text-[#CBD5E1]">
              {m.singlePointsOfFailure.slice(0, 4).map((spof) => (
                <li key={spof.nodeId}>
                  <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                    Eliminate single point of failure on {spof.label}:
                  </span>{' '}
                  {spof.reason}
                </li>
              ))}
              {m.bottlenecks.slice(0, 4).map((b) => (
                <li key={b.nodeId}>
                  <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                    Reduce cascade amplification on {b.label}:
                  </span>{' '}
                  {b.reason}
                </li>
              ))}
              {m.singlePointsOfFailure.length === 0 && m.bottlenecks.length === 0 && (
                <li>
                  No single points of failure were detected for this scenario. Consider multi-region or simultaneous failure testing.
                </li>
              )}
            </ul>
          )}
        </section>

        {/* Model Assumptions & Resilience Score Limitations */}
        <section className="border-t border-slate-200 dark:border-[#1E2433] pt-5 space-y-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">
            5. Model Assumptions &amp; Resilience Score Formula
          </h2>
          <p>
            <span className="font-medium text-slate-700 dark:text-[#CBD5E1]">Formula: </span>
            {RESILIENCE_SCORE_SPEC.formula}
          </p>
          <p>
            <span className="font-medium text-slate-700 dark:text-[#CBD5E1]">Limitations: </span>
            {RESILIENCE_SCORE_SPEC.limitations}
          </p>
          <ul className="list-disc pl-4 space-y-1">
            {(result.assumptions ?? SIMULATION_MODEL_ASSUMPTIONS).map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
