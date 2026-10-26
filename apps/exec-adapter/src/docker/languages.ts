import type { LanguageId } from '@pocketcode/shared';

export interface DockerLanguageSpec {
  /** Official multi-arch image (arm64 + amd64). Pin digests before any shared deployment. */
  image: string;
  /** Name the source is written as inside /box. */
  file: string;
  /** Compile command run in /box, or null for interpreted languages. */
  compile: string | null;
  /** Run command (exec'd by sh inside the run container). */
  run: string;
}

export const DOCKER_LANGUAGES: Record<LanguageId, DockerLanguageSpec> = {
  c: {
    image: 'gcc:14',
    file: 'main.c',
    compile: 'gcc -std=c17 -O2 -pipe -o main main.c -lm',
    run: './main',
  },
  cpp17: {
    image: 'gcc:14',
    file: 'main.cpp',
    compile: 'g++ -std=c++17 -O2 -pipe -o main main.cpp',
    run: './main',
  },
  java: {
    image: 'eclipse-temurin:21-jdk',
    // Judges conventionally require `public class Main`.
    file: 'Main.java',
    compile: 'javac -J-Xmx256m -J-XX:+UseSerialGC -encoding UTF-8 -d . Main.java',
    run: 'java -Xmx192m -Xss64m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:-UsePerfData -cp . Main',
  },
  python3: {
    image: 'python:3.12-slim',
    file: 'main.py',
    compile: null,
    // -I isolated mode, -B no .pyc writes (the code dir is read-only), -u unbuffered output.
    run: 'python3 -I -B -u main.py',
  },
  javascript: {
    image: 'node:24-slim',
    file: 'main.js',
    compile: null,
    run: 'node --max-old-space-size=192 main.js',
  },
  typescript: {
    image: 'node:24-slim',
    file: 'main.ts',
    // Transpile-only via Node's built-in type stripping (Blueprint §10 suggests transpile-only).
    compile: null,
    run: 'node --max-old-space-size=192 --experimental-transform-types --no-warnings main.ts',
  },
};

export const DOCKER_IMAGES = [...new Set(Object.values(DOCKER_LANGUAGES).map((l) => l.image))];
