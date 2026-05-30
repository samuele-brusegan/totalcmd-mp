import { useEffect, useState } from 'react';
import { useUIStore } from '../../stores/uiStore';
import type { ConflictItem, ConflictAction, ResolutionMap } from '../../services/conflicts';
import { srcIsNewer } from '../../services/conflicts';
import { formatFileSize, formatDate } from '../../utils/formatters';

const ALL_ACTIONS: { value: ConflictAction; label: string }[] = [
  { value: 'overwrite', label: 'Overwrite' },
  { value: 'skip', label: 'Skip' },
  { value: 'skip-if-newer', label: 'Overwrite if newer' },
  { value: 'rename', label: 'Keep both (rename)' },
];

export function ConflictDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);

  const conflicts = (dialogData.conflicts as ConflictItem[]) || [];
  const mode = (dialogData.mode as 'copy' | 'move') || 'copy';
  const allowRename = dialogData.allowRename !== false;
  const onResolve = dialogData.onResolve as ((r: ResolutionMap) => void) | undefined;
  const onCancel = dialogData.onCancel as (() => void) | undefined;

  const actions = allowRename
    ? ALL_ACTIONS
    : ALL_ACTIONS.filter((a) => a.value !== 'rename');

  const [globalAction, setGlobalAction] = useState<ConflictAction>('overwrite');
  const [perRow, setPerRow] = useState<Record<string, ConflictAction>>({});

  const cancel = () => {
    onCancel?.();
    closeDialog();
  };

  const apply = () => {
    const resolutions: ResolutionMap = {};
    for (const c of conflicts) {
      resolutions[c.name] = perRow[c.name] ?? globalAction;
    }
    onResolve?.(resolutions);
    closeDialog();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        apply();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conflicts, globalAction, perRow]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={cancel}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[640px] max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
            {conflicts.length} conflict{conflicts.length === 1 ? '' : 's'} on {mode}
          </h3>
          <div className="flex items-center gap-2 mt-2 text-xs text-[var(--color-text-primary)]">
            <span>Apply to all:</span>
            <select
              value={globalAction}
              onChange={(e) => {
                setGlobalAction(e.target.value as ConflictAction);
                setPerRow({});
              }}
              className="bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1 rounded border border-[var(--color-border)]"
            >
              {actions.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {conflicts.map((c) => {
            const action = perRow[c.name] ?? globalAction;
            const newer = srcIsNewer(c);
            return (
              <div
                key={c.name}
                className="flex items-center justify-between gap-3 px-2 py-1.5 border-b border-[var(--color-border)]/40 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[var(--color-text-primary)]">
                    {c.isDirectory ? '📁 ' : ''}
                    {c.name}
                  </div>
                  <div className="text-[10px] text-[var(--color-text-muted)] flex gap-3">
                    <span>
                      source: {formatFileSize(c.srcSize)} {formatDate(c.srcModified)}
                      {newer && (
                        <span className="text-[var(--color-accent)]"> (newer)</span>
                      )}
                    </span>
                    <span>
                      target: {formatFileSize(c.dstSize)} {formatDate(c.dstModified)}
                    </span>
                  </div>
                </div>
                <select
                  value={action}
                  onChange={(e) =>
                    setPerRow((prev) => ({
                      ...prev,
                      [c.name]: e.target.value as ConflictAction,
                    }))
                  }
                  className="bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1 rounded border border-[var(--color-border)] shrink-0"
                >
                  {actions.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 p-3 border-t border-[var(--color-border)]">
          <button
            onClick={cancel}
            className="px-4 py-1.5 text-xs rounded bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-active)]"
          >
            Cancel
          </button>
          <button
            onClick={apply}
            className="px-4 py-1.5 text-xs rounded bg-[var(--color-accent)] text-[var(--color-bg-primary)] hover:bg-[var(--color-accent-hover)] font-semibold"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
