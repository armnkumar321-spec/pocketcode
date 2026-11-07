// Backup restore drill (Blueprint §15 "tested restore", §16 launch gate). See docs/runbooks/backup-restore.md.
//
//   pnpm --filter @pocketcode/api backup:drill [--keep <file.dump>]
//
// 1. Opens a REPEATABLE READ transaction on the source and exports its snapshot.
// 2. Inside that snapshot: counts rows and hashes the content of every table, and reads sequences.
// 3. pg_dump --snapshot (custom format) from that same snapshot, so the dump and the numbers match
//    even while the source is taking writes.
// 4. Starts a throwaway postgres:16 container, pg_restore into a fresh database.
// 5. Recomputes the numbers on the restored copy, checks migrations are at head, and compares.
// Exit 0 when every table and sequence matches, 1 otherwise. The container is always removed.
//
// pg_dump/pg_restore run inside the throwaway container (major version 16, same as the server),
// so nothing but Docker is needed on the machine running the drill.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { MIGRATIONS_DIR, runMigrations } from '../db/migrate';
import { loadConfig } from '../platform/config';

const run = promisify(execFile);
const IMAGE = 'postgres:16-alpine';
const SCHEMAS = ['public', 'drizzle'];

interface Stats {
  tables: Map<string, { rows: number; hash: string }>;
  sequences: Map<string, string>;
}

type Query = postgres.Sql | postgres.TransactionSql;

async function collectStats(q: Query): Promise<Stats> {
  const tables = await q<{ name: string }[]>`
    select format('%I.%I', table_schema, table_name) as name
    from information_schema.tables
    where table_schema = any(${SCHEMAS}) and table_type = 'BASE TABLE'
    order by 1`;
  const stats: Stats = { tables: new Map(), sequences: new Map() };
  for (const { name } of tables) {
    // Order-independent content hash: md5 of each row's text, sorted, then md5 of the lot.
    const [row] = await q.unsafe<{ rows: string; hash: string | null }[]>(
      `select count(*)::text as rows,
              md5(coalesce(string_agg(h, '' order by h), '')) as hash
       from (select md5(t::text) as h from ${name} t) s`,
    );
    stats.tables.set(name, { rows: Number(row!.rows), hash: row!.hash ?? '' });
  }
  const seqs = await q<{ name: string; last: string | null }[]>`
    select format('%I.%I', schemaname, sequencename) as name, last_value::text as last
    from pg_sequences where schemaname = any(${SCHEMAS}) order by 1`;
  for (const s of seqs) stats.sequences.set(s.name, s.last ?? 'null');
  return stats;
}

