import {
  AlertTriangle,
  Check,
  GitBranch,
  Loader2,
  Plus,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { computeAutoLayout } from '../../engine/autoLayout';
import {
  AiServiceError,
  analyzeSimulationWithAi,
  fetchAiStatus,
  generateGraphProposal,
  suggestTopologyImprovementsWithAi,
} from '../../services/aiService';
import { normalizeGraphEdge, normalizeGraphNode } from '../../services/graphValidation';
import type {
  AiGraphProposal,
  AiSimulationExplanation,
  AiTopologySuggestions,
  GraphEdge,
  GraphIntelligenceReport,
  GraphNode,
  Project,
  ProjectDomain,
  SimulationFailureMode,
  SimulationResult,
} from '../../types';
import { cn, scoreToCriticalityLevel } from '../../utils/cn';
import { createId } from '../../utils/id';

type AiTab = 'generate' | 'audit' | 'explain';

interface AiAssistantPanelProps {
  open: boolean;
  onClose: () => void;
  project: Project | null;
  intelligence?: GraphIntelligenceReport | null;
  simulationResult?: SimulationResult | null;
  initialTab?: AiTab;
  onApproveNewProject?: (
    name: string,
    description: string,
    domain: ProjectDomain,
    nodes: GraphNode[],
    edges: GraphEdge[]
  ) => void;
  onApproveMergeGraph?: (
    nodes: GraphNode[],
    edges: GraphEdge[],
    summary: string
  ) => void;
  onApproveScenarioProposal?: (proposal: {
    name: string;
    description: string;
    triggerNodeIds: string[];
    failureMode: SimulationFailureMode;
    severity: number;
  }) => void;
  onExplanationReady?: (explanation: AiSimulationExplanation) => void;
}

export function AiAssistantPanel({
  open,
  onClose,
  project,
  intelligence,
  simulationResult,
  initialTab = 'generate',
  onApproveNewProject,
  onApproveMergeGraph,
  onApproveScenarioProposal,
  onExplanationReady,
}: AiAssistantPanelProps) {
  const [tab, setTab] = useState<AiTab>(initialTab);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab 1: NL -> Graph
  const [prompt, setPrompt] = useState('');
  const [domain, setDomain] = useState<ProjectDomain>(project?.domain ?? 'software');
  const [graphProposal, setGraphProposal] = useState<AiGraphProposal | null>(null);

  // Tab 2: Audit & Suggestions
  const [suggestions, setSuggestions] = useState<AiTopologySuggestions | null>(null);
  const [appliedEdgeKeys, setAppliedEdgeKeys] = useState<Set<string>>(new Set());
  const [appliedNodeIndices, setAppliedNodeIndices] = useState<Set<number>>(new Set());

  // Tab 3: Simulation Explanation
  const [explanation, setExplanation] = useState<AiSimulationExplanation | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) return;
    fetchAiStatus()
      .then((res) => setAiConfigured(res.configured))
      .catch(() => setAiConfigured(false));
  }, [open]);

  if (!open) return null;

  const convertProposalToGraph = (
    proposal: AiGraphProposal
  ): { nodes: GraphNode[]; edges: GraphEdge[] } => {
    const keyToId = new Map<string, string>();
    const rawNodes: GraphNode[] = proposal.nodes.map((n, idx) => {
      const id = createId('node');
      keyToId.set(n.key, id);
      return normalizeGraphNode({
        id,
        type: 'systemNode',
        position: { x: 100 + (idx % 4) * 260, y: 80 + Math.floor(idx / 4) * 160 },
        data: {
          label: n.label,
          category: n.category,
          health: 'healthy',
          criticality: scoreToCriticalityLevel(n.criticalityScore),
          criticalityScore: n.criticalityScore,
          description: n.description,
          failureProbability: n.failureProbability,
          recoveryTimeMinutes: n.recoveryTimeMinutes,
          operationalCostPerHour: n.operationalCostPerHour,
          region: n.region,
          tags: ['ai-proposed'],
          customMetadata: {},
        },
      });
    });

    const rawEdges: GraphEdge[] = proposal.edges
      .filter((e) => keyToId.has(e.sourceKey) && keyToId.has(e.targetKey))
      .map((e) =>
        normalizeGraphEdge({
          id: createId('edge'),
          source: keyToId.get(e.sourceKey)!,
          target: keyToId.get(e.targetKey)!,
          type: 'dependencyEdge',
          label: e.label,
          data: {
            dependencyType: e.dependencyType,
            strength: scoreToCriticalityLevel(e.strengthScore),
            strengthScore: e.strengthScore,
            propagationProbability: e.propagationProbability,
            propagationDelayMinutes: e.propagationDelayMinutes,
            required: e.required,
            description: e.description,
          },
        })
      );

    const laidOutNodes = computeAutoLayout(rawNodes, rawEdges, 'LR');
    return { nodes: laidOutNodes, edges: rawEdges };
  };

  const handleGenerateGraph = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await generateGraphProposal(prompt, domain);
      setGraphProposal(res);
    } catch (err) {
      setError(
        err instanceof AiServiceError
          ? err.message
          : 'Unable to generate dependency graph proposal.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAuditTopology = async () => {
    if (!project || !intelligence) return;
    setError(null);
    setLoading(true);
    try {
      const res = await suggestTopologyImprovementsWithAi(project, intelligence);
      setSuggestions(res);
      setAppliedEdgeKeys(new Set());
      setAppliedNodeIndices(new Set());
    } catch (err) {
      setError(
        err instanceof AiServiceError
          ? err.message
          : 'Unable to audit topology right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleExplainSimulation = async () => {
    if (!project || !simulationResult) return;
    setError(null);
    setLoading(true);
    try {
      const res = await analyzeSimulationWithAi(project, simulationResult);
      setExplanation(res);
      onExplanationReady?.(res);
    } catch (err) {
      setError(
        err instanceof AiServiceError
          ? err.message
          : 'Unable to explain simulation results right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const nodeLabelById = (id: string) =>
    project?.nodes.find((n) => n.id === id)?.data.label ?? id;

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#0E1118] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2433] px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#6366F1]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Gemini Architecture Assistant
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#64748B]">
              Advisory companion · All edits require your review
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Assistant"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#1A202C]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] p-1 gap-1">
        {(
          [
            { id: 'generate', label: 'Build Graph' },
            { id: 'audit', label: 'Audit & Scenarios' },
            { id: 'explain', label: 'Explain Run' },
          ] as Array<{ id: AiTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setError(null);
              setTab(item.id);
            }}
            className={cn(
              'rounded-md py-1.5 text-xs font-medium transition-colors',
              tab === item.id
                ? 'bg-white dark:bg-[#131720] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                : 'text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {aiConfigured === false && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-amber-800 dark:text-amber-300 space-y-1">
            <p className="font-medium flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>AI credentials not configured</span>
            </p>
            <p className="text-[11px] leading-relaxed opacity-90">
              Configure <span className="font-mono">GEMINI_API_KEY</span> in Settings &gt; Secrets to enable AI assistance. Every deterministic simulation, Monte Carlo, and What-If tool continues working normally without AI.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-50/80 dark:bg-red-950/25 p-3 text-red-700 dark:text-red-300 space-y-1">
            <p className="font-medium">Request could not be completed</p>
            <p className="text-[11px] leading-relaxed">{error}</p>
          </div>
        )}

        {/* TAB 1: Natural Language -> Validated Graph */}
        {tab === 'generate' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="block font-medium text-slate-700 dark:text-[#CBD5E1]">
                Describe your system in plain language
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., A global SaaS billing platform with an API Gateway, Auth Service, Billing API, Primary Postgres DB, Read Replica, Redis Cache, Stripe Payment Gateway, and Kafka Event Queue."
                className="w-full rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] p-2.5 text-xs text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 focus:border-[#6366F1] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value as ProjectDomain)}
                  aria-label="System domain"
                  className="rounded-lg border border-slate-200 dark:border-[#242C3D] bg-slate-50 dark:bg-[#131720] px-2.5 py-2 text-xs text-slate-800 dark:text-[#E2E8F0]"
                >
                  <option value="software">Software</option>
                  <option value="cloud">Cloud</option>
                  <option value="supply-chain">Supply Chain</option>
                  <option value="operations">Operations</option>
                  <option value="infrastructure">Infrastructure</option>
                  <option value="healthcare">Healthcare</option>
                  <option value="education">Education</option>
                </select>
                <button
                  type="button"
                  disabled={loading || prompt.trim().length < 8}
                  onClick={handleGenerateGraph}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-45"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>Generate Graph Proposal</span>
                </button>
              </div>
            </div>

            {/* Review & Approval Panel */}
            {graphProposal && (
              <div className="rounded-xl border border-[#6366F1]/40 bg-slate-50 dark:bg-[#131720] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#4F46E5] dark:text-[#22D3EE]">
                      Review Proposed Graph Changes
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      {graphProposal.projectName}
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {graphProposal.nodes.length}N · {graphProposal.edges.length}E
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  {graphProposal.summary}
                </p>

                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Proposed Components
                  </p>
                  {graphProposal.nodes.map((n) => (
                    <div
                      key={n.key}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0B0D12] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900 dark:text-[#F1F5F9]">
                          {n.label}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {n.category} · MTTR {n.recoveryTimeMinutes}m · ${n.operationalCostPerHour}/hr
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        C{n.criticalityScore}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Proposed Dependencies (A → B means B depends on A)
                  </p>
                  {graphProposal.edges.map((e, i) => {
                    const src =
                      graphProposal.nodes.find((n) => n.key === e.sourceKey)?.label ??
                      e.sourceKey;
                    const tgt =
                      graphProposal.nodes.find((n) => n.key === e.targetKey)?.label ??
                      e.targetKey;
                    return (
                      <div
                        key={`${e.sourceKey}-${e.targetKey}-${i}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-[#94A3B8]"
                      >
                        <span className="truncate">
                          {src} → {tgt}
                        </span>
                        <span className="font-mono text-[10px] shrink-0">
                          {e.required ? 'Req' : 'Opt'} · {e.propagationProbability}%
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-2 pt-2 border-t border-slate-200 dark:border-[#1E2433]">
                  {onApproveNewProject && (
                    <button
                      type="button"
                      onClick={() => {
                        const built = convertProposalToGraph(graphProposal);
                        onApproveNewProject(
                          graphProposal.projectName,
                          graphProposal.summary,
                          domain,
                          built.nodes,
                          built.edges
                        );
                        setGraphProposal(null);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-2 text-xs font-medium text-white hover:bg-[#5558E6]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve &amp; Create New Project</span>
                    </button>
                  )}

                  {project && onApproveMergeGraph && (
                    <button
                      type="button"
                      onClick={() => {
                        const built = convertProposalToGraph(graphProposal);
                        onApproveMergeGraph(
                          built.nodes,
                          built.edges,
                          `Merged ${built.nodes.length} AI-proposed components`
                        );
                        setGraphProposal(null);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2C354A] bg-white dark:bg-[#0B0D12] px-3 py-2 text-xs font-medium text-slate-800 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C]"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Approve &amp; Merge Into &ldquo;{project.name}&rdquo;</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setGraphProposal(null)}
                    className="w-full py-1 text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-[#F1F5F9]"
                  >
                    Discard Proposal
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Topology Audit, Missing Dependencies & Scenario Proposals */}
        {tab === 'audit' && (
          <div className="space-y-4">
            {!project ? (
              <p className="text-slate-500">Open or select a project to run an architecture audit.</p>
            ) : (
              <>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  Inspect <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">{project.name}</span> for missing dependencies, redundancy additions, and structured failure scenarios. Nothing is applied until you click Approve.
                </p>
                <button
                  type="button"
                  disabled={loading || !intelligence}
                  onClick={handleAuditTopology}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-45"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>Analyze Topology &amp; Suggest Improvements</span>
                </button>
              </>
            )}

            {suggestions && project && (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Architecture Assessment
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
                    {suggestions.architectureAssessment}
                  </p>
                </div>

                {/* Missing Dependencies */}
                {suggestions.missingDependencies.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Potential Missing Dependencies
                    </p>
                    {suggestions.missingDependencies.map((dep, idx) => {
                      const key = `${dep.sourceId}->${dep.targetId}-${idx}`;
                      const applied = appliedEdgeKeys.has(key);
                      return (
                        <div
                          key={key}
                          className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                              {nodeLabelById(dep.sourceId)} → {nodeLabelById(dep.targetId)}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {dep.required ? 'Req' : 'Opt'} · {dep.propagationProbability}%
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {dep.rationale}
                          </p>
                          {onApproveMergeGraph && (
                            <button
                              type="button"
                              disabled={applied}
                              onClick={() => {
                                const edge = normalizeGraphEdge({
                                  id: createId('edge'),
                                  source: dep.sourceId,
                                  target: dep.targetId,
                                  type: 'dependencyEdge',
                                  label: dep.label,
                                  data: {
                                    dependencyType: dep.dependencyType,
                                    strength: dep.required ? 'high' : 'medium',
                                    strengthScore: dep.required ? 4 : 2,
                                    propagationProbability: dep.propagationProbability,
                                    propagationDelayMinutes: 2,
                                    required: dep.required,
                                    description: dep.rationale,
                                  },
                                });
                                onApproveMergeGraph([], [edge], `Added dependency ${dep.label}`);
                                setAppliedEdgeKeys((prev) => new Set(prev).add(key));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-1 text-[11px] font-medium text-[#4F46E5] dark:text-[#22D3EE] disabled:opacity-50 hover:bg-slate-50 dark:hover:bg-[#1A202C]"
                            >
                              {applied ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                              <span>{applied ? 'Approved & Added' : 'Approve & Add Edge'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Proposed Resilience Nodes */}
                {suggestions.proposedNodes.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Suggested Resilience Components
                    </p>
                    {suggestions.proposedNodes.map((item, idx) => {
                      const applied = appliedNodeIndices.has(idx);
                      return (
                        <div
                          key={`${item.label}-${idx}`}
                          className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                              {item.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.rationale}
                          </p>
                          {onApproveMergeGraph && (
                            <button
                              type="button"
                              disabled={applied}
                              onClick={() => {
                                const newNodeId = createId('node');
                                const targetNode = project.nodes.find(
                                  (n) => n.id === item.connectToNodeId
                                );
                                const newNode = normalizeGraphNode({
                                  id: newNodeId,
                                  type: 'systemNode',
                                  position: targetNode
                                    ? {
                                        x: Math.max(40, targetNode.position.x - 240),
                                        y: targetNode.position.y + 130,
                                      }
                                    : { x: 180, y: 180 },
                                  data: {
                                    label: item.label,
                                    category: item.category,
                                    health: 'healthy',
                                    criticality: scoreToCriticalityLevel(item.criticalityScore),
                                    criticalityScore: item.criticalityScore,
                                    description: item.description,
                                    tags: ['resilience'],
                                  },
                                });
                                const newEdges: GraphEdge[] = item.connectToNodeId
                                  ? [
                                      normalizeGraphEdge({
                                        id: createId('edge'),
                                        source: newNodeId,
                                        target: item.connectToNodeId,
                                        type: 'dependencyEdge',
                                        label: 'Failover / Support',
                                        data: {
                                          dependencyType: 'sync',
                                          strength: 'medium',
                                          strengthScore: 3,
                                          propagationProbability: 35,
                                          propagationDelayMinutes: 2,
                                          required: false,
                                          description: item.rationale,
                                        },
                                      }),
                                    ]
                                  : [];
                                onApproveMergeGraph(
                                  [newNode],
                                  newEdges,
                                  `Added ${item.label}`
                                );
                                setAppliedNodeIndices((prev) => new Set(prev).add(idx));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242C3D] px-2 py-1 text-[11px] font-medium text-[#4F46E5] dark:text-[#22D3EE] disabled:opacity-50 hover:bg-slate-50 dark:hover:bg-[#1A202C]"
                            >
                              {applied ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                              <span>{applied ? 'Approved & Added' : 'Approve & Add Component'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Structured Scenario Proposals */}
                {suggestions.scenarioProposals.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Structured Stress Scenarios
                    </p>
                    {suggestions.scenarioProposals.map((sc, idx) => (
                      <div
                        key={`${sc.name}-${idx}`}
                        className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                            {sc.name}
                          </span>
                          <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                            {sc.failureMode}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {sc.description}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Triggers: {sc.triggerNodeIds.map(nodeLabelById).join(', ')}
                        </p>
                        {onApproveScenarioProposal && (
                          <button
                            type="button"
                            onClick={() => onApproveScenarioProposal(sc)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#6366F1] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#5558E6]"
                          >
                            <Play className="h-3 w-3" />
                            <span>Load &amp; Run Scenario</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Explain Simulation & Executive Summary */}
        {tab === 'explain' && (
          <div className="space-y-4">
            {!simulationResult || !project ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#242C3D] p-5 text-center text-slate-500">
                Run a deterministic or seeded simulation first, then ask Gemini to explain the cascade path and draft an executive summary.
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#131720] p-3 space-y-1">
                  <p className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                    {simulationResult.scenarioName ?? 'Latest Simulation Run'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {simulationResult.summary}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleExplainSimulation}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-45"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>Generate Plain-Language Brief &amp; Recommendations</span>
                </button>

                {explanation && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-3 space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#4F46E5] dark:text-[#22D3EE]">
                        Executive Summary
                      </p>
                      <p className="leading-relaxed text-slate-700 dark:text-[#E2E8F0]">
                        {explanation.executiveSummary}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-3 space-y-1.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        What Happened (Plain Language)
                      </p>
                      <p className="leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
                        {explanation.plainLanguageExplanation}
                      </p>
                    </div>

                    {explanation.resilienceRecommendations.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          Resilience Recommendations
                        </p>
                        {explanation.resilienceRecommendations.map((rec, i) => (
                          <div
                            key={`${rec.title}-${i}`}
                            className="rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                                {rec.title}
                              </span>
                              <span
                                className={cn(
                                  'font-mono text-[10px] uppercase',
                                  rec.priority === 'high'
                                    ? 'text-red-600 dark:text-red-400'
                                    : rec.priority === 'medium'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500'
                                )}
                              >
                                {rec.priority}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-[#94A3B8]">
                              {rec.rationale}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-[10px] italic text-slate-500 dark:text-[#64748B]">
                      {explanation.caveatNote}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
