// k6 load test: run quotas and rate limits under load (Blueprint §16 launch gate, §18 "run queue
// under burst, e.g. 200 runs/min"). See infra/load/README.md for how to start the stack.
//
// Two scenarios:
// - `limits` (first): fires simultaneous requests and checks the limits are exact under races:
//   the one-run-at-a-time lock, the guest hourly per-IP quota (10), and the POST /runs per-IP rate
//   limit (30/min).
// - `burst`: RATE runs per minute for DURATION from signed-in users, each with its own client IP,
//   polling every run to its result. Measures end-to-end turnaround (queue + compile + run).
//
// Client IPs are faked with X-Forwarded-For, so the API under test needs TRUST_PROXY=true. That is
// only allowed outside production (config refuses it there), so run this against a local or a
// dedicated load-test stack, never production.
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://host.docker.internal:3000';
const API = `${BASE}/api/v1`;
const ORIGIN = __ENV.ORIGIN || 'http://localhost:5173';
const RATE = Number(__ENV.RATE || 200);
const DURATION = __ENV.DURATION || '2m';
const USERS = Number(__ENV.USERS || 60);
const PASSWORD = 'load test password 123';

// Matches RUN_QUOTAS / route limits in packages/shared and apps/api.
const GUEST_PER_HOUR = 10;
const RUNS_PER_MIN_PER_IP = 30;

const turnaround = new Trend('run_turnaround', true);
const runOk = new Rate('run_ok');
const outcomes = new Counter('run_outcomes');
const serverErrors = new Counter('server_errors');

export const options = {
  setupTimeout: '300s',
  scenarios: {
    limits: { executor: 'shared-iterations', exec: 'limits', vus: 1, iterations: 1 },
    burst: {
      executor: 'constant-arrival-rate',
      exec: 'burst',
      startTime: '40s',
      rate: RATE,
      timeUnit: '1m',
      duration: DURATION,
      // One VU = one user = one run at a time (the API allows one concurrent run per user).
      preAllocatedVUs: USERS,
      maxVUs: USERS,
    },
  },
  thresholds: {
    checks: ['rate==1'],
    server_errors: ['count==0'],
    run_ok: ['rate>0.99'],
    run_turnaround: ['p(95)<8000'],
  },
};

const PROGRAMS = [
  {
    weight: 5,
    languageId: 'python3',
    name: 'main.py',
    source: 'a, b = map(int, input().split())\nprint(a + b)',
  },
  {
    weight: 3,
    languageId: 'cpp17',
    name: 'main.cpp',
    source:
      '#include <bits/stdc++.h>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<"\\n";}',
  },
  {
    weight: 2,
    languageId: 'javascript',
    name: 'main.js',
    source:
      "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b)",
  },
];
const pickProgram = () => {
  let r = Math.random() * PROGRAMS.reduce((s, p) => s + p.weight, 0);
  for (const p of PROGRAMS) if ((r -= p.weight) < 0) return p;
  return PROGRAMS[0];
};

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
let ipSeq = 0;
/** A fresh documentation-range-free fake client IP: 10.<run>.<seq> */
const fakeIp = (tag) => `10.${tag}.${(++ipSeq >> 8) & 255}.${ipSeq & 255 || 1}`;

