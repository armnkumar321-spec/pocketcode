/** Blueprint §14: editable files are capped at 256 KB in MVP. */
export const MAX_EDITABLE_FILE_BYTES = 256 * 1024;

/** Blueprint §10: source size limit for runs and submissions. */
export const MAX_SOURCE_BYTES = 64 * 1024;

/** Blueprint §10: stdin limit for ad-hoc runs. */
export const MAX_STDIN_BYTES = 1024 * 1024;

/** Working rule 2: autosave debounce. */
export const AUTOSAVE_DEBOUNCE_MS = 500;
