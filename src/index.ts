// Handler exports for manifest.yml. Main owns this file: it wires every module in one place.
// Wiring is lazy (first handler call) so importing this module has no side effects in tests.
import Resolver from '@forge/resolver';
import { kit } from './kitAdapter';
import { isM2Enabled } from './config';
import { MIGRATIONS } from './db/migrations';
import { registerIndexJob } from './index/indexJob';
import { registerDraftJob } from './draft/pipeline';
import { registerRecordJob, registerRecordResolvers } from './resolvers/record';
import { registerResolvers } from './resolvers/index';
import { KIT_RESOLVER_OPTIONS } from './resolvers/setup';
import { registerSeedJobs } from './seed/seeder';
import { registerDetectJob } from './watch/detect';
import { registerSweepJob, sweep as runSweep } from './watch/sweep';
import { onIssueUpdated as handleIssueUpdated } from './watch/triggers';
import { registerProofJob } from './proof/proofRun';
import { rovoActions as handleRovoActions } from './rovo/actions';
import { privacyAdapter } from './privacy/adapter';

const definitions = new Resolver();
let wired = false;

export function wire(): void {
  if (wired) return;
  wired = true;
  const k = kit();
  k.registerMigrations(MIGRATIONS);
  registerIndexJob();
  registerDraftJob();
  registerRecordJob();
  registerSeedJobs();
  registerProofJob();
  registerDetectJob();
  registerSweepJob();
  registerResolvers(definitions);
  registerRecordResolvers(definitions);
  k.registerKitResolvers(definitions, KIT_RESOLVER_OPTIONS);
}

type Handler = (event: unknown, context: unknown) => Promise<unknown>;
const wired$ = (fn: Handler): Handler => (event, context) => {
  wire();
  return fn(event, context);
};

const resolverDefinitions = definitions.getDefinitions() as unknown as Handler;

export const resolver = wired$((payload, context) => resolverDefinitions(payload, context));
export const onIssueUpdated = wired$(async (event, context) => (isM2Enabled() ? handleIssueUpdated(event, context) : undefined));
export const sweep = wired$(async (event, context) => (isM2Enabled() ? runSweep(event, context) : undefined));
export const rovoActions = wired$((payload, context) => handleRovoActions(payload, context));
export const kitJobConsumer = wired$((event, context) => kit().jobConsumer(event, context));
export const kitReaper = wired$((event, context) => kit().reaperTrigger(event, context));
export const kitInstall = wired$((event, context) => kit().installTrigger(event, context));
/** Weekly scheduled trigger `privacy-report` (kit C20): tells Atlassian which accounts we hold, erases closed ones. */
export const personalData = wired$(() => kit().personalDataReport(privacyAdapter));
