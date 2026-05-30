import { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { fileProperties, fileHash, type FileProperties } from '../../services/localFs';
import { formatFileSize, formatDate } from '../../utils/formatters';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-0.5">
      <span className="w-28 flex-shrink-0 text-[var(--color-text-muted)]">{label}</span>
      <span className="flex-1 break-all text-[var(--color-text-primary)]">{value}</span>
    </div>
  );
}

export function PropertiesDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const dialogData = useUIStore((s) => s.dialogData);
  const path = dialogData.path as string;

  const [props, setProps] = useState<FileProperties | null>(null);
  const [error, setError] = useState('');
  const [hashes, setHashes] = useState<{ sha256?: string; md5?: string }>({});
  const [hashing, setHashing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fileProperties(path)
      .then((p) => !cancelled && setProps(p))
      .catch((e) => !cancelled && setError(String(e)));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDialog();
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [path, closeDialog]);

  const computeHash = async (algo: 'sha256' | 'md5') => {
    setHashing(algo);
    try {
      const h = await fileHash(path, algo);
      setHashes((prev) => ({ ...prev, [algo]: h }));
    } catch (e) {
      setHashes((prev) => ({ ...prev, [algo]: `error: ${e}` }));
    } finally {
      setHashing(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[520px] max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Properties</h3>
          <button onClick={closeDialog} className="p-1 rounded hover:bg-[var(--color-bg-hover)]">
            <X size={14} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {error && <div className="text-[var(--color-archive)]">{error}</div>}
          {!error && !props && (
            <div className="flex items-center gap-2 text-[var(--color-text-muted)]">
              <Loader2 size={14} className="animate-spin" /> loading…
            </div>
          )}
          {props && (
            <>
              <Row label="Name" value={props.name} />
              <Row label="Path" value={props.path} />
              <Row label="Type" value={props.isDir ? 'Directory' : props.isSymlink ? 'Symlink' : 'File'} />
              <Row label="Size" value={`${formatFileSize(props.size) || '0 B'} (${props.size} bytes)`} />
              <Row label="Modified" value={formatDate(props.modified) || '—'} />
              <Row label="Created" value={formatDate(props.created) || '—'} />
              <Row label="Accessed" value={formatDate(props.accessed) || '—'} />
              {props.permissions && (
                <Row label="Permissions" value={`${props.permissions}  (${props.modeOctal})`} />
              )}
              {props.owner && <Row label="Owner / Group" value={`${props.owner} / ${props.group}`} />}

              <div className="mt-3 mb-1 text-[var(--color-text-muted)] uppercase text-[10px]">Checksums</div>
              {(['sha256', 'md5'] as const).map((algo) => (
                <div key={algo} className="flex gap-2 py-0.5 items-center">
                  <span className="w-28 flex-shrink-0 text-[var(--color-text-muted)] uppercase">{algo}</span>
                  {hashes[algo] ? (
                    <span className="flex-1 break-all font-mono text-[var(--color-text-primary)]">{hashes[algo]}</span>
                  ) : props.isDir ? (
                    <span className="flex-1 text-[var(--color-text-muted)]">n/a (directory)</span>
                  ) : (
                    <button
                      onClick={() => computeHash(algo)}
                      disabled={hashing !== null}
                      className="px-2 py-0.5 rounded text-[10px] bg-[var(--color-bg-hover)] hover:bg-[var(--color-bg-active)] disabled:opacity-40"
                    >
                      {hashing === algo ? 'computing…' : 'compute'}
                    </button>
                  )}
                </div>
              ))}

              {props.xattrs.length > 0 && (
                <>
                  <div className="mt-3 mb-1 text-[var(--color-text-muted)] uppercase text-[10px]">
                    Extended attributes
                  </div>
                  {props.xattrs.map((x) => (
                    <Row key={x.key} label={x.key} value={x.value} />
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
