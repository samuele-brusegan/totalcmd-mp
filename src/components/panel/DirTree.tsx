import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ChevronDown, Folder, FolderOpen, Loader2 } from 'lucide-react';
import { usePanelStore } from '../../stores/panelStore';
import { listLocalDir } from '../../services/localFs';
import type { PanelSide } from '../../types';

interface DirTreeProps {
  side: PanelSide;
}

const ROOT = '/';

export function DirTree({ side }: DirTreeProps) {
  const tab = usePanelStore((s) => s[side].tabs[s[side].activeTabIndex]);
  const loadDirectory = usePanelStore((s) => s.loadDirectory);
  const setActiveSide = usePanelStore((s) => s.setActiveSide);

  const [expanded, setExpanded] = useState<Set<string>>(new Set([ROOT]));
  const [children, setChildren] = useState<Record<string, string[] | 'loading'>>({});

  const currentPath = tab?.currentPath ?? '';
  const disabled = Boolean(tab?.isRemote || tab?.archivePath);

  const loadChildren = useCallback(async (path: string) => {
    setChildren((c) => ({ ...c, [path]: 'loading' }));
    try {
      const entries = await listLocalDir(path);
      const dirs = entries
        .filter((e) => e.isDirectory)
        .map((e) => e.path)
        .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      setChildren((c) => ({ ...c, [path]: dirs }));
    } catch {
      setChildren((c) => ({ ...c, [path]: [] }));
    }
  }, []);

  useEffect(() => {
    if (!disabled && children[ROOT] === undefined) {
      // Defer to a microtask so we don't update state synchronously inside the effect.
      queueMicrotask(() => loadChildren(ROOT));
    }
  }, [disabled, children, loadChildren]);

  const toggle = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
        if (children[path] === undefined) loadChildren(path);
      }
      return next;
    });
  };

  const select = (path: string) => {
    setActiveSide(side);
    loadDirectory(side, path);
  };

  if (disabled) {
    return (
      <div className="w-[200px] border-r border-[var(--color-border)] overflow-auto p-2 text-[10px] text-[var(--color-text-muted)]">
        Tree view is only available for local folders.
      </div>
    );
  }

  const renderNode = (path: string, depth: number) => {
    const name = path === ROOT ? '/' : path.split('/').pop() || path;
    const isOpen = expanded.has(path);
    const kids = children[path];
    const isCurrent = currentPath === path;
    return (
      <div key={path}>
        <div
          className={`flex items-center gap-1 px-1 py-0.5 text-xs cursor-pointer whitespace-nowrap ${
            isCurrent
              ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]'
              : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
          }`}
          style={{ paddingLeft: `${depth * 12 + 4}px` }}
          onClick={() => select(path)}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggle(path);
            }}
            className="p-0.5 hover:bg-[var(--color-bg-active)] rounded flex-shrink-0"
          >
            {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          </button>
          {isOpen ? (
            <FolderOpen size={12} className="text-[var(--color-dir)] flex-shrink-0" />
          ) : (
            <Folder size={12} className="text-[var(--color-dir)] flex-shrink-0" />
          )}
          <span className="truncate">{name}</span>
        </div>
        {isOpen && (
          <div>
            {kids === 'loading' && (
              <div
                className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)] py-0.5"
                style={{ paddingLeft: `${(depth + 1) * 12 + 8}px` }}
              >
                <Loader2 size={10} className="animate-spin" /> loading…
              </div>
            )}
            {Array.isArray(kids) && kids.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-[200px] border-r border-[var(--color-border)] overflow-auto bg-[var(--color-bg-primary)] select-none">
      {renderNode(ROOT, 0)}
    </div>
  );
}
