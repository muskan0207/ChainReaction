import { SYSTEM_TEMPLATES } from '../features/templates/templatesData';
import {
  activityRepository,
  projectRepository,
  scenarioRepository,
  simulationRunRepository,
  snapshotRepository,
  STORAGE_KEYS,
} from '../repositories/localStorageRepository';
import type {
  ActivityAction,
  ActivityEvent,
  GraphEdge,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
  SystemTemplate,
} from '../types';
import { createId } from '../utils/id';
import {
  CURRENT_EXPORT_SCHEMA_VERSION,
  normalizeGraphEdge,
  normalizeGraphNode,
  normalizeProject,
  parseAndValidateImport,
  serializeProjectExportV2,
} from './graphValidation';

function cloneTemplateGraph(template: SystemTemplate): {
  nodes: GraphNode[];
  edges: GraphEdge[];
} {
  const idMap = new Map<string, string>();
  const nodes: GraphNode[] = template.nodes.map((node) => {
    const nextId = createId('node');
    idMap.set(node.id, nextId);
    return normalizeGraphNode({
      ...node,
      id: nextId,
      position: { ...node.position },
      data: {
        ...node.data,
        tags: node.data.tags ? [...node.data.tags] : undefined,
        customMetadata: node.data.customMetadata
          ? { ...node.data.customMetadata }
          : undefined,
      },
    });
  });

  const edges: GraphEdge[] = template.edges
    .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
    .map((edge) =>
      normalizeGraphEdge({
        ...edge,
        id: createId('edge'),
        source: idMap.get(edge.source)!,
        target: idMap.get(edge.target)!,
        data: edge.data ? { ...edge.data } : undefined,
      })
    );

  return { nodes, edges };
}

function recordActivity(
  action: ActivityAction,
  projectName: string,
  details: string,
  projectId?: string
): ActivityEvent {
  return activityRepository.append({
    id: createId('act'),
    action,
    projectId,
    projectName,
    details,
    timestamp: new Date().toISOString(),
  });
}

