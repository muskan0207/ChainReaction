import type {
  AiSimulationExplanation,
  Project,
  SimulationResult,
} from '../types';
import { DOMAIN_LABELS } from '../utils/cn';
import {
  RESILIENCE_SCORE_SPEC,
  SIMULATION_MODEL_ASSUMPTIONS,
} from '../engine/simulationEngine';

/**
 * Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) when exporting CSV
 * so downloaded files open safely in Excel/Sheets.
 */
function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSimulationCsv(
  project: Project,
  result: SimulationResult
): string {
  const lines: string[] = [];
  const metrics = result.metrics;

  lines.push(['Section', 'Field', 'Value'].map(escapeCsvCell).join(','));
  lines.push(['Project', 'Name', project.name].map(escapeCsvCell).join(','));
  lines.push(
    ['Project', 'Domain', DOMAIN_LABELS[project.domain] ?? project.domain]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Scenario', 'Name', result.scenarioName ?? result.config?.scenarioName ?? 'Simulation']
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Scenario', 'Failure Mode', result.config?.failureMode ?? 'complete-outage']
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Scenario', 'Execution Mode', result.config?.mode ?? 'deterministic']
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Scenario', 'Seed', result.config?.seed ?? 42].map(escapeCsvCell).join(',')
  );
  lines.push(
    ['Impact', 'Affected Components', metrics?.totalAffectedComponents ?? result.affectedNodeIds.length]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Impact', 'Affected Percentage (%)', metrics?.affectedPercentage ?? 0]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Impact', 'Critical Components Affected', metrics?.criticalComponentsAffected ?? 0]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Impact', 'Estimated Operational Cost (USD)', metrics?.estimatedOperationalCostUsd ?? 0]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Impact', 'Estimated Recovery Duration (min)', metrics?.estimatedRecoveryDurationMinutes ?? 0]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    ['Impact', 'Heuristic Resilience Score (0-100)', metrics?.resilience.score ?? 0]
      .map(escapeCsvCell)
      .join(',')
  );

  lines.push('');
  lines.push(
    [
      'Component',
      'Category',
      'Criticality (1-5)',
      'Trigger',
      'Peak Status',
      'Final Status',
      'First Affected (min)',
      'Recovered (min)',
      'Downtime (min)',
      'Est. Cost (USD)',
      'Cascade Depth',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const outcome of result.nodeOutcomes ?? []) {
    lines.push(
      [
        outcome.label,
        outcome.category,
        outcome.criticalityScore,
        outcome.isTrigger ? 'Yes' : 'No',
        outcome.peakStatus,
        outcome.finalStatus,
        outcome.firstAffectedMinute ?? '',
        outcome.recoveredMinute ?? '',
        outcome.downtimeMinutes,
        outcome.estimatedCostUsd,
        outcome.maxDepth,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push(
    [
      'Step',
      'Time (min)',
      'Event Type',
      'Component',
      'From Status',
      'To Status',
      'Depth',
      'Message',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const evt of result.events ?? []) {
    lines.push(
      [
        evt.stepIndex,
        evt.timeMinutes,
        evt.type,
        evt.nodeLabel,
        evt.fromStatus,
        evt.toStatus,
        evt.depth,
        evt.message,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}

export function downloadSimulationCsv(
  project: Project,
  result: SimulationResult
): void {
  const csv = buildSimulationCsv(project, result);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const slug = `${project.name}-${result.scenarioName ?? 'simulation'}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadSimulationPdf(
  project: Project,
  result: SimulationResult,
  aiSummary?: AiSimulationExplanation | null
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(34);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addBodyLines = (text: string, size = 9.5, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const wrapped = doc.splitTextToSize(text, maxWidth);
    for (const line of wrapped) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 13;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text('ChainReaction — Cascade Simulation Report', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Project: ${project.name} (${DOMAIN_LABELS[project.domain] ?? project.domain})  |  Generated: ${new Date(result.executedAt).toLocaleString()}`,
    margin,
    y
  );
  y += 16;

  // Scenario Configuration
  addSectionTitle('1. Scenario Configuration & Graph Overview');
  const cfg = result.config;
  addBodyLines(
    `Scenario: ${result.scenarioName ?? cfg?.scenarioName ?? 'Simulation'} | Failure Mode: ${
      cfg?.failureMode ?? 'complete-outage'
    } | Execution: ${cfg?.mode ?? 'deterministic'} (seed ${cfg?.seed ?? 42}) | Severity: ${Math.round(
      (cfg?.severity ?? 1) * 100
    )}% | Redundancy Protection: ${cfg?.redundancyProtection !== false ? 'Enabled' : 'Disabled'} | Recovery Modeling: ${
      cfg?.includeRecovery !== false ? 'Enabled' : 'Disabled'
    }`
  );
  addBodyLines(
    `Topology: ${result.metrics?.totalComponents ?? project.nodes.length} components, ${
      project.edges.length
    } directed dependencies (A -> B means B depends on A).`
  );

  // Executive & Impact Metrics
  addSectionTitle('2. Simulation Outcomes & Risk Impact Analysis');
  const m = result.metrics;
  addBodyLines(result.summary);
  if (m) {
    const kpiText = [
      `Total Affected: ${m.totalAffectedComponents}/${m.totalComponents} (${m.affectedPercentage}%)`,
      `Critical Components Affected: ${m.criticalComponentsAffected}`,
      `Peak Failed / Degraded: ${m.peakFailedCount} / ${m.peakDegradedCount}`,
      `Cascade Propagation Depth: ${m.failurePropagationDepth} hops`,
      `Estimated Recovery Duration: ${m.estimatedRecoveryDurationMinutes} min`,
      `Estimated Operational Impact: $${m.estimatedOperationalCostUsd.toLocaleString()} USD`,
      `Dependency Concentration Index: ${m.dependencyConcentrationIndex}/100`,
      `Heuristic Resilience Score: ${m.resilience.score}/100 (Blast ${m.resilience.blastRadiusSubscore}, Critical ${m.resilience.criticalProtectionSubscore}, Recovery ${m.resilience.recoverySubscore}, Structural ${m.resilience.structuralSubscore})`,
    ];
    for (const line of kpiText) {
      addBodyLines(`• ${line}`);
    }
  }

  // Component Outcomes Table
  addSectionTitle('3. Component Impact Breakdown');
  const impacted = (result.nodeOutcomes ?? [])
    .filter((o) => o.peakStatus !== 'healthy' && o.peakStatus !== 'inactive')
    .sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd);

  if (impacted.length === 0) {
    addBodyLines('No components experienced outage or degradation in this scenario.');
  } else {
    for (const item of impacted.slice(0, 22)) {
      addBodyLines(
        `• ${item.label} [C${item.criticalityScore}] — Peak: ${item.peakStatus.toUpperCase()}, Final: ${
          item.finalStatus
        }, Depth: ${item.maxDepth}, Downtime: ${item.downtimeMinutes}m, Est. Cost: $${item.estimatedCostUsd.toLocaleString()}`
      );
    }
  }

  // Improvement Recommendations
  addSectionTitle('4. Bottlenecks & Improvement Recommendations');
  if (aiSummary) {
    addBodyLines(`AI Executive Summary: ${aiSummary.executiveSummary}`);
    for (const rec of aiSummary.resilienceRecommendations.slice(0, 6)) {
      addBodyLines(`• [${rec.priority.toUpperCase()}] ${rec.title}: ${rec.rationale}`);
    }
  } else if (m && (m.singlePointsOfFailure.length > 0 || m.bottlenecks.length > 0)) {
    for (const spof of m.singlePointsOfFailure.slice(0, 5)) {
      addBodyLines(`• Single Point of Failure — ${spof.label}: ${spof.reason}`);
    }
    for (const b of m.bottlenecks.slice(0, 5)) {
      addBodyLines(`• Cascade Bottleneck — ${b.label}: ${b.reason}`);
    }
  } else {
    addBodyLines(
      'No critical structural single points of failure were flagged in this scenario. Consider stress-testing simultaneous multi-node outages.'
    );
  }

  // Model Assumptions & Disclaimers
  addSectionTitle('5. Model Assumptions & Score Limitations');
  addBodyLines(`Resilience Formula: ${RESILIENCE_SCORE_SPEC.formula}`, 8.5, [71, 85, 105]);
  addBodyLines(`Limitations: ${RESILIENCE_SCORE_SPEC.limitations}`, 8.5, [71, 85, 105]);
  for (const assumption of result.assumptions ?? SIMULATION_MODEL_ASSUMPTIONS) {
    addBodyLines(`• ${assumption}`, 8.5, [71, 85, 105]);
  }

  const slug = `${project.name}-${result.scenarioName ?? 'report'}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${slug}.pdf`);
}
