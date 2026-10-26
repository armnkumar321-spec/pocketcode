// Writes docs/openapi.json from the Zod route schemas (Blueprint §9: OpenAPI from Zod).
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app';
import { loadConfig } from '../platform/config';
import { createRuntime } from '../runtime';

const runtime = createRuntime(loadConfig({ ...process.env, LOG_LEVEL: 'silent' }));
const app = await buildApp(runtime.deps, { logger: false });
const out = fileURLToPath(new URL('../../../../docs/openapi.json', import.meta.url));
await writeFile(out, `${JSON.stringify(app.swagger(), null, 2)}\n`);
await app.close();
await runtime.close();
console.info(`wrote ${out}`);
