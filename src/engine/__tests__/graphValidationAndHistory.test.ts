import { describe, expect, it } from 'vitest';
import {
  MAX_IMPORT_FILE_BYTES,
  parseAndValidateImport,
  serializeProjectExportV2,
  validateConnection,
  validateImportFileSize,
} from '../../services/graphValidation';
import { useSimulationStore } from '../../stores/useSimulationStore';
import type { GraphEdge, GraphNode, Project } from '../../types';
import { computeAutoLayout } from '../autoLayout';
import {
  canRedoHistory,
  canUndoHistory,
  createGraphHistory,
  pushGraphHistory,
  redoGraphHistory,
  undoGraphHistory,
} from '../historyManager';

const baseNodes: GraphNode[] = [
  {
    id: 'n1',
    type: 'systemNode',
    position: { x: 100, y: 100 },
    data: {
      label: 'API Gateway',
      category: 'api-service',
      health: 'healthy',
      criticality: 'critical',
      criticalityScore: 5,
      failureProbability: 1,
      recoveryTimeMinutes: 15,
      operationalCostPerHour: 300,
      description: 'Primary ingress',
      tags: ['edge'],
      customMetadata: { tier: '0' },
    },
  },
  {
    id: 'n2',
    type: 'systemNode',
    position: { x: 400, y: 100 },
    data: {
      label: 'Orders DB',
      category: 'database',
      health: 'healthy',
      criticality: 'critical',
      criticalityScore: 5,
      failureProbability: 1,
      recoveryTimeMinutes: 45,
      operationalCostPerHour: 450,
      description: 'Primary Postgres',
      tags: ['ledger'],
      customMetadata: {},
    },
  },
  {
    id: 'g1',
    type: 'groupNode',
    position: { x: 50, y: 50 },
    style: { width: 420, height: 220 },
    data: {
      label: 'Core Group',
      category: 'custom-component',
      health: 'healthy',
      criticality: 'medium',
      criticalityScore: 3,
      description: '',
      isGroup: true,
    },
  },
];

const baseEdges: GraphEdge[] = [
  {
    id: 'e1',
    source: 'n1',
    target: 'n2',
    type: 'dependencyEdge',
    label: 'SQL',
    data: {
      dependencyType: 'data',
      strength: 'critical',
      strengthScore: 5,
      propagationProbability: 95,
      propagationDelayMinutes: 0,
      required: true,
    },
  },
];

describe('connection validation', () => {
  it('blocks self-loops, duplicates, and group container endpoints', () => {
    expect(validateConnection('n1', 'n1', baseNodes, baseEdges).valid).toBe(false);
    expect(validateConnection('n1', 'n2', baseNodes, baseEdges).valid).toBe(false);
    expect(validateConnection('g1', 'n2', baseNodes, baseEdges).valid).toBe(false);
    expect(validateConnection('n1', 'missing', baseNodes, baseEdges).valid).toBe(false);
  });

  it('allows cycle-creating connections while emitting a deterministic cycle warning', () => {
    const res = validateConnection('n2', 'n1', baseNodes, baseEdges);
    expect(res.valid).toBe(true);
    expect(res.createsCycle).toBe(true);
    expect(res.warning).toContain('Cycle created');
  });
});

