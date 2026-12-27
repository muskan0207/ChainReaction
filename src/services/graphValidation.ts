import { findDownstreamDependents } from '../engine/graphIntelligence';
import type {
  ComponentHealth,
  CriticalityScore,
  DependencyType,
  GraphEdge,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectExportV2,
  ProjectSnapshot,
} from '../types';
import {
  criticalityLevelToScore,
  normalizeNodeCategory,
  scoreToCriticalityLevel,
} from '../utils/cn';
import { createId } from '../utils/id';

export const CURRENT_EXPORT_SCHEMA_VERSION = 2;
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_PROJECTS = 50;
const MAX_IMPORT_NODES_PER_PROJECT = 1000;
const MAX_IMPORT_EDGES_PER_PROJECT = 4000;
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DANGEROUS_URI_RE = /^(?:javascript|data|vbscript):/i;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeImportText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(CONTROL_CHARS_RE, '').trim().slice(0, maxLen);
}

function sanitizeImportMetadata(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>).slice(0, 30)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) continue;
    const cleanKey = sanitizeImportText(key, 60);
    const cleanVal = sanitizeImportText(String(val ?? ''), 200);
    if (cleanKey && !DANGEROUS_URI_RE.test(cleanVal)) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

export function validateImportFileSize(file: Pick<File, 'size' | 'name'>): void {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error(
      `Import file "${file.name}" exceeds the maximum allowed size of ${Math.round(
        MAX_IMPORT_FILE_BYTES / (1024 * 1024)
      )} MB.`
    );
  }
}

export interface ConnectionValidationResult {
  valid: boolean;
  reason?: string;
  createsCycle?: boolean;
  warning?: string;
}

/**
 * Validates a proposed directed edge A -> B (B depends on A).
 * - Blocks self-loops (A -> A)
 * - Blocks duplicate directed edges (A -> B already exists)
 * - Blocks connections to/from Group containers or missing nodes
 * - Allows cycles while flagging a deterministic cycle warning
 */
