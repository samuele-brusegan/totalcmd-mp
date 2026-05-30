import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type QueueKind = 'download' | 'upload';
export type QueueStatus = 'running' | 'done' | 'error' | 'interrupted';

/** A persisted description of a remote transfer, sufficient to resume it after
 *  an interruption or an app restart. */
export interface QueueEntry {
  id: string;
  label: string;
  kind: QueueKind;
  connectionId: string;
  /** Download: remote source paths. Upload: local source paths. */
  sourcePaths: string[];
  /** Download only: whether each source is a directory. */
  isDir: boolean[];
  /** Download: local destination dir. Upload: remote destination dir. */
  destDir: string;
  status: QueueStatus;
  message: string | null;
  updatedAt: number;
}

interface TransferQueueStore {
  entries: QueueEntry[];
  add: (entry: Omit<QueueEntry, 'updatedAt'>) => void;
  update: (id: string, partial: Partial<QueueEntry>) => void;
  remove: (id: string) => void;
  clearFinished: () => void;
  /** Mark any entry left in `running` (from a previous session that didn't
   *  finish) as `interrupted` so the user can resume it. */
  reconcileOnStartup: () => void;
}

export const useTransferQueueStore = create<TransferQueueStore>()(
  persist(
    (set) => ({
      entries: [],

      add: (entry) =>
        set((s) => ({
          entries: [...s.entries, { ...entry, updatedAt: Date.now() }],
        })),

      update: (id, partial) =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e.id === id ? { ...e, ...partial, updatedAt: Date.now() } : e
          ),
        })),

      remove: (id) =>
        set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),

      clearFinished: () =>
        set((s) => ({ entries: s.entries.filter((e) => e.status !== 'done') })),

      reconcileOnStartup: () =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e.status === 'running' ? { ...e, status: 'interrupted' as const } : e
          ),
        })),
    }),
    { name: 'totalcmd-transfer-queue' }
  )
);
