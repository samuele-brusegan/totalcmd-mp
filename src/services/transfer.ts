import type { PanelTab } from '../types';
import { copyItems, moveItems, deleteItems, copyItemAs, moveItemAs } from './localFs';
import {
  remoteCopyToLocal,
  remoteCopyFromLocal,
  remoteDelete,
} from './connections';
import { useTransferStore } from '../stores/transferStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useTransferQueueStore, type QueueEntry } from '../stores/transferQueueStore';
import {
  detectConflicts,
  uniqueName,
  type ConflictItem,
  type ResolutionMap,
} from './conflicts';

interface CopyArgs {
  sourceTab: PanelTab;
  sourcePaths: string[];
  destTab: PanelTab;
  destDir: string;
}

export type TransferMode = 'copy' | 'move';

/** Callback used to ask the user how to resolve naming conflicts. Returns the
 *  per-name resolution map, or null if the user cancelled the whole operation. */
export type AskResolutions = (
  conflicts: ConflictItem[]
) => Promise<ResolutionMap | null>;

function baseName(p: string): string {
  return p.replace(/\/+$/, '').split('/').pop() || p;
}

/** Detect conflicts, optionally prompt the user, then execute the copy/move
 *  honouring the chosen resolutions. */
export async function copyOrMove(
  args: CopyArgs,
  mode: TransferMode,
  askResolutions: AskResolutions
): Promise<string> {
  const conflicts = await detectConflicts(
    args.sourceTab,
    args.sourcePaths,
    args.destTab,
    args.destDir
  );
  let resolutions: ResolutionMap = {};
  if (conflicts.length > 0) {
    const res = await askResolutions(conflicts);
    if (res === null) return 'Cancelled';
    resolutions = res;
  }
  return transferWithResolution(args, mode, resolutions);
}

/** Execute a copy/move given a resolution map (keyed by colliding file name).
 *  Names absent from the map are transferred normally (overwrite semantics). */
export async function transferWithResolution(
  args: CopyArgs,
  mode: TransferMode,
  resolutions: ResolutionMap
): Promise<string> {
  const { sourceTab, sourcePaths, destTab, destDir } = args;
  const sourceRemote = Boolean(sourceTab.isRemote && sourceTab.connectionId);
  const destRemote = Boolean(destTab.isRemote && destTab.connectionId);
  const local = !sourceRemote && !destRemote;

  const existing = new Set(destTab.files.map((f) => f.name));
  const batch: string[] = [];
  const renames: { source: string; dest: string }[] = [];

  for (const sp of sourcePaths) {
    const name = baseName(sp);
    const action = resolutions[name];
    if (!action || action === 'overwrite') {
      batch.push(sp);
    } else if (action === 'skip') {
      // dropped
    } else if (action === 'skip-if-newer') {
      const srcM = sourceTab.files.find((f) => f.path === sp)?.modified ?? null;
      const dstM = destTab.files.find((f) => f.name === name)?.modified ?? null;
      const newer = srcM ? !dstM || srcM > dstM : false;
      if (newer) batch.push(sp);
    } else if (action === 'rename') {
      if (local) {
        const target = uniqueName(name, existing);
        existing.add(target);
        renames.push({ source: sp, dest: `${destDir.replace(/\/$/, '')}/${target}` });
      } else {
        // Renaming on conflict is not supported for remote transfers; overwrite.
        batch.push(sp);
      }
    }
  }

  if (batch.length === 0 && renames.length === 0) return 'Nothing to transfer';

  // Remote-involved transfers: delegate to the existing helpers (batch only).
  if (!local) {
    const sub: CopyArgs = { ...args, sourcePaths: batch };
    return mode === 'copy' ? copyAcrossPanels(sub) : moveAcrossPanels(sub);
  }

  // Local ↔ local: single progress entry covering batch + renames.
  const id = newId();
  const store = useTransferStore.getState();
  store.registerLocal(id, transferLabel(args, mode === 'copy' ? 'Copy' : 'Move'));
  try {
    if (mode === 'copy') {
      if (batch.length) await copyItems(batch, destDir);
      for (const r of renames) await copyItemAs(r.source, r.dest);
    } else {
      if (batch.length) await moveItems(batch, destDir);
      for (const r of renames) await moveItemAs(r.source, r.dest);
    }
    store.finishLocal(id, true);
  } catch (e) {
    store.finishLocal(id, false, String(e));
    throw e;
  }
  const n = batch.length + renames.length;
  return `${mode === 'copy' ? 'Copied' : 'Moved'} ${n} item(s)`;
}

function isDirFor(tab: PanelTab, path: string): boolean {
  return Boolean(tab.files.find((f) => f.path === path)?.isDirectory);
}

function newId(): string {
  return crypto.randomUUID();
}

function transferLabel(args: CopyArgs, kind: string): string {
  const src = args.sourceTab.isRemote ? `[${args.sourceTab.label}]` : args.sourceTab.currentPath;
  const dst = args.destTab.isRemote ? `[${args.destTab.label}]` : args.destDir;
  return `${kind}: ${src} → ${dst}`;
}

