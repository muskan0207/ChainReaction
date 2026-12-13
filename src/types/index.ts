export type ProjectDomain =
  | 'software'
  | 'operations'
  | 'supply-chain'
  | 'infrastructure'
  | 'healthcare'
  | 'education'
  | 'cloud';

/**
 * Phase 2 primary custom node categories (13 distinct types)
 * plus Phase 1 legacy aliases preserved for seamless localStorage migration.
 */
export type NodeCategory =
  | 'api-service'
  | 'database'
  | 'server'
  | 'auth-service'
  | 'cloud-service'
  | 'payment-gateway'
  | 'cache'
  | 'message-queue'
  | 'external-service'
  | 'human-resource'
  | 'supplier'
  | 'infrastructure'
  | 'custom-component'
  // Legacy Phase 1 categories (automatically mapped in UI/normalization)
  | 'service'
  | 'gateway'
  | 'queue'
  | 'external'
  | 'compute'
  | 'storage'
  | 'facility'
  | 'logistics'
  | 'team'
  | 'network';

export type CanonicalNodeCategory =
  | 'api-service'
  | 'database'
  | 'server'
  | 'auth-service'
  | 'cloud-service'
  | 'payment-gateway'
  | 'cache'
  | 'message-queue'
  | 'external-service'
  | 'human-resource'
  | 'supplier'
  | 'infrastructure'
  | 'custom-component';

export type ComponentHealth = 'healthy' | 'warning' | 'failed';

export type CriticalityLevel = 'low' | 'medium' | 'high' | 'critical';

export type CriticalityScore = 1 | 2 | 3 | 4 | 5;

export type DependencyType = 'sync' | 'async' | 'data' | 'physical' | 'operational';

export interface GraphNodeData extends Record<string, unknown> {
  label: string;
  category: NodeCategory;
  health: ComponentHealth;
  criticality: CriticalityLevel;
  criticalityScore?: CriticalityScore;
  description: string;
  failureProbability?: number; // 0 to 100 (%)
  recoveryTimeMinutes?: number; // estimated MTTR in minutes
  operationalCostPerHour?: number; // estimated USD/hr
  customMetadata?: Record<string, string>;
  owner?: string;
  region?: string;
  capacity?: string;
  tags?: string[];
  /** Used for group container nodes */
  isGroup?: boolean;
  groupAccent?: string;
}

export interface GraphNode {
  id: string;
  type: 'systemNode' | 'groupNode';
  position: {
    x: number;
    y: number;
  };
  data: GraphNodeData;
  parentId?: string;
  extent?: 'parent';
  width?: number;
  height?: number;
  style?: {
    width?: number;
    height?: number;
  };
}

/**
 * Consistent dependency semantics:
 * Edge A -> B means B depends on A, and failures may propagate from A to B.
 */