export const projectService = {
  ensureInitialSeed(): Project[] {
    const existing = projectRepository.findAll().map(normalizeProject);
    const alreadySeeded = window.localStorage.getItem(STORAGE_KEYS.SEEDED) === 'true';

    if (existing.length > 0 || alreadySeeded) {
      if (existing.length > 0) {
        projectRepository.saveAll(existing);
      }
      return existing;
    }

    const ecommerceTpl = SYSTEM_TEMPLATES[0];
    const supplyTpl = SYSTEM_TEMPLATES[3];
    const now = Date.now();

    const starterProjects: Project[] = [ecommerceTpl, supplyTpl].map((tpl, idx) => {
      const { nodes, edges } = cloneTemplateGraph(tpl);
      const iso = new Date(now - idx * 3600_000 * 6).toISOString();
      return {
        id: createId('proj'),
        name: tpl.name,
        description: tpl.description,
        domain: tpl.domain,
        templateId: tpl.id,
        nodes,
        edges,
        createdAt: iso,
        updatedAt: iso,
        version: 1,
      };
    });

    projectRepository.saveAll(starterProjects);
    window.localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    return projectRepository.findAll().map(normalizeProject);
  },

  listProjects(): Project[] {
    return projectRepository.findAll().map(normalizeProject);
  },

  getProject(id: string): Project | null {
    const found = projectRepository.findById(id);
    return found ? normalizeProject(found) : null;
  },

  createBlankProject(input: {
    name: string;
    description: string;
    domain: ProjectDomain;
  }): { project: Project; event: ActivityEvent } {
    const now = new Date().toISOString();
    const project = normalizeProject({
      id: createId('proj'),
      name: input.name.trim() || 'Untitled System',
      description: input.description.trim() || 'Custom dependency model.',
      domain: input.domain,
      nodes: [
        {
          id: createId('node'),
          type: 'systemNode',
          position: { x: 260, y: 180 },
          data: {
            label: 'Primary Entry Component',
            category:
              input.domain === 'supply-chain' ? 'supplier' : 'api-service',
            health: 'healthy',
            criticality: 'critical',
            criticalityScore: 5,
            failureProbability: 1.5,
            recoveryTimeMinutes: 15,
            operationalCostPerHour: 240,
            description:
              'Starting component. Drag additional nodes from the Component Library and draw directed edges.',
            tags: ['entry-point'],
            customMetadata: {},
          },
        },
      ],
      edges: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    });

    projectRepository.save(project);
    const event = recordActivity(
      'project_created',
      project.name,
      `Created new ${project.domain} project`,
      project.id
    );
    return { project, event };
  },

  createFromTemplate(
    templateId: string,
    customName?: string
  ): { project: Project; event: ActivityEvent } | null {
    const template = SYSTEM_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return null;

    const now = new Date().toISOString();
    const { nodes, edges } = cloneTemplateGraph(template);
    const project = normalizeProject({
      id: createId('proj'),
      name: customName?.trim() || template.name,
      description: template.description,
      domain: template.domain,
      templateId: template.id,
      nodes,
      edges,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });

    projectRepository.save(project);
    const event = recordActivity(
      'template_instantiated',
      project.name,
      `Created from template (${nodes.length} nodes, ${edges.length} edges)`,
      project.id
    );
    return { project, event };
  },

  updateProjectGraph(
    projectId: string,
    nodes: GraphNode[],
    edges: GraphEdge[],
    logActivity = false
  ): { project: Project; event?: ActivityEvent } | null {
    const existing = projectRepository.findById(projectId);
    if (!existing) return null;

    const updated = normalizeProject({
      ...existing,
      nodes,
      edges,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    });
    projectRepository.save(updated);

    let event: ActivityEvent | undefined;
    if (logActivity) {
      event = recordActivity(
        'project_updated',
        updated.name,
        `Saved topology (${updated.nodes.length} components, ${updated.edges.length} dependencies)`,
        updated.id
      );
    }
    return { project: updated, event };
  },

  updateProjectMetadata(
    projectId: string,
    patch: { name?: string; description?: string; domain?: ProjectDomain }
  ): { project: Project; event: ActivityEvent } | null {
    const existing = projectRepository.findById(projectId);
    if (!existing) return null;

    const updated = normalizeProject({
      ...existing,
      name: patch.name?.trim() || existing.name,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      domain: patch.domain ?? existing.domain,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    });
    projectRepository.save(updated);

    const event = recordActivity(
      'project_renamed',
      updated.name,
      `Updated project metadata (${updated.domain})`,
      updated.id
    );
    return { project: updated, event };
  },

  renameProject(
    projectId: string,
    name: string,
    description?: string
  ): { project: Project; event: ActivityEvent } | null {
    return this.updateProjectMetadata(projectId, { name, description });
  },

  duplicateProject(projectId: string): { project: Project; event: ActivityEvent } | null {
    const existing = projectRepository.findById(projectId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const idMap = new Map<string, string>();
    for (const node of existing.nodes) {
      idMap.set(node.id, createId('node'));
    }

    const nodes: GraphNode[] = existing.nodes.map((node) => ({
      ...node,
      id: idMap.get(node.id)!,
      parentId: node.parentId ? idMap.get(node.parentId) : undefined,
      position: { ...node.position },
      style: node.style ? { ...node.style } : undefined,
      data: {
        ...node.data,
        tags: node.data.tags ? [...node.data.tags] : undefined,
        customMetadata: node.data.customMetadata
          ? { ...node.data.customMetadata }
          : undefined,
      },
    }));

    const edges: GraphEdge[] = existing.edges
      .filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({
        ...e,
        id: createId('edge'),
        source: idMap.get(e.source)!,
        target: idMap.get(e.target)!,
        data: e.data ? { ...e.data } : undefined,
      }));

    const copy = normalizeProject({
      ...existing,
      id: createId('proj'),
      name: `${existing.name} (Copy)`,
      nodes,
      edges,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });

    projectRepository.save(copy);
    const event = recordActivity(
      'project_duplicated',
      copy.name,
      `Duplicated from "${existing.name}"`,
      copy.id
    );
    return { project: copy, event };
  },

  deleteProject(projectId: string): { deleted: boolean; event?: ActivityEvent } {
    const existing = projectRepository.findById(projectId);
    if (!existing) return { deleted: false };

    const deleted = projectRepository.delete(projectId);
    if (!deleted) return { deleted: false };

    snapshotRepository.deleteByProjectId(projectId);
    scenarioRepository.deleteByProjectId(projectId);
    simulationRunRepository.deleteByProjectId(projectId);

    const event = recordActivity(
      'project_deleted',
      existing.name,
      `Removed project (${existing.nodes.length} components)`,
      existing.id
    );
    return { deleted: true, event };
  },

  // --- Named Snapshots ---

  listSnapshots(projectId: string): ProjectSnapshot[] {
    return snapshotRepository.findByProjectId(projectId);
  },

  createSnapshot(
    projectId: string,
    name: string,
    description?: string,
    overrideGraph?: { nodes: GraphNode[]; edges: GraphEdge[] }
  ): { snapshot: ProjectSnapshot; event: ActivityEvent } | null {
    const project = this.getProject(projectId);
    if (!project) return null;

    const nodes = overrideGraph
      ? overrideGraph.nodes.map(normalizeGraphNode)
      : project.nodes;
    const edges = overrideGraph
      ? overrideGraph.edges.map(normalizeGraphEdge)
      : project.edges;

    const snapshot: ProjectSnapshot = {
      id: createId('snap'),
      projectId: project.id,
      name: name.trim() || `Snapshot v${project.version}`,
      description: description?.trim() || undefined,
      createdAt: new Date().toISOString(),
      nodeCount: nodes.filter((n) => n.type !== 'groupNode').length,
      edgeCount: edges.length,
      nodes,
      edges,
    };

    snapshotRepository.save(snapshot);
    const event = recordActivity(
      'snapshot_created',
      project.name,
      `Saved snapshot "${snapshot.name}" (${snapshot.nodeCount} nodes, ${snapshot.edgeCount} edges)`,
      project.id
    );
    return { snapshot, event };
  },

  restoreSnapshot(
    projectId: string,
    snapshotId: string
  ): { project: Project; snapshot: ProjectSnapshot; event: ActivityEvent } | null {
    const project = this.getProject(projectId);
    const snapshot = snapshotRepository.findById(snapshotId);
    if (!project || !snapshot || snapshot.projectId !== projectId) return null;

    const updated = normalizeProject({
      ...project,
      nodes: snapshot.nodes,
      edges: snapshot.edges,
      updatedAt: new Date().toISOString(),
      version: project.version + 1,
    });
    projectRepository.save(updated);

    const event = recordActivity(
      'snapshot_restored',
      updated.name,
      `Restored snapshot "${snapshot.name}"`,
      updated.id
    );
    return { project: updated, snapshot, event };
  },

  deleteSnapshot(snapshotId: string): boolean {
    return snapshotRepository.delete(snapshotId);
  },

  // --- Versioned Import / Export ---

  exportSingleProject(projectId: string): { json: string; event: ActivityEvent } | null {
    const project = this.getProject(projectId);
    if (!project) return null;
    const snapshots = snapshotRepository.findByProjectId(projectId);
    const json = serializeProjectExportV2(project, snapshots);
    const event = recordActivity(
      'data_exported',
      project.name,
      `Exported schema v${CURRENT_EXPORT_SCHEMA_VERSION} JSON (${project.nodes.length} nodes)`,
      project.id
    );
    return { json, event };
  },

  exportWorkspacePayload(): { json: string; event: ActivityEvent } {
    const projects = this.listProjects();
    const payload = {
      schemaVersion: CURRENT_EXPORT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      application: 'ChainReaction',
      projects,
    };
    const event = recordActivity(
      'data_exported',
      'Local Workspace',
      `Exported ${projects.length} project${projects.length === 1 ? '' : 's'} (schema v${CURRENT_EXPORT_SCHEMA_VERSION})`
    );
    return { json: JSON.stringify(payload, null, 2), event };
  },

  importWorkspacePayload(rawJson: string): {
    importedCount: number;
    importedProjects: Project[];
    projects: Project[];
    warnings: string[];
    event: ActivityEvent;
  } {
    const { projects: incoming, warnings, schemaVersion } =
      parseAndValidateImport(rawJson);

    const existing = this.listProjects();
    const merged = [...incoming, ...existing];
    projectRepository.saveAll(merged);

    const event = recordActivity(
      'data_imported',
      incoming.length === 1 ? incoming[0].name : 'Local Workspace',
      `Imported ${incoming.length} project${incoming.length === 1 ? '' : 's'} (schema v${schemaVersion})`
    );

    return {
      importedCount: incoming.length,
      importedProjects: incoming,
      projects: this.listProjects(),
      warnings,
      event,
    };
  },

  restoreStarterProjects(): { projects: Project[]; event: ActivityEvent } {
    window.localStorage.removeItem(STORAGE_KEYS.SEEDED);
    const existing = this.listProjects();
    const starterTpls = [SYSTEM_TEMPLATES[0], SYSTEM_TEMPLATES[3]];
    const now = new Date().toISOString();

    const created: Project[] = starterTpls.map((tpl) => {
      const { nodes, edges } = cloneTemplateGraph(tpl);
      return normalizeProject({
        id: createId('proj'),
        name: tpl.name,
        description: tpl.description,
        domain: tpl.domain,
        templateId: tpl.id,
        nodes,
        edges,
        createdAt: now,
        updatedAt: now,
        version: 1,
      });
    });

    projectRepository.saveAll([...created, ...existing]);
    window.localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');

    const event = recordActivity(
      'template_instantiated',
      'Starter Projects',
      `Restored ${created.length} sample architectures`
    );
    return { projects: this.listProjects(), event };
  },

  clearAllLocalData(): void {
    projectRepository.clear();
    snapshotRepository.clear();
    scenarioRepository.clear();
    simulationRunRepository.clear();
    activityRepository.clear();
    window.localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
  },
};
