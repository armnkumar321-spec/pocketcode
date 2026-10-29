// Imports content/problems/* into the database (Blueprint §17). Idempotent: run it after every
// content change. Generate tests first: python3 -I content/problems/_build/build.py
import { fileURLToPath } from 'node:url';
import { createDb } from '../db/client';
import { importAll } from '../modules/problems/importer';
import { loadConfig } from '../platform/config';

const dir =
  process.argv[2] ?? fileURLToPath(new URL('../../../../content/problems', import.meta.url));
const { db, sql } = createDb(loadConfig().DATABASE_URL, 1);
try {
  const r = await importAll(db, dir);
  console.info(
    `problems: ${r.total} (created ${r.created}, updated ${r.updated}, unchanged ${r.unchanged})`,
  );
} finally {
  await sql.end();
}
