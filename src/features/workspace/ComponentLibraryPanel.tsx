import { Plus, Search } from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import type { ComponentCatalogItem } from '../../types';
import {
  COMPONENT_CATALOG,
  getIconForCategory,
} from './componentCatalog';

interface ComponentLibraryPanelProps {
  onAddComponent: (item: ComponentCatalogItem) => void;
}

export function ComponentLibraryPanel({ onAddComponent }: ComponentLibraryPanelProps) {
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = COMPONENT_CATALOG.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.defaultDescription.toLowerCase().includes(q)
    );

    const groups = new Map<string, ComponentCatalogItem[]>();
    for (const item of filtered) {
      const list = groups.get(item.group) ?? [];
      list.push(item);
      groups.set(item.group, list);
    }
    return Array.from(groups.entries());
  }, [query]);

  const handleDragStart = (event: DragEvent<HTMLDivElement>, item: ComponentCatalogItem) => {
    event.dataTransfer.setData('application/chainreaction-node', JSON.stringify(item));
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside className="flex h-full w-[256px] max-w-[85vw] shrink-0 flex-col border-r border-slate-200 dark:border-[#1E2433] bg-white dark:bg-[#0E1118]">
      <div className="border-b border-slate-200 dark:border-[#1E2433] px-3.5 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Component Library
          </h2>
          <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-[#64748B]">
            {COMPONENT_CATALOG.length} types
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#64748B]">
          Drag onto canvas or click to insert
        </p>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-[#64748B]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 13 node types..."
            aria-label="Search component library"
            className="w-full rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:border-[#6366F1] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {grouped.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-[#64748B]">
            No matching components.
          </p>
        ) : (
          grouped.map(([groupName, items]) => (
            <div key={groupName}>
              <p className="px-1 text-[11px] font-medium text-slate-500 dark:text-[#64748B]">
                {groupName}
              </p>
              <div className="mt-1.5 space-y-1">
                {items.map((item) => {
                  const Icon = getIconForCategory(item.category);
                  return (
                    <div
                      key={item.category}
                      draggable
                      onDragStart={(e) => handleDragStart(e, item)}
                      onClick={() => onAddComponent(item)}
                      role="button"
                      tabIndex={0}
                      title={item.defaultDescription}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onAddComponent(item);
                        }
                      }}
                      className="group flex items-center justify-between gap-2 rounded-lg border border-transparent px-2 py-2 cursor-grab active:cursor-grabbing hover:border-slate-200 dark:hover:border-[#1E2433] hover:bg-slate-50 dark:hover:bg-[#131720] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-[#1E2433] bg-slate-50 dark:bg-[#0B0D12]"
                          style={{ color: item.accentColor }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-800 dark:text-[#E2E8F0]">
                            {item.label}
                          </p>
                          <p className="truncate font-mono text-[10px] text-slate-500 dark:text-[#64748B]">
                            C{item.defaultCriticalityScore} · {item.defaultRecoveryTimeMinutes}m MTTR
                          </p>
                        </div>
                      </div>
                      <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