/** The source URL as seen from inside a container (localhost → the Docker host). */
function urlForContainer(url: string): string {
  if (process.env.DRILL_SOURCE_URL_DOCKER) return process.env.DRILL_SOURCE_URL_DOCKER;
  const u = new URL(url);
  if (['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname))
    u.hostname = 'host.docker.internal';
  return u.toString();
}

const docker = (...args: string[]) =>
  run('docker', args, { maxBuffer: 64 * 1024 * 1024 }).then((r) => r.stdout.trim());

async function waitReady(name: string) {
  for (let i = 0; i < 120; i++) {
    // TCP, not the socket: the image's init phase runs a socket-only server first.
    const ok = await docker('exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres').then(
      () => true,
      () => false,
    );
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('restore target did not become ready');
}

function migrationCount(): number {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as {
    entries: unknown[];
  };
  return journal.entries.length;
}

const ms = (t: number) => `${((performance.now() - t) / 1000).toFixed(1)} s`;

async function main() {
  const keepIdx = process.argv.indexOf('--keep');
  const keep = keepIdx > 0 ? process.argv[keepIdx + 1] : undefined;
  const sourceUrl = process.env.DRILL_SOURCE_URL ?? loadConfig().DATABASE_URL;
  const name = `pc-restore-drill-${Date.now()}`;
  const localDump = keep ?? join(tmpdir(), `${name}.dump`);
  const started = performance.now();
  const source = postgres(sourceUrl, { max: 1, onnotice: () => {} });
  let target: postgres.Sql | undefined;

  try {
    console.info(`source: ${new URL(sourceUrl).host}${new URL(sourceUrl).pathname}`);
    await docker(
      'run',
      '-d',
      '--rm',
      '--name',
      name,
      '-e',
      'POSTGRES_PASSWORD=drill',
      '-p',
      '127.0.0.1::5432',
      '--add-host=host.docker.internal:host-gateway',
      IMAGE,
    );
    await waitReady(name);
    const port = (await docker('port', name, '5432/tcp')).split('\n')[0]!.split(':').pop();

    // 1–3: numbers and dump from one snapshot.
    let t = performance.now();
    const before = await source.begin('isolation level repeatable read read only', async (tx) => {
      const [{ snap }] = (await tx`select pg_export_snapshot() as snap`) as unknown as [
        { snap: string },
      ];
      const stats = await collectStats(tx);
      await docker(
        'exec',
        name,
        'pg_dump',
        '--format=custom',
        `--snapshot=${snap}`,
        '--no-owner',
        '--no-acl',
        '--file=/tmp/backup.dump',
        `--dbname=${urlForContainer(sourceUrl)}`,
      );
      return stats;
    });
    await docker('cp', `${name}:/tmp/backup.dump`, localDump);
    const { size } = await stat(localDump);
    const sha = createHash('sha256')
      .update(await readFile(localDump))
      .digest('hex');
    console.info(`dump: ${(size / 1024 / 1024).toFixed(1)} MB, sha256 ${sha} (${ms(t)})`);

    // 4: restore into a fresh database.
    t = performance.now();
    await docker('exec', name, 'createdb', '-U', 'postgres', 'restored');
    await docker(
      'exec',
      name,
      'pg_restore',
      '-U',
      'postgres',
      '--dbname=restored',
      '--no-owner',
      '--no-acl',
      '--exit-on-error',
      '/tmp/backup.dump',
    );
    console.info(`restore: ${ms(t)}`);

    // 5: compare.
    const restoredUrl = `postgres://postgres:drill@127.0.0.1:${port}/restored`;
    target = postgres(restoredUrl, { max: 1, onnotice: () => {} });
    const after = await collectStats(target);

    const problems: string[] = [];
    const names = new Set([...before.tables.keys(), ...after.tables.keys()]);
    console.info('\ntable                                  source   restored  content');
    for (const n of [...names].sort()) {
      const a = before.tables.get(n);
      const b = after.tables.get(n);
      const same = a && b && a.rows === b.rows && a.hash === b.hash;
      if (!same) problems.push(`table ${n}`);
      console.info(
        `${n.padEnd(38)} ${String(a?.rows ?? '-').padStart(7)} ${String(b?.rows ?? '-').padStart(10)}  ${same ? 'same' : 'DIFFERENT'}`,
      );
    }
    // Sequences are not transactional: pg_dump reads their current value, which can be ahead of
    // the snapshot when the source takes writes during the dump. Ahead is safe (no id reuse);
    // behind would hand out ids that already exist.
    for (const [n, v] of before.sequences) {
      const w = after.sequences.get(n);
      const ok = w !== undefined && (v === 'null' ? true : w !== 'null' && BigInt(w) >= BigInt(v));
      const note = !ok ? 'BEHIND' : w === v ? 'same' : 'ahead (writes during the dump)';
      console.info(`sequence ${n}: ${v} → ${w ?? '-'}  ${note}`);
      if (!ok) problems.push(`sequence ${n}`);
    }

    // Migrations at head: the restored copy needs nothing applied before the API can start.
    const expected = migrationCount();
    const applied = async () =>
      Number(
        (
          (await target!`select count(*)::int as n from drizzle.__drizzle_migrations`) as [
            { n: number },
          ]
        )[0].n,
      );
    const n0 = await applied();
    await runMigrations(restoredUrl);
    const n1 = await applied();
    console.info(`migrations: ${n0} applied, ${expected} in the repo, ${n1} after migrate`);
    if (n0 !== expected || n1 !== n0) problems.push('migrations not at head');

    console.info(`\ntotal: ${ms(started)}`);
    if (problems.length) {
      console.error(`RESTORE DRILL FAILED: ${problems.join(', ')}`);
      process.exitCode = 1;
    } else {
      console.info(
        `RESTORE DRILL PASSED: ${before.tables.size} tables, ` +
          `${[...before.tables.values()].reduce((s, x) => s + x.rows, 0)} rows, identical.`,
      );
    }
  } finally {
    await target?.end();
    await source.end();
    await docker('rm', '-f', name).catch(() => {});
    if (!keep) await rm(localDump, { force: true });
  }
}

await main();
