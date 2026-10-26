/**
 * End-to-end run check against a running API + exec-adapter (Stage 3 "done when"):
 *  1. one program per language through POST /runs → poll GET /runs/:id,
 *  2. p50/p95 turnaround (queue + compile + execute) for C++ with concurrent users.
 *
 * Usage: pnpm --filter @pocketcode/api exec tsx src/scripts/runTimings.ts [baseUrl] [users] [runsPerUser]
 */
import { randomUUID } from 'node:crypto';
import type { LanguageId } from '@pocketcode/shared';

const base = process.argv[2] ?? 'http://127.0.0.1:3000';
const USERS = Number(process.argv[3] ?? 4);
const RUNS_PER_USER = Number(process.argv[4] ?? 5);
const ORIGIN = 'http://localhost:5173';
const P95_TARGET_MS = 8000;

const PROGRAMS: Record<LanguageId, { file: string; source: string }> = {
  c: {
    file: 'main.c',
    source: '#include <stdio.h>\nint main(void){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);}',
  },
  cpp17: {
    file: 'main.cpp',
    source: '#include <bits/stdc++.h>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b<<"\\n";}',
  },
  java: {
    file: 'Main.java',
    source:
      'import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}',
  },
  python3: { file: 'main.py', source: 'a, b = map(int, input().split())\nprint(a + b)' },
  javascript: {
    file: 'main.js',
    source:
      "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b)",
  },
  typescript: {
    file: 'main.ts',
    source:
      "import { readFileSync } from 'fs';\nconst [a, b]: number[] = readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(a + b);",
  },
};

class Session {
  private cookie = '';
  private readonly ip = `10.9.${(Math.random() * 255) | 0}.${(Math.random() * 254 + 1) | 0}`;
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        origin: ORIGIN,
        'x-forwarded-for': this.ip,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = res.headers.get('set-cookie');
    if (set?.startsWith('pc_session=')) this.cookie = set.split(';')[0]!;
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  }
  async signIn() {
    const email = `timing-${randomUUID().slice(0, 8)}@example.com`;
    const password = 'timing password 123';
    await this.call('POST', '/auth/signup', { email, password });
    const r = await this.call('POST', '/auth/login', { email, password });
    if (r.status !== 200) throw new Error(`login failed: ${JSON.stringify(r.json)}`);
  }
  /** POST → poll until completed, honouring the server's pollAfterMs backoff. */
  async run(languageId: LanguageId, stdin = '2 3\n') {
    const { file, source } = PROGRAMS[languageId];
    const started = performance.now();
    const created = await this.call('POST', '/runs', {
      languageId,
      files: [{ name: file, content: source }],
      entry: file,
      stdin,
    });
    if (created.status !== 202)
      throw new Error(`POST /runs ${created.status}: ${JSON.stringify(created.json)}`);
    let wait: number = created.json.pollAfterMs;
    for (;;) {
      await new Promise((r) => setTimeout(r, wait));
      const polled = await this.call('GET', `/runs/${created.json.id}`);
      if (polled.json.status === 'completed')
        return { ms: performance.now() - started, run: polled.json };
      wait = polled.json.pollAfterMs;
    }
  }
}

const pct = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;

const lang = new Session();
await lang.signIn();
console.info('1) every language end to end');
let allOk = true;
for (const id of Object.keys(PROGRAMS) as LanguageId[]) {
  const { ms, run } = await lang.run(id);
  const ok = run.outcome === 'ok' && run.stdout === '5\n';
  allOk &&= ok;
  console.info(
    `   ${ok ? 'PASS' : 'FAIL'} ${id.padEnd(10)} ${run.outcome.padEnd(14)} ${Math.round(ms)} ms  ${JSON.stringify(run.stdout)}`,
  );
}

console.info(`2) C++ turnaround: ${USERS} users × ${RUNS_PER_USER} runs, concurrently`);
const sessions = await Promise.all(
  Array.from({ length: USERS }, async () => {
    const s = new Session();
    await s.signIn();
    return s;
  }),
);
const times: number[] = [];
await Promise.all(
  sessions.map(async (s) => {
    for (let i = 0; i < RUNS_PER_USER; i++) {
      const { ms, run } = await s.run('cpp17');
      if (run.outcome !== 'ok') allOk = false;
      times.push(ms);
    }
  }),
);
times.sort((a, b) => a - b);
const p50 = pct(times, 50);
const p95 = pct(times, 95);
console.info(
  `   n=${times.length} p50=${Math.round(p50)} ms p95=${Math.round(p95)} ms max=${Math.round(times.at(-1)!)} ms`,
);
const pass = allOk && p95 < P95_TARGET_MS;
console.info(pass ? `PASS (p95 < ${P95_TARGET_MS} ms)` : 'FAIL');
process.exit(pass ? 0 : 1);