function headers(ip, extra = {}) {
  return { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': ip, ...extra };
}

function runBody(p = PROGRAMS[0]) {
  return JSON.stringify({
    languageId: p.languageId,
    files: [{ name: p.name, content: p.source }],
    entry: p.name,
    stdin: '2 3\n',
  });
}

const code = (res) => {
  try {
    return res.json('error.code');
  } catch {
    return null;
  }
};

function noteServerError(res) {
  if (res.status >= 500) {
    serverErrors.add(1);
    console.error(`${res.request.method} ${res.url} → ${res.status} ${res.body}`);
  }
}

/** Signs up and logs in; returns the session cookie. */
function signIn(ip) {
  const email = `load-${uuid().slice(0, 12)}@example.com`;
  const body = JSON.stringify({ email, password: PASSWORD });
  const s = http.post(`${API}/auth/signup`, body, { headers: headers(ip) });
  if (s.status !== 202) fail(`signup ${s.status} ${s.body}`);
  const l = http.post(`${API}/auth/login`, body, { headers: headers(ip) });
  if (l.status !== 200) fail(`login ${l.status} ${l.body}`);
  const c = l.cookies.pc_session && l.cookies.pc_session[0];
  if (!c) fail('no session cookie');
  return `pc_session=${c.value}`;
}

/** Polls a run to its end; returns the final run object. */
function waitForRun(id, hdrs) {
  const started = Date.now();
  for (;;) {
    const res = http.get(`${API}/runs/${id}`, { headers: hdrs, tags: { name: 'GET /runs/:id' } });
    noteServerError(res);
    if (res.status !== 200) return { status: `http_${res.status}` };
    const run = res.json();
    if (run.status === 'completed' || run.status === 'failed') return run;
    if (Date.now() - started > 60_000) return { status: 'poll_timeout' };
    sleep((run.pollAfterMs || 500) / 1000);
  }
}

export function setup() {
  const health = http.get(`${BASE}/ready`);
  if (health.status !== 200) fail(`API not ready at ${BASE}: ${health.status} ${health.body}`);
  // Each user signs up from its own IP: signup is limited to 5/min per IP.
  const users = [];
  for (let i = 0; i < USERS + 40; i++) {
    const ip = `10.250.${i >> 8}.${i & 255 || 1}`;
    users.push({ ip, cookie: signIn(ip) });
  }
  return { burst: users.slice(0, USERS), extra: users.slice(USERS) };
}

export function limits(data) {
  // 1. One run at a time per user: 10 simultaneous POSTs from one user → exactly one accepted.
  {
    const u = data.extra[0];
    const hdrs = headers(fakeIp(201), { cookie: u.cookie });
    const res = http.batch(
      Array.from({ length: 10 }, () => ['POST', `${API}/runs`, runBody(), { headers: hdrs }]),
    );
    res.forEach(noteServerError);
    const accepted = res.filter((r) => r.status === 202);
    const locked = res.filter((r) => r.status === 429 && code(r) === 'QUOTA_EXCEEDED');
    check(null, {
      'run lock: exactly 1 of 10 simultaneous runs accepted': () => accepted.length === 1,
      'run lock: the other 9 get 429 QUOTA_EXCEEDED': () => locked.length === 9,
    });
    if (accepted[0]) waitForRun(accepted[0].json('id'), hdrs);
  }

  // 2. Guest hourly quota per IP: 25 devices on one IP at once → exactly 10 accepted.
  {
    const ip = fakeIp(202);
    const res = http.batch(
      Array.from({ length: 25 }, () => [
        'POST',
        `${API}/runs`,
        runBody(),
        { headers: headers(ip, { 'x-device-id': uuid() }) },
      ]),
    );
    res.forEach(noteServerError);
    const accepted = res.filter((r) => r.status === 202).length;
    const quota = res.filter((r) => r.status === 429 && code(r) === 'QUOTA_EXCEEDED').length;
    check(null, {
      [`guest quota: exactly ${GUEST_PER_HOUR} of 25 simultaneous guest runs accepted on one IP`]:
        () => accepted === GUEST_PER_HOUR,
      'guest quota: the other 15 get 429 QUOTA_EXCEEDED': () => quota === 25 - GUEST_PER_HOUR,
    });
  }

  // 3. POST /runs rate limit per IP: 35 different users on one IP at once → exactly 30 pass it.
  {
    const ip = fakeIp(203);
    const users = data.extra.slice(1, 36);
    const res = http.batch(
      users.map((u) => [
        'POST',
        `${API}/runs`,
        runBody(),
        { headers: headers(ip, { cookie: u.cookie }) },
      ]),
    );
    res.forEach(noteServerError);
    const limited = res.filter((r) => r.status === 429 && code(r) === 'RATE_LIMITED').length;
    const accepted = res.filter((r) => r.status === 202).length;
    check(null, {
      [`rate limit: exactly ${RUNS_PER_MIN_PER_IP} of 35 simultaneous runs from one IP get through`]:
        () => accepted === RUNS_PER_MIN_PER_IP,
      'rate limit: the other 5 get 429 RATE_LIMITED': () => limited === 35 - RUNS_PER_MIN_PER_IP,
    });
  }
}

export function burst(data) {
  const u = data.burst[(exec.vu.idInTest - 1) % data.burst.length];
  const hdrs = headers(u.ip, { cookie: u.cookie });
  const p = pickProgram();
  const t0 = Date.now();
  const res = http.post(`${API}/runs`, runBody(p), { headers: hdrs, tags: { name: 'POST /runs' } });
  noteServerError(res);
  if (!check(res, { 'burst: run accepted (202)': (r) => r.status === 202 })) {
    console.warn(`POST /runs ${res.status} ${res.body}`);
    runOk.add(false);
    return;
  }
  const run = waitForRun(res.json('id'), hdrs);
  const ok = run.status === 'completed' && run.outcome === 'ok' && run.stdout === '5\n';
  turnaround.add(Date.now() - t0, { language: p.languageId });
  outcomes.add(1, { outcome: `${run.status}:${run.outcome || '-'}` });
  runOk.add(ok);
  if (!ok) console.warn(`run ${p.languageId} ended ${JSON.stringify(run).slice(0, 300)}`);
}
