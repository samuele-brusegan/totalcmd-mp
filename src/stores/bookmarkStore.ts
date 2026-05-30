import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface Bookmark {
  id: string;
  label: string;
  path: string;
}

interface BookmarkStore {
  bookmarks: Bookmark[];
  /** Recently visited local directories (most-recent first, de-duplicated). */
  history: string[];

  addBookmark: (path: string, label?: string) => void;
  removeBookmark: (id: string) => void;
  isBookmarked: (path: string) => boolean;
  toggleBookmark: (path: string) => void;
  pushHistory: (path: string) => void;
}

const MAX_HISTORY = 50;

function defaultLabel(path: string): string {
  const name = path.replace(/\/+$/, '').split('/').pop();
  return name && name.length > 0 ? name : path;
}

export const useBookmarkStore = create<BookmarkStore>()(
  persist(
    (set, get) => ({
      bookmarks: [],
      history: [],

      addBookmark: (path, label) =>
        set((s) => {
          if (s.bookmarks.some((b) => b.path === path)) return s;
          return {
            bookmarks: [
              ...s.bookmarks,
              { id: crypto.randomUUID(), label: label || defaultLabel(path), path },
            ],
          };
        }),

      removeBookmark: (id) =>
        set((s) => ({ bookmarks: s.bookmarks.filter((b) => b.id !== id) })),

      isBookmarked: (path) => get().bookmarks.some((b) => b.path === path),

      toggleBookmark: (path) => {
        const existing = get().bookmarks.find((b) => b.path === path);
        if (existing) {
          get().removeBookmark(existing.id);
        } else {
          get().addBookmark(path);
        }
      },

      pushHistory: (path) =>
        set((s) => {
          const next = [path, ...s.history.filter((p) => p !== path)];
          return { history: next.slice(0, MAX_HISTORY) };
        }),
    }),
    { name: 'totalcmd-bookmarks' }
  )
);
