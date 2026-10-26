import { describe, expect, it } from 'vitest';
import type { LanguageId } from '@pocketcode/shared';
import { DockerSandboxProvider } from '../src/docker/dockerProvider';
import { dockerReady, request } from './support';

/**
 * Golden suite per language (Blueprint §18): hello world, stdin echo, compile error, runtime
 * error, time limit, memory limit, output limit. Run before any runtime/image upgrade.
 */
interface Golden {
  hello: string;
  sum: string;
  compileError?: string;
  runtimeError: string;
  spin: string;
  memory: string;
  flood: string;
}

const GOLDEN: Record<LanguageId, Golden> = {
  c: {
    hello: '#include <stdio.h>\nint main(void){puts("hello");return 0;}',
    sum: '#include <stdio.h>\nint main(void){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a+b);return 0;}',
    compileError: 'int main(void){ return x; }',
    runtimeError: '#include <stdlib.h>\nint main(void){int *p=0;return *p;}',
    spin: 'int main(void){volatile unsigned long i=0;for(;;)i++;}',
    memory:
      '#include <stdlib.h>\n#include <string.h>\nint main(void){for(;;){char*p=malloc(1<<20);if(!p)return 3;memset(p,1,1<<20);}}',
    flood:
      '#include <stdio.h>\nint main(void){for(;;)fputs("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\\n",stdout);}',
  },
  cpp17: {
    hello: '#include <bits/stdc++.h>\nint main(){std::cout<<"hello\\n";}',
    sum: '#include <bits/stdc++.h>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b<<"\\n";}',
    compileError: 'int main(){ return undefined_name; }',
    runtimeError: '#include <stdexcept>\nint main(){throw std::runtime_error("boom");}',
    spin: 'int main(){volatile unsigned long i=0;for(;;)i++;}',
    memory:
      '#include <vector>\nint main(){std::vector<std::vector<char>> v;for(;;)v.emplace_back(1<<20,1);}',
    flood:
      '#include <cstdio>\nint main(){for(;;)std::fputs("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\\n",stdout);}',
  },
  java: {
    hello: 'public class Main{public static void main(String[] a){System.out.println("hello");}}',
    sum: 'import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}',
    compileError: 'public class Main{public static void main(String[] a){int x = "nope";}}',
    runtimeError:
      'public class Main{public static void main(String[] a){throw new RuntimeException("boom");}}',
    spin: 'public class Main{public static void main(String[] a){long i=0;while(true){i++;}}}',
    memory:
      'import java.util.*;public class Main{public static void main(String[] a){List<long[]> l=new ArrayList<>();while(true)l.add(new long[1<<17]);}}',
    flood:
      'public class Main{public static void main(String[] a){while(true)System.out.println("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");}}',
  },
  python3: {
    hello: 'print("hello")',
    sum: 'a, b = map(int, input().split())\nprint(a + b)',
    runtimeError: 'raise ValueError("boom")',
    spin: 'while True:\n    pass',
    memory: 'x = []\nwhile True:\n    x.append(bytearray(1 << 20))',
    flood: 'while True:\n    print("x" * 64)',
  },
  javascript: {
    hello: 'console.log("hello")',
    sum: "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b)",
    runtimeError: 'throw new Error("boom")',
    spin: 'for(;;){}',
    memory: 'const a=[];for(;;)a.push(new Array(1e6).fill(1))',
    flood: 'for(;;)process.stdout.write("x".repeat(64)+"\\n")',
  },
  typescript: {
    hello: 'const greet = (n: string): string => `hello${n}`;\nconsole.log(greet(""));',
    sum: "import { readFileSync } from 'fs';\nconst [a, b]: number[] = readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(a + b);",
    runtimeError: 'const f = (): never => { throw new Error("boom"); };\nf();',
    spin: 'while (true) {}',
    memory: 'const a: number[][] = [];\nfor (;;) a.push(new Array(1e6).fill(1));',
    flood: 'for (;;) process.stdout.write("x".repeat(64) + "\\n");',
  },
};

const provider = dockerReady ? new DockerSandboxProvider('test') : null;

describe.skipIf(!dockerReady).each(Object.keys(GOLDEN) as LanguageId[])('golden: %s', (lang) => {
  const g = GOLDEN[lang];
  const run = (source: string, stdin = '') => provider!.run(request(lang, source, stdin));

  it('hello world', async () => {
    const r = await run(g.hello);
    expect(r, JSON.stringify(r)).toMatchObject({ outcome: 'ok', exitCode: 0, stdout: 'hello\n' });
    expect(r.timeMs).toBeGreaterThanOrEqual(0);
    expect(r.memoryKb).toBeGreaterThan(0);
  });

  it('reads stdin', async () => {
    expect((await run(g.sum, '2 3\n')).stdout).toBe('5\n');
  });

  it.skipIf(!g.compileError)('compile error', async () => {
    const r = await run(g.compileError!);
    expect(r.outcome).toBe('compile_error');
    expect(r.compileOutput.length).toBeGreaterThan(0);
  });

  it('runtime error', async () => {
    const r = await run(g.runtimeError);
    expect(r.outcome).toBe('runtime_error');
    expect(r.exitCode).not.toBe(0);
  });

  it('time limit', async () => {
    const r = await run(g.spin);
    expect(r.outcome).toBe('time_limit');
  });

  it('memory limit', async () => {
    const r = await run(g.memory);
    expect(r.outcome, r.stderr.slice(-300)).toBe('memory_limit');
    if (r.memoryKb !== null) expect(r.memoryKb).toBeLessThanOrEqual(256 * 1024 + 1024);
  });

  it('output limit', async () => {
    const r = await run(g.flood);
    // Node buffers pipe writes in memory, so a tight write loop can exhaust its heap before
    // 1 MB reaches us. Either way the run is stopped by a limit and returns ≤ 64 KB.
    const accepted =
      lang === 'javascript' || lang === 'typescript'
        ? ['output_limit', 'memory_limit']
        : ['output_limit'];
    expect(accepted).toContain(r.outcome);
    expect(Buffer.byteLength(r.stdout)).toBeLessThanOrEqual(64 * 1024);
    if (r.outcome === 'output_limit') expect(r.truncated).toBe(true);
  });
});
