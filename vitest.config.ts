import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The render tests draw whole frames: some take 4 s on a quiet machine, so the default
    // 5 s fails good tests on a busy one.
    testTimeout: 20_000,
    environment: 'node', // parity test decodes tests/fixtures/Final.png via sharp (node-only)
    include: ['tests/**/*.test.ts'],
  },
});
