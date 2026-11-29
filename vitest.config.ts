import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Backend tests run in node. UI tests (*.test.tsx) start with `// @vitest-environment happy-dom`
// (not jsdom: jsdom 31 cannot start on Node 23.6, see CLAUDE.md Known gotchas).
// `@forge/bridge` needs a Forge host, so test/setup.ts mocks it with the kit's fake bridge.
const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@kit/ui': here('./src/kit/ui/index.ts') } },
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx', 'static/ui/src/**/*.test.tsx'],
    environment: 'node',
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
