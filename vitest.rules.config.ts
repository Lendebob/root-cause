import { defineConfig } from 'vitest/config';

// Tests of firestore.rules against the local Firestore emulator: npm run test:rules.
export default defineConfig({
  test: {
    include: ['tests/rules/*.rules.ts'],
    environment: 'node',
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
