import {
  ArrowDownRight,
  ArrowUpLeft,
  ClipboardPaste,
  Copy,
  FolderPlus,
  GitFork,
  Maximize2,
  Plus,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ComponentCatalogItem } from '../../types';
import { COMPONENT_CATALOG } from './componentCatalog';

export type ContextMenuState =
  | { kind: 'canvas'; x: number; y: number; flowPosition: { x: number; y: number } }
  | { kind: 'node'; x: number; y: number; nodeId: string; isGroup: boolean }
  | { kind: 'edge'; x: number; y: number; edgeId: string; required: boolean }
  | null;

interface CanvasContextMenuProps {
  menu: ContextMenuState;
  hasClipboard: boolean;
  canGroupSelection: boolean;
  onClose: () => void;
  onAddNodeAt: (item: ComponentCatalogItem, position: { x: number; y: number }) => void;
  onPasteAt: (position: { x: number; y: number }) => void;
  onAutoLayout: () => void;
  onFitView: () => void;
  onTraceUpstream: (nodeId: string) => void;
  onTraceDownstream: (nodeId: string) => void;
  onCopyNode: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onGroupSelected: () => void;
  onUngroupNode: (groupId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onToggleEdgeRequired: (edgeId: string, required: boolean) => void;
  onDeleteEdge: (edgeId: string) => void;
}

export function CanvasContextMenu({
  menu,
  hasClipboard,
  canGroupSelection,
  onClose,
  onAddNodeAt,
  onPasteAt,
  onAutoLayout,
  onFitView,
  onTraceUpstream,
  onTraceDownstream,
  onCopyNode,
  onDuplicateNode,
  onGroupSelected,
  onUngroupNode,
  onDeleteNode,
  onToggleEdgeRequired,
  onDeleteEdge,
}: CanvasContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const left = Math.min(menu.x, window.innerWidth - 230);
  const top = Math.min(menu.y, window.innerHeight - 280);

  const itemClass =
    'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-[#1A202C] transition-colors';

  return (
    <div
      ref={ref}
      role="menu"
      style={{ position: 'fixed', left, top }}
      className="z-50 w-56 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white dark:bg-[#131720] p-1.5 shadow-xl"
    >
      {menu.kind === 'canvas' && (
        <>
          <p className="px-2.5 py-1 text-[10px] font-medium text-slate-400 dark:text-[#64748B]">
            Quick Insert Component
          </p>
          {COMPONENT_CATALOG.slice(0, 5).map((item) => (
            <button
              key={item.category}
              type="button"
              role="menuitem"
              onClick={() => {
                onAddNodeAt(item, menu.flowPosition);
                onClose();
              }}
              className={itemClass}
            >
              <Plus className="h-3.5 w-3.5 text-[#6366F1]" />
              <span>Add {item.label}</span>
            </button>
          ))}
          <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
          {hasClipboard && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPasteAt(menu.flowPosition);
                onClose();
              }}
              className={itemClass}
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-slate-500" />
              <span>Paste Here</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAutoLayout();
              onClose();
            }}
            className={itemClass}
          >
            <GitFork className="h-3.5 w-3.5 text-slate-500" />
            <span>Auto Layout Graph</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onFitView();
              onClose();
            }}
            className={itemClass}
          >
            <Maximize2 className="h-3.5 w-3.5 text-slate-500" />
            <span>Fit View</span>
          </button>
        </>
      )}

      {menu.kind === 'node' && (
        <>
          {!menu.isGroup && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onTraceUpstream(menu.nodeId);
                  onClose();
                }}
                className={itemClass}
              >
                <ArrowUpLeft className="h-3.5 w-3.5 text-[#22D3EE]" />
                <span>Trace Upstream Dependencies</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onTraceDownstream(menu.nodeId);
                  onClose();
                }}
                className={itemClass}
              >
                <ArrowDownRight className="h-3.5 w-3.5 text-amber-500" />
                <span>Trace Downstream Impact</span>
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
            </>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopyNode(menu.nodeId);
              onClose();
            }}
            className={itemClass}
          >
            <Copy className="h-3.5 w-3.5 text-slate-500" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateNode(menu.nodeId);
              onClose();
            }}
            className={itemClass}
          >
            <Plus className="h-3.5 w-3.5 text-slate-500" />
            <span>Duplicate</span>
          </button>
          {canGroupSelection && !menu.isGroup && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onGroupSelected();
                onClose();
              }}
              className={itemClass}
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#6366F1]" />
              <span>Group Selected</span>
            </button>
          )}
          {menu.isGroup && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onUngroupNode(menu.nodeId);
                onClose();
              }}
              className={itemClass}
            >
              <Ungroup className="h-3.5 w-3.5 text-[#6366F1]" />
              <span>Ungroup Components</span>
            </button>
          )}
          <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteNode(menu.nodeId);
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>
        </>
      )}

      {menu.kind === 'edge' && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleEdgeRequired(menu.edgeId, !menu.required);
              onClose();
            }}
            className={itemClass}
          >
            <GitFork className="h-3.5 w-3.5 text-[#6366F1]" />
            <span>Mark as {menu.required ? 'Optional' : 'Required'}</span>
          </button>
          <div className="my-1 border-t border-slate-100 dark:border-[#1E2433]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteEdge(menu.edgeId);
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Dependency</span>
          </button>
        </>
      )}
    </div>
  );
}
