// The one way UI code calls the backend (build-plan 3.3). Every resolver key is typed here.
// Tests swap the transport with `setTransport` (no @forge/bridge in happy-dom).
// The payload and result types live in src/contracts.ts so the resolvers (WP-09) are typed against the same map.
import { isNullResult, type NotAvailable, type ResolverKey, type ResolverMap } from '../../../../src/contracts';

export type { JobView, NotAvailable, ResolverKey, ResolverMap, ReviewSummary, SetupInput, UsageView } from '../../../../src/contracts';

export type Transport = (key: string, payload: unknown) => Promise<unknown>;

const bridgeTransport: Transport = async (key, payload) => {
  const { invoke } = await import('@forge/bridge');
  return invoke(key, payload as Record<string, unknown>);
};

let transport: Transport = bridgeTransport;

export function setTransport(t: Transport | null): void {
  transport = t ?? bridgeTransport;
}

export async function call<K extends ResolverKey>(key: K, payload: ResolverMap[K][0]): Promise<ResolverMap[K][1]> {
  const out = await transport(key, payload);
  return (isNullResult(out) ? null : out) as ResolverMap[K][1];
}

export function isNotAvailable(x: unknown): x is NotAvailable {
  return typeof x === 'object' && x !== null && (x as NotAvailable).notAvailable === true;
}
