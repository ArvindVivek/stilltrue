// The one way UI code calls the backend (build-plan 3.3). Every resolver key is typed here.
// Tests swap the transport with `setTransport` (no @forge/bridge in happy-dom).
// The payload and result types live in src/contracts.ts so the resolvers (WP-09) are typed against the same map.
import { invokeResolver } from '@kit/ui';
import type { NotAvailable, ResolverKey, ResolverMap } from '../../../../src/contracts';

export type { JobView, NotAvailable, ResolverKey, ResolverMap, ReviewSummary, SetupInput, UsageView } from '../../../../src/contracts';

export type Transport = (key: string, payload: unknown) => Promise<unknown>;

// Every resolver is defined with the kit's defineResolver, so invokeResolver unwraps its reply: a null (no proof
// run yet) arrives as null, not as the {} Forge makes of a bare null.
const bridgeTransport: Transport = (key, payload) => invokeResolver(key, payload as Record<string, unknown>);

let transport: Transport = bridgeTransport;

export function setTransport(t: Transport | null): void {
  transport = t ?? bridgeTransport;
}

export async function call<K extends ResolverKey>(key: K, payload: ResolverMap[K][0]): Promise<ResolverMap[K][1]> {
  return (await transport(key, payload)) as ResolverMap[K][1];
}

export function isNotAvailable(x: unknown): x is NotAvailable {
  return typeof x === 'object' && x !== null && (x as NotAvailable).notAvailable === true;
}
