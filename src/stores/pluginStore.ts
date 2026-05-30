import { create } from 'zustand';
import type { FileEntry } from '../types';

export interface PluginCommand {
  id: string;
  label: string;
  run: () => void | Promise<void>;
}

export interface PluginColumn {
  id: string;
  header: string;
  width?: number;
  render: (file: FileEntry) => string;
}

type EventHandler = (payload: unknown) => void;

interface PluginStore {
  commands: PluginCommand[];
  columns: PluginColumn[];
  events: Record<string, EventHandler[]>;
  errors: string[];
  loaded: boolean;

  registerCommand: (cmd: PluginCommand) => void;
  addColumn: (col: PluginColumn) => void;
  on: (event: string, handler: EventHandler) => void;
  emit: (event: string, payload?: unknown) => void;
  addError: (msg: string) => void;
  setLoaded: () => void;
}

export const usePluginStore = create<PluginStore>((set, get) => ({
  commands: [],
  columns: [],
  events: {},
  errors: [],
  loaded: false,

  registerCommand: (cmd) =>
    set((s) => ({ commands: [...s.commands.filter((c) => c.id !== cmd.id), cmd] })),

  addColumn: (col) =>
    set((s) => ({ columns: [...s.columns.filter((c) => c.id !== col.id), col] })),

  on: (event, handler) =>
    set((s) => ({
      events: { ...s.events, [event]: [...(s.events[event] || []), handler] },
    })),

  emit: (event, payload) => {
    for (const h of get().events[event] || []) {
      try {
        h(payload);
      } catch (e) {
        console.error(`Plugin event handler for "${event}" failed:`, e);
      }
    }
  },

  addError: (msg) => set((s) => ({ errors: [...s.errors, msg] })),
  setLoaded: () => set({ loaded: true }),
}));
