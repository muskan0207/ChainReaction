import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
  type OnSelectionChangeParams,
  type Viewport,
} from '@xyflow/react';
import { FolderGit2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { computeAutoLayout, type LayoutDirection } from '../engine/autoLayout';
import {
  computeGraphIntelligence,
  findDownstreamDependents,
  findUpstreamDependencies,
} from '../engine/graphIntelligence';
import {
  canRedoHistory,
  canUndoHistory,
  createGraphHistory,
  pushGraphHistory,
  redoGraphHistory,
  undoGraphHistory,
  type GraphHistoryState,
} from '../engine/historyManager';
import {
  CanvasContextMenu,
  type ContextMenuState,
} from '../features/workspace/CanvasContextMenu';
import { ComponentLibraryPanel } from '../features/workspace/ComponentLibraryPanel';
import {
  DependencyEdge,
  type DependencyFlowEdge,
} from '../features/workspace/DependencyEdge';
import { GraphIntelligencePanel } from '../features/workspace/GraphIntelligencePanel';
import { GroupNode, type GroupFlowNode } from '../features/workspace/GroupNode';
import { PropertiesInspector } from '../features/workspace/PropertiesInspector';
import { SystemNode, type SystemFlowNode } from '../features/workspace/SystemNode';
import {
  KeyboardShortcutsModal,
  NodeSearchPalette,
  ProjectMetadataModal,
  ProjectSnapshotsModal,
  WorkspaceOnboardingBanner,
} from '../features/workspace/WorkspaceModals';
import { WorkspaceSimulationDock } from '../features/workspace/WorkspaceSimulationDock';
import { WorkspaceStatusBar } from '../features/workspace/WorkspaceStatusBar';
import { WorkspaceToolbar } from '../features/workspace/WorkspaceToolbar';
import { AiAssistantPanel } from '../features/ai/AiAssistantPanel';
import {
  normalizeGraphEdge,
  normalizeGraphNode,
  validateConnection,
  validateImportFileSize,
} from '../services/graphValidation';
import { CollaborationOverlay } from '../features/workspace/CollaborationOverlay';
import { useAuthStore } from '../stores/useAuthStore';
import { useCollaborationStore } from '../stores/useCollaborationStore';
import { useProjectStore } from '../stores/useProjectStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useSimulationStore } from '../stores/useSimulationStore';
import {
  useWorkspaceStore,
  type CanvasHighlightMode,
} from '../stores/useWorkspaceStore';
import type {
  ComponentCatalogItem,
  CriticalityScore,
  DependencyType,
  GraphEdge,
  GraphHealthWarning,
  GraphNode,
  Project,
  ProjectDomain,
  ProjectSnapshot,
} from '../types';
import { scoreToCriticalityLevel } from '../utils/cn';
import { createId } from '../utils/id';

type WorkspaceFlowNode = SystemFlowNode | GroupFlowNode;

const NODE_TYPES = {
  systemNode: SystemNode,
  groupNode: GroupNode,
};
const EDGE_TYPES = { dependencyEdge: DependencyEdge };

function toFlowNodes(nodes: GraphNode[]): WorkspaceFlowNode[] {
  // Ensure parent group nodes always precede child nodes for React Flow rendering
  const sorted = [...nodes].sort((a, b) => {
    const aGroup = a.type === 'groupNode' || a.data.isGroup ? 0 : 1;
    const bGroup = b.type === 'groupNode' || b.data.isGroup ? 0 : 1;
    return aGroup - bGroup;
  });

  return sorted.map((n) => {
    const isGroup = n.type === 'groupNode' || Boolean(n.data.isGroup);
    return {
      id: n.id,
      type: isGroup ? 'groupNode' : 'systemNode',
      position: { ...n.position },
      parentId: n.parentId,
      extent: n.parentId ? 'parent' : undefined,
      style: n.style ? { ...n.style } : undefined,
      width: n.width,
      height: n.height,
      data: { ...n.data },
    } as WorkspaceFlowNode;
  });
}

function toFlowEdges(edges: GraphEdge[]): DependencyFlowEdge[] {
  return edges.map((e) => {
    const norm = normalizeGraphEdge(e);
    const strengthScore = norm.data?.strengthScore ?? 4;
    return {
      id: norm.id,
      source: norm.source,
      target: norm.target,
      type: 'dependencyEdge',
      label: norm.label,
      animated: norm.animated,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 15,
        height: 15,
        color: strengthScore >= 5 ? '#6366F1' : '#64748B',
      },
      data: norm.data,
    };
  });
}

function toDomainNodes(nodes: Node[]): GraphNode[] {
  return nodes.map((n) =>
    normalizeGraphNode({
      id: n.id,
      type: n.type === 'groupNode' ? 'groupNode' : 'systemNode',
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      parentId: n.parentId,
      extent: n.parentId ? 'parent' : undefined,
      width: typeof n.width === 'number' ? Math.round(n.width) : undefined,
      height: typeof n.height === 'number' ? Math.round(n.height) : undefined,
      style:
        n.style && (n.style.width || n.style.height)
          ? {
              width:
                typeof n.style.width === 'number'
                  ? Math.round(n.style.width)
                  : undefined,
              height:
                typeof n.style.height === 'number'
                  ? Math.round(n.style.height)
                  : undefined,
            }
          : undefined,
      data: n.data as GraphNode['data'],
    })
  );
}

function toDomainEdges(edges: Edge[]): GraphEdge[] {
  return edges.map((e) =>
    normalizeGraphEdge({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'dependencyEdge',
      label: typeof e.label === 'string' ? e.label : '',
      animated: Boolean(e.animated),
      data: e.data as GraphEdge['data'],
    })
  );
}

interface WorkspaceEditorInnerProps {
  project: Project;
}

