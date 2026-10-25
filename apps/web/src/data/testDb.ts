import { afterEach } from 'vitest';
import { PocketDB } from './db';

let n = 0;
const open: PocketDB[] = [];

/** A fresh, uniquely named database per test, deleted afterwards. */
export function freshDb(): PocketDB {
  const db = new PocketDB(`test-${Date.now()}-${n++}`);
  open.push(db);
  return db;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.delete()));
});
