/**
 * Synchronous crash journal (ADR 0001). IndexedDB writes started while a page is being hidden or
 * unloaded may never commit, so the hide handler also writes the current buffer to localStorage,
 * which is synchronous. On the next boot, entries newer than the stored file are written into
 * IndexedDB and dropped. IndexedDB stays the only source of truth.
 */
export interface JournalEntry {
  fileId: string;
  content: string;
  cursor: number;
  /** ms epoch when the entry was written. */
  at: number;
}

const PREFIX = 'pocketcode:journal:';

function defaultStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isEntry(v: unknown): v is JournalEntry {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.fileId === 'string' &&
    typeof e.content === 'string' &&
    typeof e.cursor === 'number' &&
    typeof e.at === 'number'
  );
}

export function createJournal(storage: Storage | null = defaultStorage()) {
  const read = (fileId: string): JournalEntry | null => {
    try {
      const raw = storage?.getItem(PREFIX + fileId);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return isEntry(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  return {
    /** Returns false when storage is unavailable or full; callers still have the async save. */
    write(entry: JournalEntry): boolean {
      try {
        if (!storage) return false;
        storage.setItem(PREFIX + entry.fileId, JSON.stringify(entry));
        return true;
      } catch {
        return false;
      }
    },

    /** Drops the entry once a save that started at `savedFrom` (or later) has committed. */
    settle(fileId: string, savedFrom: number): void {
      const entry = read(fileId);
      if (entry && entry.at <= savedFrom) this.remove(fileId);
    },

    remove(fileId: string): void {
      try {
        storage?.removeItem(PREFIX + fileId);
      } catch {
        // Nothing to do: a stale entry is harmless, it is only applied when newer than the file.
      }
    },

    entries(): JournalEntry[] {
      if (!storage) return [];
      const out: JournalEntry[] = [];
      try {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (!key?.startsWith(PREFIX)) continue;
          const entry = read(key.slice(PREFIX.length));
          if (entry) out.push(entry);
        }
      } catch {
        return out;
      }
      return out;
    },
  };
}

export type Journal = ReturnType<typeof createJournal>;
export const journal = createJournal();
