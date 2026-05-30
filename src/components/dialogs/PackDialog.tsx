import { useEffect, useRef, useState } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { usePanelStore } from '../../stores/panelStore';
import { archiveCreate } from '../../services/archive';
import type { PanelSide } from '../../types';

export function PackDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);
  const refreshPanel = usePanelStore((s) => s.refreshPanel);

  const sources = (dialogData.sources as string[]) || [];
  const destDir = (dialogData.destDir as string) || '';
  const destSide = (dialogData.destSide as PanelSide) || 'right';

  const defaultBase =
    sources.length === 1
      ? sources[0].replace(/\/+$/, '').split('/').pop() || 'archive'
      : 'archive';
  const [format, setFormat] = useState<'zip' | 'targz'>('zip');
  const [name, setName] = useState(`${defaultBase}.zip`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const dot = inputRef.current ? `${defaultBase}.zip`.lastIndexOf('.') : -1;
    if (inputRef.current && dot > 0) inputRef.current.setSelectionRange(0, dot);
  }, [defaultBase]);

  const onFormatChange = (f: 'zip' | 'targz') => {
    setFormat(f);
    const ext = f === 'zip' ? '.zip' : '.tar.gz';
    setName((n) => n.replace(/\.(zip|tar\.gz|tgz|tar)$/i, '') + ext);
  };

  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const target = `${destDir.replace(/\/$/, '')}/${name.trim()}`;
      await archiveCreate(sources, target, format);
      await refreshPanel(destSide);
      closeDialog();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[420px] p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)] mb-3">
          Pack {sources.length} item(s) (Alt+F5)
        </h3>
        <label className="block text-xs text-[var(--color-text-primary)] mb-2">
          <span className="block mb-1">Format</span>
          <select
            value={format}
            onChange={(e) => onFormatChange(e.target.value as 'zip' | 'targz')}
            className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
          >
            <option value="zip">ZIP (.zip)</option>
            <option value="targz">TAR.GZ (.tar.gz)</option>
          </select>
        </label>
        <label className="block text-xs text-[var(--color-text-primary)]">
          <span className="block mb-1">Archive name (in {destDir})</span>
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => { setName(e.target.value); setError(''); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
              if (e.key === 'Escape') closeDialog();
            }}
            className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-3 py-2 text-sm rounded border border-[var(--color-border)] outline-none focus:border-[var(--color-accent)] font-mono"
          />
        </label>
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
            disabled={busy}
            className="px-4 py-1.5 text-xs rounded bg-[var(--color-accent)] text-[var(--color-bg-primary)] hover:bg-[var(--color-accent-hover)] font-semibold disabled:opacity-50"
          >
            {busy ? 'Packing…' : 'Pack'}
          </button>
        </div>
      </div>
    </div>
  );
}
