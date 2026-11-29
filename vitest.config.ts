import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Backend tests run in node. UI tests (*.test.tsx) start with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [react()],
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx', 'static/ui/src/**/*.test.tsx'],
    environment: 'node',
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
