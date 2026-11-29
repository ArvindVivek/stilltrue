// WP-15: Rovo actions, code only with no model (design 2.7). Wrapped in kit runInRovoAction.
// Three reads, all from our own tables: sent answers that match a claim (`canWeSay`), the sent answers that may no
// longer be true (`promisesAtRisk`), and the policy sections and finished tickets that back a claim (`supportingSources`).
// The agent's own language work runs on the customer's Rovo credits; nothing here calls a model.
import type { Chip, SentState, Verdict } from '../contracts';
import * as repo from '../db/repo';
import { SYNONYMS, buildLexicalIndex, searchLexical, tokenize } from '../draft/lexical';
import { kit } from '../kitAdapter';
import { platform } from '../platform';

export interface CanWeSayItem {
  customer: string; sentOn: string; question: string; answer: string; sources: Chip[]; state: SentState;
  openChange: { sourceTitle: string; detectedAt: string } | null;
  /** The deal issue the answer was sent under. Added so the action can check the caller may view it. */
  issueKey: string;
}
export interface AtRiskItem {
  customer: string; question: string; answerSent: string; verdict: Verdict; reason: string;
  source: string; taskKey: string | null; detectedAt: string;
  /** Added fields: the date sent, the verdict as the fixed words the agent must use, the source link and the deal issue. */
  sentOn: string; verdictWord: string; sourceHref: string; issueKey: string;
}
/** A policy section or finished ticket that backs a claim (retrieval only). */
export interface SupportingSource {
  kind: 'policy' | 'done_work'; title: string; href: string; excerpt: string;
  /** Page id or issue key, so the action can check the caller may view it. */
  product: 'confluence' | 'jira'; ref: string;
}

/** Fixed verdict words (design 1, copy rules). */
export const VERDICT_WORDS: Record<Verdict, string> = {
  wording_only: 'Wording only', needs_review: 'Needs review', no_longer_true: 'No longer true',
};

// ---- Tuning ----
/** Sent answers returned for one claim: enough to show the pattern across customers, few enough for a short reply. */
const MATCH_LIMIT = 5;
/** Supporting sources returned: the agent cites them by title, and three is what a reader will open. */
const SOURCE_LIMIT = 3;
/** Sources fetched before the view check, so a few the caller cannot open still leave SOURCE_LIMIT to show. */
const SOURCE_CANDIDATES = SOURCE_LIMIT * 3;
/**
 * Share of the claim's words that must appear in the text (a synonym counts). BM25 returns anything that shares one
 * word, so "ISO 14001 certification" would surface every answer that mentions "certification". Half the words must
 * be there: below that the agent should say it found nothing, not guess.
 */
const MIN_CLAIM_COVERAGE = 0.5;
/** Excerpt length: a sentence or two, enough to quote without pasting a whole section. */
const EXCERPT_CHARS = 220;

// ---- Links (relative to the site: the platform adapter has no site URL) ----
const pageHref = (pageId: string): string => `/wiki/pages/viewpage.action?pageId=${encodeURIComponent(pageId)}`;
const issueHref = (key: string): string => `/browse/${encodeURIComponent(key)}`;
const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/;

// ---- Matching ----
function hasRun(haystack: string[], run: string[]): boolean {
  if (run.length === 0 || run.length > haystack.length) return false;
  outer: for (let i = 0; i + run.length <= haystack.length; i++) {
    for (let j = 0; j < run.length; j++) if (haystack[i + j] !== run[j]) continue outer;
    return true;
  }
  return false;
}

/** Share of the claim's distinct words found in `text`, counting a word when a synonym phrase of the claim is in the text. */
export function claimCoverage(claim: string, text: string): number {
  const claimList = tokenize(claim);
  const claimTokens = [...new Set(claimList)];
  if (claimTokens.length === 0) return 0;
  const docList = tokenize(text);
  const doc = new Set(docList);
  const viaSynonym = new Set<string>();
  for (const [a, b] of SYNONYMS) {
    const ta = tokenize(a);
    const tb = tokenize(b);
    for (const [from, to] of [[ta, tb], [tb, ta]] as const) {
      if (hasRun(claimList, from) && hasRun(docList, to)) for (const t of from) viaSynonym.add(t);
    }
  }
  return claimTokens.filter((t) => doc.has(t) || viaSynonym.has(t)).length / claimTokens.length;
}

function excerptOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT_CHARS) return flat;
  const cut = flat.slice(0, EXCERPT_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > EXCERPT_CHARS / 2 ? space : EXCERPT_CHARS)}...`;
}

// ---- Joins ----
interface OpenChange { impact: repo.ImpactRecord; change: repo.ChangeEventRow }

/**
 * The change that put each at-risk sent answer at risk: its latest impact that is not Wording only (or that a person
 * reopened). Keyed by sent answer id.
 */
async function openChanges(sentIds: string[]): Promise<Map<string, OpenChange>> {
  const out = new Map<string, OpenChange>();
  if (sentIds.length === 0) return out;
  const impacts = await repo.listImpactsForSent(sentIds);
  if (impacts.length === 0) return out;
  const changes = new Map((await repo.listChangeEvents()).map((c) => [c.id, c]));
  for (const impact of impacts) {
    if (impact.verdict === 'wording_only' && impact.reopenedAt === null) continue;
    const change = changes.get(impact.changeEventId);
    if (!change) continue;
    const prev = out.get(impact.sentAnswerId);
    if (!prev || change.detectedAt > prev.change.detectedAt || (change.detectedAt === prev.change.detectedAt && impact.id > prev.impact.id)) {
      out.set(impact.sentAnswerId, { impact, change });
    }
  }
  return out;
}

async function sourceOf(change: repo.ChangeEventRow): Promise<{ title: string; href: string }> {
  if (change.sourceKind === 'ticket') {
    const [t] = await repo.getTickets([change.sourceRef]);
    return { title: t ? `${t.issueKey}: ${t.summary}` : change.sourceRef, href: issueHref(change.sourceRef) };
  }
  const [s] = await repo.getSectionsByPage(change.sourceRef);
  return { title: s ? s.pageTitle : `Page ${change.sourceRef}`, href: pageHref(change.sourceRef) };
}

/** Question text and deal issue for each sent answer, read once per review. */
async function sentContext(sent: repo.SentAnswerRow[]): Promise<Map<string, { question: string; issueKey: string }>> {
  const reviews = new Map<string, { issueKey: string; questions: Map<string, string> }>();
  for (const reviewId of new Set(sent.map((s) => s.reviewId))) {
    const review = await repo.getReview(reviewId);
    const questions = new Map((await repo.listQuestions(reviewId)).map((q) => [q.id, q.text]));
    reviews.set(reviewId, { issueKey: review?.issueKey ?? '', questions });
  }
  const out = new Map<string, { question: string; issueKey: string }>();
  for (const s of sent) {
    const answer = await repo.getAnswer(s.answerId);
    const r = reviews.get(s.reviewId);
    out.set(s.id, { question: (answer && r?.questions.get(answer.questionId)) ?? '', issueKey: r?.issueKey ?? '' });
  }
  return out;
}

/** Chips for the kept claims' citations of one sent answer. A removed section or ticket keeps its quoted text as the label. */
async function chipsFor(answerId: string): Promise<Chip[]> {
  const claims = (await repo.listClaims([answerId])).filter((c) => c.kept);
  if (claims.length === 0) return [];
  const citations = await repo.listCitations(claims.map((c) => c.id));
  const sections = new Map((await repo.getSectionsByIds(citations.flatMap((c) => (c.sectionId ? [c.sectionId] : [])))).map((s) => [s.id, s]));
  const tickets = new Map((await repo.getTickets(citations.flatMap((c) => (c.issueKey ? [c.issueKey] : [])))).map((t) => [t.issueKey, t]));
  const seen = new Set<string>();
  const chips: Chip[] = [];
  for (const c of citations) {
    let chip: Chip | null = null;
    if (c.kind === 'policy' && c.sectionId) {
      const s = sections.get(c.sectionId);
      chip = s ? { kind: 'policy', label: `${s.pageTitle}: ${s.heading}`, href: pageHref(s.pageId) } : { kind: 'policy', label: excerptOf(c.quote), href: '' };
    } else if (c.kind === 'done_work' && c.issueKey) {
      const t = tickets.get(c.issueKey);
      chip = { kind: 'done_work', label: t ? `${t.issueKey}: ${t.summary}` : c.issueKey, href: issueHref(c.issueKey) };
    }
    if (chip && !seen.has(chip.label)) {
      seen.add(chip.label);
      chips.push(chip);
    }
  }
  return chips;
}

// ---- The actions ----

/** Top 5 lexical matches of the claim against the sent answers. */
export async function canWeSay(claim: string): Promise<CanWeSayItem[]> {
  const sent = await repo.listAllSent();
  if (sent.length === 0 || tokenize(claim).length === 0) return [];
  const ctx = await sentContext(sent);
  const byId = new Map(sent.map((s) => [s.id, s]));
  // One pseudo-section per sent answer: the question is the heading, the customer and answer are the body.
  const index = buildLexicalIndex(sent.map((s) => ({
    id: s.id, pageId: s.reviewId, pageTitle: s.customer, spaceKey: '', pageVersion: 1, anchor: '',
    heading: ctx.get(s.id)?.question ?? '', text: s.answerTextSent, hash: '',
  })), []);
  const hits = searchLexical(index, claim, sent.length)
    .map((h) => byId.get(h.ref.id.slice(2)))
    .filter((s): s is repo.SentAnswerRow => s !== undefined)
    .filter((s) => claimCoverage(claim, `${s.customer} ${ctx.get(s.id)?.question ?? ''} ${s.answerTextSent}`) >= MIN_CLAIM_COVERAGE)
    .slice(0, MATCH_LIMIT);
  if (hits.length === 0) return [];

  const open = await openChanges(hits.filter((s) => s.state === 'at_risk').map((s) => s.id));
  const items: CanWeSayItem[] = [];
  for (const s of hits) {
    const o = open.get(s.id);
    items.push({
      customer: s.customer, sentOn: s.sentOn, question: ctx.get(s.id)?.question ?? '', answer: s.answerTextSent,
      sources: await chipsFor(s.answerId), state: s.state,
      openChange: s.state === 'at_risk' && o ? { sourceTitle: (await sourceOf(o.change)).title, detectedAt: o.change.detectedAt } : null,
      issueKey: ctx.get(s.id)?.issueKey ?? '',
    });
  }
  return items;
}

export async function promisesAtRisk(customer?: string): Promise<AtRiskItem[]> {
  // Filter by name here, not in SQL: the match is case-insensitive whatever the database collation is.
  const wanted = customer?.trim().toLowerCase();
  const sent = (await repo.listSentAtRisk()).filter((s) => !wanted || s.customer.trim().toLowerCase() === wanted);
  if (sent.length === 0) return [];
  const ctx = await sentContext(sent);
  const open = await openChanges(sent.map((s) => s.id));
  const tasks = new Map<string, string>();
  const items: AtRiskItem[] = [];
  for (const s of sent) {
    const o = open.get(s.id);
    // An at-risk row with no impact should not happen; list it anyway rather than hide a sent answer.
    if (!o) console.warn(`rovo: sent answer ${s.id} is at risk but has no open impact`);
    const source = o ? await sourceOf(o.change) : { title: '', href: '' };
    let taskKey: string | null = o?.impact.jiraTaskKey ?? null;
    if (!taskKey && o) {
      const cacheKey = `${o.change.id}|${s.reviewId}`;
      if (!tasks.has(cacheKey)) tasks.set(cacheKey, (await repo.getReviewTask(o.change.id, s.reviewId))?.jiraTaskKey ?? '');
      taskKey = tasks.get(cacheKey) || null;
    }
    // A reopened Wording only impact is at risk because a person said so: show it as Needs review.
    const found = o?.impact.verdict;
    const verdict: Verdict = found === undefined || found === 'wording_only' ? 'needs_review' : found;
    items.push({
      customer: s.customer, question: ctx.get(s.id)?.question ?? '', answerSent: s.answerTextSent, verdict,
      reason: o?.impact.reason ?? '', source: source.title,
      // "PENDING" is the follow-up step's lock row while the Jira task is being created: not a real key.
      taskKey: taskKey && JIRA_KEY.test(taskKey) ? taskKey : null,
      detectedAt: o?.change.detectedAt ?? s.exportedAt, sentOn: s.sentOn, verdictWord: VERDICT_WORDS[verdict],
      sourceHref: source.href, issueKey: ctx.get(s.id)?.issueKey ?? '',
    });
  }
  return items;
}

/** Policy sections and finished tickets that back the claim, best first. Retrieval only: an empty list means nothing matched. */
export async function supportingSources(claim: string, limit: number = SOURCE_LIMIT): Promise<SupportingSource[]> {
  if (tokenize(claim).length === 0) return [];
  const [sections, tickets] = await Promise.all([repo.listSections(), repo.listTickets()]);
  const bySection = new Map(sections.map((s) => [`P:${s.id}`, s]));
  const index = buildLexicalIndex(sections, tickets);
  const out: SupportingSource[] = [];
  for (const hit of searchLexical(index, claim, 20)) {
    if (claimCoverage(claim, `${hit.ref.title} ${hit.ref.text}`) < MIN_CLAIM_COVERAGE) continue;
    if (hit.ref.kind === 'policy') {
      const s = bySection.get(hit.ref.id);
      if (!s) continue;
      out.push({ kind: 'policy', title: hit.ref.title, href: pageHref(s.pageId), excerpt: excerptOf(hit.ref.text), product: 'confluence', ref: s.pageId });
    } else {
      const key = hit.ref.id.slice(2);
      out.push({ kind: 'done_work', title: hit.ref.title, href: issueHref(key), excerpt: excerptOf(hit.ref.text), product: 'jira', ref: key });
    }
    if (out.length === limit) break;
  }
  return out;
}

// ---- Dispatch ----

export interface RovoError { error: string }
const BAD_INPUT: RovoError = { error: 'StillTrue could not read that request. Ask again with a claim or a customer name.' };
const FAILED: RovoError = { error: 'StillTrue could not look that up just now. Try again in a minute.' };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The module key from wherever Forge puts it; exact location depends on the runtime version, so look in each. */
function actionKeyOf(payload: Record<string, unknown>, context: unknown): string | null {
  const ctx = isRecord(context) ? context : {};
  const inner = isRecord(payload.context) ? payload.context : {};
  for (const v of [payload.actionKey, payload.action, ctx.actionKey, ctx.moduleKey, inner.actionKey, inner.moduleKey]) {
    if (typeof v === 'string' && v) return v;
  }
  return null;
}

const normalizeKey = (key: string): string => key.toLowerCase().replace(/_/g, '-');

function inputOf(payload: Record<string, unknown>, name: string): unknown {
  if (isRecord(payload.inputs) && name in payload.inputs) return payload.inputs[name];
  return payload[name];
}

/**
 * Can the calling user open this? Runs as the user (`asUser`), so the product's own permission check decides.
 * Fails closed: any non-200 answer or error hides the item.
 */
async function userCanView(product: 'confluence' | 'jira', path: string, cache: Map<string, boolean>): Promise<boolean> {
  const key = `${product}:${path}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  let ok = false;
  try {
    const p = platform();
    const res = product === 'jira' ? await p.jira(path, { asUser: true }) : await p.confluence(path, { asUser: true });
    ok = res.ok;
  } catch (e) {
    console.warn('rovo: permission check failed', e instanceof Error ? e.message : e);
  }
  cache.set(key, ok);
  return ok;
}

