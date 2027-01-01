import { defineConfig } from 'vitest/config';

// Runs against a real MySQL database (LICENSE_TEST_DATABASE_URL), migrated by the global setup.
export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
