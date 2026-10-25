# ADR 0001: Synchronous crash journal in front of IndexedDB

- Status: accepted (Stage 1)
- Date: 2026-10-25

## Context

The Blueprint (§2, §11) requires zero text loss on refresh, tab kill or crash, with autosave
debounced at 500 ms and a flush on `visibilitychange → hidden`. IndexedDB is asynchronous. An e2e
test that reloads inside the debounce window showed the IndexedDB write started from the
`pagehide`/`visibilitychange` handler does not commit before the page unloads (Chromium and
WebKit), so the last ≤500 ms of typing was lost.

## Decision

When the page is being hidden and an edit is pending, also write the current buffer to
`localStorage` (synchronous) under `pocketcode:journal:<fileId>`, then start the normal async
save. After a save commits, its journal entry is removed if the entry is not newer than the save.
On boot, before any file opens, entries newer than the stored file's `updatedAt` are written into
IndexedDB and removed (`filesRepo.recoverFromJournal`).

IndexedDB remains the only source of truth (Blueprint §13). The journal is a write-ahead buffer
that only ever contains text that is about to be, or failed to be, in IndexedDB.

## Consequences

- The `an immediate reload still keeps the last edit` e2e passes on Pixel 7 and iPhone SE profiles.
- localStorage is ~5 MB per origin; files are capped at 256 KB, so a journal entry always fits
  unless storage is already full, in which case we fall back to the async save alone.
- Stage 4 sync must ignore journal entries (they are local-only and drained on boot).
