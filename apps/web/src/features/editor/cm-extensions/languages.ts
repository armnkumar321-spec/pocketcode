import type { Extension } from '@codemirror/state';
import type { EditorMode } from '@pocketcode/shared';

const cache = new Map<EditorMode, Promise<Extension>>();

/** Each language package is its own chunk, fetched the first time a file of that kind opens. */
export function loadLanguage(mode: EditorMode): Promise<Extension> {
  let ext = cache.get(mode);
  if (!ext) {
    ext = importLanguage(mode);
    // A failed fetch (offline before the chunk was cached) must be retryable.
    ext.catch(() => cache.delete(mode));
    cache.set(mode, ext);
  }
  return ext;
}

function importLanguage(mode: EditorMode): Promise<Extension> {
  switch (mode) {
    case 'cpp':
      return import('@codemirror/lang-cpp').then((m) => m.cpp());
    case 'java':
      return import('@codemirror/lang-java').then((m) => m.java());
    case 'python':
      return import('@codemirror/lang-python').then((m) => m.python());
    case 'javascript':
      return import('@codemirror/lang-javascript').then((m) => m.javascript());
    case 'typescript':
      return import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true }));
  }
}
