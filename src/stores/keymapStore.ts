import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Identifiers for every rebindable action. */
export type ActionId =
  | 'switchPanel'
  | 'toggleFullscreen'
  | 'selectAll'
  | 'undo'
  | 'setTags'
  | 'diskUsage'
  | 'toggleTree'
  | 'commandPalette'
  | 'bookmarkDir'
  | 'historyBack'
  | 'historyForward'
  | 'newTab'
  | 'closeTab'
  | 'quickFilter'
  | 'connectionManager'
  | 'searchFiles'
  | 'quickConnect'
  | 'gitPanel'
  | 'multiRename'
  | 'invertSelection'
  | 'driveLeft'
  | 'driveRight'
  | 'pack'
  | 'help'
  | 'refresh'
  | 'view'
  | 'diff'
  | 'edit'
  | 'copy'
  | 'move'
  | 'rename'
  | 'mkdir'
  | 'deleteItems'
  | 'properties';

/** Default key combo for each action (see `comboFromEvent`). */
export const DEFAULT_BINDINGS: Record<ActionId, string> = {
  switchPanel: 'Tab',
  toggleFullscreen: 'F11',
  selectAll: 'Ctrl+a',
  undo: 'Ctrl+z',
  setTags: 'Ctrl+Shift+l',
  diskUsage: 'Ctrl+u',
  toggleTree: 'Ctrl+b',
  commandPalette: 'Ctrl+k',
  bookmarkDir: 'Ctrl+d',
  historyBack: 'Alt+ArrowLeft',
  historyForward: 'Alt+ArrowRight',
  newTab: 'Ctrl+t',
  closeTab: 'Ctrl+w',
  quickFilter: 'Ctrl+s',
  connectionManager: 'Ctrl+f',
  searchFiles: 'Ctrl+Shift+f',
  quickConnect: 'Ctrl+q',
  gitPanel: 'Ctrl+g',
  multiRename: 'Ctrl+m',
  invertSelection: '*',
  driveLeft: 'Alt+F1',
  driveRight: 'Alt+F2',
  pack: 'Alt+F5',
  help: 'F1',
  refresh: 'F2',
  view: 'F3',
  diff: 'Shift+F3',
  edit: 'F4',
  copy: 'F5',
  move: 'F6',
  rename: 'Shift+F6',
  mkdir: 'F7',
  deleteItems: 'F8',
  properties: 'Alt+Enter',
};

/** Human-readable labels for the shortcut editor. */
export const ACTION_LABELS: Record<ActionId, string> = {
  switchPanel: 'Switch panel',
  toggleFullscreen: 'Toggle fullscreen',
  selectAll: 'Select all',
  undo: 'Undo (move/rename/delete)',
  setTags: 'Set tags/labels',
  diskUsage: 'Disk usage analyzer',
  toggleTree: 'Toggle directory tree',
  commandPalette: 'Command palette',
  bookmarkDir: 'Bookmark current dir',
  historyBack: 'History back',
  historyForward: 'History forward',
  newTab: 'New tab',
  closeTab: 'Close tab',
  quickFilter: 'Quick filter',
  connectionManager: 'Connection manager',
  searchFiles: 'Search files',
  quickConnect: 'Quick connect',
  gitPanel: 'Toggle git panel',
  multiRename: 'Multi-rename',
  invertSelection: 'Invert selection',
  driveLeft: 'Left drive selector',
  driveRight: 'Right drive selector',
  pack: 'Pack into archive',
  help: 'Help',
  refresh: 'Refresh',
  view: 'View file',
  diff: 'Diff two files',
  edit: 'Edit file',
  copy: 'Copy / extract',
  move: 'Move',
  rename: 'Rename',
  mkdir: 'Create directory',
  deleteItems: 'Delete / trash',
  properties: 'File properties',
};

interface KeymapStore {
  bindings: Record<ActionId, string>;
  setBinding: (action: ActionId, combo: string) => void;
  resetBinding: (action: ActionId) => void;
  resetAll: () => void;
}

export const useKeymapStore = create<KeymapStore>()(
  persist(
    (set) => ({
      bindings: { ...DEFAULT_BINDINGS },
      setBinding: (action, combo) =>
        set((s) => ({ bindings: { ...s.bindings, [action]: combo } })),
      resetBinding: (action) =>
        set((s) => ({ bindings: { ...s.bindings, [action]: DEFAULT_BINDINGS[action] } })),
      resetAll: () => set({ bindings: { ...DEFAULT_BINDINGS } }),
    }),
    {
      name: 'totalcmd-keymap',
      // Merge persisted bindings over defaults so newly-added actions appear.
      merge: (persisted, current) => {
        const p = (persisted as Partial<KeymapStore>) || {};
        return {
          ...current,
          ...p,
          bindings: { ...DEFAULT_BINDINGS, ...(p.bindings || {}) },
        };
      },
    }
  )
);

/** Build a "Ctrl+Shift+f"-style combo string from a keyboard event, or null
 *  for a bare modifier press. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const k = e.key;
  if (k === 'Control' || k === 'Alt' || k === 'Shift' || k === 'Meta') return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  const key = /^[a-zA-Z]$/.test(k) ? k.toLowerCase() : k;
  parts.push(key);
  return parts.join('+');
}

/** Pretty display for a combo string (e.g. "Ctrl+Shift+l" → "Ctrl+Shift+L"). */
export function prettyCombo(combo: string): string {
  return combo
    .split('+')
    .map((t) => (t.length === 1 ? t.toUpperCase() : t.replace('Arrow', '')))
    .join('+');
}