export async function copyAcrossPanels(args: CopyArgs): Promise<string> {
  const { sourceTab, sourcePaths, destTab, destDir } = args;
  if (sourcePaths.length === 0) return 'No selection';

  const sourceRemote = Boolean(sourceTab.isRemote && sourceTab.connectionId);
  const destRemote = Boolean(destTab.isRemote && destTab.connectionId);

  // 1. local → local — fast path, no progress events from Rust yet, so fake one.
  if (!sourceRemote && !destRemote) {
    const id = newId();
    const store = useTransferStore.getState();
    store.registerLocal(id, transferLabel(args, 'Copy'));
    try {
      await copyItems(sourcePaths, destDir);
      store.finishLocal(id, true);
      return `Copied ${sourcePaths.length} item(s)`;
    } catch (e) {
      store.finishLocal(id, false, String(e));
      throw e;
    }
  }

  // 2. remote → local
  if (sourceRemote && !destRemote) {
    const isDir = sourcePaths.map((p) => isDirFor(sourceTab, p));
    const bytes = await runDownload(
      sourceTab.connectionId!,
      sourcePaths,
      isDir,
      destDir,
      transferLabel(args, 'Download')
    );
    return `Downloaded ${sourcePaths.length} item(s) (${formatBytes(bytes)})`;
  }

  // 3. local → remote
  if (!sourceRemote && destRemote) {
    const bytes = await runUpload(
      destTab.connectionId!,
      sourcePaths,
      destDir,
      transferLabel(args, 'Upload')
    );
    return `Uploaded ${sourcePaths.length} item(s) (${formatBytes(bytes)})`;
  }

  throw new Error(
    'Direct remote → remote copy is not supported yet. Download to a local panel first, then upload.'
  );
}

/** Add a placeholder progress entry that the backend will then populate via
 *  `transfer-progress` events. */
function registerRemoteProgress(id: string, kind: 'download' | 'upload', label: string) {
  useTransferStore.setState((s) => ({
    transfers: [
      ...s.transfers,
      {
        transferId: id,
        kind,
        label,
        currentFile: '',
        fileBytes: 0,
        fileTotal: 0,
        itemsDone: 0,
        itemsTotal: 0,
        bytesDone: 0,
        bytesTotal: 0,
        status: 'scanning',
        message: null,
      },
    ],
  }));
}

/** Run a download, recording it in the persistent queue so it can be resumed
 *  after an interruption or restart. */
async function runDownload(
  connectionId: string,
  sourcePaths: string[],
  isDir: boolean[],
  destDir: string,
  label: string,
  resume = false
): Promise<number> {
  const id = newId();
  const queue = useTransferQueueStore.getState();
  registerRemoteProgress(id, 'download', label);
  queue.add({
    id,
    label,
    kind: 'download',
    connectionId,
    sourcePaths,
    isDir,
    destDir,
    status: 'running',
    message: null,
  });
  const parallel = useSettingsStore.getState().ftpParallelTransfers;
  try {
    const bytes = await remoteCopyToLocal(
      id,
      connectionId,
      sourcePaths,
      isDir,
      destDir,
      parallel,
      resume
    );
    queue.update(id, { status: 'done' });
    return bytes;
  } catch (e) {
    queue.update(id, { status: 'error', message: String(e) });
    throw e;
  }
}

/** Run an upload, recording it in the persistent queue. */
async function runUpload(
  connectionId: string,
  sourcePaths: string[],
  destDir: string,
  label: string,
  resume = false
): Promise<number> {
  const id = newId();
  const queue = useTransferQueueStore.getState();
  registerRemoteProgress(id, 'upload', label);
  queue.add({
    id,
    label,
    kind: 'upload',
    connectionId,
    sourcePaths,
    isDir: [],
    destDir,
    status: 'running',
    message: null,
  });
  const parallel = useSettingsStore.getState().ftpParallelTransfers;
  try {
    const bytes = await remoteCopyFromLocal(
      id,
      connectionId,
      sourcePaths,
      destDir,
      parallel,
      resume
    );
    queue.update(id, { status: 'done' });
    return bytes;
  } catch (e) {
    queue.update(id, { status: 'error', message: String(e) });
    throw e;
  }
}

/** Resume (or retry) a previously interrupted/failed queued transfer. Already
 *  fully-transferred files are skipped via the backend `resume` flag. */
export async function resumeQueued(entry: QueueEntry): Promise<number> {
  // Drop the old entry; runDownload/runUpload create a fresh one.
  useTransferQueueStore.getState().remove(entry.id);
  if (entry.kind === 'download') {
    return runDownload(
      entry.connectionId,
      entry.sourcePaths,
      entry.isDir,
      entry.destDir,
      entry.label,
      true
    );
  }
  return runUpload(
    entry.connectionId,
    entry.sourcePaths,
    entry.destDir,
    entry.label,
    true
  );
}

export async function moveAcrossPanels(args: CopyArgs): Promise<string> {
  const sourceRemote = Boolean(args.sourceTab.isRemote && args.sourceTab.connectionId);
  const destRemote = Boolean(args.destTab.isRemote && args.destTab.connectionId);

  if (!sourceRemote && !destRemote) {
    const id = newId();
    const store = useTransferStore.getState();
    store.registerLocal(id, transferLabel(args, 'Move'));
    try {
      await moveItems(args.sourcePaths, args.destDir);
      store.finishLocal(id, true);
      return `Moved ${args.sourcePaths.length} item(s)`;
    } catch (e) {
      store.finishLocal(id, false, String(e));
      throw e;
    }
  }

  const status = await copyAcrossPanels(args);
  if (sourceRemote) {
    const isDir = args.sourcePaths.map((p) => isDirFor(args.sourceTab, p));
    await remoteDelete(args.sourceTab.connectionId!, args.sourcePaths, isDir);
  } else {
    await deleteItems(args.sourcePaths);
  }
  return status.replace(/^Copied|^Downloaded|^Uploaded/, 'Moved');
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
