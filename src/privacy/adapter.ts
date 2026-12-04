// Personal data reporting (kit C20). The kit's weekly handler reports every account id we hold to Atlassian and
// calls `erase` with the ones Atlassian says are closed; it adds and blanks the kit_job owners itself.
//
// What StillTrue stores per account:
// - st_answer.approved_by: who approved a drafted answer or recorded a sent one (repo.listStoredAccounts);
// - st_impact.reopened_by: who reopened a wording-only result;
// - Setup's "Who to ask" list (KVS st:setup expertMap): topic words mapped to account ids. Names are never stored;
//   Setup asks Jira for them on each load.
// st_change_event.detected_by is how a change was found (event, sweep, check_now, proof), not a person.
import { KVS_KEY } from '../config';
import * as repo from '../db/repo';
import type { AccountRef, PrivacyAdapter } from '../kit';
import { platform } from '../platform';
import { loadSetup, type StoredSetup } from '../resolvers/view';

/**
 * Every stored account id with its latest write. A time we do not have (an answer row with no approval time, or a
 * Setup saved before savedAt existed) goes as '', and the kit reports it with the run's time instead.
 */
export async function collect(): Promise<AccountRef[]> {
  const out: AccountRef[] = (await repo.listStoredAccounts()).map((a) => ({ accountId: a.accountId, updatedAt: a.at ?? '' }));
  const setup = await loadSetup();
  for (const e of setup.expertMap) {
    if (typeof e.accountId === 'string' && e.accountId.trim() !== '') out.push({ accountId: e.accountId, updatedAt: setup.savedAt ?? '' });
  }
  return out;
}

/**
 * Blanks these accounts in the tables and removes their rows from "Who to ask" (the topic goes back to the
 * security project's lead, the default). Answers stay approved and results stay reopened: only who did it goes.
 * Idempotent: a second run finds nothing left to change and writes nothing.
 */
export async function erase(accountIds: string[]): Promise<void> {
  const ids = accountIds.filter((id) => typeof id === 'string' && id !== '');
  if (ids.length === 0) return;
  await repo.eraseAccounts(ids);
  const gone = new Set(ids);
  const setup = await loadSetup();
  const kept = setup.expertMap.filter((e) => !gone.has(e.accountId));
  if (kept.length === setup.expertMap.length) return;
  await platform().kvs.set<StoredSetup>(KVS_KEY.setup, { ...setup, expertMap: kept });
}

export const privacyAdapter: PrivacyAdapter = { collect, erase };
