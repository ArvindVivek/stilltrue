import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setAppId } from '../../scripts/set-app-id.mjs';

const manifest = readFileSync(resolve(import.meta.dirname, '../../manifest.yml'), 'utf8');
const ID = 'ari:cloud:ecosystem::app/12345678-90ab-cdef-1234-567890abcdef';

describe('set-app-id', () => {
  it('rewrites only the app.id line', () => {
    const out = setAppId(manifest, ID);
    expect(out).toContain(`id: ${ID}`);
    const changed = out.split('\n').filter((l, i) => l !== manifest.split('\n')[i]);
    expect(changed).toHaveLength(1);
  });

  it('rejects something that is not an app ID', () => {
    expect(() => setAppId(manifest, 'oops')).toThrow(/Not an app ID/);
  });

  it('the manifest declares no rovo:mcp module (outside MCP reads the empty Confluence install)', () => {
    expect(manifest).not.toContain('rovo:mcp');
    expect(manifest).toContain('rovo:agent');
  });
});
