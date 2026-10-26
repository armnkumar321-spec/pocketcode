import { spawnSync } from 'node:child_process';
import { RUN_LIMITS, getLanguage, type LanguageId } from '@pocketcode/shared';
import { DOCKER_IMAGES } from '../src/docker/languages';
import type { RunRequest } from '../src/provider';

/** Golden/abuse suites need Docker and the sandbox images; skip (loudly) when they are absent. */
export const dockerReady =
  spawnSync('docker', ['image', 'inspect', ...DOCKER_IMAGES], { stdio: 'ignore' }).status === 0;
if (!dockerReady) console.warn('Docker or sandbox images missing: golden/abuse suites skipped');

export function request(languageId: LanguageId, source: string, stdin = ''): RunRequest {
  const m = getLanguage(languageId).timeMultiplier;
  return {
    languageId,
    fileName: languageId === 'java' ? 'Main.java' : `main.${getLanguage(languageId).fileExt}`,
    source,
    stdin,
    limits: { ...RUN_LIMITS, cpuMs: RUN_LIMITS.cpuMs * m, wallMs: RUN_LIMITS.wallMs * m },
  };
}
