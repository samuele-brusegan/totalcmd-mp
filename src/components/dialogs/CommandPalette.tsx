import { useEffect, useMemo, useRef, useState } from 'react';
import { Star, Clock, Folder, StarOff, Terminal } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { usePanelStore } from '../../stores/panelStore';
import { useBookmarkStore } from '../../stores/bookmarkStore';
import { usePluginStore } from '../../stores/pluginStore';

interface Item {
  kind: 'bookmark' | 'history' | 'command';
  label: string;
  path: string;
  id?: string;
  run?: () => void;
}

/** Case-insensitive subsequence match (fuzzy). */
function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let i = 0;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) i++;
  }
  return i === q.length;
}

export function CommandPalette() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const bookmarks = useBookmarkStore((s) => s.bookmarks);
  const history = useBookmarkStore((s) => s.history);
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);
  const pluginCommands = usePluginStore((s) => s.commands);

  const activeSide = usePanelStore((s) => s.activeSide);
  const loadDirectory = usePanelStore((s) => s.loadDirectory);
  const addTab = usePanelStore((s) => s.addTab);
  const getActiveTab = usePanelStore((s) => s.getActiveTab);

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<Item[]>(() => {
    const cmds: Item[] = pluginCommands.map((c) => ({
      kind: 'command',
      label: c.label,
      path: c.id,
      id: c.id,
      run: c.run,
    }));
    const bm: Item[] = bookmarks.map((b) => ({
      kind: 'bookmark',
      label: b.label,
      path: b.path,
      id: b.id,
    }));
    const bookmarkPaths = new Set(bookmarks.map((b) => b.path));
    const hist: Item[] = history
      .filter((p) => !bookmarkPaths.has(p))
      .map((p) => ({ kind: 'history', label: p, path: p }));
    return [...cmds, ...bm, ...hist].filter(
      (it) => fuzzyMatch(query, it.label) || fuzzyMatch(query, it.path)
    );
  }, [bookmarks, history, pluginCommands, query]);

  const jump = (path: string) => {
    const tab = getActiveTab(activeSide);
    if (tab?.isRemote) {
      addTab(activeSide, path);
    }
    loadDirectory(activeSide, path);
    closeDialog();
  };

  const activateItem = (it: Item) => {
    if (it.kind === 'command' && it.run) {
      closeDialog();
      Promise.resolve(it.run()).catch((e) => console.error('Plugin command failed:', e));
    } else {
      jump(it.path);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDialog();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(items.length - 1, c + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(0, c - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = items[cursor];
      if (it) activateItem(it);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 pt-[12vh]" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[560px] max-h-[60vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Jump to bookmark or recent folder…"
          className="bg-transparent text-sm text-[var(--color-text-primary)] px-4 py-3 outline-none border-b border-[var(--color-border)]"
        />
        <div className="flex-1 overflow-y-auto py-1">
          {items.length === 0 && (
            <div className="px-4 py-3 text-xs text-[var(--color-text-muted)]">
              No bookmarks or history match.
            </div>
          )}
          {items.map((it, i) => (
            <div
              key={`${it.kind}-${it.path}`}
              onMouseEnter={() => setCursor(i)}
              onClick={() => activateItem(it)}
              className={`flex items-center gap-2 px-4 py-1.5 text-xs cursor-pointer ${
                i === cursor
                  ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]'
                  : 'text-[var(--color-text-primary)]'
              }`}
            >
              {it.kind === 'bookmark' ? (
                <Star size={13} className="text-yellow-400 flex-shrink-0" />
              ) : it.kind === 'command' ? (
                <Terminal size={13} className="text-[var(--color-accent)] flex-shrink-0" />
              ) : (
                <Clock size={13} className="text-[var(--color-text-muted)] flex-shrink-0" />
              )}
              <span className="truncate">{it.label}</span>
              <span className="ml-auto truncate text-[10px] text-[var(--color-text-muted)] max-w-[260px]">
                {it.kind === 'command' ? 'plugin command' : it.path}
              </span>
              {it.kind !== 'command' && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleBookmark(it.path);
                  }}
                  className="p-0.5 rounded hover:bg-[var(--color-bg-active)] flex-shrink-0"
                  title={it.kind === 'bookmark' ? 'Remove bookmark' : 'Add bookmark'}
                >
                  {it.kind === 'bookmark' ? (
                    <StarOff size={12} className="text-[var(--color-text-muted)]" />
                  ) : (
                    <Folder size={12} className="text-[var(--color-text-muted)]" />
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="px-4 py-1.5 border-t border-[var(--color-border)] text-[10px] text-[var(--color-text-muted)] flex gap-3">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>Ctrl+D bookmark current dir</span>
        </div>
      </div>
    </div>
  );
}
