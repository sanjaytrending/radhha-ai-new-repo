import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/performance/**/*.test.ts'],
    exclude: ['node_modules', 'dist', '.next', 'tests/security/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/lib/**/*.ts'],
      exclude: [
        'src/lib/db/**',
        'src/lib/redis/**',
        'src/lib/socket/**',
        'src/lib/logger/**',
        'src/lib/email/**',
        'src/lib/whatsapp/**',
        'src/lib/jobs/**',
        'src/lib/supabase/**',
        'src/lib/payments/**',
      ],
    },
    setupFiles: ['./vitest.setup.ts'],
    testTimeout: 30000,
    hookTimeout: 10000,
    teardownTimeout: 5000,
    pool: 'forks',
    // @ts-expect-error - forceExit is available in vitest config
    forceExit: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