describe('schema v2 export and validated import', () => {
  const sampleProject: Project = {
    id: 'proj_1',
    name: 'Payment Backbone',
    description: 'Core payment dependencies',
    domain: 'software',
    nodes: baseNodes.slice(0, 2),
    edges: baseEdges,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 2,
  };

  it('serializes schema v2 JSON and round-trips cleanly through parseAndValidateImport', () => {
    const json = serializeProjectExportV2(sampleProject);
    const parsed = parseAndValidateImport(json);
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.projects[0].name).toBe('Payment Backbone');
    expect(parsed.projects[0].nodes).toHaveLength(2);
    expect(parsed.projects[0].edges).toHaveLength(1);
    expect(parsed.projects[0].nodes[0].data.criticalityScore).toBe(5);
  });

  it('rejects malformed JSON and invalid project schemas gracefully', () => {
    expect(() => parseAndValidateImport('{ bad json')).toThrow(/Malformed JSON/i);
    expect(() => parseAndValidateImport(JSON.stringify({ schemaVersion: 99, projects: [] }))).toThrow(
      /Unsupported schemaVersion/i
    );
    expect(() =>
      parseAndValidateImport(
        JSON.stringify({
          schemaVersion: 2,
          project: {
            name: 'Broken Coords',
            nodes: [{ id: 'x', position: { x: 'nan', y: 0 }, data: {} }],
            edges: [],
          },
        })
      )
    ).toThrow(/invalid coordinates/i);
    expect(() =>
      parseAndValidateImport(
        JSON.stringify({
          schemaVersion: 2,
          project: {
            name: 'Duplicate Node IDs',
            nodes: [
              { id: 'dup', position: { x: 0, y: 0 }, data: { label: 'A' } },
              { id: 'dup', position: { x: 10, y: 10 }, data: { label: 'B' } },
            ],
            edges: [],
          },
        })
      )
    ).toThrow(/Duplicate node id/i);
  });

  it('rejects oversized import files and excessive node arrays', () => {
    expect(() =>
      validateImportFileSize({ name: 'huge.json', size: MAX_IMPORT_FILE_BYTES + 1 })
    ).toThrow(/maximum allowed size/i);
    expect(() =>
      validateImportFileSize({ name: 'ok.json', size: MAX_IMPORT_FILE_BYTES })
    ).not.toThrow();

    const tooManyNodes = Array.from({ length: 1001 }, (_, i) => ({
      id: `n_${i}`,
      position: { x: i, y: 0 },
      data: { label: `Node ${i}` },
    }));
    expect(() =>
      parseAndValidateImport(
        JSON.stringify({
          schemaVersion: 2,
          project: { name: 'Too Large', nodes: tooManyNodes, edges: [] },
        })
      )
    ).toThrow(/maximum allowed node limit/i);
  });

  it('stamps projectVersion onto executed simulation results', () => {
    const versionedProject: Project = { ...sampleProject, version: 7 };
    const result = useSimulationStore.getState().executeSimulation(
      versionedProject,
      {
        projectId: versionedProject.id,
        scenarioName: 'Version Audit Run',
        triggerNodeIds: ['n1'],
        failureMode: 'complete-outage',
        severity: 1,
        mode: 'deterministic',
        seed: 42,
        includeRecovery: true,
        redundancyProtection: true,
      },
      false
    );
    expect(result.projectVersion).toBe(7);
  });
});

describe('undo/redo history manager state transitions', () => {
  it('restores deleted nodes AND their connected edges atomically on undo and reapplies on redo', () => {
    const initialNodes = baseNodes.slice(0, 2);
    let history = createGraphHistory(initialNodes, baseEdges);
    expect(canUndoHistory(history)).toBe(false);
    expect(canRedoHistory(history)).toBe(false);

    // Delete n2 + its connected edge e1
    history = pushGraphHistory(history, [initialNodes[0]], [], 'Delete n2');
    expect(history.present.nodes).toHaveLength(1);
    expect(history.present.edges).toHaveLength(0);
    expect(canUndoHistory(history)).toBe(true);

    // Undo deletion -> both n2 and e1 must be restored
    history = undoGraphHistory(history);
    expect(history.present.nodes).toHaveLength(2);
    expect(history.present.edges).toHaveLength(1);
    expect(history.present.edges[0].id).toBe('e1');
    expect(canRedoHistory(history)).toBe(true);

    // Redo deletion -> n2 and e1 removed again
    history = redoGraphHistory(history);
    expect(history.present.nodes).toHaveLength(1);
    expect(history.present.edges).toHaveLength(0);
    expect(canRedoHistory(history)).toBe(false);
  });

  it('clears redo future when a new mutation is pushed after undo', () => {
    let history = createGraphHistory([baseNodes[0]], []);
    history = pushGraphHistory(history, baseNodes.slice(0, 2), baseEdges, 'Add n2');
    history = undoGraphHistory(history);
    expect(canRedoHistory(history)).toBe(true);

    history = pushGraphHistory(history, [baseNodes[0]], [], 'New branch');
    expect(canRedoHistory(history)).toBe(false);
  });
});

describe('Dagre automatic layout', () => {
  it('positions connected nodes cleanly left-to-right and top-to-bottom', () => {
    const lr = computeAutoLayout(baseNodes.slice(0, 2), baseEdges, 'LR');
    expect(lr[0].position.x).toBeLessThan(lr[1].position.x);

    const tb = computeAutoLayout(baseNodes.slice(0, 2), baseEdges, 'TB');
    expect(tb[0].position.y).toBeLessThan(tb[1].position.y);
  });
});
