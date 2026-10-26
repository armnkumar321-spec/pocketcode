import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    globalSetup: ['./test/globalSetup.ts'],
    // Containers start once; Argon2 hashing makes auth tests CPU-bound, so leave room.
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
