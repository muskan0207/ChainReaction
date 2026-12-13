import { AlertTriangle, MousePointer2, RefreshCw, Users, Wifi, WifiOff } from 'lucide-react';
import { useCollaborationStore } from '../../stores/useCollaborationStore';
import type { GraphEdge, GraphNode } from '../../types';

interface CollaborationOverlayProps {
  onApplyLatestGraph: (graph: { version: number; nodes: GraphNode[]; edges: GraphEdge[] }) => void;
}

/**
 * Renders live Socket.IO collaborator presence, remote cursor pointers,
 * and optimistic concurrency conflict resolution when connected to the NestJS backend.
 * Renders nothing in Local Preview mode to keep the workspace clean.
 */
export function CollaborationOverlay({ onApplyLatestGraph }: CollaborationOverlayProps) {
  const status = useCollaborationStore((s) => s.status);
  const members = useCollaborationStore((s) => s.members);
  const cursors = useCollaborationStore((s) => s.cursors);
  const conflict = useCollaborationStore((s) => s.conflict);
  const clearConflict = useCollaborationStore((s) => s.clearConflict);

  if (status === 'disconnected' && !conflict && members.length === 0) {
    return null;
  }

  return (
    <>
      {/* Top-right compact collaboration presence strip */}
      <div className="pointer-events-auto absolute right-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#242C3D] bg-white/95 dark:bg-[#131720]/95 px-2.5 py-1.5 shadow-sm">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-[#CBD5E1]">
          {status === 'connected' ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-amber-500" />
          )}
          <span className="capitalize">{status}</span>
        </div>

        {members.length > 0 && (
          <div className="flex items-center gap-1 border-l border-slate-200 dark:border-[#242C3D] pl-2">
            <Users className="h-3 w-3 text-slate-400" />
            <div className="flex -space-x-1.5">
              {members.slice(0, 5).map((m) => (
                <span
                  key={m.socketId}
                  title={`${m.displayName} (${m.role})`}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold text-white ring-1 ring-white dark:ring-[#131720]"
                  style={{ backgroundColor: m.avatarColor }}
                >
                  {m.displayName
                    .trim()
                    .split(/\s+/)
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Optimistic concurrency conflict resolution banner */}
      {conflict && (
        <div
          role="alert"
          className="pointer-events-auto absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-[#1F1A12] px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 shadow-lg"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span>{conflict.message}</span>
          <button
            type="button"
            onClick={() => {
              onApplyLatestGraph(conflict.latestGraph);
              clearConflict();
            }}
            className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
          >
            <RefreshCw className="h-3 w-3" />
            Reload v{conflict.latestGraph.version}
          </button>
        </div>
      )}

      {/* Remote collaborator cursors */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {Object.entries(cursors).map(([socketId, cursor]) => (
          <div
            key={socketId}
            className="absolute flex items-start gap-1 transition-transform duration-75"
            style={{ transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)` }}
          >
            <MousePointer2
              className="h-3.5 w-3.5 -rotate-12 drop-shadow"
              style={{ color: cursor.avatarColor, fill: cursor.avatarColor }}
            />
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-medium text-white shadow"
              style={{ backgroundColor: cursor.avatarColor }}
            >
              {cursor.displayName}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