export function validateConnection(
  sourceId: string | null | undefined,
  targetId: string | null | undefined,
  nodes: GraphNode[],
  edges: GraphEdge[]
): ConnectionValidationResult {
  if (!sourceId || !targetId) {
    return { valid: false, reason: 'Both source and target components are required.' };
  }

  if (sourceId === targetId) {
    return { valid: false, reason: 'A component cannot depend on itself.' };
  }

  const sourceNode = nodes.find((n) => n.id === sourceId);
  const targetNode = nodes.find((n) => n.id === targetId);

  if (!sourceNode || !targetNode) {
    return { valid: false, reason: 'One or both connected components no longer exist.' };
  }

  if (
    sourceNode.type === 'groupNode' ||
    sourceNode.data.isGroup ||
    targetNode.type === 'groupNode' ||
    targetNode.data.isGroup
  ) {
    return {
      valid: false,
      reason: 'Connect individual components rather than group containers.',
    };
  }

  const duplicate = edges.some(
    (e) => e.source === sourceId && e.target === targetId
  );
  if (duplicate) {
    return {
      valid: false,
      reason: `Dependency "${sourceNode.data.label} → ${targetNode.data.label}" already exists.`,
    };
  }

  // Check whether adding source -> target closes a directed cycle
  // A cycle forms iff sourceId is already reachable downstream from targetId.
  const targetDownstream = findDownstreamDependents(nodes, edges, targetId);
  const createsCycle = targetDownstream.allIds.includes(sourceId);

  if (createsCycle) {
    return {
      valid: true,
      createsCycle: true,
      warning: `Cycle created: "${targetNode.data.label}" already reaches "${sourceNode.data.label}".`,
    };
  }

  return { valid: true, createsCycle: false };
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampCriticalityScore(value: number): CriticalityScore {
  const rounded = Math.round(clampNumber(value, 1, 5));
  return rounded as CriticalityScore;
}

const VALID_HEALTH: ComponentHealth[] = ['healthy', 'warning', 'failed'];
const VALID_DEP_TYPES: DependencyType[] = [
  'sync',
  'async',
  'data',
  'physical',
  'operational',
];
const VALID_DOMAINS: ProjectDomain[] = [
  'software',
  'operations',
  'supply-chain',
  'infrastructure',
  'healthcare',
  'education',
  'cloud',
];

/**
 * Upgrades Phase 1 or imported nodes into full Phase 2 normalized nodes
 * with safe defaults and clamped numeric fields.
 */
export function normalizeGraphNode(node: GraphNode): GraphNode {
  const isGroup = node.type === 'groupNode' || Boolean(node.data?.isGroup);
  const health: ComponentHealth = VALID_HEALTH.includes(node.data?.health)
    ? node.data.health
    : 'healthy';

  const criticalityScore: CriticalityScore =
    typeof node.data?.criticalityScore === 'number'
      ? clampCriticalityScore(node.data.criticalityScore)
      : criticalityLevelToScore(node.data?.criticality);

  const criticality = scoreToCriticalityLevel(criticalityScore);

  return {
    id: node.id,
    type: isGroup ? 'groupNode' : 'systemNode',
    position: {
      x: Number.isFinite(node.position?.x) ? node.position.x : 0,
      y: Number.isFinite(node.position?.y) ? node.position.y : 0,
    },
    parentId: node.parentId,
    extent: node.parentId ? 'parent' : undefined,
    width: node.width,
    height: node.height,
    style: node.style ? { ...node.style } : undefined,
    data: {
      ...node.data,
      label:
        typeof node.data?.label === 'string' && node.data.label.trim()
          ? sanitizeImportText(node.data.label, 120, isGroup ? 'Component Group' : 'Unnamed Component')
          : isGroup
          ? 'Component Group'
          : 'Unnamed Component',
      category: normalizeNodeCategory(node.data?.category),
      health,
      criticality,
      criticalityScore,
      description: sanitizeImportText(node.data?.description, 500, ''),
      owner: typeof node.data?.owner === 'string' ? sanitizeImportText(node.data.owner, 80) : undefined,
      region: typeof node.data?.region === 'string' ? sanitizeImportText(node.data.region, 80) : undefined,
      capacity: typeof node.data?.capacity === 'string' ? sanitizeImportText(node.data.capacity, 80) : undefined,
      failureProbability: clampNumber(
        typeof node.data?.failureProbability === 'number'
          ? node.data.failureProbability
          : criticalityScore >= 4
          ? 2
          : 5,
        0,
        100
      ),
      recoveryTimeMinutes: clampNumber(
        typeof node.data?.recoveryTimeMinutes === 'number'
          ? node.data.recoveryTimeMinutes
          : 30,
        0,
        100_000
      ),
      operationalCostPerHour: clampNumber(
        typeof node.data?.operationalCostPerHour === 'number'
          ? node.data.operationalCostPerHour
          : 150,
        0,
        10_000_000
      ),
      tags: Array.isArray(node.data?.tags)
        ? node.data.tags
            .filter((t): t is string => typeof t === 'string')
            .slice(0, 20)
            .map((t) => sanitizeImportText(t, 40))
            .filter(Boolean)
        : [],
      customMetadata: sanitizeImportMetadata(node.data?.customMetadata),
      isGroup,
    },
  };
}

export function normalizeGraphEdge(edge: GraphEdge): GraphEdge {
  const dependencyType: DependencyType =
    edge.data?.dependencyType && VALID_DEP_TYPES.includes(edge.data.dependencyType)
      ? edge.data.dependencyType
      : 'sync';

  const strengthScore: CriticalityScore =
    typeof edge.data?.strengthScore === 'number'
      ? clampCriticalityScore(edge.data.strengthScore)
      : criticalityLevelToScore(edge.data?.strength);

  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: 'dependencyEdge',
    label: sanitizeImportText(edge.label, 80, ''),
    animated: Boolean(edge.animated),
    data: {
      dependencyType,
      strength: scoreToCriticalityLevel(strengthScore),
      strengthScore,
      propagationProbability: clampNumber(
        typeof edge.data?.propagationProbability === 'number'
          ? edge.data.propagationProbability
          : strengthScore >= 4
          ? 85
          : 50,
        0,
        100
      ),
      propagationDelayMinutes: clampNumber(
        typeof edge.data?.propagationDelayMinutes === 'number'
          ? edge.data.propagationDelayMinutes
          : dependencyType === 'async'
          ? 5
          : 0,
        0,
        100_000
      ),
      required: edge.data?.required !== undefined ? Boolean(edge.data.required) : true,
      description: sanitizeImportText(edge.data?.description, 300, ''),
    },
  };
}