export interface GraphEdgeData extends Record<string, unknown> {
  dependencyType: DependencyType;
  strength: CriticalityLevel;
  strengthScore?: CriticalityScore; // 1 to 5
  propagationProbability?: number; // 0 to 100 (%)
  propagationDelayMinutes?: number; // >= 0 minutes
  required?: boolean; // true = required, false = optional
  description?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type?: 'dependencyEdge';
  label?: string;
  animated?: boolean;
  data?: GraphEdgeData;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  domain: ProjectDomain;
  templateId?: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ProjectSnapshot {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  createdAt: string;
  nodeCount: number;
  edgeCount: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ProjectExportV2 {
  schemaVersion: 2;
  exportedAt: string;
  application: 'ChainReaction';
  project: Project;
  snapshots?: ProjectSnapshot[];
}

/**
 * Phase 3 — Cascading Failure Simulation, Risk Analysis, Monte Carlo, What-If & AI Types.
 */
export type SimulationNodeStatus =
  | 'healthy'
  | 'degraded'
  | 'failed'
  | 'recovering'
  | 'inactive';

export type SimulationExecutionMode = 'deterministic' | 'probabilistic';

export type SimulationFailureMode =
  | 'complete-outage'
  | 'degraded-latency'
  | 'capacity-drop'
  | 'partition';

export interface Scenario {
  id: string;
  projectId: string;
  name: string;
  description: string;
  triggerNodeIds: string[];
  failureMode: SimulationFailureMode;
  severity: number; // 0.1 to 1.0
  mode?: SimulationExecutionMode;
  seed?: number;
  includeRecovery?: boolean;
  redundancyProtection?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SimulationConfig {
  projectId: string;
  scenarioId?: string;
  scenarioName: string;
  description?: string;
  triggerNodeIds: string[];
  failureMode: SimulationFailureMode;
  severity: number; // 0.1 - 1.0
  mode: SimulationExecutionMode;
  seed: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
  maxEvents?: number;
  maxTimeMinutes?: number;
}

export type SimulationEventType =
  | 'initial-failure'
  | 'propagation-failed'
  | 'propagation-degraded'
  | 'mitigated-by-redundancy'
  | 'propagation-blocked'
  | 'recovery-started'
  | 'recovered';

export interface SimulationEvent {
  id: string;
  stepIndex: number;
  timeMinutes: number;
  type: SimulationEventType;
  nodeId: string;
  nodeLabel: string;
  fromStatus: SimulationNodeStatus;
  toStatus: SimulationNodeStatus;
  causedByNodeId: string | null;
  causedByEdgeId: string | null;
  depth: number;
  probabilityUsed?: number;
  randomRoll?: number;
  message: string;
}

export interface SimulationFrame {
  stepIndex: number;
  timeMinutes: number;
  eventId: string | null;
  nodeStatuses: Record<string, SimulationNodeStatus>;
  activeEdgeIds: string[];
  impactedEdgeIds: string[];
  affectedCount: number;
  failedCount: number;
  degradedCount: number;
  recoveringCount: number;
  healthyCount: number;
  inactiveCount: number;
}

export interface SimulationTimelinePoint {
  timeMinutes: number;
  healthyCount: number;
  degradedCount: number;
  failedCount: number;
  recoveringCount: number;
  inactiveCount: number;
  affectedCount: number;
  cumulativeCostUsd: number;
}

export interface NodeSimulationOutcome {
  nodeId: string;
  label: string;
  category: CanonicalNodeCategory;
  criticalityScore: CriticalityScore;
  initialStatus: SimulationNodeStatus;
  peakStatus: SimulationNodeStatus;
  finalStatus: SimulationNodeStatus;
  firstAffectedMinute: number | null;
  recoveredMinute: number | null;
  downtimeMinutes: number;
  estimatedCostUsd: number;
  maxDepth: number;
  mitigatedCount: number;
  isTrigger: boolean;
}

export interface ResilienceScoreBreakdown {
  score: number; // 0 to 100
  blastRadiusSubscore: number; // 0 to 100
  criticalProtectionSubscore: number; // 0 to 100
  recoverySubscore: number; // 0 to 100
  structuralSubscore: number; // 0 to 100
  formulaDescription: string;
  limitationsNote: string;
}

export interface BottleneckComponent {
  nodeId: string;
  label: string;
  downstreamCount: number;
  propagationsCaused: number;
  criticalityScore: CriticalityScore;
  reason: string;
}

export interface SimulationRiskMetrics {
  totalComponents: number;
  totalAffectedComponents: number;
  affectedPercentage: number;
  peakFailedCount: number;
  peakDegradedCount: number;
  criticalComponentsAffected: number;
  estimatedOperationalCostUsd: number;
  estimatedRecoveryDurationMinutes: number;
  failurePropagationDepth: number;
  dependencyConcentrationIndex: number; // 0 to 100 (HHI-based concentration)
  bottlenecks: BottleneckComponent[];
  singlePointsOfFailure: SinglePointOfFailure[];
  resilience: ResilienceScoreBreakdown;
}

export interface SimulationImpactStep {
  depth: number;
  nodeId: string;
  previousHealth: ComponentHealth;
  projectedHealth: ComponentHealth;
  impactScore: number;
  triggeredByNodeId: string;
}

export interface SimulationResult {
  id: string;
  scenarioId: string;
  projectId: string;
  projectVersion?: number;
  projectName?: string;
  scenarioName?: string;
  executedAt: string;
  status: 'planned' | 'completed' | 'failed';
  config?: SimulationConfig;
  affectedNodeIds: string[];
  cascadeDepth: number;
  steps: SimulationImpactStep[];
  events?: SimulationEvent[];
  frames?: SimulationFrame[];
  timeline?: SimulationTimelinePoint[];
  nodeOutcomes?: NodeSimulationOutcome[];
  metrics?: SimulationRiskMetrics;
  assumptions?: string[];
  truncatedBySafetyLimit?: boolean;
  summary: string;
}

export interface MonteCarloConfig {
  iterations: number; // 10 to 500
  baseSeed: number;
  triggerNodeIds: string[];
  failureMode: SimulationFailureMode;
  severity: number;
  includeRecovery: boolean;
  redundancyProtection: boolean;
}

export interface MonteCarloNodeFrequency {
  nodeId: string;
  label: string;
  category: CanonicalNodeCategory;
  criticalityScore: CriticalityScore;
  failureCount: number;
  degradedCount: number;
  affectedFrequencyPct: number;
  failureFrequencyPct: number;
  avgCostUsd: number;
}

export interface MonteCarloHistogramBucket {
  rangeLabel: string;
  minAffected: number;
  maxAffected: number;
  runCount: number;
  percentage: number;
}

export interface MonteCarloResult {
  id: string;
  projectId: string;
  executedAt: string;
  config: MonteCarloConfig;
  iterationsCompleted: number;
  averageAffectedCount: number;
  medianAffectedCount: number;
  p95AffectedCount: number;
  worstAffectedCount: number;
  worstCaseSeed: number;
  worstCaseCostUsd: number;
  averageCostUsd: number;
  averageResilienceScore: number;
  estimatedRiskTier: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Severe';
  nodeFrequencies: MonteCarloNodeFrequency[];
  outcomeDistribution: MonteCarloHistogramBucket[];
}

export interface WhatIfComparisonResult {
  originalResult: SimulationResult;
  proposedResult: SimulationResult;
  affectedDelta: number; // negative is improvement
  resilienceDelta: number; // positive is improvement
  recoveryMinutesDelta: number; // negative is improvement
  costDeltaUsd: number; // negative is improvement
  modificationsSummary: string[];
}

export interface AiGeneratedNodeProposal {
  key: string;
  label: string;
  category: CanonicalNodeCategory;
  description: string;
  criticalityScore: CriticalityScore;
  failureProbability: number;
  recoveryTimeMinutes: number;
  operationalCostPerHour: number;
  region?: string;
}

export interface AiGeneratedEdgeProposal {
  sourceKey: string;
  targetKey: string;
  label: string;
  dependencyType: DependencyType;
  strengthScore: CriticalityScore;
  propagationProbability: number;
  propagationDelayMinutes: number;
  required: boolean;
  description: string;
}

export interface AiGraphProposal {
  projectName: string;
  summary: string;
  assumptions: string[];
  nodes: AiGeneratedNodeProposal[];
  edges: AiGeneratedEdgeProposal[];
}

export interface AiSimulationExplanation {
  plainLanguageExplanation: string;
  executiveSummary: string;
  rootCauseHighlights: string[];
  resilienceRecommendations: Array<{
    title: string;
    priority: 'high' | 'medium' | 'low';
    rationale: string;
    targetComponent?: string;
  }>;
  caveatNote: string;
}

export interface AiTopologySuggestions {
  architectureAssessment: string;
  missingDependencies: Array<{
    sourceId: string;
    targetId: string;
    label: string;
    dependencyType: DependencyType;
    required: boolean;
    propagationProbability: number;
    rationale: string;
  }>;
  proposedNodes: Array<{
    label: string;
    category: CanonicalNodeCategory;
    description: string;
    criticalityScore: CriticalityScore;
    connectToNodeId?: string;
    rationale: string;
  }>;
  scenarioProposals: Array<{
    name: string;
    description: string;
    triggerNodeIds: string[];
    failureMode: SimulationFailureMode;
    severity: number;
  }>;
}

export interface SystemTemplate {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  domain: ProjectDomain;
  useCase: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type ActivityAction =
  | 'project_created'
  | 'project_updated'
  | 'project_renamed'
  | 'project_duplicated'
  | 'project_deleted'
  | 'template_instantiated'
  | 'snapshot_created'
  | 'snapshot_restored'
  | 'simulation_executed'
  | 'scenario_saved'
  | 'data_imported'
  | 'data_exported';

export interface ActivityEvent {
  id: string;
  action: ActivityAction;
  projectId?: string;
  projectName: string;
  details: string;
  timestamp: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';

export type EdgeCurveStyle = 'smoothstep' | 'bezier' | 'straight';

export interface EditorPreferences {
  theme: ThemeMode;
  snapToGrid: boolean;
  gridSize: number;
  showMiniMap: boolean;
  edgeCurveStyle: EdgeCurveStyle;
  autoSave: boolean;
  defaultNodeHealth: ComponentHealth;
  sidebarCollapsed: boolean;
  onboardingDismissed: boolean;
}

export interface ComponentCatalogItem {
  category: CanonicalNodeCategory;
  label: string;
  shortLabel: string;
  group:
    | 'Core Services'
    | 'Data & Messaging'
    | 'Infrastructure & Cloud'
    | 'Operations & External';
  accentColor: string;
  defaultDescription: string;
  defaultCriticalityScore: CriticalityScore;
  defaultFailureProbability: number;
  defaultRecoveryTimeMinutes: number;
  defaultOperationalCostPerHour: number;
}

export interface ProjectGraphMetrics {
  projectId: string;
  projectName: string;
  domain: ProjectDomain;
  nodeCount: number;
  edgeCount: number;
  density: number;
  avgDegree: number;
  maxFanIn: number;
  maxFanOut: number;
  topDependencyNodeLabel: string | null;
  isolatedNodeCount: number;
  cycleCount: number;
  healthyCount: number;
  warningCount: number;
  failedCount: number;
  criticalCount: number;
}

export interface NodeDegreeStats {
  nodeId: string;
  inDegree: number;
  outDegree: number;
  totalDegree: number;
}

export interface SinglePointOfFailure {
  nodeId: string;
  label: string;
  downstreamCount: number;
  criticalDependentsCount: number;
  disconnectsGraph: boolean;
  reason: string;
}

export type GraphWarningSeverity = 'warning' | 'critical' | 'info';

export type GraphWarningKind =
  | 'cycle'
  | 'spof'
  | 'disconnected'
  | 'isolated'
  | 'failed-node';

export interface GraphHealthWarning {
  id: string;
  kind: GraphWarningKind;
  severity: GraphWarningSeverity;
  title: string;
  description: string;
  affectedNodeIds: string[];
  affectedEdgeIds: string[];
}

export interface GraphIntelligenceReport {
  nodeCount: number;
  edgeCount: number;
  cycles: string[][];
  cyclicNodeIds: string[];
  cyclicEdgeIds: string[];
  stronglyConnectedComponents: string[][];
  nonTrivialSccs: string[][];
  connectedComponents: string[][];
  disconnectedSubgraphCount: number;
  isolatedNodeIds: string[];
  degrees: Record<string, NodeDegreeStats>;
  singlePointsOfFailure: SinglePointOfFailure[];
  topologicalSort: {
    isAcyclic: boolean;
    order: string[];
    cycleNodeIds: string[];
  };
  warnings: GraphHealthWarning[];
}
