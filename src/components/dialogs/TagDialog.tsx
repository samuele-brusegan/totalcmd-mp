import { useEffect, useRef, useState } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { usePanelStore } from '../../stores/panelStore';
import { setTags, getTags, tagColor } from '../../services/tags';

export function TagDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);
  const activeSide = usePanelStore((s) => s.activeSide);
  const refreshPanel = usePanelStore((s) => s.refreshPanel);

  const paths = (dialogData.paths as string[]) || [];
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Pre-fill with the first file's existing tags (best-effort).
    (async () => {
      if (paths.length === 1) {
        try {
          const existing = await getTags(paths[0]);
          setValue(existing.join(', '));
        } catch {
          /* ignore */
        }
      }
    })();
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsed = value
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const submit = async () => {
    try {
      await Promise.all(paths.map((p) => setTags(p, parsed)));
      await refreshPanel(activeSide);
      closeDialog();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[440px] p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
          Tags for {paths.length} item(s)
        </h3>
        <p className="text-[10px] text-[var(--color-text-muted)] mb-3">
          Comma-separated. Replaces existing tags.
        </p>
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(''); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
            if (e.key === 'Escape') closeDialog();
          }}
          placeholder="e.g. work, important, todo"
          className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-3 py-2 text-sm rounded border border-[var(--color-border)] outline-none focus:border-[var(--color-accent)]"
        />
        {parsed.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {parsed.map((t) => (
              <span
                key={t}
                className="px-1.5 rounded text-[10px] text-black/80"
                style={{ backgroundColor: tagColor(t) }}
              >
                {t}
              </span>
            ))}
          </div>
        )}
        {error && <p className="text-xs text-[var(--color-archive)] mt-2">{error}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={closeDialog}
            className="px-4 py-1.5 text-xs rounded bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-active)]"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            className="px-4 py-1.5 text-xs rounded bg-[var(--color-accent)] text-[var(--color-bg-primary)] hover:bg-[var(--color-accent-hover)] font-semibold"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
