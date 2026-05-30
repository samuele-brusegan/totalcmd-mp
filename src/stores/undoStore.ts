import { create } from 'zustand';
import {
  restoreTrashed,
  moveItems,
  renameItem,
  type TrashedItem,
} from '../services/localFs';

/** How long (ms) an operation stays undoable before it expires. */
const UNDO_TIMEOUT_MS = 30_000;

/** A trash/delete that can be undone by restoring the items. */
interface TrashAction {
  kind: 'trash';
  items: TrashedItem[];
  label: string;
}

/** A move (across/within panels) undone by moving the items back. */
interface MoveAction {
  kind: 'move';
  /** Final paths of the moved items at the destination. */
  movedPaths: string[];
  /** Directory the items originally came from. */
  originalDir: string;
  label: string;
}

/** A rename undone by renaming back. */
interface RenameAction {
  kind: 'rename';
  oldPath: string;
  newPath: string;
  label: string;
}

export type UndoAction = TrashAction | MoveAction | RenameAction;

interface UndoStore {
  /** The last undoable action, or null if none / expired. */
  last: (UndoAction & { at: number }) | null;
  pushTrash: (items: TrashedItem[], label: string) => void;
  pushMove: (movedPaths: string[], originalDir: string, label: string) => void;
  pushRename: (oldPath: string, newPath: string, label: string) => void;
  /** Run the undo if one is available and not expired. Returns a status
   *  message on success, or null if there was nothing to undo. */
  undo: () => Promise<string | null>;
  clear: () => void;
}

let expiryTimer: ReturnType<typeof setTimeout> | null = null;

export const useUndoStore = create<UndoStore>((set, get) => {
  function record(action: UndoAction) {
    if (expiryTimer) clearTimeout(expiryTimer);
    set({ last: { ...action, at: Date.now() } });
    expiryTimer = setTimeout(() => set({ last: null }), UNDO_TIMEOUT_MS);
  }

  return {
    last: null,

    pushTrash: (items, label) => {
      if (items.length === 0) return; // nothing restorable on this platform
      record({ kind: 'trash', items, label });
    },

    pushMove: (movedPaths, originalDir, label) =>
      record({ kind: 'move', movedPaths, originalDir, label }),

    pushRename: (oldPath, newPath, label) =>
      record({ kind: 'rename', oldPath, newPath, label }),

    undo: async () => {
      const last = get().last;
      if (!last) return null;
      if (Date.now() - last.at > UNDO_TIMEOUT_MS) {
        set({ last: null });
        return null;
      }

      try {
        switch (last.kind) {
          case 'trash':
            await restoreTrashed(last.items.map((i) => i.id));
            break;
          case 'move':
            await moveItems(last.movedPaths, last.originalDir);
            break;
          case 'rename':
            await renameItem(last.newPath, last.oldPath);
            break;
        }
      } finally {
        if (expiryTimer) clearTimeout(expiryTimer);
        set({ last: null });
      }
      return `Undone: ${last.label}`;
    },

    clear: () => {
      if (expiryTimer) clearTimeout(expiryTimer);
      set({ last: null });
    },
  };
});
