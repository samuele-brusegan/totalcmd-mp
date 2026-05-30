import { invoke } from '@tauri-apps/api/core';
import type { FileEntry, DriveInfo } from '../types';

export async function listLocalDir(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>('list_local_dir', { path });
}

export async function getHomeDir(): Promise<string> {
  return invoke<string>('get_home_dir');
}

export async function createDir(path: string): Promise<void> {
  return invoke<void>('create_dir', { path });
}

export async function deleteItems(paths: string[]): Promise<void> {
  return invoke<void>('delete_items', { paths });
}

export interface TrashedItem {
  id: string;
  name: string;
  originalPath: string;
}

/** Move items to the OS trash. Returns restore handles (may be empty on
 *  platforms that don't support listing the trash). */
export async function trashItems(paths: string[]): Promise<TrashedItem[]> {
  return invoke<TrashedItem[]>('trash_items', { paths });
}

/** Restore previously trashed items back to their original locations. */
export async function restoreTrashed(ids: string[]): Promise<void> {
  return invoke<void>('restore_trashed', { ids });
}

export async function renameItem(oldPath: string, newPath: string): Promise<void> {
  return invoke<void>('rename_item', { oldPath, newPath });
}

export async function copyItems(sources: string[], destDir: string): Promise<void> {
  return invoke<void>('copy_items', { sources, destDir });
}

export async function moveItems(sources: string[], destDir: string): Promise<void> {
  return invoke<void>('move_items', { sources, destDir });
}

/** Copy a single item to an explicit destination path (for conflict "rename"). */
export async function copyItemAs(source: string, dest: string): Promise<void> {
  return invoke<void>('copy_item_as', { source, dest });
}

/** Move a single item to an explicit destination path (for conflict "rename"). */
export async function moveItemAs(source: string, dest: string): Promise<void> {
  return invoke<void>('move_item_as', { source, dest });
}

export async function getDrives(): Promise<DriveInfo[]> {
  return invoke<DriveInfo[]>('get_drives');
}

export interface UsageEntry {
  name: string;
  path: string;
  size: number;
  isDir: boolean;
}

/** Recursively compute the size of each child of `path` (runs off the UI thread). */
export async function diskUsage(path: string): Promise<UsageEntry[]> {
  return invoke<UsageEntry[]>('disk_usage', { path });
}

export async function readFileText(path: string, encoding?: string): Promise<string> {
  return invoke<string>('read_file_text', { path, encoding: encoding ?? null });
}

export interface DiffResult {
  kind: 'text' | 'binary';
  diff: string;
  identical: boolean;
  leftName: string;
  rightName: string;
}

/** Diff two local files (unified text diff, or hexdump diff for binaries). */
export async function fileDiff(pathA: string, pathB: string): Promise<DiffResult> {
  return invoke<DiffResult>('file_diff', { pathA, pathB });
}

export interface FileProperties {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  modified: string | null;
  created: string | null;
  accessed: string | null;
  permissions: string | null;
  modeOctal: string | null;
  owner: string | null;
  group: string | null;
  xattrs: { key: string; value: string }[];
}

export async function fileProperties(path: string): Promise<FileProperties> {
  return invoke<FileProperties>('file_properties', { path });
}

/** Compute a file hash on demand ('sha256' | 'md5'). */
export async function fileHash(path: string, algo: 'sha256' | 'md5'): Promise<string> {
  return invoke<string>('file_hash', { path, algo });
}
