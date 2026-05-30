import { invoke } from '@tauri-apps/api/core';
import type { FileEntry } from '../types';

const SUPPORTED_RE = /\.(zip|tar|tar\.gz|tgz)$/i;

/** Cheap, client-side check used to decide whether pressing Enter on a file
 *  should open it as a virtual directory. */
export function isSupportedArchiveName(name: string): boolean {
  return SUPPORTED_RE.test(name);
}

export async function archiveList(archivePath: string, innerPath: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>('archive_list', { archivePath, innerPath });
}

export async function archiveExtract(
  archivePath: string,
  innerPaths: string[],
  destDir: string
): Promise<number> {
  return invoke<number>('archive_extract', { archivePath, innerPaths, destDir });
}

export async function archiveCreate(
  sources: string[],
  archivePath: string,
  format: 'zip' | 'targz'
): Promise<void> {
  return invoke<void>('archive_create', { sources, archivePath, format });
}
