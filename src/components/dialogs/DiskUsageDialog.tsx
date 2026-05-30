import { useCallback, useEffect, useState } from 'react';
import { X, Folder, File as FileIcon, Loader2, ArrowUp, RefreshCw } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { diskUsage, type UsageEntry } from '../../services/localFs';
import { formatFileSize } from '../../utils/formatters';

export function DiskUsageDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);

  const initialPath = (dialogData.path as string) || '/';
  const [path, setPath] = useState(initialPath);
  const [entries, setEntries] = useState<UsageEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const scan = useCallback(async (target: string) => {
    setLoading(true);
    setError('');
    try {
      const result = await diskUsage(target);
      setEntries(result);
    } catch (e) {
      setError(String(e));
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Defer so we don't update state synchronously inside the effect.
    queueMicrotask(() => scan(path));
  }, [path, scan]);

  const total = entries.reduce((acc, e) => acc + e.size, 0);
  const max = entries.length > 0 ? entries[0].size : 0;

  const goUp = () => {
    const parent = path.replace(/\/[^/]+\/?$/, '') || '/';
    if (parent !== path) setPath(parent);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[680px] h-[520px] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-3 border-b border-[var(--color-border)] gap-2">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)] flex-shrink-0">
            Disk usage
          </h3>
          <span className="flex-1 truncate text-xs text-[var(--color-text-muted)] font-mono" title={path}>
            {path}
          </span>
          <button onClick={goUp} className="p-1 rounded hover:bg-[var(--color-bg-hover)]" title="Parent folder">
            <ArrowUp size={14} />
          </button>
          <button onClick={() => scan(path)} className="p-1 rounded hover:bg-[var(--color-bg-hover)]" title="Rescan">
            <RefreshCw size={14} />
          </button>
          <button onClick={closeDialog} className="p-1 rounded hover:bg-[var(--color-bg-hover)]">
            <X size={14} />
          </button>
        </div>

        <div className="px-3 py-1.5 border-b border-[var(--color-border)] text-[10px] text-[var(--color-text-muted)] flex justify-between">
          <span>{entries.length} item(s)</span>
          <span>Total: {formatFileSize(total) || '0 B'}</span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex items-center gap-2 justify-center h-full text-xs text-[var(--color-text-muted)]">
              <Loader2 size={16} className="animate-spin" /> scanning…
            </div>
          )}
          {!loading && error && (
            <div className="p-4 text-xs text-[var(--color-archive)]">{error}</div>
          )}
          {!loading && !error && entries.map((e) => {
            const widthPct = max > 0 ? Math.max(2, Math.round((e.size / max) * 100)) : 0;
            const totalPct = total > 0 ? Math.round((e.size / total) * 100) : 0;
            return (
              <div
                key={e.path}
                onDoubleClick={() => e.isDir && setPath(e.path)}
                className="px-3 py-1 border-b border-[var(--color-border)]/30 hover:bg-[var(--color-bg-hover)]/50 cursor-default"
                title={e.isDir ? 'Double-click to drill in' : e.path}
              >
                <div className="flex items-center gap-2 text-xs">
                  {e.isDir ? (
                    <Folder size={13} className="text-[var(--color-dir)] flex-shrink-0" />
                  ) : (
                    <FileIcon size={13} className="text-[var(--color-text-muted)] flex-shrink-0" />
                  )}
                  <span className="flex-1 truncate text-[var(--color-text-primary)]">{e.name}</span>
                  <span className="text-[10px] text-[var(--color-text-muted)] w-10 text-right">{totalPct}%</span>
                  <span className="text-[11px] text-[var(--color-text-secondary)] w-20 text-right font-mono">
                    {formatFileSize(e.size) || '0 B'}
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 bg-[var(--color-bg-primary)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[var(--color-accent)]"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
