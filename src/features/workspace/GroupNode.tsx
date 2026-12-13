import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { Folder } from 'lucide-react';
import { memo } from 'react';
import type { GraphNodeData } from '../../types';
import { cn } from '../../utils/cn';

export type GroupFlowNode = Node<GraphNodeData, 'groupNode'>;

function GroupNodeComponent({ data, selected }: NodeProps<GroupFlowNode>) {
  return (
    <div
      className={cn(
        'h-full w-full rounded-xl border border-dashed bg-slate-100/45 dark:bg-[#131720]/45 transition-colors',
        selected
          ? 'border-[#6366F1] ring-2 ring-[#6366F1]/20'
          : 'border-slate-300 dark:border-[#2C354A]'
      )}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={280}
        minHeight={180}
        lineClassName="!border-[#6366F1]/50"
        handleClassName="!h-2.5 !w-2.5 !rounded-xs !border !border-white !bg-[#6366F1]"
      />
      <div className="flex items-center justify-between border-b border-dashed border-slate-300/70 dark:border-[#242C3D] px-3.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Folder className="h-3.5 w-3.5 shrink-0 text-[#6366F1]" />
          <span className="truncate text-xs font-semibold text-slate-800 dark:text-[#E2E8F0]">
            {data.label || 'Component Group'}
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500 dark:text-[#64748B] shrink-0">
          Group
        </span>
      </div>
    </div>
  );
}

export const GroupNode = memo(GroupNodeComponent);
