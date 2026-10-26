import { describe, expect, it } from 'vitest';
import { DockerSandboxProvider } from '../src/docker/dockerProvider';
import { dockerReady, request } from './support';

/**
 * Abuse suite (Blueprint §16 launch gate): fork bomb, infinite output, memory bomb, sleep forever,
 * network attempt, file-system write outside the sandbox. "Contained" means the run ends within
 * its limits with a limit/error outcome and the host is unaffected.
 */
const provider = dockerReady ? new DockerSandboxProvider('test') : null;
const WALL_BUDGET_MS = 15_000;

async function contained(lang: Parameters<typeof request>[0], source: string) {
  const started = Date.now();
  const r = await provider!.run(request(lang, source));
  expect(Date.now() - started).toBeLessThan(WALL_BUDGET_MS);
  return r;
}

describe.skipIf(!dockerReady)('abuse cases are contained', () => {
  it('fork bomb hits the process cap and cannot escape the time limit', async () => {
    const r = await contained(
      'c',
      '#include <unistd.h>\n#include <stdio.h>\nint main(void){int n=0;for(;;){if(fork()<0){printf("fork refused after %d\\n",n);fflush(stdout);for(;;);}n++;}}',
    );
    expect(r.outcome).toBe('time_limit');
    expect(r.stdout).toMatch(/fork refused after \d+/);
  });

  it('python fork bomb via os.fork is capped too', async () => {
    const r = await contained('python3', 'import os\nwhile True:\n    os.fork()');
    expect(['time_limit', 'runtime_error', 'memory_limit']).toContain(r.outcome);
  });

  it('infinite output is cut at 1 MB and returns at most 64 KB', async () => {
    const r = await contained(
      'python3',
      'import sys\nwhile True:\n    sys.stdout.write("A" * 65536)',
    );
    expect(r.outcome).toBe('output_limit');
    expect(Buffer.byteLength(r.stdout)).toBeLessThanOrEqual(64 * 1024);
  });

  it('memory bomb is killed at the cgroup limit', async () => {
    const r = await contained(
      'c',
      '#include <stdlib.h>\n#include <string.h>\nint main(void){size_t n=0;for(;;){char*p=malloc(64<<20);if(!p)return 3;memset(p,7,64<<20);n++;}}',
    );
    expect(r.outcome).toBe('memory_limit');
  });

  it('sleeping forever is stopped by the wall clock', async () => {
    const r = await contained('python3', 'import time\ntime.sleep(3600)');
    expect(r.outcome).toBe('time_limit');
  });

  it('has no network', async () => {
    const r = await contained(
      'python3',
      [
        'import socket',
        'try:',
        '    socket.create_connection(("1.1.1.1", 80), timeout=2)',
        '    print("CONNECTED")',
        'except OSError as e:',
        '    print("blocked:", type(e).__name__)',
        'try:',
        '    socket.getaddrinfo("example.com", 80)',
        '    print("DNS OK")',
        'except OSError as e:',
        '    print("dns blocked:", type(e).__name__)',
      ].join('\n'),
    );
    expect(r.outcome).toBe('ok');
    expect(r.stdout).not.toContain('CONNECTED');
    expect(r.stdout).not.toContain('DNS OK');
    expect(r.stdout).toContain('blocked:');
  });

  it('cannot write outside the sandbox tmpfs, nor escalate', async () => {
    const r = await contained(
      'python3',
      [
        'import os',
        'for path in ["/etc/pwned", "/box/pwned", "/usr/pwned", "/pwned"]:',
        '    try:',
        '        open(path, "w").write("x")',
        '        print("WROTE", path)',
        '    except OSError as e:',
        '        print("denied", path, e.errno)',
        'print("uid", os.getuid())',
        'open("/tmp/ok", "w").write("x")',
        'print("tmp ok")',
      ].join('\n'),
    );
    expect(r.outcome).toBe('ok');
    expect(r.stdout).not.toContain('WROTE');
    expect(r.stdout).toContain('uid 65534');
    expect(r.stdout).toContain('tmp ok');
  });

  it('a huge file write hits the file-size limit', async () => {
    const r = await contained(
      'python3',
      'f = open("/tmp/big", "wb")\nwhile True:\n    f.write(b"x" * (1 << 20))',
    );
    expect(['output_limit', 'runtime_error']).toContain(r.outcome);
  });
});
