import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Backend tests run in node. UI tests (*.test.tsx) start with `// @vitest-environment happy-dom`
// (not jsdom: jsdom 31 cannot start on Node 23.6, see CLAUDE.md Known gotchas).
// `@forge/llm` cannot load outside Forge, and the vendored kit imports it, so tests get the kit's fake.
// `@forge/bridge` needs a Forge host; its fake answers from the same handlers as mockBridge.
const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@kit/ui': here('./src/kit/ui/index.ts') } },
  test: {
    alias: {
      '@forge/llm': here('./test/fakes/kit/forgeLlmModule.ts'),
      '@forge/bridge': here('./test/fakes/forgeBridge.ts'),
    },
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx', 'static/ui/src/**/*.test.tsx'],
    environment: 'node',
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
