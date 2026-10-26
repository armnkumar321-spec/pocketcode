import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RUN_LIMITS } from '@pocketcode/shared';
import { Judge0Provider, mapJudge0Status } from '../src/judge0/judge0Provider';
import { ProviderError } from '../src/provider';

/**
 * Contract test against a fake Judge0 CE (ADR 0002): request shape, auth header, base64 handling,
 * polling until a final status, and status mapping. The real Judge0 sign-off happens on the VM.
 */
type Scripted = {
  status: { id: number; description: string };
  stdout?: string;
  stderr?: string;
  compile_output?: string;
  time?: string;
  memory?: number;
  exit_code?: number;
};

const b64 = (s: string) => Buffer.from(s).toString('base64');
let server: Server;
let baseUrl: string;
const received: {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown> | null;
}[] = [];
let script: Scripted[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      received.push({
        method: req.method!,
        url: req.url!,
        headers: req.headers,
        body: raw ? JSON.parse(raw) : null,
      });
      if (req.headers['x-auth-token'] !== 'secret') {
        res.writeHead(401).end();
        return;
      }
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && req.url?.startsWith('/submissions')) {
        res.writeHead(201).end(JSON.stringify({ token: 'tok-1' }));
        return;
      }
      if (req.method === 'GET' && req.url?.startsWith('/submissions/tok-1')) {
        const next = script.length > 1 ? script.shift()! : script[0]!;
        res.writeHead(200).end(
          JSON.stringify({
            stdout: next.stdout ? b64(next.stdout) : null,
            stderr: next.stderr ? b64(next.stderr) : null,
            compile_output: next.compile_output ? b64(next.compile_output) : null,
            message: null,
            exit_code: next.exit_code ?? null,
            time: next.time ?? null,
            memory: next.memory ?? null,
            status: next.status,
          }),
        );
        return;
      }
      if (req.url === '/about') return void res.writeHead(200).end('{}');
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const req = {
  languageId: 'cpp17' as const,
  fileName: 'main.cpp',
  source: 'int main(){}',
  stdin: '2 3\n',
  limits: { ...RUN_LIMITS },
};

describe('Judge0Provider', () => {
  it('submits base64 code with our limits and network off, then polls to the final status', async () => {
    received.length = 0;
    script = [
      { status: { id: 1, description: 'In Queue' } },
      { status: { id: 2, description: 'Processing' } },
      {
        status: { id: 3, description: 'Accepted' },
        stdout: '5\n',
        time: '0.004',
        memory: 3412,
        exit_code: 0,
      },
    ];
    const r = await new Judge0Provider(baseUrl, 'secret').run(req);
    expect(r).toEqual({
      outcome: 'ok',
      stdout: '5\n',
      stderr: '',
      compileOutput: '',
      exitCode: 0,
      timeMs: 4,
      memoryKb: 3412,
      truncated: false,
    });
    const submit = received[0]!;
    expect(submit.url).toBe('/submissions?base64_encoded=true&wait=false');
    expect(submit.body).toMatchObject({
      language_id: 54,
      source_code: b64('int main(){}'),
      stdin: b64('2 3\n'),
      cpu_time_limit: 2,
      wall_time_limit: 5,
      memory_limit: 262144,
      max_processes_and_or_threads: 64,
      enable_network: false,
    });
    expect(received.filter((r) => r.method === 'GET')).toHaveLength(3);
  });

  it('maps compile errors and decodes compile output', async () => {
    script = [
      {
        status: { id: 6, description: 'Compilation Error' },
        compile_output: 'main.cpp:1:1: error: x',
      },
    ];
    const r = await new Judge0Provider(baseUrl, 'secret').run(req);
    expect(r).toMatchObject({ outcome: 'compile_error', compileOutput: 'main.cpp:1:1: error: x' });
  });

  it('treats Judge0 internal errors and auth failures as retryable provider errors', async () => {
    script = [{ status: { id: 13, description: 'Internal Error' } }];
    await expect(new Judge0Provider(baseUrl, 'secret').run(req)).rejects.toBeInstanceOf(
      ProviderError,
    );
    await expect(new Judge0Provider(baseUrl, 'wrong').run(req)).rejects.toBeInstanceOf(
      ProviderError,
    );
    expect(await new Judge0Provider('http://127.0.0.1:1', 'secret').health()).toBe(false);
    expect(await new Judge0Provider(baseUrl, 'secret').health()).toBe(true);
  });

  it('maps every final status', () => {
    const at = (id: number, memory: number | null = 1000) =>
      mapJudge0Status({ status: { id, description: '' }, memory }, 262144);
    expect([3, 4, 5, 6, 8, 13, 14].map((id) => at(id))).toEqual([
      'ok',
      'ok',
      'time_limit',
      'compile_error',
      'output_limit',
      'internal_error',
      'internal_error',
    ]);
    expect([7, 9, 10, 11, 12].map((id) => at(id))).toEqual(Array(5).fill('runtime_error'));
    expect(at(11, 262000)).toBe('memory_limit');
  });
});
