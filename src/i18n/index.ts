import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Lang = 'en' | 'it';

/** Translation dictionaries. Keys are stable identifiers; English is the
 *  fallback whenever a key is missing in another language. New strings can be
 *  migrated to this map incrementally. */
const DICT: Record<Lang, Record<string, string>> = {
  en: {
    'fn.view': 'View',
    'fn.edit': 'Edit',
    'fn.copy': 'Copy',
    'fn.move': 'Move',
    'fn.mkdir': 'MkDir',
    'fn.delete': 'Delete',
    'settings.title': 'Settings',
    'settings.general': 'General',
    'settings.appearance': 'Appearance',
    'settings.editor': 'Editor',
    'settings.shortcuts': 'Shortcuts',
    'settings.language': 'Language',
    'common.cancel': 'Cancel',
    'common.apply': 'Apply',
    'common.close': 'Close',
    'common.ok': 'OK',
  },
  it: {
    'fn.view': 'Vedi',
    'fn.edit': 'Modifica',
    'fn.copy': 'Copia',
    'fn.move': 'Sposta',
    'fn.mkdir': 'Cartella',
    'fn.delete': 'Elimina',
    'settings.title': 'Impostazioni',
    'settings.general': 'Generale',
    'settings.appearance': 'Aspetto',
    'settings.editor': 'Editor',
    'settings.shortcuts': 'Scorciatoie',
    'settings.language': 'Lingua',
    'common.cancel': 'Annulla',
    'common.apply': 'Applica',
    'common.close': 'Chiudi',
    'common.ok': 'OK',
  },
};

function detectLang(): Lang {
  if (typeof navigator !== 'undefined' && /^it/i.test(navigator.language)) return 'it';
  return 'en';
}

interface I18nStore {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useI18nStore = create<I18nStore>()(
  persist(
    (set) => ({
      lang: detectLang(),
      setLang: (lang) => set({ lang }),
    }),
    { name: 'totalcmd-lang' }
  )
);

/** Translate a key for the given language (falls back to English, then key). */
export function translate(lang: Lang, key: string): string {
  return DICT[lang]?.[key] ?? DICT.en[key] ?? key;
}

/** React hook returning a `t(key)` translator bound to the current language. */
export function useT(): (key: string) => string {
  const lang = useI18nStore((s) => s.lang);
  return (key: string) => translate(lang, key);
}
