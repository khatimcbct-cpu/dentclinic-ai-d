import { defineConfig } from 'vitest/config';

// End-to-end tests run against a real MySQL database (TEST_DATABASE_URL).
// Files run sequentially because they share the database.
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
