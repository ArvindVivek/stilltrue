// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { NULL_RESULT } from '../../src/contracts';
import { call, setTransport } from '../../static/ui/src/shared/api';

afterEach(() => setTransport(null));

describe('call', () => {
  it('turns the null marker back into null, so "no proof run yet" is not read as a receipt', async () => {
    // On cg26-build a resolver's null reached the UI as {} and the Proof run tab crashed on {}.rows.
    setTransport(async () => NULL_RESULT);
    expect(await call('getProofRun', {})).toBeNull();
  });

  it('passes every other answer through as it is', async () => {
    const view = { ranAt: '2026-12-04T09:00:00.000Z', rows: [] };
    setTransport(async () => view);
    expect(await call('getProofRun', {})).toBe(view);
    setTransport(async () => null);
    expect(await call('getProofRun', {})).toBeNull();
  });
});
