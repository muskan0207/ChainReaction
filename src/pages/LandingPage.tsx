import { motion } from 'framer-motion';
import {
  ArrowRight,
  GitFork,
  Layers,
  Moon,
  Network,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { TopologyPreviewSvg } from '../components/TopologyPreviewSvg';
import { InteractiveDemoGraph } from '../features/landing/InteractiveDemoGraph';
import { SYSTEM_TEMPLATES } from '../features/templates/templatesData';
import { useProjectStore } from '../stores/useProjectStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { DOMAIN_LABELS } from '../utils/cn';

const CAPABILITIES = [
  {
    index: '01.',
    title: 'Visual Dependency Modeling',
    description:
      'Construct structured directed graphs across services, databases, physical facilities, and operational teams on a responsive React Flow canvas.',
    detail: 'Typed nodes, directional dependency contracts, and instant metadata inspection.',
  },
  {
    index: '02.',
    title: 'Topology & Bottleneck Visibility',
    description:
      'Surface high fan-in hubs, circular dependencies, isolated nodes, and critical single points of failure computed directly from your graph.',
    detail: 'Deterministic structural metrics with zero guesswork or manual spreadsheets.',
  },
  {
    index: '03.',
    title: 'Multi-Domain Blueprints',
    description:
      'Start from curated architectural models spanning e-commerce infrastructure, microservices, hospital operations, supply chains, campuses, and cloud.',
    detail: 'Clone any template into a live, editable workspace persisted locally.',
  },
  {
    index: '04.',
    title: 'Cascading Failure Simulation & Collaboration',
    description:
      'Run deterministic and seeded Monte Carlo propagation studies, compare What-If topologies, and collaborate across role-scoped workspaces.',
    detail: 'Backed by modular NestJS + PostgreSQL + Socket.IO APIs with instant browser preview persistence.',
  },
];

const USE_CASES = [
  {
    id: 'software',
    label: 'Software Architectures',
    headline: 'Trace checkout, authentication, and event-bus blast radius before deployment.',
    scenario:
      'Engineering and SRE teams map API gateways, identity providers, caches, and transactional databases to uncover hidden synchronous coupling.',
    templateId: 'tpl-microservices-arch',
    keyRisks: [
      'Shared authentication or KMS outage blocking every downstream microservice',
      'Cache eviction spikes cascading into primary PostgreSQL saturation',
      'Undocumented circular RPC calls introduced across team boundaries',
    ],
  },
  {
    id: 'operations',
    label: 'Business Operations',
    headline: 'Model critical clinical, campus, and enterprise operational handoffs.',
    scenario:
      'Operations leaders visualize how IT platforms, physical utilities, and frontline units depend on one another during high-load incidents.',
    templateId: 'tpl-hospital-ops',
    keyRisks: [
      'Electronic Health Record downtime delaying lab diagnostics and pharmacy dispatch',
      'Facility utility failover impacting life-safety circuits and imaging queues',
      'Identity SSO maintenance locking out registration and building access systems',
    ],
  },
  {
    id: 'supply-chain',
    label: 'Supply Chains',
    headline: 'Expose single-source material bottlenecks and port clearance choke points.',
    scenario:
      'Supply chain planners link Tier-1 foundries, assembly plants, maritime lanes, customs brokers, and regional distribution hubs in one view.',
    templateId: 'tpl-supply-chain',
    keyRisks: [
      'Single-foundry silicon allocation shortage halting final assembly output',
      'Port congestion compounding customs release delays at coastal warehouses',
      'ERP demand-sync disruption misaligning replenishment across hubs',
    ],
  },
  {
    id: 'infrastructure',
    label: 'Infrastructure Networks',
    headline: 'Audit regional cloud failover, DNS routing, and shared control-plane dependencies.',
    scenario:
      'Cloud architects verify that multi-region replicas and edge networks do not quietly rely on the same single-region control plane or vault.',
    templateId: 'tpl-cloud-service',
    keyRisks: [
      'Regional secrets vault failure preventing auto-scaling pods from booting',
      'Asynchronous WAL replication lag delaying standby database promotion',
      'Anycast DNS misconfiguration severing ingress before load balancers react',
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Model your system components',
    description:
      'Place services, databases, facilities, or teams onto the interactive canvas or start from a pre-built domain blueprint.',
  },
  {
    step: '02',
    title: 'Connect directed dependencies',
    description:
      'Draw synchronous, asynchronous, data, physical, or operational edges and assign criticality and health attributes to each node.',
  },
  {
    step: '03',
    title: 'Simulate cascades & harden resilience',
    description:
      'Trigger single or multi-component failures, inspect recovery timelines and blast radius metrics, run Monte Carlo studies, and export executive reports.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);
  const theme = useSettingsStore((s) => s.preferences.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);

  const [activeUseCaseId, setActiveUseCaseId] = useState(USE_CASES[0].id);

  const activeUseCase =
    USE_CASES.find((u) => u.id === activeUseCaseId) ?? USE_CASES[0];
  const activeTemplate =
    SYSTEM_TEMPLATES.find((t) => t.id === activeUseCase.templateId) ??
    SYSTEM_TEMPLATES[0];

  const handleLaunchTemplate = async (templateId: string) => {
    try {
      const project = await createFromTemplate(templateId);
      if (project) {
        navigate(`/app/workspace/${project.id}`);
      } else {
        navigate('/app');
      }
    } catch {
      navigate('/app');
    }
  };

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.contains('dark');
    setTheme(isDark ? 'light' : 'dark');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0D12] dark:text-[#F1F5F9]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-[#1E2433] bg-slate-50/90 dark:bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandLogo />
          </Link>

          <nav
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-slate-600 dark:text-[#94A3B8]"
            aria-label="Landing navigation"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#use-cases"
              className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
            >
              Use Cases
            </a>
            <a
              href="#how-it-works"
              className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#preview"
              className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
            >
              Preview
            </a>
          </nav>

          <div className="shrink-0">
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Launch Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 md:pt-24 md:pb-24">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-[#4F46E5] dark:text-[#22D3EE]">
              Visual Dependency Intelligence &amp; Simulation Platform
            </p>
            <h1 className="mt-4 text-[clamp(2.25rem,4.5vw,3.65rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-slate-900 dark:text-[#F1F5F9] text-balance">
              Understand the consequences before they happen.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              ChainReaction lets engineering, operations, and supply chain teams visually model interconnected systems, inspect dependency bottlenecks, and prepare for cascading failure simulation in one workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Launch Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/app/templates"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Browse System Templates</span>
              </Link>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="mt-12"
          >
            <InteractiveDemoGraph />
          </motion.div>
        </section>

        {/* Capabilities Section */}
        <section
          id="capabilities"
          className="border-t border-slate-200 dark:border-[#1E2433] py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9] text-balance">
                Built for systems where one failure rarely stays isolated.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                Static architecture diagrams go stale the day they are exported. ChainReaction treats every component and connection as structured graph data.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-px bg-slate-200 dark:bg-[#1E2433] border border-slate-200 dark:border-[#1E2433] rounded-xl overflow-hidden md:grid-cols-2">
              {CAPABILITIES.map((cap) => (
                <div
                  key={cap.index}
                  className="bg-white dark:bg-[#131720] p-7 flex flex-col justify-between"
                >
                  <div>
                    <span className="font-mono text-xs text-[#4F46E5] dark:text-[#22D3EE]">
                      {cap.index}
                    </span>
                    <h3 className="mt-3 text-base font-semibold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
                      {cap.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      {cap.description}
                    </p>
                  </div>
                  <p className="mt-6 pt-4 border-t border-slate-100 dark:border-[#1E2433] text-xs text-slate-500 dark:text-[#64748B]">
                    {cap.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Real-World Use Cases Section */}
        <section
          id="use-cases"
          className="border-t border-slate-200 dark:border-[#1E2433] py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-xl">
                <h2 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
                  One dependency model across four operational domains.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  Inspect how ChainReaction maps real-world dependencies across software, healthcare, logistics, and cloud environments.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-1"
                role="tablist"
                aria-label="Use case domains"
              >
                {USE_CASES.map((uc) => (
                  <button
                    key={uc.id}
                    type="button"
                    role="tab"
                    aria-selected={activeUseCaseId === uc.id}
                    onClick={() => setActiveUseCaseId(uc.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      activeUseCaseId === uc.id
                        ? 'bg-[#6366F1] text-white'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    {uc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-7 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    {activeUseCase.label}
                  </p>
                  <h3 className="mt-2.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F5F9] text-balance">
                    {activeUseCase.headline}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {activeUseCase.scenario}
                  </p>

                  <div className="mt-6 pt-6 border-t border-slate-100 dark:border-[#1E2433]">
                    <p className="text-xs font-medium text-slate-900 dark:text-[#E2E8F0]">
                      Cascading risks surfaced in this blueprint
                    </p>
                    <ul className="mt-3 space-y-2.5">
                      {activeUseCase.keyRisks.map((risk) => (
                        <li
                          key={risk}
                          className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]"
                        >
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span>{risk}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-7 flex items-center justify-between pt-5 border-t border-slate-100 dark:border-[#1E2433]">
                  <span className="text-xs text-slate-500 dark:text-[#94A3B8] font-mono tabular-nums">
                    {activeTemplate.nodes.length} components · {activeTemplate.edges.length} dependencies
                  </span>
                  <button
                    type="button"
                    onClick={() => handleLaunchTemplate(activeTemplate.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Load blueprint in workspace</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span>Template Schematic</span>
                    <span>{DOMAIN_LABELS[activeTemplate.domain]}</span>
                  </div>
                  <h4 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {activeTemplate.name}
                  </h4>
                  <div className="mt-4">
                    <TopologyPreviewSvg
                      nodes={activeTemplate.nodes}
                      edges={activeTemplate.edges}
                      className="h-44 w-full"
                    />
                  </div>
                </div>
                <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                  {activeTemplate.useCase}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="border-t border-slate-200 dark:border-[#1E2433] py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
              How ChainReaction works
            </h2>
            <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="border-t border-slate-300 dark:border-[#2C354A] pt-5"
                >
                  <span className="font-mono text-xs text-[#4F46E5] dark:text-[#22D3EE]">
                    {item.step}
                  </span>
                  <h3 className="mt-2.5 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Application Preview */}
        <section
          id="preview"
          className="border-t border-slate-200 dark:border-[#1E2433] py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
                  A precision graph editor, not a slide deck.
                </h2>
                <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  Three focused panes—Component Library, Interactive React Flow Canvas, and Properties Inspector—keep topology editing fast and clutter-free.
                </p>
              </div>
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] dark:text-[#22D3EE] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Open live workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Clean architectural workspace preview frame */}
            <div className="mt-10 rounded-xl border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2433] px-4 py-2.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                    E-Commerce Software Infrastructure
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Workspace Preview</span>
                </div>
                <span className="font-mono text-[11px]">Local persistence enabled</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 min-h-[300px]">
                {/* Left pane preview */}
                <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#1E2433] p-4 bg-slate-50/60 dark:bg-[#0E1118]">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                    <Layers className="h-3.5 w-3.5 text-[#6366F1]" />
                    <span>Component Library</span>
                  </div>
                  <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                    {[
                      'Application Service',
                      'API Gateway / Ingress',
                      'Database / Ledger',
                      'Message Queue / Bus',
                      'Physical Facility',
                    ].map((item) => (
                      <div
                        key={item}
                        className="rounded-md border border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#131720] px-2.5 py-2"
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Center canvas preview */}
                <div className="md:col-span-6 p-4 flex flex-col justify-between bg-slate-50 dark:bg-[#0B0D12]">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5">
                      <Network className="h-3.5 w-3.5 text-[#6366F1]" />
                      React Flow Canvas · MiniMap · Snap Grid
                    </span>
                    <span className="font-mono tabular-nums">9 nodes · 10 edges</span>
                  </div>
                  <div className="my-3">
                    <TopologyPreviewSvg
                      nodes={SYSTEM_TEMPLATES[0].nodes}
                      edges={SYSTEM_TEMPLATES[0].edges}
                      className="h-48 w-full"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#64748B]">
                    <span>Drag components from library or connect handles directly</span>
                    <span className="font-mono tabular-nums">100%</span>
                  </div>
                </div>

                {/* Right inspector preview */}
                <div className="md:col-span-3 border-t md:border-t-0 md:border-l border-slate-200 dark:border-[#1E2433] p-4 bg-slate-50/60 dark:bg-[#0E1118]">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1]">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#22D3EE]" />
                    <span>Properties Inspector</span>
                  </div>
                  <div className="mt-3 space-y-3 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-[#64748B]">
                        Component
                      </span>
                      <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F1F5F9]">
                        Checkout Orchestrator
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-[#64748B]">
                          Health
                        </span>
                        <p className="mt-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                          Healthy
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-[#64748B]">
                          Criticality
                        </span>
                        <p className="mt-0.5 font-medium text-red-600 dark:text-red-400">
                          Critical
                        </p>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-[#1E2433]">
                      <span className="text-[11px] text-slate-500 dark:text-[#64748B]">
                        Direct connections
                      </span>
                      <p className="mt-0.5 font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        1 incoming · 4 outgoing
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="border-t border-slate-200 dark:border-[#1E2433] py-20">
          <div className="mx-auto max-w-6xl px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
                Start mapping your critical dependencies.
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">
                Create a custom topology from scratch or customize any of the six functional blueprints.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0"
              >
                <GitFork className="h-4 w-4" />
                <span>Launch Workspace</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet professional footer */}
      <footer className="border-t border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118]">
        <div className="mx-auto max-w-6xl px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <BrandLogo />
            <p className="mt-2 text-xs text-slate-500 dark:text-[#64748B]">
              Visual Dependency Intelligence &amp; Cascading Failure Simulation Platform
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600 dark:text-[#94A3B8]">
            <Link to="/app" className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors">
              Dashboard
            </Link>
            <Link to="/app/templates" className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors">
              Templates
            </Link>
            <Link to="/app/simulation" className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors">
              Simulation Studio
            </Link>
            <Link to="/app/analytics" className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors">
              Analytics
            </Link>
            <Link to="/app/settings" className="hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors">
              Settings
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
