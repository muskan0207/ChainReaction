import { analyzeProjectGraph } from '../engine/graphAnalyzer';
import { CATEGORY_LABELS } from '../features/workspace/componentCatalog';
import type {
  ComponentHealth,
  CriticalityLevel,
  NodeCategory,
  Project,
  ProjectDomain,
  ProjectGraphMetrics,
} from '../types';
import { DOMAIN_LABELS, normalizeNodeCategory } from '../utils/cn';

export interface PortfolioAnalytics {
  totalProjects: number;
  totalNodes: number;
  totalEdges: number;
  avgNodesPerProject: number;
  avgEdgesPerProject: number;
  avgDegreeAcrossPortfolio: number;
  totalCriticalNodes: number;
  totalIsolatedNodes: number;
  totalCycles: number;
  healthBreakdown: Array<{ health: ComponentHealth; label: string; count: number; color: string }>;
  criticalityBreakdown: Array<{ level: CriticalityLevel; label: string; count: number }>;
  categoryBreakdown: Array<{ category: NodeCategory; label: string; count: number }>;
  domainBreakdown: Array<{ domain: ProjectDomain; label: string; count: number }>;
  projectMetrics: ProjectGraphMetrics[];
  perProjectComparison: Array<{
    name: string;
    fullName: string;
    nodes: number;
    edges: number;
    critical: number;
  }>;
}

export function computePortfolioAnalytics(projects: Project[]): PortfolioAnalytics {
  const projectMetrics = projects.map(analyzeProjectGraph);

  let totalNodes = 0;
  let totalEdges = 0;
  let totalCriticalNodes = 0;
  let totalIsolatedNodes = 0;
  let totalCycles = 0;

  const healthCounts: Record<ComponentHealth, number> = {
    healthy: 0,
    warning: 0,
    failed: 0,
  };

  const criticalityCounts: Record<CriticalityLevel, number> = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };

  const categoryMap = new Map<NodeCategory, number>();
  const domainMap = new Map<ProjectDomain, number>();

  for (const project of projects) {
    domainMap.set(project.domain, (domainMap.get(project.domain) ?? 0) + 1);
    for (const node of project.nodes) {
      if (node.type === 'groupNode' || node.data.isGroup) continue;
      healthCounts[node.data.health] = (healthCounts[node.data.health] ?? 0) + 1;
      criticalityCounts[node.data.criticality] = (criticalityCounts[node.data.criticality] ?? 0) + 1;
      const canonicalCategory = normalizeNodeCategory(node.data.category);
      categoryMap.set(canonicalCategory, (categoryMap.get(canonicalCategory) ?? 0) + 1);
    }
  }

  for (const m of projectMetrics) {
    totalNodes += m.nodeCount;
    totalEdges += m.edgeCount;
    totalCriticalNodes += m.criticalCount;
    totalIsolatedNodes += m.isolatedNodeCount;
    totalCycles += m.cycleCount;
  }

  const totalProjects = projects.length;
  const avgNodesPerProject =
    totalProjects > 0 ? Number((totalNodes / totalProjects).toFixed(1)) : 0;
  const avgEdgesPerProject =
    totalProjects > 0 ? Number((totalEdges / totalProjects).toFixed(1)) : 0;
  const avgDegreeAcrossPortfolio =
    totalNodes > 0 ? Number(((totalEdges * 2) / totalNodes).toFixed(2)) : 0;

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, count]) => ({
      category,
      label: CATEGORY_LABELS[category] ?? category,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const domainBreakdown = Array.from(domainMap.entries())
    .map(([domain, count]) => ({
      domain,
      label: DOMAIN_LABELS[domain] ?? domain,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const perProjectComparison = projectMetrics.map((m) => ({
    name: m.projectName.length > 18 ? `${m.projectName.slice(0, 17)}…` : m.projectName,
    fullName: m.projectName,
    nodes: m.nodeCount,
    edges: m.edgeCount,
    critical: m.criticalCount,
  }));

  return {
    totalProjects,
    totalNodes,
    totalEdges,
    avgNodesPerProject,
    avgEdgesPerProject,
    avgDegreeAcrossPortfolio,
    totalCriticalNodes,
    totalIsolatedNodes,
    totalCycles,
    healthBreakdown: [
      { health: 'healthy', label: 'Healthy', count: healthCounts.healthy, color: '#10B981' },
      { health: 'warning', label: 'Warning', count: healthCounts.warning, color: '#F59E0B' },
      { health: 'failed', label: 'Failed', count: healthCounts.failed, color: '#EF4444' },
    ],
    criticalityBreakdown: [
      { level: 'critical', label: 'Critical', count: criticalityCounts.critical },
      { level: 'high', label: 'High', count: criticalityCounts.high },
      { level: 'medium', label: 'Medium', count: criticalityCounts.medium },
      { level: 'low', label: 'Low', count: criticalityCounts.low },
    ],
    categoryBreakdown,
    domainBreakdown,
    projectMetrics,
    perProjectComparison,
  };
}
