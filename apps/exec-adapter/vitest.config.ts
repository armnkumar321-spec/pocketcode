import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Golden/abuse runs start real containers; JVM and g++ cold starts take a few seconds each.
    testTimeout: 60_000,
  },
});