function WorkspaceEditorInner({ project }: WorkspaceEditorInnerProps) {
  const navigate = useNavigate();
  const reactFlow = useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const allProjects = useProjectStore((s) => s.projects);
  const createProject = useProjectStore((s) => s.createProject);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const saveError = useProjectStore((s) => s.saveError);
  const saveProjectGraph = useProjectStore((s) => s.saveProjectGraph);
  const markUnsaved = useProjectStore((s) => s.markUnsaved);
  const updateProjectMetadata = useProjectStore((s) => s.updateProjectMetadata);
  const listSnapshots = useProjectStore((s) => s.listSnapshots);
  const loadSnapshots = useProjectStore((s) => s.loadSnapshots);
  const createSnapshot = useProjectStore((s) => s.createSnapshot);
  const restoreSnapshot = useProjectStore((s) => s.restoreSnapshot);
  const deleteSnapshot = useProjectStore((s) => s.deleteSnapshot);
  const exportProjectJson = useProjectStore((s) => s.exportProjectJson);
  const importAllData = useProjectStore((s) => s.importAllData);

  const preferences = useSettingsStore((s) => s.preferences);
  const updatePreferences = useSettingsStore((s) => s.updatePreferences);

  const activeSimulationRun = useSimulationStore((s) => s.activeRun);
  const saveScenario = useSimulationStore((s) => s.saveScenario);

  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectedEdgeIds = useWorkspaceStore((s) => s.selectedEdgeIds);
  const highlightLabel = useWorkspaceStore((s) => s.highlightLabel);
  const simulationOverlay = useWorkspaceStore((s) => s.simulationOverlay);
  const clipboard = useWorkspaceStore((s) => s.clipboard);
  const zoomLevel = useWorkspaceStore((s) => s.zoomLevel);

  const setMultiSelection = useWorkspaceStore((s) => s.setMultiSelection);
  const setSelection = useWorkspaceStore((s) => s.setSelection);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const setHighlight = useWorkspaceStore((s) => s.setHighlight);
  const clearHighlight = useWorkspaceStore((s) => s.clearHighlight);
  const resetSimulationOverlay = useWorkspaceStore((s) => s.resetSimulationOverlay);
  const setClipboard = useWorkspaceStore((s) => s.setClipboard);
  const setZoomLevel = useWorkspaceStore((s) => s.setZoomLevel);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [nodes, setNodes, onNodesChange] = useNodesState<WorkspaceFlowNode>(
    toFlowNodes(project.nodes)
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<DependencyFlowEdge>(
    toFlowEdges(project.edges)
  );

  // Pure immutable Undo/Redo history stack
  const [history, setHistory] = useState<GraphHistoryState>(() =>
    createGraphHistory(project.nodes, project.edges)
  );

  // Panels & modals — keep canvas spacious on tablets (768px) and compact laptops (1024px)
  const [showLibrary, setShowLibrary] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showInspector, setShowInspector] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [pendingProjectSwitchId, setPendingProjectSwitchId] = useState<string | null>(
    null
  );
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>(() =>
    listSnapshots(project.id)
  );

  const loadedProjectIdRef = useRef<string>(project.id);
  const projectIdRef = useRef<string>(project.id);
  const autoSaveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{
    projectId: string;
    nodes: GraphNode[];
    edges: GraphEdge[];
  } | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  projectIdRef.current = project.id;

  const autoSaveRef = useRef(preferences.autoSave);
  autoSaveRef.current = preferences.autoSave;

  const flushPendingSave = useCallback((): Promise<boolean> | null => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return null;
    pendingSaveRef.current = null;
    return saveProjectGraph(pending.projectId, pending.nodes, pending.edges, false);
  }, [saveProjectGraph]);

  const domainNodes = useMemo(() => toDomainNodes(nodes), [nodes]);
  const domainEdges = useMemo(() => toDomainEdges(edges), [edges]);
  const intelligence = useMemo(
    () => computeGraphIntelligence(domainNodes, domainEdges),
    [domainNodes, domainEdges]
  );

  // Connect real-time Socket.IO collaboration when signed into NestJS backend
  const persistenceMode = useAuthStore((s) => s.persistenceMode);
  const authUser = useAuthStore((s) => s.user);
  const activeRole = useAuthStore((s) => s.getActiveRole());
  const isReadOnlyViewer = persistenceMode === 'api' && Boolean(authUser) && activeRole === 'VIEWER';
  const isReadOnlyViewerRef = useRef(isReadOnlyViewer);
  isReadOnlyViewerRef.current = isReadOnlyViewer;

  // Load authoritative snapshots on initial mount
  useEffect(() => {
    void loadSnapshots(project.id)
      .then((list) => {
        if (projectIdRef.current === project.id) setSnapshots(list);
      })
      .catch(() => {
        // Error surfaced in store and when snapshots modal opens
      });
  }, [project.id, loadSnapshots]);

  // Reset editor state cleanly when switching between projects (flushing pending autosave first)
  useEffect(() => {
    if (loadedProjectIdRef.current !== project.id) {
      if (autoSaveRef.current && !isReadOnlyViewerRef.current) {
        void flushPendingSave();
      } else {
        if (autoSaveTimerRef.current) {
          window.clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        pendingSaveRef.current = null;
      }
      loadedProjectIdRef.current = project.id;
      setNodes(toFlowNodes(project.nodes));
      setEdges(toFlowEdges(project.edges));
      setHistory(createGraphHistory(project.nodes, project.edges));
      setSnapshots(listSnapshots(project.id));
      clearSelection();
      clearHighlight();
      setContextMenu(null);
      window.setTimeout(() => {
        reactFlow.fitView({ padding: 0.18, duration: 220 });
      }, 45);
    }
  }, [
    project.id,
    project.nodes,
    project.edges,
    setNodes,
    setEdges,
    listSnapshots,
    loadSnapshots,
    flushPendingSave,
    clearSelection,
    clearHighlight,
    reactFlow,
  ]);

  // Unsaved / in-flight / failed changes browser navigation protection
  useEffect(() => {
    const needsGuard =
      saveStatus === 'unsaved' ||
      saveStatus === 'saving' ||
      saveStatus === 'error' ||
      pendingSaveRef.current !== null;
    if (!needsGuard) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveStatus]);

  // Collaboration store bindings
  const connectCollab = useCollaborationStore((s) => s.connectToProject);
  const disconnectCollab = useCollaborationStore((s) => s.disconnect);
  const sendCursor = useCollaborationStore((s) => s.sendCursor);

  useEffect(() => {
    if (persistenceMode !== 'api' || !authUser) {
      disconnectCollab();
      return undefined;
    }
    connectCollab(project.id, (payload) => {
      if (payload.projectId !== project.id) return;
      setNodes(toFlowNodes(payload.nodes));
      setEdges(toFlowEdges(payload.edges));
      setHistory(createGraphHistory(payload.nodes, payload.edges));
      pushToast({
        title: `Synced v${payload.version}`,
        description: `Updated by ${payload.updatedBy.displayName}.`,
        tone: 'neutral',
      });
    });
    return () => disconnectCollab();
  }, [
    persistenceMode,
    authUser,
    project.id,
    connectCollab,
    disconnectCollab,
    setNodes,
    setEdges,
    pushToast,
  ]);

  // Flush any pending 420ms debounced autosave on unmount so edits are never lost on navigation
  useEffect(() => {
    return () => {
      if (autoSaveRef.current && !isReadOnlyViewerRef.current) {
        void flushPendingSave();
      } else if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
        pendingSaveRef.current = null;
      }
    };
  }, [flushPendingSave]);

  const schedulePersist = useCallback(
    (nextDomainNodes: GraphNode[], nextDomainEdges: GraphEdge[]) => {
      const targetProjectId = projectIdRef.current;
      pendingSaveRef.current = {
        projectId: targetProjectId,
        nodes: nextDomainNodes,
        edges: nextDomainEdges,
      };
      markUnsaved();
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      if (preferences.autoSave && !isReadOnlyViewerRef.current) {
        autoSaveTimerRef.current = window.setTimeout(() => {
          autoSaveTimerRef.current = null;
          const pending = pendingSaveRef.current;
          if (!pending || pending.projectId !== targetProjectId) return;
          pendingSaveRef.current = null;
          void saveProjectGraph(pending.projectId, pending.nodes, pending.edges, false);
        }, 420);
      }
    },
    [markUnsaved, preferences.autoSave, saveProjectGraph]
  );

  /**
   * Central atomic commit helper: updates React Flow state, records Undo history,
   * and triggers debounced persistence.
   */
  const commitGraph = useCallback(
    (
      nextDomainNodes: GraphNode[],
      nextDomainEdges: GraphEdge[],
      actionLabel: string,
      preserveSelectionIds?: { nodeIds?: string[]; edgeIds?: string[] }
    ) => {
      if (isReadOnlyViewer) {
        pushToast({
          title: 'Read-only Viewer access',
          description: 'Ask a workspace Owner or Editor for edit permissions to modify this topology.',
          tone: 'warning',
        });
        return;
      }
      const flowNodes = toFlowNodes(nextDomainNodes).map((n) => ({
        ...n,
        selected: preserveSelectionIds?.nodeIds?.includes(n.id) ?? false,
      }));
      const flowEdges = toFlowEdges(nextDomainEdges).map((e) => ({
        ...e,
        selected: preserveSelectionIds?.edgeIds?.includes(e.id) ?? false,
      }));

      setNodes(flowNodes);
      setEdges(flowEdges);
      setHistory((prev) =>
        pushGraphHistory(prev, nextDomainNodes, nextDomainEdges, actionLabel)
      );
      schedulePersist(nextDomainNodes, nextDomainEdges);
    },
    [isReadOnlyViewer, pushToast, schedulePersist, setEdges, setNodes]
  );

  // Undo & Redo handlers
  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (!canUndoHistory(prev)) return prev;
      const next = undoGraphHistory(prev);
      setNodes(toFlowNodes(next.present.nodes));
      setEdges(toFlowEdges(next.present.edges));
      clearSelection();
      schedulePersist(next.present.nodes, next.present.edges);
      return next;
    });
  }, [clearSelection, schedulePersist, setEdges, setNodes]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (!canRedoHistory(prev)) return prev;
      const next = redoGraphHistory(prev);
      setNodes(toFlowNodes(next.present.nodes));
      setEdges(toFlowEdges(next.present.edges));
      clearSelection();
      schedulePersist(next.present.nodes, next.present.edges);
      return next;
    });
  }, [clearSelection, schedulePersist, setEdges, setNodes]);

  // React Flow change handlers (push history on drag-end / resize-end)
  const handleNodesChange: OnNodesChange<WorkspaceFlowNode> = useCallback(
    (changes) => {
      onNodesChange(changes);
      const list = changes.toArray();
      const finishedGeometry = list.some(
        (c) =>
          (c.type === 'position' && c.dragging === false) ||
          (c.type === 'dimensions' && c.resizing === false)
      );
      if (finishedGeometry) {
        const scheduledProjectId = loadedProjectIdRef.current;
        window.setTimeout(() => {
          if (loadedProjectIdRef.current !== scheduledProjectId) return;
          const dNodes = toDomainNodes(nodesRef.current);
          const dEdges = toDomainEdges(edgesRef.current);
          setHistory((prev) => pushGraphHistory(prev, dNodes, dEdges, 'Move / Resize'));
          schedulePersist(dNodes, dEdges);
        }, 0);
      }
    },
    [onNodesChange, schedulePersist]
  );

  const handleEdgesChange: OnEdgesChange<DependencyFlowEdge> = useCallback(
    (changes) => {
      onEdgesChange(changes);
    },
    [onEdgesChange]
  );

  // Intelligent validated edge connection
  const handleConnect = useCallback(
    (connection: Connection) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const check = validateConnection(
        connection.source,
        connection.target,
        currentNodes,
        currentEdges
      );

      if (!check.valid) {
        pushToast({
          title: 'Invalid connection blocked',
          description: check.reason,
          tone: 'warning',
        });
        return;
      }

      const newEdge: GraphEdge = normalizeGraphEdge({
        id: createId('edge'),
        source: connection.source!,
        target: connection.target!,
        type: 'dependencyEdge',
        label: 'Depends on',
        animated: false,
        data: {
          dependencyType: 'sync',
          strength: 'high',
          strengthScore: 4,
          propagationProbability: 85,
          propagationDelayMinutes: 0,
          required: true,
          description: '',
        },
      });

      const nextEdges = [...currentEdges, newEdge];
      commitGraph(currentNodes, nextEdges, 'Add Dependency', {
        edgeIds: [newEdge.id],
      });
      setSelection(null, newEdge.id);

      if (check.createsCycle) {
        pushToast({
          title: 'Circular dependency warning',
          description: check.warning,
          tone: 'warning',
        });
      }
    },
    [commitGraph, pushToast, setSelection]
  );

  // Add component from library or context menu
  const createNodeFromCatalog = useCallback(
    (item: ComponentCatalogItem, position?: { x: number; y: number }) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const fallbackPos = position ?? {
        x: 240 + (currentNodes.length % 5) * 44,
        y: 120 + (currentNodes.length % 4) * 44,
      };
      const newNode: GraphNode = normalizeGraphNode({
        id: createId('node'),
        type: 'systemNode',
        position: {
          x: Math.round(fallbackPos.x),
          y: Math.round(fallbackPos.y),
        },
        data: {
          label: item.label,
          category: item.category,
          health: preferences.defaultNodeHealth,
          criticality: scoreToCriticalityLevel(item.defaultCriticalityScore),
          criticalityScore: item.defaultCriticalityScore,
          failureProbability: item.defaultFailureProbability,
          recoveryTimeMinutes: item.defaultRecoveryTimeMinutes,
          operationalCostPerHour: item.defaultOperationalCostPerHour,
          description: item.defaultDescription,
          tags: [],
          customMetadata: {},
        },
      });

      commitGraph([...currentNodes, newNode], currentEdges, `Add ${item.label}`, {
        nodeIds: [newNode.id],
      });
      setSelection(newNode.id, null);
    },
    [commitGraph, preferences.defaultNodeHealth, setSelection]
  );

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData('application/chainreaction-node');
      if (!raw) return;
      try {
        const item = JSON.parse(raw) as ComponentCatalogItem;
        const pos = reactFlow.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        createNodeFromCatalog(item, pos);
      } catch {
        // Ignore malformed drag payload
      }
    },
    [createNodeFromCatalog, reactFlow]
  );

  const handleSelectionChange = useCallback(
    (params: OnSelectionChangeParams) => {
      const nodeIds = params.nodes.map((n) => n.id);
      const edgeIds = params.edges.map((e) => e.id);
      setMultiSelection(nodeIds, edgeIds);
    },
    [setMultiSelection]
  );

  // Node property update (undoable)
  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<GraphNode['data']>) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const nextNodes = currentNodes.map((n) =>
        n.id === nodeId ? normalizeGraphNode({ ...n, data: { ...n.data, ...patch } }) : n
      );
      commitGraph(nextNodes, currentEdges, 'Edit Component', {
        nodeIds: selectedNodeIds,
      });
    },
    [commitGraph, selectedNodeIds]
  );

  // Edge property update (undoable)
  const handleUpdateEdge = useCallback(
    (
      edgeId: string,
      patch: {
        label?: string;
        animated?: boolean;
        dependencyType?: DependencyType;
        strengthScore?: CriticalityScore;
        propagationProbability?: number;
        propagationDelayMinutes?: number;
        required?: boolean;
        description?: string;
      }
    ) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const nextEdges = currentEdges.map((e) => {
        if (e.id !== edgeId) return e;
        const nextScore = patch.strengthScore ?? e.data?.strengthScore ?? 4;
        return normalizeGraphEdge({
          ...e,
          label: patch.label !== undefined ? patch.label : e.label,
          animated: patch.animated !== undefined ? patch.animated : e.animated,
          data: {
            dependencyType: patch.dependencyType ?? e.data?.dependencyType ?? 'sync',
            strengthScore: nextScore,
            strength: scoreToCriticalityLevel(nextScore),
            propagationProbability:
              patch.propagationProbability ?? e.data?.propagationProbability ?? 85,
            propagationDelayMinutes:
              patch.propagationDelayMinutes ?? e.data?.propagationDelayMinutes ?? 0,
            required:
              patch.required !== undefined ? patch.required : e.data?.required ?? true,
            description:
              patch.description !== undefined
                ? patch.description
                : e.data?.description ?? '',
          },
        });
      });
      commitGraph(currentNodes, nextEdges, 'Edit Dependency', {
        edgeIds: [edgeId],
      });
    },
    [commitGraph]
  );

  // Atomic deletion of selected nodes + connected edges (single Undo entry!)
  const handleDeleteNodesAndEdges = useCallback(
    (nodeIdsToDelete: string[], edgeIdsToDelete: string[]) => {
      if (nodeIdsToDelete.length === 0 && edgeIdsToDelete.length === 0) return;

      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const removedNodeSet = new Set(nodeIdsToDelete);
      const removedEdgeSet = new Set(edgeIdsToDelete);

      // If deleting a group container, unparent its children cleanly instead of orphaning them
      const groupPositions = new Map<string, { x: number; y: number }>();
      for (const n of currentNodes) {
        if (removedNodeSet.has(n.id) && (n.type === 'groupNode' || n.data.isGroup)) {
          groupPositions.set(n.id, n.position);
        }
      }

      const nextNodes = currentNodes
        .filter((n) => !removedNodeSet.has(n.id))
        .map((n) => {
          if (n.parentId && groupPositions.has(n.parentId)) {
            const gp = groupPositions.get(n.parentId)!;
            return {
              ...n,
              parentId: undefined,
              extent: undefined,
              position: { x: n.position.x + gp.x, y: n.position.y + gp.y },
            };
          }
          return n;
        });

      const nextEdges = currentEdges.filter(
        (e) =>
          !removedEdgeSet.has(e.id) &&
          !removedNodeSet.has(e.source) &&
          !removedNodeSet.has(e.target)
      );

      commitGraph(nextNodes, nextEdges, 'Delete Selection');
      clearSelection();
      if (
        simulationOverlay.active &&
        (nodeIdsToDelete.some((id) => id in simulationOverlay.nodeStatuses) ||
          simulationOverlay.triggerNodeIds.some((id) => removedNodeSet.has(id)))
      ) {
        resetSimulationOverlay();
      }
      if (highlightLabel) {
        clearHighlight();
      }
    },
    [
      clearHighlight,
      clearSelection,
      commitGraph,
      highlightLabel,
      resetSimulationOverlay,
      simulationOverlay.active,
      simulationOverlay.nodeStatuses,
      simulationOverlay.triggerNodeIds,
    ]
  );

  const handleDeleteCurrentSelection = useCallback(() => {
    handleDeleteNodesAndEdges(selectedNodeIds, selectedEdgeIds);
  }, [handleDeleteNodesAndEdges, selectedEdgeIds, selectedNodeIds]);

  // Copy & Paste
  const handleCopyNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const idSet = new Set(ids);
      const copiedNodes = currentNodes.filter((n) => idSet.has(n.id));
      const copiedEdges = currentEdges.filter(
        (e) => idSet.has(e.source) && idSet.has(e.target)
      );
      setClipboard({ nodes: copiedNodes, edges: copiedEdges });
      pushToast({
        title: 'Copied to clipboard',
        description: `${copiedNodes.length} component${
          copiedNodes.length === 1 ? '' : 's'
        } ready to paste.`,
        tone: 'neutral',
      });
    },
    [pushToast, setClipboard]
  );

  const handlePaste = useCallback(
    (anchorPos?: { x: number; y: number }) => {
      if (!clipboard || clipboard.nodes.length === 0) return;
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);

      const minX = Math.min(...clipboard.nodes.map((n) => n.position.x));
      const minY = Math.min(...clipboard.nodes.map((n) => n.position.y));

      const idMap = new Map<string, string>();
      for (const n of clipboard.nodes) {
        idMap.set(n.id, createId('node'));
      }

      const pastedNodes: GraphNode[] = clipboard.nodes.map((n) => ({
        ...n,
        id: idMap.get(n.id)!,
        parentId: n.parentId && idMap.has(n.parentId) ? idMap.get(n.parentId) : undefined,
        extent: n.parentId && idMap.has(n.parentId) ? 'parent' : undefined,
        position: anchorPos
          ? {
              x: Math.round(anchorPos.x + (n.position.x - minX)),
              y: Math.round(anchorPos.y + (n.position.y - minY)),
            }
          : {
              x: Math.round(n.position.x + 48),
              y: Math.round(n.position.y + 48),
            },
        data: {
          ...n.data,
          label: `${n.data.label} (Copy)`,
        },
      }));

      const pastedEdges: GraphEdge[] = clipboard.edges
        .filter((e) => idMap.has(e.source) && idMap.has(e.target))
        .map((e) => ({
          ...e,
          id: createId('edge'),
          source: idMap.get(e.source)!,
          target: idMap.get(e.target)!,
        }));

      const newNodeIds = pastedNodes.map((n) => n.id);
      commitGraph(
        [...currentNodes, ...pastedNodes],
        [...currentEdges, ...pastedEdges],
        'Paste Components',
        { nodeIds: newNodeIds }
      );
      setMultiSelection(newNodeIds, []);
    },
    [clipboard, commitGraph, setMultiSelection]
  );

  // Duplicate nodes & internal edges directly
  const handleDuplicateNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const idSet = new Set(ids);
      const targetNodes = currentNodes.filter((n) => idSet.has(n.id));
      const internalEdges = currentEdges.filter(
        (e) => idSet.has(e.source) && idSet.has(e.target)
      );

      const idMap = new Map<string, string>();
      for (const n of targetNodes) idMap.set(n.id, createId('node'));

      const copies: GraphNode[] = targetNodes.map((n) => ({
        ...n,
        id: idMap.get(n.id)!,
        parentId: n.parentId && idMap.has(n.parentId) ? idMap.get(n.parentId) : undefined,
        extent: n.parentId && idMap.has(n.parentId) ? 'parent' : undefined,
        position: { x: n.position.x + 44, y: n.position.y + 44 },
        data: { ...n.data, label: `${n.data.label} (Copy)` },
      }));

      const copyEdges: GraphEdge[] = internalEdges.map((e) => ({
        ...e,
        id: createId('edge'),
        source: idMap.get(e.source)!,
        target: idMap.get(e.target)!,
      }));

      const newIds = copies.map((c) => c.id);
      commitGraph(
        [...currentNodes, ...copies],
        [...currentEdges, ...copyEdges],
        'Duplicate Components',
        { nodeIds: newIds }
      );
      setMultiSelection(newIds, []);
    },
    [commitGraph, setMultiSelection]
  );

  // Grouping & Ungrouping
  const groupableSelectedIds = useMemo(() => {
    const nodeMap = new Map(domainNodes.map((n) => [n.id, n]));
    return selectedNodeIds.filter((id) => {
      const node = nodeMap.get(id);
      return node && node.type !== 'groupNode' && !node.data.isGroup && !node.parentId;
    });
  }, [domainNodes, selectedNodeIds]);

  const handleGroupSelected = useCallback(() => {
    if (groupableSelectedIds.length < 2) {
      pushToast({
        title: 'Select 2 or more components',
        description: 'Hold Shift and drag or click multiple top-level nodes to group them.',
        tone: 'neutral',
      });
      return;
    }

    const currentNodes = toDomainNodes(nodesRef.current);
    const currentEdges = toDomainEdges(edgesRef.current);
    const idSet = new Set(groupableSelectedIds);
    const members = currentNodes.filter((n) => idSet.has(n.id));

    const padX = 28;
    const padTop = 52;
    const padBottom = 28;
    const minX = Math.min(...members.map((n) => n.position.x));
    const minY = Math.min(...members.map((n) => n.position.y));
    const maxX = Math.max(
      ...members.map((n) => n.position.x + (n.style?.width ?? n.width ?? 232))
    );
    const maxY = Math.max(
      ...members.map((n) => n.position.y + (n.style?.height ?? n.height ?? 102))
    );

    const groupId = createId('group');
    const groupX = minX - padX;
    const groupY = minY - padTop;
    const groupW = Math.max(300, maxX - minX + padX * 2);
    const groupH = Math.max(200, maxY - minY + padTop + padBottom);

    const groupNode: GraphNode = normalizeGraphNode({
      id: groupId,
      type: 'groupNode',
      position: { x: groupX, y: groupY },
      style: { width: groupW, height: groupH },
      width: groupW,
      height: groupH,
      data: {
        label: `Subsystem Group`,
        category: 'custom-component',
        health: 'healthy',
        criticality: 'medium',
        criticalityScore: 3,
        description: 'Visual component group.',
        isGroup: true,
      },
    });

    const nextNodes = [
      groupNode,
      ...currentNodes.map((n) =>
        idSet.has(n.id)
          ? {
              ...n,
              parentId: groupId,
              extent: 'parent' as const,
              position: {
                x: Math.round(n.position.x - groupX),
                y: Math.round(n.position.y - groupY),
              },
            }
          : n
      ),
    ];

    commitGraph(nextNodes, currentEdges, 'Group Components', {
      nodeIds: [groupId],
    });
    setSelection(groupId, null);
    pushToast({
      title: 'Group created',
      description: `Grouped ${members.length} components into a resizable container.`,
      tone: 'success',
    });
  }, [commitGraph, groupableSelectedIds, pushToast, setSelection]);

  const handleUngroupNode = useCallback(
    (groupId: string) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const group = currentNodes.find((n) => n.id === groupId);
      if (!group) return;

      const releasedIds: string[] = [];
      const nextNodes = currentNodes
        .filter((n) => n.id !== groupId)
        .map((n) => {
          if (n.parentId === groupId) {
            releasedIds.push(n.id);
            return {
              ...n,
              parentId: undefined,
              extent: undefined,
              position: {
                x: Math.round(n.position.x + group.position.x),
                y: Math.round(n.position.y + group.position.y),
              },
            };
          }
          return n;
        });

      commitGraph(nextNodes, currentEdges, 'Ungroup Components', {
        nodeIds: releasedIds,
      });
      setMultiSelection(releasedIds, []);
      pushToast({
        title: 'Group dissolved',
        description: `Released ${releasedIds.length} component${
          releasedIds.length === 1 ? '' : 's'
        } back to the canvas.`,
        tone: 'neutral',
      });
    },
    [commitGraph, pushToast, setMultiSelection]
  );

  // Automatic Dagre Layout
  const handleAutoLayout = useCallback(
    (direction: LayoutDirection = 'LR') => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      if (currentNodes.length === 0) return;

      const laidOut = computeAutoLayout(currentNodes, currentEdges, direction);
      commitGraph(laidOut, currentEdges, `Auto Layout (${direction})`);
      window.setTimeout(() => {
        reactFlow.fitView({ padding: 0.18, duration: 240 });
      }, 40);
      pushToast({
        title: 'Auto layout applied',
        description: `Organized graph ${
          direction === 'LR' ? 'left to right' : 'top to bottom'
        } using Dagre.`,
        tone: 'success',
      });
    },
    [commitGraph, pushToast, reactFlow]
  );

  // Focus & Highlight helpers
  const getAbsoluteNodeCenter = useCallback(
    (nodeId: string): { x: number; y: number } | null => {
      const target = reactFlow.getNode(nodeId);
      if (!target) return null;
      let absX = target.position.x;
      let absY = target.position.y;
      if (target.parentId) {
        const parent = reactFlow.getNode(target.parentId);
        if (parent) {
          absX += parent.position.x;
          absY += parent.position.y;
        }
      }
      return { x: absX + 110, y: absY + 50 };
    },
    [reactFlow]
  );

  const handleFocusNode = useCallback(
    (nodeId: string, highlightMode?: CanvasHighlightMode) => {
      const center = getAbsoluteNodeCenter(nodeId);
      if (center) {
        reactFlow.setCenter(center.x, center.y, { zoom: 1.15, duration: 260 });
      }
      setSelection(nodeId, null);
      if (highlightMode === 'spof') {
        const currentNodes = toDomainNodes(nodesRef.current);
        const currentEdges = toDomainEdges(edgesRef.current);
        const ds = findDownstreamDependents(currentNodes, currentEdges, nodeId);
        const label =
          currentNodes.find((n) => n.id === nodeId)?.data.label ?? nodeId;
        setHighlight({
          mode: 'spof',
          label: `SPOF · ${label}`,
          nodeIds: [nodeId, ...ds.allIds],
          edgeIds: ds.edgeIds,
        });
      }
    },
    [getAbsoluteNodeCenter, reactFlow, setHighlight, setSelection]
  );

  const handleTraceUpstream = useCallback(
    (nodeId: string) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const res = findUpstreamDependencies(currentNodes, currentEdges, nodeId);
      const label = currentNodes.find((n) => n.id === nodeId)?.data.label ?? nodeId;
      setHighlight({
        mode: 'upstream',
        label: `Upstream of ${label} (${res.allIds.length})`,
        nodeIds: [nodeId, ...res.allIds],
        edgeIds: res.edgeIds,
      });
    },
    [setHighlight]
  );

  const handleTraceDownstream = useCallback(
    (nodeId: string) => {
      const currentNodes = toDomainNodes(nodesRef.current);
      const currentEdges = toDomainEdges(edgesRef.current);
      const res = findDownstreamDependents(currentNodes, currentEdges, nodeId);
      const label = currentNodes.find((n) => n.id === nodeId)?.data.label ?? nodeId;
      setHighlight({
        mode: 'downstream',
        label: `Downstream of ${label} (${res.allIds.length})`,
        nodeIds: [nodeId, ...res.allIds],
        edgeIds: res.edgeIds,
      });
    },
    [setHighlight]
  );

  const handleHighlightWarning = useCallback(
    (warning: GraphHealthWarning) => {
      const mode: CanvasHighlightMode =
        warning.kind === 'cycle'
          ? 'cycle'
          : warning.kind === 'spof'
          ? 'spof'
          : 'warning';
      setHighlight({
        mode,
        label: warning.title,
        nodeIds: warning.affectedNodeIds,
        edgeIds: warning.affectedEdgeIds,
      });
      if (warning.affectedNodeIds[0]) {
        const center = getAbsoluteNodeCenter(warning.affectedNodeIds[0]);
        if (center) {
          reactFlow.setCenter(center.x, center.y, {
            zoom: 1,
            duration: 240,
          });
        }
      }
    },
    [getAbsoluteNodeCenter, reactFlow, setHighlight]
  );

  // Manual save
  const handleSaveNow = useCallback(async (): Promise<boolean> => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    const dNodes = toDomainNodes(nodesRef.current);
    const dEdges = toDomainEdges(edgesRef.current);
    const ok = await saveProjectGraph(project.id, dNodes, dEdges, true);
    if (ok) {
      pushToast({
        title: 'Topology saved',
        description: `Persisted "${project.name}" (${dNodes.length} nodes, ${dEdges.length} edges).`,
        tone: 'success',
      });
    } else {
      pushToast({
        title: 'Save failed',
        description:
          useProjectStore.getState().saveError ||
          `Unable to save "${project.name}". Your local edits are still on canvas.`,
        tone: 'danger',
      });
    }
    return ok;
  }, [project.id, project.name, pushToast, saveProjectGraph]);

  // Export JSON v2 / PNG / SVG & Import JSON
  const handleExportJson = useCallback(async () => {
    try {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      pendingSaveRef.current = null;
      const dNodes = toDomainNodes(nodesRef.current);
      const dEdges = toDomainEdges(edgesRef.current);
      const savedOk = await saveProjectGraph(project.id, dNodes, dEdges, false);
      if (!savedOk && persistenceMode === 'api') {
        throw new Error(
          useProjectStore.getState().saveError ||
            'Could not save latest edits before exporting.'
        );
      }
      const json = await exportProjectJson(project.id);
      if (!json) return;

      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.chainreaction.v2.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({
        title: 'Exported JSON (Schema v2)',
        description: 'Includes authoritative project metadata, components, edges, and snapshots.',
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to export project JSON.',
        tone: 'danger',
      });
    }
  }, [exportProjectJson, persistenceMode, project.id, project.name, pushToast, saveProjectGraph]);

  const handleExportImage = useCallback(
    async (format: 'png' | 'svg') => {
      const container = canvasWrapperRef.current?.querySelector(
        '.react-flow'
      ) as HTMLElement | null;
      if (!container) return;

      const isDark = document.documentElement.classList.contains('dark');
      const bgColor = isDark ? '#0B0D12' : '#F8FAFC';

      try {
        const filter = (node: HTMLElement) => {
          const cls = node?.classList;
          if (!cls) return true;
          return (
            !cls.contains('react-flow__controls') &&
            !cls.contains('react-flow__minimap')
          );
        };
        const { toPng, toSvg } = await import('html-to-image');
        const dataUrl =
          format === 'png'
            ? await toPng(container, {
                backgroundColor: bgColor,
                pixelRatio: 2,
                filter,
              })
            : await toSvg(container, {
                backgroundColor: bgColor,
                filter,
              });

        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${format}`;
        a.click();
        pushToast({
          title: `Exported ${format.toUpperCase()}`,
          description: `Saved current canvas view as ${format.toUpperCase()}.`,
          tone: 'success',
        });
      } catch {
        pushToast({
          title: `Unable to export ${format.toUpperCase()}`,
          description: 'Try exporting as JSON or fitting the graph in view first.',
          tone: 'danger',
        });
      }
    },
    [project.name, pushToast]
  );

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      validateImportFileSize(file);
      const text = await file.text();
      const { importedCount, firstProjectId, warnings } = await importAllData(text);
      pushToast({
        title: 'Import validated & loaded',
        description:
          warnings.length > 0
            ? `Imported ${importedCount} project${importedCount === 1 ? '' : 's'} (${warnings.length} warning${warnings.length === 1 ? '' : 's'}).`
            : `Imported ${importedCount} project${importedCount === 1 ? '' : 's'}.`,
        tone: 'success',
      });
      if (firstProjectId) {
        navigate(`/app/workspace/${firstProjectId}`);
      }
    } catch (err) {
      pushToast({
        title: 'Malformed import rejected',
        description: err instanceof Error ? err.message : 'Invalid JSON format.',
        tone: 'danger',
      });
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  // Snapshots handlers
  const handleCreateSnapshot = async (name: string, description: string) => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    const dNodes = toDomainNodes(nodesRef.current);
    const dEdges = toDomainEdges(edgesRef.current);
    try {
      const snap = await createSnapshot(project.id, name, description, {
        nodes: dNodes,
        edges: dEdges,
      });
      if (snap) {
        setSnapshots(listSnapshots(project.id));
        pushToast({
          title: 'Snapshot saved',
          description: `Saved "${snap.name}" (${snap.nodeCount} components).`,
          tone: 'success',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Unable to save snapshot',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    try {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      pendingSaveRef.current = null;
      const restored = await restoreSnapshot(project.id, snapshotId);
      if (!restored) return;
      setNodes(toFlowNodes(restored.nodes));
      setEdges(toFlowEdges(restored.edges));
      setHistory((prev) =>
        pushGraphHistory(prev, restored.nodes, restored.edges, 'Restore Snapshot')
      );
      setSnapshotsOpen(false);
      clearSelection();
      window.setTimeout(() => {
        reactFlow.fitView({ padding: 0.18, duration: 220 });
      }, 45);
      pushToast({
        title: 'Snapshot restored',
        description: 'Previous topology loaded from authoritative storage.',
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Unable to restore snapshot',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    try {
      if (await deleteSnapshot(snapshotId, project.id)) {
        setSnapshots(listSnapshots(project.id));
        pushToast({ title: 'Snapshot removed', tone: 'neutral' });
      }
    } catch (err) {
      pushToast({
        title: 'Unable to delete snapshot',
        description: err instanceof Error ? err.message : 'Persistence request failed.',
        tone: 'danger',
      });
    }
  };

  // Global keyboard shortcuts inside the workspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveNow();
        return;
      }

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }

      if (isEditingInput) return;

      if (e.key === '?' && !mod) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        setContextMenu(null);
        clearHighlight();
        return;
      }

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (
        (mod && e.key.toLowerCase() === 'z' && e.shiftKey) ||
        (mod && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod && e.key.toLowerCase() === 'c') {
        if (selectedNodeIds.length > 0) {
          e.preventDefault();
          handleCopyNodes(selectedNodeIds);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'v') {
        if (clipboard && clipboard.nodes.length > 0) {
          e.preventDefault();
          handlePaste();
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'd') {
        if (selectedNodeIds.length > 0) {
          e.preventDefault();
          handleDuplicateNodes(selectedNodeIds);
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'g' && !e.shiftKey) {
        e.preventDefault();
        handleGroupSelected();
        return;
      }

      if (mod && e.key.toLowerCase() === 'g' && e.shiftKey) {
        if (selectedNodeIds.length === 1) {
          const single = domainNodes.find((n) => n.id === selectedNodeIds[0]);
          if (single && (single.type === 'groupNode' || single.data.isGroup)) {
            e.preventDefault();
            handleUngroupNode(single.id);
          }
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeIds.length > 0 || selectedEdgeIds.length > 0) {
          e.preventDefault();
          handleDeleteCurrentSelection();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clearHighlight,
    clipboard,
    domainNodes,
    handleCopyNodes,
    handleDeleteCurrentSelection,
    handleDuplicateNodes,
    handleGroupSelected,
    handlePaste,
    handleRedo,
    handleSaveNow,
    handleUndo,
    handleUngroupNode,
    selectedEdgeIds.length,
    selectedNodeIds,
  ]);

  // Context menu handlers
  const handlePaneContextMenu = useCallback(
    (event: MouseEvent | ReactMouseEvent) => {
      event.preventDefault();
      const flowPosition = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      setContextMenu({
        kind: 'canvas',
        x: event.clientX,
        y: event.clientY,
        flowPosition,
      });
    },
    [reactFlow]
  );

  const handleNodeContextMenu = useCallback(
    (event: ReactMouseEvent, node: WorkspaceFlowNode) => {
      event.preventDefault();
      if (!selectedNodeIds.includes(node.id)) {
        setSelection(node.id, null);
      }
      setContextMenu({
        kind: 'node',
        x: event.clientX,
        y: event.clientY,
        nodeId: node.id,
        isGroup: node.type === 'groupNode' || Boolean(node.data.isGroup),
      });
    },
    [selectedNodeIds, setSelection]
  );

  const handleEdgeContextMenu = useCallback(
    (event: ReactMouseEvent, edge: DependencyFlowEdge) => {
      event.preventDefault();
      setSelection(null, edge.id);
      setContextMenu({
        kind: 'edge',
        x: event.clientX,
        y: event.clientY,
        edgeId: edge.id,
        required: edge.data?.required !== false,
      });
    },
    [setSelection]
  );

  const handleSelectProject = async (targetId: string) => {
    if (targetId === project.id) return;
    if ((saveStatus === 'unsaved' || pendingSaveRef.current) && !preferences.autoSave) {
      setPendingProjectSwitchId(targetId);
      return;
    }
    if (preferences.autoSave && !isReadOnlyViewer) {
      const flushPromise = flushPendingSave();
      if (flushPromise) {
        const ok = await flushPromise;
        if (!ok) {
          pushToast({
            title: 'Could not save before switching',
            description:
              useProjectStore.getState().saveError ||
              'Resolve save errors before switching projects.',
            tone: 'danger',
          });
          return;
        }
      }
    }
    navigate(`/app/workspace/${targetId}`);
  };

  const selectionLabel = useMemo(() => {
    if (selectedNodeIds.length > 1) {
      return `${selectedNodeIds.length} nodes selected`;
    }
    if (selectedNodeIds.length === 1) {
      const node = domainNodes.find((n) => n.id === selectedNodeIds[0]);
      return node ? `Selected: ${node.data.label}` : null;
    }
    if (selectedEdgeIds.length === 1) {
      const edge = domainEdges.find((e) => e.id === selectedEdgeIds[0]);
      return edge
        ? `Selected: ${edge.label?.trim() || 'Dependency Edge'}`
        : null;
    }
    return null;
  }, [domainEdges, domainNodes, selectedEdgeIds, selectedNodeIds]);

  const handleMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoomLevel(viewport.zoom);
    },
    [setZoomLevel]
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <WorkspaceToolbar
        project={project}
        allProjects={allProjects}
        saveStatus={saveStatus}
        saveError={saveError}
        canUndo={canUndoHistory(history)}
        canRedo={canRedoHistory(history)}
        canGroup={groupableSelectedIds.length >= 2}
        warningCount={intelligence.warnings.length}
        intelligenceOpen={intelligenceOpen}
        simulationOpen={simulationOpen}
        aiOpen={aiOpen}
        snapToGrid={preferences.snapToGrid}
        showMiniMap={preferences.showMiniMap}
        showLibrary={showLibrary}
        showInspector={showInspector}
        onSelectProject={(id) => void handleSelectProject(id)}
        onRenameProject={async (nextName) => {
          try {
            await updateProjectMetadata(project.id, { name: nextName });
            pushToast({
              title: 'Project renamed',
              description: `Updated name to "${nextName}".`,
              tone: 'success',
            });
          } catch (err) {
            pushToast({
              title: 'Unable to rename project',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenSearch={() => setSearchOpen(true)}
        onAutoLayout={handleAutoLayout}
        onGroupSelected={handleGroupSelected}
        onToggleIntelligence={() => setIntelligenceOpen((v) => !v)}
        onToggleSimulation={() => {
          setSimulationOpen((prev) => {
            if (prev) resetSimulationOverlay();
            return !prev;
          });
        }}
        onToggleAi={() => setAiOpen((v) => !v)}
        onOpenSnapshots={async () => {
          setSnapshots(listSnapshots(project.id));
          setSnapshotsOpen(true);
          try {
            const list = await loadSnapshots(project.id);
            setSnapshots(list);
          } catch (err) {
            pushToast({
              title: 'Unable to load snapshots',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSaveNow={() => void handleSaveNow()}
        onZoomIn={() => reactFlow.zoomIn({ duration: 150 })}
        onZoomOut={() => reactFlow.zoomOut({ duration: 150 })}
        onFitView={() => reactFlow.fitView({ padding: 0.18, duration: 220 })}
        onToggleSnap={() => updatePreferences({ snapToGrid: !preferences.snapToGrid })}
        onToggleMiniMap={() => updatePreferences({ showMiniMap: !preferences.showMiniMap })}
        onToggleLibrary={() => setShowLibrary((v) => !v)}
        onToggleInspector={() => setShowInspector((v) => !v)}
        onExportJson={handleExportJson}
        onExportPng={() => handleExportImage('png')}
        onExportSvg={() => handleExportImage('svg')}
        onTriggerImportJson={() => importInputRef.current?.click()}
      />

      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        className="hidden"
      />

      {!preferences.onboardingDismissed && (
        <WorkspaceOnboardingBanner
          onDismiss={() => updatePreferences({ onboardingDismissed: true })}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {showLibrary && (
          <div className="absolute inset-y-0 left-0 z-20 flex h-full shadow-lg lg:static lg:shadow-none">
            <ComponentLibraryPanel
              onAddComponent={(item) => createNodeFromCatalog(item)}
            />
          </div>
        )}

        <div
          ref={canvasWrapperRef}
          className="relative min-w-0 flex-1 bg-slate-50 dark:bg-[#0B0D12]"
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onMouseMove={(e) => {
            if (persistenceMode === 'api' && authUser && canvasWrapperRef.current) {
              const rect = canvasWrapperRef.current.getBoundingClientRect();
              sendCursor(
                e.clientX - rect.left,
                e.clientY - rect.top,
                selectedNodeIds[0] ?? null
              );
            }
          }}
        >
          <CollaborationOverlay
            onApplyLatestGraph={(latest) => {
              setNodes(toFlowNodes(latest.nodes));
              setEdges(toFlowEdges(latest.edges));
              setHistory(createGraphHistory(latest.nodes, latest.edges));
              pushToast({
                title: `Reloaded topology v${latest.version}`,
                description: 'Applied latest authoritative server graph.',
                tone: 'success',
              });
            }}
          />

          <GraphIntelligencePanel
            open={intelligenceOpen}
            report={intelligence}
            nodes={domainNodes}
            activeHighlightLabel={highlightLabel}
            onHighlightWarning={handleHighlightWarning}
            onFocusNode={handleFocusNode}
            onClearHighlight={clearHighlight}
            onClose={() => setIntelligenceOpen(false)}
          />

          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onSelectionChange={handleSelectionChange}
            onMoveEnd={handleMoveEnd}
            onPaneClick={() => setContextMenu(null)}
            onPaneContextMenu={handlePaneContextMenu}
            onNodeContextMenu={handleNodeContextMenu}
            onEdgeContextMenu={handleEdgeContextMenu}
            snapToGrid={preferences.snapToGrid}
            snapGrid={[preferences.gridSize, preferences.gridSize]}
            selectionMode={SelectionMode.Partial}
            selectionKeyCode="Shift"
            multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            proOptions={{ hideAttribution: true }}
            defaultEdgeOptions={{
              type: 'dependencyEdge',
            }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={preferences.gridSize}
              size={1.2}
              color="rgba(148, 163, 184, 0.28)"
            />
            <Controls position="bottom-left" showInteractive={false} />
            {preferences.showMiniMap && (
              <MiniMap
                position="bottom-right"
                pannable
                zoomable
                nodeColor={(node) => {
                  if (node.type === 'groupNode') return 'rgba(99, 102, 241, 0.25)';
                  if (simulationOverlay.active) {
                    const st = simulationOverlay.nodeStatuses[node.id];
                    if (st === 'failed') return '#EF4444';
                    if (st === 'degraded') return '#F59E0B';
                    if (st === 'recovering') return '#0EA5E9';
                    if (st === 'inactive') return '#64748B';
                    return '#10B981';
                  }
                  const health = (node.data as GraphNode['data'] | undefined)?.health;
                  if (health === 'failed') return '#EF4444';
                  if (health === 'warning') return '#F59E0B';
                  return '#6366F1';
                }}
                maskColor="rgba(11, 13, 18, 0.45)"
              />
            )}
          </ReactFlow>
        </div>

        {showInspector && (
          <div className="absolute inset-y-0 right-0 z-20 flex h-full shadow-lg xl:static xl:shadow-none">
            <PropertiesInspector
              project={project}
              nodes={domainNodes}
              edges={domainEdges}
              intelligence={intelligence}
              selectedNodeIds={selectedNodeIds}
              selectedEdgeIds={selectedEdgeIds}
              onUpdateNode={handleUpdateNode}
              onDuplicateNodes={handleDuplicateNodes}
              onDeleteSelection={handleDeleteCurrentSelection}
              onGroupSelected={handleGroupSelected}
              onUngroupNode={handleUngroupNode}
              onUpdateEdge={handleUpdateEdge}
              onDeleteEdge={(edgeId) => handleDeleteNodesAndEdges([], [edgeId])}
              onHighlightUpstream={handleTraceUpstream}
              onHighlightDownstream={handleTraceDownstream}
              onOpenProjectMetadata={() => setMetadataOpen(true)}
            />
          </div>
        )}
      </div>

      {simulationOpen && (
        <WorkspaceSimulationDock
          project={project}
          nodes={domainNodes}
          edges={domainEdges}
          onClose={() => {
            setSimulationOpen(false);
            resetSimulationOverlay();
          }}
          onFocusNode={(nodeId) => handleFocusNode(nodeId)}
        />
      )}

      <WorkspaceStatusBar
        nodeCount={intelligence.nodeCount}
        edgeCount={intelligence.edgeCount}
        warningCount={intelligence.warnings.length}
        zoomLevel={zoomLevel}
        snapToGrid={preferences.snapToGrid}
        selectionLabel={selectionLabel}
        highlightLabel={highlightLabel}
        onClearHighlight={clearHighlight}
      />

      {/* Context Menu */}
      <CanvasContextMenu
        menu={contextMenu}
        hasClipboard={Boolean(clipboard && clipboard.nodes.length > 0)}
        canGroupSelection={groupableSelectedIds.length >= 2}
        onClose={() => setContextMenu(null)}
        onAddNodeAt={(item, pos) => createNodeFromCatalog(item, pos)}
        onPasteAt={(pos) => handlePaste(pos)}
        onAutoLayout={() => handleAutoLayout('LR')}
        onFitView={() => reactFlow.fitView({ padding: 0.18, duration: 220 })}
        onTraceUpstream={handleTraceUpstream}
        onTraceDownstream={handleTraceDownstream}
        onCopyNode={(id) =>
          handleCopyNodes(
            selectedNodeIds.includes(id) ? selectedNodeIds : [id]
          )
        }
        onDuplicateNode={(id) =>
          handleDuplicateNodes(
            selectedNodeIds.includes(id) ? selectedNodeIds : [id]
          )
        }
        onGroupSelected={handleGroupSelected}
        onUngroupNode={handleUngroupNode}
        onDeleteNode={(id) =>
          handleDeleteNodesAndEdges(
            selectedNodeIds.includes(id) ? selectedNodeIds : [id],
            []
          )
        }
        onToggleEdgeRequired={(edgeId, required) =>
          handleUpdateEdge(edgeId, { required })
        }
        onDeleteEdge={(edgeId) => handleDeleteNodesAndEdges([], [edgeId])}
      />

      {/* Workspace Modals */}
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <ProjectSnapshotsModal
        open={snapshotsOpen}
        projectName={project.name}
        snapshots={snapshots}
        onClose={() => setSnapshotsOpen(false)}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onDeleteSnapshot={handleDeleteSnapshot}
      />

      <ProjectMetadataModal
        open={metadataOpen}
        project={project}
        onClose={() => setMetadataOpen(false)}
        onSave={async (patch: { name: string; description: string; domain: ProjectDomain }) => {
          try {
            await updateProjectMetadata(project.id, patch);
            pushToast({
              title: 'Project metadata updated',
              description: `Saved metadata for "${patch.name}".`,
              tone: 'success',
            });
          } catch (err) {
            pushToast({
              title: 'Unable to update metadata',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
      />

      <NodeSearchPalette
        open={searchOpen}
        nodes={domainNodes}
        onClose={() => setSearchOpen(false)}
        onSelectNode={(id) => handleFocusNode(id)}
      />

      <AiAssistantPanel
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        project={{ ...project, nodes: domainNodes, edges: domainEdges }}
        intelligence={intelligence}
        simulationResult={
          activeSimulationRun?.projectId === project.id ? activeSimulationRun : null
        }
        onApproveNewProject={async (name, description, domain, newNodes, newEdges) => {
          try {
            const created = await createProject({ name, description, domain });
            const savedOk = await saveProjectGraph(created.id, newNodes, newEdges, true);
            setAiOpen(false);
            if (savedOk) {
              pushToast({
                title: 'AI proposal approved',
                description: `Created "${name}" with ${newNodes.length} components.`,
                tone: 'success',
              });
            } else {
              pushToast({
                title: 'Project created with save warning',
                description:
                  useProjectStore.getState().saveError ||
                  'Initial graph topology could not be saved.',
                tone: 'danger',
              });
            }
            navigate(`/app/workspace/${created.id}`);
          } catch (err) {
            pushToast({
              title: 'Unable to create AI project',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
        onApproveMergeGraph={(addedNodes, addedEdges, summary) => {
          const currentNodes = toDomainNodes(nodesRef.current);
          const currentEdges = toDomainEdges(edgesRef.current);
          const existingPairs = new Set(
            currentEdges.map((e) => `${e.source}->${e.target}`)
          );
          const dedupedEdges = addedEdges.filter(
            (e) => !existingPairs.has(`${e.source}->${e.target}`)
          );
          commitGraph(
            [...currentNodes, ...addedNodes],
            [...currentEdges, ...dedupedEdges],
            summary
          );
          pushToast({
            title: 'Approved changes applied',
            description: summary,
            tone: 'success',
          });
        }}
        onApproveScenarioProposal={async (proposal) => {
          try {
            await saveScenario(
              {
                projectId: project.id,
                name: proposal.name,
                description: proposal.description,
                triggerNodeIds: proposal.triggerNodeIds,
                failureMode: proposal.failureMode,
                severity: proposal.severity,
                mode: 'deterministic',
                seed: 42,
                includeRecovery: true,
                redundancyProtection: true,
              },
              project.name
            );
            setAiOpen(false);
            pushToast({
              title: 'Scenario proposal saved',
              description: `Saved "${proposal.name}" — open Simulation Studio to run and compare.`,
              tone: 'success',
            });
            navigate('/app/simulation');
          } catch (err) {
            pushToast({
              title: 'Unable to save scenario proposal',
              description: err instanceof Error ? err.message : 'Persistence request failed.',
              tone: 'danger',
            });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingProjectSwitchId)}
        title="Unsaved Changes"
        description="Auto-save is currently disabled and this project has unsaved edits. Save before switching projects or discard your latest edits?"
        confirmLabel="Save & Switch"
        cancelLabel="Stay Here"
        onConfirm={async () => {
          const ok = await handleSaveNow();
          if (!ok) return;
          const next = pendingProjectSwitchId;
          setPendingProjectSwitchId(null);
          if (next) navigate(`/app/workspace/${next}`);
        }}
        onCancel={() => setPendingProjectSwitchId(null)}
      />
    </div>
  );
}

export function WorkspacePage() {
  const { projectId } = useParams<{ projectId?: string }>();
  const navigate = useNavigate();
  const projects = useProjectStore((s) => s.projects);
  const createProject = useProjectStore((s) => s.createProject);

  const activeProject = useMemo(() => {
    if (projectId) {
      return projects.find((p) => p.id === projectId) ?? null;
    }
    return projects[0] ?? null;
  }, [projectId, projects]);

  useEffect(() => {
    if (!projectId && projects[0]) {
      navigate(`/app/workspace/${projects[0].id}`, { replace: true });
    }
  }, [projectId, projects, navigate]);

  if (!activeProject) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md w-full">
          <EmptyState
            icon={<FolderGit2 className="h-5 w-5" />}
            title={projectId ? 'Project not found' : 'No active workspace project'}
            description="Create a new dependency graph or choose one of the six system templates to open the interactive editor."
            action={
              <>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const created = await createProject({
                        name: 'Untitled System Graph',
                        description: 'Interactive dependency topology.',
                        domain: 'software',
                      });
                      navigate(`/app/workspace/${created.id}`);
                    } catch (err) {
                      useWorkspaceStore.getState().pushToast({
                        title: 'Unable to create project',
                        description:
                          err instanceof Error ? err.message : 'Persistence request failed.',
                        tone: 'danger',
                      });
                    }
                  }}
                  className="rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors"
                >
                  Create Blank Graph
                </button>
                <Link
                  to="/app/templates"
                  className="rounded-lg border border-slate-200 dark:border-[#2C354A] bg-white dark:bg-[#131720] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1A202C] transition-colors"
                >
                  Open Templates
                </Link>
              </>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <ReactFlowProvider>
      <WorkspaceEditorInner project={activeProject} />
    </ReactFlowProvider>
  );
}
