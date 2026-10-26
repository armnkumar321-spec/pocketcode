// Pulls every sandbox image the Docker provider needs (several GB the first time).
import { spawnSync } from 'node:child_process';
import { DOCKER_IMAGES } from './languages';

for (const image of DOCKER_IMAGES) {
  console.info(`pulling ${image}`);
  const res = spawnSync('docker', ['pull', image], { stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
