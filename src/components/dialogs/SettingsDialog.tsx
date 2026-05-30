import { useEffect, useState } from 'react';
import { X, Monitor, Keyboard, Palette, FileEdit, RotateCcw } from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  useKeymapStore,
  comboFromEvent,
  prettyCombo,
  ACTION_LABELS,
  type ActionId,
} from '../../stores/keymapStore';
import { useT, useI18nStore, type Lang } from '../../i18n';

type SettingsTab = 'general' | 'appearance' | 'editor' | 'shortcuts';

export function SettingsDialog() {
  const closeDialog = useUIStore((s) => s.closeDialog);
  const settings = useSettingsStore();
  const t = useT();
  const lang = useI18nStore((s) => s.lang);
  const setLang = useI18nStore((s) => s.setLang);
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  const tabs: { id: SettingsTab; label: string; icon: typeof Monitor }[] = [
    { id: 'general', label: t('settings.general'), icon: Monitor },
    { id: 'appearance', label: t('settings.appearance'), icon: Palette },
    { id: 'editor', label: t('settings.editor'), icon: FileEdit },
    { id: 'shortcuts', label: t('settings.shortcuts'), icon: Keyboard },
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeDialog}>
      <div
        className="bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg shadow-xl w-[560px] h-[420px] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{t('settings.title')}</h3>
          <button onClick={closeDialog} className="p-1 hover:bg-[var(--color-bg-hover)] rounded">
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          <div className="w-[140px] border-r border-[var(--color-border)] p-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded text-xs ${
                  activeTab === tab.id
                    ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]'
                    : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                <tab.icon size={14} />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 overflow-y-auto">
            {activeTab === 'general' && (
              <div className="space-y-4">
                <label className="flex items-center justify-between text-xs text-[var(--color-text-primary)]">
                  <span>Show hidden files</span>
                  <input
                    type="checkbox"
                    checked={settings.showHidden}
                    onChange={(e) => settings.setShowHidden(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[var(--color-text-primary)]">
                  <span>Confirm file delete</span>
                  <input
                    type="checkbox"
                    checked={settings.confirmDelete}
                    onChange={(e) => settings.setConfirmDelete(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[var(--color-text-primary)]">
                  <span>Confirm file overwrite</span>
                  <input
                    type="checkbox"
                    checked={settings.confirmOverwrite}
                    onChange={(e) => settings.setConfirmOverwrite(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[var(--color-text-primary)]">
                  <span>
                    Delete to trash (F8)
                    <span className="block text-[10px] text-[var(--color-text-muted)]">
                      Move to system trash instead of deleting permanently; Ctrl+Z to undo.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.useTrash}
                    onChange={(e) => settings.setUseTrash(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                </label>
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">Default sort column</span>
                  <select
                    value={settings.defaultSortColumn}
                    onChange={(e) => settings.setDefaultSortColumn(e.target.value as 'name' | 'size' | 'modified' | 'extension')}
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="name">Name</option>
                    <option value="size">Size</option>
                    <option value="modified">Date</option>
                    <option value="extension">Extension</option>
                  </select>
                </label>

                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">
                    FTP/SFTP parallel transfers:{' '}
                    <span className="text-[var(--color-accent)] font-mono">
                      {settings.ftpParallelTransfers}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    step={1}
                    value={settings.ftpParallelTransfers}
                    onChange={(e) =>
                      settings.setFtpParallelTransfers(parseInt(e.target.value, 10))
                    }
                    className="w-full accent-[var(--color-accent)]"
                  />
                  <span className="block mt-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                    Numero di connessioni simultanee per copie/upload/download
                    ricorsivi. Più alto = più veloce con tanti file piccoli, ma
                    molti server limitano le connessioni concorrenti per IP
                    (Tophost ~5-10). 1 = sequenziale.
                  </span>
                </label>
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="space-y-4">
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">{t('settings.language')}</span>
                  <select
                    value={lang}
                    onChange={(e) => setLang(e.target.value as Lang)}
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="en">English</option>
                    <option value="it">Italiano</option>
                  </select>
                </label>
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">Theme</span>
                  <select
                    value={settings.theme}
                    onChange={(e) => settings.setTheme(e.target.value as 'dark' | 'light')}
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="dark">Dark (Catppuccin)</option>
                    <option value="light">Light</option>
                  </select>
                </label>
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">Window controls style</span>
                  <select
                    value={settings.windowControlStyle}
                    onChange={(e) =>
                      settings.setWindowControlStyle(e.target.value as 'auto' | 'macos' | 'windows')
                    }
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="auto">Auto (follow desktop)</option>
                    <option value="macos">macOS traffic lights</option>
                    <option value="windows">Windows/Linux icons</option>
                  </select>
                  <span className="block mt-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                    Button position always follows your desktop; this only changes the icon style.
                  </span>
                </label>
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">Font size</span>
                  <select
                    value={settings.fontSize}
                    onChange={(e) => settings.setFontSize(e.target.value as 'small' | 'medium' | 'large')}
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="small">Small (11px)</option>
                    <option value="medium">Medium (12px)</option>
                    <option value="large">Large (14px)</option>
                  </select>
                </label>
                <label className="flex items-center justify-between text-xs text-[var(--color-text-primary)]">
                  <span>Show file icons</span>
                  <input
                    type="checkbox"
                    checked={settings.showIcons}
                    onChange={(e) => settings.setShowIcons(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                </label>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="space-y-4">
                <label className="block text-xs text-[var(--color-text-primary)]">
                  <span className="block mb-1">Editor mode (F4)</span>
                  <select
                    value={settings.editorMode}
                    onChange={(e) =>
                      settings.setEditorMode(e.target.value as 'internal' | 'external')
                    }
                    className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)]"
                  >
                    <option value="internal">Internal (new window)</option>
                    <option value="external">External program</option>
                  </select>
                  <span className="block mt-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                    Internal: a new app window with a built-in editor (auto-uploads
                    edits to remote on save). External: spawn a configured program;
                    re-upload of remote files is manual in this mode.
                  </span>
                </label>

                {settings.editorMode === 'external' && (
                  <label className="block text-xs text-[var(--color-text-primary)]">
                    <span className="block mb-1">External editor command</span>
                    <input
                      type="text"
                      value={settings.externalEditorCommand}
                      onChange={(e) =>
                        settings.setExternalEditorCommand(e.target.value)
                      }
                      placeholder="e.g. code, gedit, kate, subl, notepad"
                      className="w-full bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] px-2 py-1.5 rounded border border-[var(--color-border)] font-mono"
                    />
                    <span className="block mt-1 text-[10px] text-[var(--color-text-muted)] leading-snug">
                      The file path is appended as the last argument. You can include
                      flags, e.g. <code>code --wait</code>.
                    </span>
                  </label>
                )}
              </div>
            )}

            {activeTab === 'shortcuts' && <ShortcutsEditor />}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShortcutsEditor() {
  const bindings = useKeymapStore((s) => s.bindings);
  const setBinding = useKeymapStore((s) => s.setBinding);
  const resetBinding = useKeymapStore((s) => s.resetBinding);
  const resetAll = useKeymapStore((s) => s.resetAll);
  const [capturing, setCapturing] = useState<ActionId | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturing(null);
        return;
      }
      const combo = comboFromEvent(e);
      if (combo) {
        setBinding(capturing, combo);
        setCapturing(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturing, setBinding]);

  const ids = Object.keys(ACTION_LABELS) as ActionId[];
  // Detect duplicate combos to warn the user.
  const counts = new Map<string, number>();
  ids.forEach((id) => counts.set(bindings[id], (counts.get(bindings[id]) || 0) + 1));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-[var(--color-text-muted)]">
          Click a shortcut, then press the new key combination (Esc to cancel).
        </p>
        <button
          onClick={resetAll}
          className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
        >
          <RotateCcw size={11} /> Reset all
        </button>
      </div>
      {ids.map((id) => {
        const combo = bindings[id];
        const dup = (counts.get(combo) || 0) > 1;
        return (
          <div key={id} className="flex items-center justify-between text-xs py-0.5">
            <span className="text-[var(--color-text-primary)]">{ACTION_LABELS[id]}</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCapturing(id)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                  capturing === id
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)] animate-pulse'
                    : dup
                    ? 'border-[var(--color-archive)] text-[var(--color-archive)]'
                    : 'border-[var(--color-border)] text-[var(--color-text-muted)]'
                } bg-[var(--color-bg-primary)] hover:border-[var(--color-accent)]`}
                title={dup ? 'Duplicate binding!' : 'Click to rebind'}
              >
                {capturing === id ? 'press keys…' : prettyCombo(combo)}
              </button>
              <button
                onClick={() => resetBinding(id)}
                className="p-0.5 rounded hover:bg-[var(--color-bg-active)] text-[var(--color-text-muted)]"
                title="Reset to default"
              >
                <RotateCcw size={10} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
