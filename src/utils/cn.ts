import type { CanonicalNodeCategory, CriticalityLevel, CriticalityScore, NodeCategory } from '../types';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export const DOMAIN_LABELS: Record<string, string> = {
  software: 'Software',
  operations: 'Operations',
  'supply-chain': 'Supply Chain',
  infrastructure: 'Infrastructure',
  healthcare: 'Healthcare',
  education: 'Education',
  cloud: 'Cloud',
};

export const HEALTH_LABELS: Record<string, string> = {
  healthy: 'Healthy',
  warning: 'Warning',
  failed: 'Failed',
};

export const CRITICALITY_LABELS: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const DEPENDENCY_TYPE_LABELS: Record<string, string> = {
  sync: 'Synchronous API',
  async: 'Async Event / Queue',
  data: 'Data Flow',
  physical: 'Physical Supply',
  operational: 'Operational Handoff',
};

export function scoreToCriticalityLevel(score: CriticalityScore): CriticalityLevel {
  if (score >= 5) return 'critical';
  if (score === 4) return 'high';
  if (score >= 2) return 'medium';
  return 'low';
}

export function criticalityLevelToScore(level?: CriticalityLevel): CriticalityScore {
  switch (level) {
    case 'critical':
      return 5;
    case 'high':
      return 4;
    case 'medium':
      return 3;
    case 'low':
      return 1;
    default:
      return 3;
  }
}

export function normalizeNodeCategory(category?: NodeCategory): CanonicalNodeCategory {
  switch (category) {
    case 'api-service':
    case 'service':
      return 'api-service';
    case 'database':
      return 'database';
    case 'server':
    case 'compute':
      return 'server';
    case 'auth-service':
      return 'auth-service';
    case 'cloud-service':
    case 'storage':
      return 'cloud-service';
    case 'payment-gateway':
      return 'payment-gateway';
    case 'cache':
      return 'cache';
    case 'message-queue':
    case 'queue':
      return 'message-queue';
    case 'external-service':
    case 'external':
      return 'external-service';
    case 'human-resource':
    case 'team':
      return 'human-resource';
    case 'supplier':
    case 'logistics':
      return 'supplier';
    case 'infrastructure':
    case 'gateway':
    case 'facility':
    case 'network':
      return 'infrastructure';
    case 'custom-component':
    default:
      return 'custom-component';
  }
}