export function normalizeProject(project: Project): Project {
  const nodes = (project.nodes ?? []).map(normalizeGraphNode);
  const nodeIds = new Set(nodes.map((n) => n.id));
  const seenEdges = new Set<string>();

  const edges: GraphEdge[] = [];
  for (const rawEdge of project.edges ?? []) {
    if (!nodeIds.has(rawEdge.source) || !nodeIds.has(rawEdge.target)) continue;
    if (rawEdge.source === rawEdge.target) continue;
    const key = `${rawEdge.source}->${rawEdge.target}`;
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    edges.push(normalizeGraphEdge(rawEdge));
  }

  return {
    ...project,
    domain: VALID_DOMAINS.includes(project.domain) ? project.domain : 'software',
    nodes,
    edges,
  };
}

export function serializeProjectExportV2(
  project: Project,
  snapshots?: ProjectSnapshot[]
): string {
  const payload: ProjectExportV2 = {
    schemaVersion: CURRENT_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    application: 'ChainReaction',
    project: normalizeProject(project),
    snapshots: snapshots && snapshots.length > 0 ? snapshots : undefined,
  };
  return JSON.stringify(payload, null, 2);
}

export interface ParsedImportResult {
  schemaVersion: number;
  projects: Project[];
  warnings: string[];
}

function validateRawProjectObject(raw: unknown, index: number): {
  project: Project;
  warnings: string[];
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Project at index ${index} is not a valid object.`);
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    throw new Error(`Project at index ${index} is missing a valid "name" string.`);
  }
  if (!Array.isArray(obj.nodes)) {
    throw new Error(`Project "${obj.name}" is missing a valid "nodes" array.`);
  }
  if (!Array.isArray(obj.edges)) {
    throw new Error(`Project "${obj.name}" is missing a valid "edges" array.`);
  }
  if (obj.nodes.length > MAX_IMPORT_NODES_PER_PROJECT) {
    throw new Error(
      `Project "${obj.name}" exceeds maximum allowed node limit (${MAX_IMPORT_NODES_PER_PROJECT}).`
    );
  }
  if (obj.edges.length > MAX_IMPORT_EDGES_PER_PROJECT) {
    throw new Error(
      `Project "${obj.name}" exceeds maximum allowed edge limit (${MAX_IMPORT_EDGES_PER_PROJECT}).`
    );
  }

  const warnings: string[] = [];
  const nodeIds = new Set<string>();

  for (let i = 0; i < obj.nodes.length; i += 1) {
    const n = obj.nodes[i] as Record<string, unknown>;
    if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !n.id.trim()) {
      throw new Error(`Node #${i + 1} in "${obj.name}" is missing a valid string "id".`);
    }
    if (nodeIds.has(n.id)) {
      throw new Error(`Duplicate node id "${n.id}" found in "${obj.name}".`);
    }
    const pos = n.position as Record<string, unknown> | undefined;
    if (
      !pos ||
      typeof pos.x !== 'number' ||
      typeof pos.y !== 'number' ||
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y)
    ) {
      throw new Error(
        `Node "${n.id}" in "${obj.name}" has invalid coordinates (position.x / position.y).`
      );
    }
    if (!n.data || typeof n.data !== 'object') {
      throw new Error(`Node "${n.id}" in "${obj.name}" is missing its "data" object.`);
    }
    nodeIds.add(n.id);
  }

  for (let i = 0; i < obj.edges.length; i += 1) {
    const e = obj.edges[i] as Record<string, unknown>;
    if (
      !e ||
      typeof e !== 'object' ||
      typeof e.source !== 'string' ||
      typeof e.target !== 'string'
    ) {
      throw new Error(
        `Edge #${i + 1} in "${obj.name}" is missing valid "source" or "target" IDs.`
      );
    }
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) {
      warnings.push(
        `Skipped dangling edge "${e.source} → ${e.target}" referencing missing nodes.`
      );
    }
    if (e.source === e.target) {
      warnings.push(`Skipped invalid self-loop edge on "${e.source}".`);
    }
  }

  const now = new Date().toISOString();
  const normalized = normalizeProject({
    id: createId('proj'),
    name: obj.name.trim(),
    description: typeof obj.description === 'string' ? obj.description : '',
    domain: (obj.domain as ProjectDomain) || 'software',
    templateId: typeof obj.templateId === 'string' ? obj.templateId : undefined,
    nodes: obj.nodes as GraphNode[],
    edges: (obj.edges as GraphEdge[]).map((e) => ({
      ...e,
      id: typeof e.id === 'string' && e.id.trim() ? e.id : createId('edge'),
    })),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: now,
    version: typeof obj.version === 'number' && obj.version >= 1 ? obj.version : 1,
  });

  return { project: normalized, warnings };
}

