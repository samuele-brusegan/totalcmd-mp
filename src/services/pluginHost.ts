import { invoke } from '@tauri-apps/api/core';
import { usePluginStore } from '../stores/pluginStore';
import { usePanelStore } from '../stores/panelStore';
import type { PanelSide, FileEntry } from '../types';

interface PluginFile {
  name: string;
  code: string;
}

/** The `tcmp` API object exposed to user plugin scripts. Plugins run inside the
 *  webview sandbox (no Node / filesystem access beyond these helpers). */
function buildApi(pluginName: string) {
  const store = usePluginStore.getState();

  const resolveSide = (side?: PanelSide): PanelSide =>
    side || usePanelStore.getState().activeSide;

  return {
    /** Plugin name (file stem). */
    name: pluginName,

    /** Register a command shown in the Ctrl+K command palette. */
    registerCommand(cmd: { id: string; label: string; run: () => void }) {
      if (!cmd || typeof cmd.run !== 'function') return;
      store.registerCommand({ id: `${pluginName}:${cmd.id}`, label: cmd.label, run: cmd.run });
    },

    /** Add an extra column to the file list. `render(file)` returns a string. */
    addColumn(col: { id: string; header: string; width?: number; render: (f: unknown) => string }) {
      if (!col || typeof col.render !== 'function') return;
      store.addColumn({
        id: `${pluginName}:${col.id}`,
        header: col.header,
        width: col.width,
        render: col.render as unknown as (f: FileEntry) => string,
      });
    },

    /** Subscribe to an app event (e.g. "navigate"). */
    on(event: string, handler: (payload: unknown) => void) {
      store.on(event, handler);
    },

    /** Navigate a panel to a path. */
    navigate(path: string, side?: PanelSide) {
      usePanelStore.getState().loadDirectory(resolveSide(side), path);
    },

    /** Refresh a panel. */
    refresh(side?: PanelSide) {
      usePanelStore.getState().refreshPanel(resolveSide(side));
    },

    /** Snapshot of the active tab (read-only). */
    getActiveTab(side?: PanelSide) {
      const s = usePanelStore.getState();
      const tab = s.getActiveTab(resolveSide(side));
      if (!tab) return null;
      return {
        currentPath: tab.currentPath,
        isRemote: Boolean(tab.isRemote),
        files: tab.files.map((f) => ({ name: f.name, path: f.path, isDirectory: f.isDirectory, size: f.size })),
        selected: Array.from(tab.selectedFiles),
        cursorIndex: tab.cursorIndex,
      };
    },

    /** Show a message to the user. */
    notify(msg: string) {
      alert(`[${pluginName}] ${msg}`);
    },

    log(...args: unknown[]) {
      console.log(`[plugin:${pluginName}]`, ...args);
    },
  };
}

/** Load and evaluate all user plugins. Errors in one plugin don't block others. */
export async function loadPlugins(): Promise<void> {
  const store = usePluginStore.getState();
  if (store.loaded) return;
  store.setLoaded();
  let plugins: PluginFile[];
  try {
    plugins = await invoke<PluginFile[]>('list_plugins');
  } catch (e) {
    console.error('Failed to list plugins:', e);
    return;
  }
  for (const p of plugins) {
    try {
      const api = buildApi(p.name);
      const fn = new Function('tcmp', `"use strict";\n${p.code}`);
      fn(api);
    } catch (e) {
      const msg = `Plugin "${p.name}" failed: ${e}`;
      console.error(msg);
      store.addError(msg);
    }
  }
}
