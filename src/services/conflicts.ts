import type { FileEntry, PanelTab } from '../types';
import { listLocalDir } from './localFs';
import { remoteListDir } from './connections';

export type ConflictAction = 'skip' | 'overwrite' | 'rename' | 'skip-if-newer';

export interface ConflictItem {
  sourcePath: string;
  name: string;
  isDirectory: boolean;
  srcSize: number;
  srcModified: string | null;
  dstSize: number;
  dstModified: string | null;
}

/** Per-name resolution chosen by the user in the conflict dialog. */
export type ResolutionMap = Record<string, ConflictAction>;

function basename(p: string): string {
  return p.replace(/\/+$/, '').split('/').pop() || p;
}

async function listDest(tab: PanelTab, destDir: string): Promise<FileEntry[]> {
  if (tab.isRemote && tab.connectionId) {
    return remoteListDir(tab.connectionId, destDir);
  }
  return listLocalDir(destDir);
}

/** Detect which of the given sources would collide with an existing entry in
 *  the destination directory. */
export async function detectConflicts(
  sourceTab: PanelTab,
  sourcePaths: string[],
  destTab: PanelTab,
  destDir: string
): Promise<ConflictItem[]> {
  let destEntries: FileEntry[];
  try {
    destEntries = await listDest(destTab, destDir);
  } catch {
    // If we can't list the destination, assume no conflicts (let the copy run).
    return [];
  }
  const destByName = new Map(destEntries.map((e) => [e.name, e]));

  const conflicts: ConflictItem[] = [];
  for (const sp of sourcePaths) {
    const name = basename(sp);
    const dst = destByName.get(name);
    if (!dst) continue;
    const src = sourceTab.files.find((f) => f.path === sp);
    conflicts.push({
      sourcePath: sp,
      name,
      isDirectory: src?.isDirectory ?? dst.isDirectory,
      srcSize: src?.size ?? 0,
      srcModified: src?.modified ?? null,
      dstSize: dst.size,
      dstModified: dst.modified,
    });
  }
  return conflicts;
}

/** Whether the source is strictly newer than the destination (rfc3339 strings
 *  compare lexicographically in chronological order). */
export function srcIsNewer(c: ConflictItem): boolean {
  if (!c.srcModified) return false;
  if (!c.dstModified) return true;
  return c.srcModified > c.dstModified;
}

/** Build a unique target name within `existingNames`, e.g. `file (1).txt`. */
export function uniqueName(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let i = 1;
  let candidate = `${stem} (${i})${ext}`;
  while (existingNames.has(candidate)) {
    i += 1;
    candidate = `${stem} (${i})${ext}`;
  }
  return candidate;
}
