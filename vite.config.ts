import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, 'static/ui');

// One build for both modules (design 2.1). A Forge Custom UI resource is one folder served from its
// index.html, so both modules share the `ui` resource and src/main.tsx loads the panel or the global
// page chunk by the module key in the Forge context (two code-split entries, one HTML file).
export default defineConfig({
  root,
  base: './',
  plugins: [react()],
  // The vendored kit's UI states (src/kit/ui, contract C14).
  resolve: { alias: { '@kit/ui': resolve(import.meta.dirname, 'src/kit/ui/index.ts') } },
  build: {
    outDir: resolve(root, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500, // Atlaskit is large; the panel and app chunks are split, so this is per chunk
  },
});