/**
 * Strictly parses and validates ChainReaction JSON exports (schema v1 or v2,
 * single project or multi-project workspace backup). Rejects malformed payloads.
 */
export function parseAndValidateImport(rawJson: string): ParsedImportResult {
  if (rawJson.length > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Import payload exceeds the maximum allowed size of 2 MB.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson, (key, value) => {
      if (FORBIDDEN_JSON_KEYS.has(key)) return undefined;
      return value;
    });
  } catch {
    throw new Error('Malformed JSON file: unable to parse syntax.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid ChainReaction import: root payload must be a JSON object.');
  }

  const envelope = parsed as Record<string, unknown>;
  const schemaVersion =
    typeof envelope.schemaVersion === 'number' ? envelope.schemaVersion : 1;

  if (schemaVersion > CURRENT_EXPORT_SCHEMA_VERSION || schemaVersion < 1) {
    throw new Error(
      `Unsupported schemaVersion (${schemaVersion}). Supported versions: 1–${CURRENT_EXPORT_SCHEMA_VERSION}.`
    );
  }

  let rawList: unknown[] = [];
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (Array.isArray(envelope.projects)) {
    rawList = envelope.projects;
  } else if (envelope.project && typeof envelope.project === 'object') {
    rawList = [envelope.project];
  } else if (
    typeof envelope.name === 'string' &&
    Array.isArray(envelope.nodes) &&
    Array.isArray(envelope.edges)
  ) {
    rawList = [envelope];
  } else {
    throw new Error(
      'Invalid ChainReaction schema: expected "project" object or "projects" array.'
    );
  }

  if (rawList.length === 0) {
    throw new Error('Import file contains zero projects.');
  }
  if (rawList.length > MAX_IMPORT_PROJECTS) {
    throw new Error(
      `Import file contains ${rawList.length} projects (maximum allowed: ${MAX_IMPORT_PROJECTS}).`
    );
  }

  const projects: Project[] = [];
  const warnings: string[] = [];

  rawList.forEach((rawProj, index) => {
    const validated = validateRawProjectObject(rawProj, index);
    projects.push(validated.project);
    warnings.push(...validated.warnings);
  });

  return {
    schemaVersion,
    projects,
    warnings,
  };
}
