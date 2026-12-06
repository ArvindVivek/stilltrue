// WP-09: helpers the resolvers share: stable ids, source chips, the expert to ask, and the stored Setup.
import { createHash } from 'node:crypto';
import { KVS_KEY } from '../config';
import type { Chip, Section, Ticket } from '../contracts';
import * as repo from '../db/repo';
import { expertFor, type ExpertMapEntry } from '../draft/expert';
import { platform } from '../platform';
import { visibleIssues, visiblePages } from './access';

// ---- Stored Setup (KVS `st:setup`, design 2.3) ----
export interface StoredSetup {
  spaces: string[];
  projectKey: string | null;
  dealProjectKey: string | null;
  expertMap: ExpertMapEntry[];
  /** When Setup was last saved: the write time the personal data report gives the "Who to ask" people. Older values have none. */
  savedAt?: string;
}

export const emptySetup = (): StoredSetup => ({ spaces: [], projectKey: null, dealProjectKey: null, expertMap: [] });

export async function loadSetup(): Promise<StoredSetup> {
  const v = await platform().kvs.get<Partial<StoredSetup>>(KVS_KEY.setup);
  return {
    spaces: Array.isArray(v?.spaces) ? v.spaces : [],
    projectKey: v?.projectKey ?? null,
    dealProjectKey: v?.dealProjectKey ?? null,
    expertMap: Array.isArray(v?.expertMap) ? v.expertMap : [],
    ...(typeof v?.savedAt === 'string' ? { savedAt: v.savedAt } : {}),
  };
}

/** Setup counts as done once a policy space and a security project are chosen (design screen A, "Not set up"). */
export const isSetupDone = (s: StoredSetup): boolean => s.spaces.length > 0 && s.projectKey !== null;

// ---- Ids and time ----
/** A UUID-shaped id from a hash of the parts: the same parts always give the same id, so a retried write is a no-op. */
export function stableId(prefix: string, ...parts: (string | number)[]): string {
  const h = createHash('sha1').update(parts.join('\u0000'), 'utf8').digest('hex');
  return `${prefix}${h.slice(0, 36 - prefix.length)}`;
}

/** The current minute, e.g. "2026-12-10T15:00". Job keys use it so a double click starts one job, not two. */
export const minuteStamp = (): string => platform().now().toISOString().slice(0, 16);

// ---- Source chips (design screen B) ----
const squash = (s: string): string => s.replace(/\s+/g, '');

/** Confluence heading anchors are the page title and the heading with spaces removed: #EncryptionPolicy-Backups. */
export function sectionHref(s: Pick<Section, 'pageId' | 'pageTitle' | 'heading' | 'anchor'>): string {
  const base = `/wiki/pages/viewpage.action?pageId=${encodeURIComponent(s.pageId)}`;
  return s.anchor === 'intro' ? base : `${base}#${encodeURIComponent(`${squash(s.pageTitle)}-${squash(s.heading)}`)}`;
}

export const sectionChip = (s: Section): Chip => ({ kind: 'policy', label: `Policy: ${s.pageTitle} › ${s.heading}`, href: sectionHref(s) });
export const ticketChip = (t: Pick<Ticket, 'issueKey' | 'summary'>): Chip => ({
  kind: 'done_work', label: `Done work: ${t.issueKey}${t.summary ? ` ${t.summary}` : ''}`, href: `/browse/${t.issueKey}`,
});

/**
 * Who is looking at the chips: of the cited pages and tickets, the ones they can open. The index is read as the app,
 * so without this a person would see the titles of pages and tickets the products hide from them.
 */
export interface SourceViewer {
  visiblePages(pageIds: string[]): Promise<Set<string>>;
  /** Upper-case keys. */
  visibleIssueKeys(issueKeys: string[]): Promise<Set<string>>;
}

/** The person calling the resolver, asked as the user (`asUser`): one page list read and one Jira search per call. */
export const callingUser: SourceViewer = {
  visiblePages,
  visibleIssueKeys: async (keys) => new Set((await visibleIssues(keys)).keys()),
};

/** A source the viewer can't open: no title, no summary and no link, but the same kind, so status logic is unchanged. */
export const hiddenChip = (kind: Chip['kind']): Chip => (kind === 'policy'
  ? { kind, label: "Policy: a page you can't open", href: '' }
  : { kind, label: "Done work: a ticket you can't open", href: '' });

