import {
  Box,
  Cloud,
  CreditCard,
  Database,
  Globe,
  KeyRound,
  Layers,
  Network,
  Server,
  Truck,
  Users,
  Webhook,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type {
  CanonicalNodeCategory,
  ComponentCatalogItem,
  NodeCategory,
} from '../../types';
import { normalizeNodeCategory } from '../../utils/cn';

export const COMPONENT_CATALOG: ComponentCatalogItem[] = [
  {
    category: 'api-service',
    label: 'API Service',
    shortLabel: 'API',
    group: 'Core Services',
    accentColor: '#6366F1',
    defaultDescription: 'Stateless HTTP, REST, or gRPC microservice handling domain logic.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 2,
    defaultRecoveryTimeMinutes: 15,
    defaultOperationalCostPerHour: 180,
  },
  {
    category: 'auth-service',
    label: 'Authentication Service',
    shortLabel: 'Auth',
    group: 'Core Services',
    accentColor: '#8B5CF6',
    defaultDescription: 'Identity provider, SSO broker, JWT issuer, and RBAC policy engine.',
    defaultCriticalityScore: 5,
    defaultFailureProbability: 1,
    defaultRecoveryTimeMinutes: 20,
    defaultOperationalCostPerHour: 260,
  },
  {
    category: 'payment-gateway',
    label: 'Payment Gateway',
    shortLabel: 'Payments',
    group: 'Core Services',
    accentColor: '#10B981',
    defaultDescription: 'Card authorization, settlement rail, and billing transaction processor.',
    defaultCriticalityScore: 5,
    defaultFailureProbability: 1.5,
    defaultRecoveryTimeMinutes: 25,
    defaultOperationalCostPerHour: 450,
  },
  {
    category: 'database',
    label: 'Database',
    shortLabel: 'DB',
    group: 'Data & Messaging',
    accentColor: '#22D3EE',
    defaultDescription: 'Transactional relational, document, or analytical persistent datastore.',
    defaultCriticalityScore: 5,
    defaultFailureProbability: 1,
    defaultRecoveryTimeMinutes: 45,
    defaultOperationalCostPerHour: 320,
  },
  {
    category: 'cache',
    label: 'Cache',
    shortLabel: 'Cache',
    group: 'Data & Messaging',
    accentColor: '#F59E0B',
    defaultDescription: 'Low-latency in-memory store for sessions, read-through data, and locks.',
    defaultCriticalityScore: 3,
    defaultFailureProbability: 3,
    defaultRecoveryTimeMinutes: 10,
    defaultOperationalCostPerHour: 90,
  },
  {
    category: 'message-queue',
    label: 'Message Queue',
    shortLabel: 'Queue',
    group: 'Data & Messaging',
    accentColor: '#14B8A6',
    defaultDescription: 'Asynchronous event broker decoupling producers and downstream consumers.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 2,
    defaultRecoveryTimeMinutes: 20,
    defaultOperationalCostPerHour: 140,
  },
  {
    category: 'server',
    label: 'Server',
    shortLabel: 'Server',
    group: 'Infrastructure & Cloud',
    accentColor: '#60A5FA',
    defaultDescription: 'Dedicated compute host, Kubernetes worker pool, or application runtime.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 2.5,
    defaultRecoveryTimeMinutes: 20,
    defaultOperationalCostPerHour: 160,
  },
  {
    category: 'cloud-service',
    label: 'Cloud Service',
    shortLabel: 'Cloud',
    group: 'Infrastructure & Cloud',
    accentColor: '#38BDF8',
    defaultDescription: 'Managed cloud platform primitive such as object storage, KMS, or serverless.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 1,
    defaultRecoveryTimeMinutes: 30,
    defaultOperationalCostPerHour: 210,
  },
  {
    category: 'infrastructure',
    label: 'Infrastructure',
    shortLabel: 'Infra',
    group: 'Infrastructure & Cloud',
    accentColor: '#3B82F6',
    defaultDescription: 'Core network backbone, DNS, load balancer, power grid, or physical facility.',
    defaultCriticalityScore: 5,
    defaultFailureProbability: 1,
    defaultRecoveryTimeMinutes: 60,
    defaultOperationalCostPerHour: 500,
  },
  {
    category: 'external-service',
    label: 'External Service',
    shortLabel: 'External',
    group: 'Operations & External',
    accentColor: '#F43F5E',
    defaultDescription: 'Third-party SaaS API, partner clearinghouse, or vendor-hosted platform.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 4,
    defaultRecoveryTimeMinutes: 60,
    defaultOperationalCostPerHour: 190,
  },
  {
    category: 'human-resource',
    label: 'Human Resource',
    shortLabel: 'Team',
    group: 'Operations & External',
    accentColor: '#FB923C',
    defaultDescription: 'Clinical unit, on-call SRE rotation, operations desk, or approval team.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 3,
    defaultRecoveryTimeMinutes: 45,
    defaultOperationalCostPerHour: 280,
  },
  {
    category: 'supplier',
    label: 'Supplier',
    shortLabel: 'Supplier',
    group: 'Operations & External',
    accentColor: '#84CC16',
    defaultDescription: 'Upstream material vendor, manufacturing foundry, freight carrier, or depot.',
    defaultCriticalityScore: 4,
    defaultFailureProbability: 5,
    defaultRecoveryTimeMinutes: 240,
    defaultOperationalCostPerHour: 350,
  },
  {
    category: 'custom-component',
    label: 'Custom Component',
    shortLabel: 'Custom',
    group: 'Operations & External',
    accentColor: '#94A3B8',
    defaultDescription: 'Configurable domain-specific entity tailored to your operational system.',
    defaultCriticalityScore: 3,
    defaultFailureProbability: 2.5,
    defaultRecoveryTimeMinutes: 30,
    defaultOperationalCostPerHour: 100,
  },
];

export const CATEGORY_ICON_MAP: Record<CanonicalNodeCategory, LucideIcon> = {
  'api-service': Webhook,
  database: Database,
  server: Server,
  'auth-service': KeyRound,
  'cloud-service': Cloud,
  'payment-gateway': CreditCard,
  cache: Zap,
  'message-queue': Layers,
  'external-service': Globe,
  'human-resource': Users,
  supplier: Truck,
  infrastructure: Network,
  'custom-component': Box,
};

export const CATEGORY_CATALOG_MAP: Record<CanonicalNodeCategory, ComponentCatalogItem> =
  COMPONENT_CATALOG.reduce((acc, item) => {
    acc[item.category] = item;
    return acc;
  }, {} as Record<CanonicalNodeCategory, ComponentCatalogItem>);

export const CATEGORY_LABELS: Record<string, string> = COMPONENT_CATALOG.reduce(
  (acc, item) => {
    acc[item.category] = item.label;
    return acc;
  },
  {} as Record<string, string>
);

export function getCatalogItemForCategory(category?: NodeCategory): ComponentCatalogItem {
  const canonical = normalizeNodeCategory(category);
  return CATEGORY_CATALOG_MAP[canonical] ?? CATEGORY_CATALOG_MAP['custom-component'];
}

export function getIconForCategory(category?: NodeCategory): LucideIcon {
  const canonical = normalizeNodeCategory(category);
  return CATEGORY_ICON_MAP[canonical] ?? Box;
}