const issuePath = (key: string): string => `/rest/api/3/issue/${encodeURIComponent(key)}?fields=summary`;
const pagePath = (id: string): string => `/wiki/api/v2/pages/${encodeURIComponent(id)}`;

/**
 * The `rovoActions` function handler: routes by action key (can-we-say, promises-at-risk).
 *
 * Permissions: our rows live in Forge SQL, which has no per-user check, so the action asks the product instead. A sent
 * answer is shown only if the caller can open its deal issue, and a source only if the caller can open that page or
 * ticket, using `asUser`. If Forge gives a Rovo action no user context (for example over MCP), every check fails and
 * the agent sees nothing: that is the safe direction, and the spike must confirm `asUser` works in a Rovo action.
 */
export async function rovoActions(payload: unknown, context: unknown): Promise<unknown> {
  if (!isRecord(payload)) {
    console.error('rovo: payload is not an object', typeof payload);
    return BAD_INPUT;
  }
  const claim = inputOf(payload, 'claim');
  const customer = inputOf(payload, 'customer');
  const rawKey = actionKeyOf(payload, context);
  // No key anywhere: a claim means can-we-say, otherwise the only other action takes an optional customer.
  const key = rawKey ? normalizeKey(rawKey) : typeof claim === 'string' ? 'can-we-say' : 'promises-at-risk';
  const cache = new Map<string, boolean>();
  try {
    return await kit().runInRovoAction(async () => {
      if (key === 'can-we-say') {
        if (typeof claim !== 'string' || claim.trim() === '') {
          console.error('rovo: can-we-say needs a claim');
          return BAD_INPUT;
        }
        const [matches, sources] = await Promise.all([canWeSay(claim), supportingSources(claim, SOURCE_CANDIDATES)]);
        const visibleMatches: CanWeSayItem[] = [];
        for (const m of matches) if (m.issueKey && (await userCanView('jira', issuePath(m.issueKey), cache))) visibleMatches.push(m);
        const visibleSources: SupportingSource[] = [];
        for (const s of sources) {
          if (visibleSources.length === SOURCE_LIMIT) break;
          if (await userCanView(s.product, s.product === 'jira' ? issuePath(s.ref) : pagePath(s.ref), cache)) visibleSources.push(s);
        }
        return {
          matches: visibleMatches,
          atRiskCount: visibleMatches.filter((m) => m.state === 'at_risk').length,
          supportingSources: visibleSources,
        };
      }
      if (key === 'promises-at-risk') {
        if (customer !== undefined && customer !== null && typeof customer !== 'string') {
          console.error('rovo: customer must be text');
          return BAD_INPUT;
        }
        const items = await promisesAtRisk(typeof customer === 'string' && customer.trim() ? customer : undefined);
        const visible: AtRiskItem[] = [];
        for (const i of items) if (i.issueKey && (await userCanView('jira', issuePath(i.issueKey), cache))) visible.push(i);
        return { count: visible.length, items: visible };
      }
      console.error('rovo: unknown action', rawKey);
      return BAD_INPUT;
    });
  } catch (e) {
    console.error('rovo: action failed', e instanceof Error ? e.message : e);
    return FAILED;
  }
}
