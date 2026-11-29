import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setAppId, stripMcp } from '../../scripts/set-app-id.mjs';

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

  it('strips the rovo:mcp block and keeps the modules after it', () => {
    const out = stripMcp(manifest);
    expect(out).not.toContain('rovo:mcp');
    expect(out).not.toContain('stilltrue-mcp');
    expect(out).toContain('  function:\n    - key: resolver');
    expect(out).toContain('rovo:agent');
  });
});
