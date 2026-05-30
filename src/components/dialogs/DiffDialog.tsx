import { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { fileDiff, type DiffResult } from '../../services/localFs';

export function DiffDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);

  const pathA = dialogData.pathA as string;
  const pathB = dialogData.pathB as string;

  const [result, setResult] = useState<DiffResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fileDiff(pathA, pathB)
      .then((r) => !cancelled && setResult(r))
      .catch((e) => !cancelled && setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [pathA, pathB]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDialog();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeDialog]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[820px] h-[600px] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-3 border-b border-[var(--color-border)] gap-2">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
            Diff (Shift+F3)
          </h3>
          <span className="flex-1 truncate text-xs text-[var(--color-text-muted)]">
            {result ? `${result.leftName} ↔ ${result.rightName}` : ''}
            {result?.kind === 'binary' && (
              <span className="ml-2 text-[var(--color-archive)]">[binary / hex]</span>
            )}
          </span>
          <button onClick={closeDialog} className="p-1 rounded hover:bg-[var(--color-bg-hover)]">
            <X size={14} />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-[var(--color-bg-primary)]">
          {error && <div className="p-4 text-xs text-[var(--color-archive)]">{error}</div>}
          {!error && !result && (
            <div className="flex items-center gap-2 justify-center h-full text-xs text-[var(--color-text-muted)]">
              <Loader2 size={16} className="animate-spin" /> diffing…
            </div>
          )}
          {result && result.identical && (
            <div className="p-4 text-xs text-green-400">Files are identical.</div>
          )}
          {result && !result.identical && (
            <pre className="text-[11px] font-mono p-2 whitespace-pre">
              {result.diff.split('\n').map((line, i) => {
                let cls = 'text-[var(--color-text-primary)]';
                if (line.startsWith('+')) cls = 'text-green-400';
                else if (line.startsWith('-')) cls = 'text-red-400';
                else if (line.startsWith('@')) cls = 'text-[var(--color-accent)]';
                return (
                  <div key={i} className={cls}>
                    {line || '\u00A0'}
                  </div>
                );
              })}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
