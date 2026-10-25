// Fails when the JS the shell needs before first render exceeds the Blueprint §2 budget.
// "Shell" = scripts index.html loads plus their static imports; lazy chunks are excluded.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const BUDGET_KB = 200;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const html = readFileSync(`${dist}index.html`, 'utf8');
const entries = [...html.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g)].map((m) => m[1]);
const preloads = [...html.matchAll(/<link rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g)].map(
  (m) => m[1],
);

const files = [...new Set([...entries, ...preloads])].filter((f) => f.startsWith('assets/'));
let total = 0;
for (const f of files) {
  const kb = gzipSync(readFileSync(dist + f)).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(1).padStart(7)} KB gz  ${f}`);
}
console.log(`${total.toFixed(1).padStart(7)} KB gz  total (budget ${BUDGET_KB} KB)`);
if (total > BUDGET_KB) {
  console.error('Shell bundle over budget.');
  process.exit(1);
}
