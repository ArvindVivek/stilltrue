// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { call, setTransport } from '../../static/ui/src/shared/api';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@forge/bridge', () => ({ invoke, view: {} }));

afterEach(() => {
  setTransport(null);
  invoke.mockReset();
});

describe('call', () => {
  it('unwraps the kit envelope, so "no proof run yet" arrives as null and is not read as a receipt', async () => {
    // On cg26-build a resolver's bare null reached the UI as {} and the Proof run tab crashed on {}.rows.
    invoke.mockResolvedValue({ __kitResult: 1, value: null });
    expect(await call('getProofRun', {})).toBeNull();
    expect(invoke).toHaveBeenCalledWith('getProofRun', {});
  });

  it('unwraps an enveloped value and passes a reply that is not an envelope through as it is', async () => {
    const view = { ranAt: '2026-12-04T09:00:00.000Z', rows: [] };
    invoke.mockResolvedValue({ __kitResult: 1, value: view });
    expect(await call('getProofRun', {})).toEqual(view);
    invoke.mockResolvedValue(view);
    expect(await call('getProofRun', {})).toBe(view);
  });

  it('uses a test transport as it is', async () => {
    setTransport(async () => null);
    expect(await call('getProofRun', {})).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});
