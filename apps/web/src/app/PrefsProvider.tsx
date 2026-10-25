import { useEffect, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import type { Prefs } from '@pocketcode/shared';
import { prefsRepo } from '../data/prefsRepo';
import { PrefsContext } from './prefs';

/** Live prefs from IndexedDB (their only home), seeded with the value loaded at boot. */
export function PrefsProvider({ initial, children }: { initial: Prefs; children: ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  useEffect(() => {
    const sub = liveQuery(() => prefsRepo.get()).subscribe({ next: setPrefs });
    return () => sub.unsubscribe();
  }, []);
  return <PrefsContext.Provider value={prefs}>{children}</PrefsContext.Provider>;
}
