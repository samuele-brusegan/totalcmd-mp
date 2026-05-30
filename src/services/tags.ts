import { invoke } from '@tauri-apps/api/core';

export async function getTags(path: string): Promise<string[]> {
  return invoke<string[]>('get_tags', { path });
}

export async function setTags(path: string, tags: string[]): Promise<void> {
  return invoke<void>('set_tags', { path, tags });
}

export async function listTagsInDir(dir: string): Promise<Record<string, string[]>> {
  return invoke<Record<string, string[]>>('list_tags_in_dir', { dir });
}

/** Deterministic HSL color for a tag name, so the same tag is always the same hue. */
export function tagColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  const hue = hash % 360;
  return `hsl(${hue} 65% 55%)`;
}