/**
 * The chips of each answer, from the citations of its kept claims. The label and the kind come from the source type
 * in code. A source that is no longer indexed still gets a chip, from the key it was cited by. A source the viewer
 * can't open gets `hiddenChip`; if the check itself fails, every chip does (fail closed).
 */
export async function chipsForAnswers(answerIds: string[], viewer: SourceViewer): Promise<Map<string, Chip[]>> {
  const out = new Map<string, Chip[]>(answerIds.map((id) => [id, []]));
  if (answerIds.length === 0) return out;
  const claims = (await repo.listClaims(answerIds)).filter((c) => c.kept);
  const citations = await repo.listCitations(claims.map((c) => c.id));
  const sections = new Map((await repo.getSectionsByIds(citations.flatMap((c) => (c.sectionId ? [c.sectionId] : [])))).map((s) => [s.id, s]));
  const issueKeys = citations.flatMap((c) => (c.issueKey ? [c.issueKey] : []));
  const tickets = new Map((await repo.getTickets(issueKeys)).map((t) => [t.issueKey, t]));
  let canOpen: { pages: Set<string>; issues: Set<string> } | null = null;
  try {
    const [pages, issues] = await Promise.all([viewer.visiblePages([...sections.values()].map((s) => s.pageId)), viewer.visibleIssueKeys(issueKeys)]);
    canOpen = { pages, issues };
  } catch (e) {
    console.error('StillTrue: source access check failed; every source chip is hidden', e);
  }
  const answerOfClaim = new Map(claims.map((c) => [c.id, c.answerId]));
  for (const c of citations) {
    const answerId = answerOfClaim.get(c.claimId);
    const list = answerId ? out.get(answerId) : undefined;
    if (!list) continue;
    let chip: Chip | null = null;
    if (c.sectionId) {
      const s = sections.get(c.sectionId);
      if (!canOpen || (s && !canOpen.pages.has(s.pageId))) chip = hiddenChip('policy');
      else chip = s ? sectionChip(s) : { kind: 'policy', label: 'Policy: a section that is no longer indexed', href: '/wiki' };
    } else if (c.issueKey) {
      const t = tickets.get(c.issueKey);
      chip = canOpen?.issues.has(c.issueKey.toUpperCase()) ? ticketChip(t ?? { issueKey: c.issueKey, summary: '' }) : hiddenChip('done_work');
    }
    if (chip && !list.some((x) => x.kind === chip.kind && x.href === chip.href)) list.push(chip);
  }
  return out;
}

// ---- The expert to ask on a No evidence row (design 2.4 draft step 5) ----
type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

export interface ExpertPick { name: string; topic: string | null; }

/** Looks up experts for questions: the Setup mapping first, then the security project's lead. Names are cached per call. */
export function expertLookup(setup: StoredSetup): { pick(question: string): Promise<ExpertPick | null> } {
  const names = new Map<string, Promise<string | null>>();
  let lead: Promise<string | null> | null = null;

  const nameOf = (accountId: string): Promise<string | null> => {
    let p = names.get(accountId);
    if (!p) {
      p = (async () => {
        try {
          const res = await platform().jira(`/rest/api/3/user?accountId=${encodeURIComponent(accountId)}`);
          const n = res.ok ? rec(await res.json()).displayName : null;
          return typeof n === 'string' && n.trim() ? n.trim() : null;
        } catch (e) {
          console.error('StillTrue: user lookup failed', e);
          return null;
        }
      })();
      names.set(accountId, p);
    }
    return p;
  };

  const leadId = (): Promise<string | null> => {
    lead ??= (async () => {
      if (!setup.projectKey) return null;
      try {
        const res = await platform().jira(`/rest/api/3/project/${encodeURIComponent(setup.projectKey)}`);
        const id = res.ok ? rec(rec(await res.json()).lead).accountId : null;
        return typeof id === 'string' && id ? id : null;
      } catch (e) {
        console.error('StillTrue: project lead lookup failed', e);
        return null;
      }
    })();
    return lead;
  };

  return {
    async pick(question: string): Promise<ExpertPick | null> {
      // expertFor returns the first matching entry's person; asking it entry by entry finds which keyword matched.
      const entry = setup.expertMap.find((e) => expertFor(question, [e], null) !== null);
      if (entry) {
        const name = await nameOf(entry.accountId.trim());
        if (name) return { name, topic: entry.keyword.trim() };
      }
      const id = expertFor(question, [], await leadId());
      const name = id ? await nameOf(id) : null;
      return name ? { name, topic: null } : null;
    },
  };
}
