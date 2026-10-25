import { createContext, useCallback, useContext } from 'react';
import type { Prefs } from '@pocketcode/shared';
import { translate, type MessageKey, type Translate, type Vars } from '../i18n';

export const PrefsContext = createContext<Prefs | null>(null);

export function usePrefs(): Prefs {
  const prefs = useContext(PrefsContext);
  if (!prefs) throw new Error('usePrefs outside PrefsProvider');
  return prefs;
}

export function useT(): Translate {
  const { locale } = usePrefs();
  return useCallback((key: MessageKey, vars?: Vars) => translate(locale, key, vars), [locale]);
}
