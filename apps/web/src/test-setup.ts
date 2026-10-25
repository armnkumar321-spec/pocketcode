// Shared Vitest setup for the web app (jsdom). Dexie captures `indexedDB` when its module loads,
// so the fake must be installed before any test file imports the data layer.
import 'fake-indexeddb/auto';
