// Drives the real repo through FakePlatform's scripted SQL: statements, bound params, chunking and row mapping.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as repo from '../../src/db/repo';
import { DuplicateKeyError, setPlatform } from '../../src/platform';
import { FakePlatform, installFakePlatform } from '../fakes/platform';
import { T0, T1, answer, change, citation, claim, impact, proofRun, question, review, section, sent, ticket } from '../fixtures/wp01/rows';

const D0 = '2026-12-01 10:00:00';
const D1 = '2026-12-02 11:30:00';
let fp: FakePlatform;

beforeEach(() => {
  fp = installFakePlatform();
});
afterEach(() => setPlatform(null));

const calls = () => fp.sqlCalls;
const last = () => fp.sqlCalls[fp.sqlCalls.length - 1]!;
const count = (sql: string, ch: string): number => sql.split(ch).length - 1;
const many = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

// Raw database rows (snake_case, DATETIME text, 0/1 booleans, JSON as text) for the mapping checks.
const rawSection = { id: 'sec-1', page_id: 'p1', page_title: 'Backup policy', space_key: 'SEC', page_version: '3', anchor: 'backups-1', heading: 'Backups', text: section().text, hash: 'a'.repeat(64) };
const rawTicket = { issue_key: 'SEC-10', summary: 'Enable MFA', text: 'Enable MFA. Done for all staff.', status: 'Done', status_category: 'done', resolved_at: D0 };
const rawReview = { id: 'rev-1', jira_issue_key: 'DEAL-1', customer: 'Acme', created_at: D0 };
const rawQuestion = { id: 'q-1', review_id: 'rev-1', ordinal: 1, text: 'How often do you back up?', raw_row: '["1","How often do you back up?"]' };
const rawAnswer = { id: 'a-1', question_id: 'q-1', draft_text: 'Nightly.', final_text: null, status: 'supported', approved_by: null, approved_at: null, origin: 'draft', expert_task_key: null };
const rawClaim = { id: 'c-1', answer_id: 'a-1', text: 'We back up nightly.', kept: 1, drop_reason: null };
const rawCitation = { id: 'ci-1', claim_id: 'c-1', kind: 'policy', section_id: 'sec-1', issue_key: null, quote: 'back up nightly', hash_at_cite: 'a'.repeat(64), page_version_at_cite: 3, status_at_cite: null };
const rawSent = { id: 's-1', answer_id: 'a-1', review_id: 'rev-1', customer: 'Acme', exported_at: D0, export_id: 'x-1', answer_text_sent: 'Nightly.', origin: 'export', sent_on: new Date('2026-12-01T00:00:00Z'), state: 'ok' };
const rawChange = {
  id: 'ce-1', source_kind: 'page', source_ref: 'p1', source_version: '4', detected_by: 'event', source_changed_at: D0, detected_at: D1, delay_ms: '90000',
  changed_sections: JSON.stringify(change().changedSections),
};
const rawImpact = { id: 'im-1', change_event_id: 'ce-1', sent_answer_id: 's-1', verdict: 'needs_review', reason: 'Backups moved from nightly to weekly.', rule_upgraded: 0, suggested_answer: null, jira_task_key: null, reopened_by: null, reopened_at: null };

describe('index: sections and tickets', () => {
  it('upsertSections writes 25 rows per statement as an upsert with the index time', async () => {
    await repo.upsertSections(many(30, (i) => section({ id: `s${i}`, anchor: `a-${i}` })), T0);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.sql).toMatch(/^INSERT INTO st_section \(id, page_id, page_title, space_key, page_version, anchor, heading, text, hash, indexed_at\) VALUES/);
    expect(calls()[0]!.sql).toContain('ON DUPLICATE KEY UPDATE');
    expect(calls()[0]!.params).toHaveLength(250);
    expect(calls()[0]!.params.slice(0, 10)).toEqual(['s0', 'p1', 'Backup policy', 'SEC', 3, 'a-0', 'Backups', section().text, 'a'.repeat(64), D0]);
    expect(count(calls()[0]!.sql, '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')).toBe(25);
    expect(calls()[1]!.params).toHaveLength(50);
    await repo.upsertSections([], T0);
    expect(calls()).toHaveLength(2);
  });

  it('deleteSectionsNotIn reads the page ids, then deletes the stale ones in chunks and sums the count', async () => {
    fp.onSql(/^SELECT id FROM st_section WHERE page_id = \?/, () => many(60, (i) => ({ id: `s${i}` })));
    fp.onSql(/^DELETE FROM st_section/, (p) => ({ affectedRows: p.length - 1 }));
    const deleted = await repo.deleteSectionsNotIn('p1', ['s0', 's1']);
    expect(calls()[0]).toMatchObject({ kind: 'query', params: ['p1'] });
    const deletes = calls().filter((c) => c.kind === 'execute');
    expect(deletes.map((c) => c.params.length - 1)).toEqual([25, 25, 8]);
    expect(deletes[0]!.sql).toMatch(/^DELETE FROM st_section WHERE page_id = \? AND id IN \(\?(, \?){24}\)$/);
    expect(deletes[0]!.params.slice(0, 2)).toEqual(['p1', 's2']);
    expect(deleted).toBe(58);
  });

  it('deleteSectionsNotIn runs no delete when nothing is stale', async () => {
    fp.onSql(/^SELECT id FROM st_section/, () => [{ id: 'a' }]);
    expect(await repo.deleteSectionsNotIn('p1', ['a'])).toBe(0);
    expect(calls().filter((c) => c.kind === 'execute')).toHaveLength(0);
  });

  it('deleteSectionsOfPagesNotIn reads uncited sections and deletes those of unseen pages', async () => {
    fp.onSql(/^SELECT s\.id, s\.page_id FROM st_section s LEFT JOIN st_citation c/, () => [{ id: 'a', page_id: 'p1' }, { id: 'g', page_id: 'gone' }]);
    fp.onSql(/^DELETE FROM st_section WHERE id IN/, (p) => ({ affectedRows: p.length }));
    expect(await repo.deleteSectionsOfPagesNotIn(['p1'])).toBe(1);
    expect(calls()[0]!.sql).toMatch(/WHERE c\.id IS NULL$/);
    expect(calls().filter((c) => c.kind === 'execute').map((c) => c.params)).toEqual([['g']]);
  });

  it('deleteSampleIndex deletes the space sections and the project tickets by key prefix', async () => {
    fp.onSql(/^DELETE FROM st_section WHERE space_key/, () => ({ affectedRows: 86 }));
    fp.onSql(/^DELETE FROM st_ticket WHERE issue_key LIKE/, () => ({ affectedRows: 30 }));
    expect(await repo.deleteSampleIndex('NWSEC', 'SEC')).toBe(116);
    expect(calls().map((c) => c.params)).toEqual([['NWSEC'], ['SEC-%']]);
  });

  it('getSectionsByPage maps rows and orders by anchor', async () => {
    fp.onSql(/FROM st_section WHERE page_id = \?/, () => [rawSection]);
    expect(await repo.getSectionsByPage('p1')).toEqual([section()]);
    expect(last().sql).toMatch(/ORDER BY anchor$/);
    expect(last().params).toEqual(['p1']);
  });

  it('getSectionsByIds dedupes, chunks by 25 and skips the query for no ids', async () => {
    fp.onSql(/FROM st_section WHERE id IN/, (p) => p.map((id) => ({ ...rawSection, id })));
    const got = await repo.getSectionsByIds([...many(30, (i) => `s${29 - i}`), 's0']);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.params).toHaveLength(25);
    expect(got).toHaveLength(30);
    expect(got.map((s) => s.id)).toEqual([...got.map((s) => s.id)].sort());
    await repo.getSectionsByIds([]);
    expect(calls()).toHaveLength(2);
  });

  it('listSections reads every section ordered by page and anchor', async () => {
    fp.onSql(/FROM st_section ORDER BY page_id, anchor/, () => [rawSection]);
    expect(await repo.listSections()).toEqual([section()]);
  });

  it('listIndexedPages groups sections by page', async () => {
    fp.onSql(/GROUP BY page_id/, () => [{ page_id: 'p1', page_title: 'Backup policy', page_version: '3' }]);
    expect(await repo.listIndexedPages()).toEqual([{ pageId: 'p1', pageTitle: 'Backup policy', pageVersion: 3 }]);
  });

  it('upsertTickets upserts in chunks with a null or converted resolved time', async () => {
    await repo.upsertTickets(many(26, (i) => ticket({ issueKey: `SEC-${i}`, resolvedAt: i === 0 ? null : T0 })), T1);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.sql).toMatch(/^INSERT INTO st_ticket \(issue_key, summary, text, status, status_category, resolved_at, indexed_at\) VALUES/);
    expect(calls()[0]!.sql).toContain('ON DUPLICATE KEY UPDATE');
    expect(calls()[0]!.params.slice(0, 7)).toEqual(['SEC-0', 'Enable MFA', 'Enable MFA. Done for all staff.', 'Done', 'done', null, D1]);
    expect(calls()[0]!.params[12]).toBe(D0);
    expect(calls()[1]!.params).toHaveLength(7);
  });

  it('getTickets and listTickets map rows (resolved time to ISO, null stays null)', async () => {
    fp.onSql(/WHERE issue_key IN/, () => [rawTicket, { ...rawTicket, issue_key: 'SEC-02', resolved_at: null }]);
    expect(await repo.getTickets(['SEC-10', 'SEC-02'])).toEqual([ticket({ issueKey: 'SEC-02', resolvedAt: null }), ticket()]);
    fp.onSql(/FROM st_ticket ORDER BY issue_key/, () => [rawTicket]);
    expect(await repo.listTickets()).toEqual([ticket()]);
  });

  it('countIndex returns numbers and the latest index time, or nulls on an empty index', async () => {
    fp.onSql(/COUNT\(DISTINCT page_id\)/, () => [{ pages: '2', sections: '9', tickets: 4, section_at: D0, ticket_at: D1 }]);
    expect(await repo.countIndex()).toEqual({ pages: 2, sections: 9, tickets: 4, at: T1 });
    const empty = new FakePlatform().onSql(/COUNT\(DISTINCT page_id\)/, () => [{ pages: 0, sections: 0, tickets: 0, section_at: null, ticket_at: null }]);
    installFakePlatform(empty);
    expect(await repo.countIndex()).toEqual({ pages: 0, sections: 0, tickets: 0, at: null });
  });
});

describe('reviews, questions, answers', () => {
  it('getReviewByIssue, getReview and listReviews map rows and return null for no row', async () => {
    expect(await repo.getReviewByIssue('DEAL-1')).toBeNull();
    expect(last().params).toEqual(['DEAL-1']);
    fp.onSql(/FROM st_review WHERE id = \?/, () => [rawReview]);
    expect(await repo.getReview('rev-1')).toEqual(review());
    fp.onSql(/FROM st_review ORDER BY created_at, id/, () => [rawReview]);
    expect(await repo.listReviews()).toEqual([review()]);
  });

  it('ensureReview is INSERT IGNORE then a read by issue key', async () => {
    fp.onSql(/FROM st_review WHERE jira_issue_key = \?/, () => [rawReview]);
    expect(await repo.ensureReview(review({ id: 'rev-new' }))).toEqual(review());
    expect(calls()[0]).toMatchObject({ kind: 'execute', params: ['rev-new', 'DEAL-1', 'Acme', D0] });
    expect(calls()[0]!.sql).toMatch(/^INSERT IGNORE INTO st_review/);
    expect(calls()[1]).toMatchObject({ kind: 'query', params: ['DEAL-1'] });
  });

  it('ensureReview throws when the row is missing after the insert (id used by another issue)', async () => {
    await expect(repo.ensureReview(review())).rejects.toThrow(/already used/);
  });

  it('insertQuestions is INSERT IGNORE in chunks with the raw row as JSON text', async () => {
    await repo.insertQuestions(many(26, (i) => question({ id: `q${i}`, rawRow: i === 1 ? null : ['a', 'b'] })));
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.sql).toMatch(/^INSERT IGNORE INTO st_question \(id, review_id, ordinal, text, raw_row\) VALUES/);
    expect(calls()[0]!.params.slice(0, 5)).toEqual(['q0', 'rev-1', 1, 'How often do you back up?', '["a","b"]']);
    expect(calls()[0]!.params[9]).toBeNull();
  });

  it('listQuestions parses the raw row', async () => {
    fp.onSql(/FROM st_question WHERE review_id = \?/, () => [rawQuestion, { ...rawQuestion, id: 'q-2', raw_row: null }]);
    expect(await repo.listQuestions('rev-1')).toEqual([question(), question({ id: 'q-2', rawRow: null })]);
    expect(last().sql).toMatch(/ORDER BY ordinal, id$/);
  });

  it('upsertAnswer is one REPLACE with every column', async () => {
    await repo.upsertAnswer(answer({ approvedAt: T1, approvedBy: 'u1' }));
    expect(last().sql).toMatch(/^REPLACE INTO st_answer/);
    expect(last().params).toEqual(['a-1', 'q-1', 'Nightly.', null, 'supported', 'u1', D1, 'draft', null]);
  });

  it('getAnswer and listAnswersForReview map rows; the list joins questions for order', async () => {
    fp.onSql(/FROM st_answer WHERE id = \?/, () => [{ ...rawAnswer, approved_at: D1, approved_by: 'u1' }]);
    expect(await repo.getAnswer('a-1')).toEqual(answer({ approvedAt: T1, approvedBy: 'u1' }));
    fp.onSql(/FROM st_answer a JOIN st_question q/, () => [rawAnswer]);
    expect(await repo.listAnswersForReview('rev-1')).toEqual([answer()]);
    expect(last().sql).toMatch(/ORDER BY q\.ordinal, a\.id$/);
    expect(last().params).toEqual(['rev-1']);
  });

  it('setFinalText updates one answer', async () => {
    await repo.setFinalText('a-1', 'Final.');
    expect(last()).toMatchObject({ kind: 'execute', sql: 'UPDATE st_answer SET final_text = ? WHERE id = ?', params: ['Final.', 'a-1'] });
  });

  it('approveAnswers updates in chunks and sums the affected rows', async () => {
    fp.onSql(/^UPDATE st_answer SET approved_by/, (p) => ({ affectedRows: p.length - 2 }));
    expect(await repo.approveAnswers(many(30, (i) => `a${i}`), 'u1', T1)).toBe(30);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.params.slice(0, 3)).toEqual(['u1', D1, 'a0']);
    expect(await repo.approveAnswers([], 'u1', T1)).toBe(0);
    expect(calls()).toHaveLength(2);
  });
});

describe('claims and citations', () => {
  it('replaceClaims deletes citations then claims, then inserts claims then citations in chunks', async () => {
    await repo.replaceClaims('a-1', many(26, (i) => claim({ id: `c${i}`, kept: i !== 0, dropReason: i === 0 ? 'no source' : null })), [citation()]);
    const sqls = calls().map((c) => c.sql);
    expect(sqls[0]).toBe('DELETE FROM st_citation WHERE claim_id IN (SELECT id FROM st_claim WHERE answer_id = ?)');
    expect(calls()[0]!.params).toEqual(['a-1']);
    expect(sqls[1]).toBe('DELETE FROM st_claim WHERE answer_id = ?');
    expect(sqls[2]).toMatch(/^INSERT INTO st_claim \(id, answer_id, text, kept, drop_reason\) VALUES/);
    expect(calls()[2]!.params.slice(0, 5)).toEqual(['c0', 'a-1', 'We back up nightly.', 0, 'no source']);
    expect(calls()[2]!.params[8]).toBe(1);
    expect(sqls[3]).toMatch(/^INSERT INTO st_claim/);
    expect(sqls[4]).toMatch(/^INSERT INTO st_citation \(id, claim_id, kind, section_id, issue_key, quote, hash_at_cite, page_version_at_cite, status_at_cite\)/);
    expect(calls()[4]!.params).toEqual(['ci-1', 'c-1', 'policy', 'sec-1', null, 'back up nightly', 'a'.repeat(64), 3, null]);
    expect(calls()).toHaveLength(5);
  });

  it('replaceClaims with no rows only deletes', async () => {
    await repo.replaceClaims('a-1', [], []);
    expect(calls()).toHaveLength(2);
  });

  it('listClaims maps the kept flag from 0 and 1', async () => {
    fp.onSql(/FROM st_claim WHERE answer_id IN/, () => [{ ...rawClaim, id: 'c-2', kept: 0, drop_reason: 'x' }, rawClaim]);
    expect(await repo.listClaims(['a-1'])).toEqual([claim(), claim({ id: 'c-2', kept: false, dropReason: 'x' })]);
    expect(await repo.listClaims([])).toEqual([]);
  });

  it('listCitations maps nullable columns and numbers', async () => {
    fp.onSql(/FROM st_citation WHERE claim_id IN/, () => [rawCitation, { ...rawCitation, id: 'ci-2', section_id: null, issue_key: 'SEC-1', kind: 'done_work', hash_at_cite: null, page_version_at_cite: null, status_at_cite: 'Done' }]);
    expect(await repo.listCitations(['c-1'])).toEqual([
      citation(), citation({ id: 'ci-2', sectionId: null, issueKey: 'SEC-1', kind: 'done_work', hashAtCite: null, pageVersionAtCite: null, statusAtCite: 'Done' }),
    ]);
  });

  it('refreshCitations updates one row per citation, chunked', async () => {
    await repo.refreshCitations(many(26, (i) => ({ id: `ci${i}`, hashAtCite: 'h', pageVersionAtCite: i, statusAtCite: null })));
    expect(calls()).toHaveLength(26);
    expect(calls()[0]).toMatchObject({
      sql: 'UPDATE st_citation SET hash_at_cite = ?, page_version_at_cite = ?, status_at_cite = ? WHERE id = ?', params: ['h', 0, null, 'ci0'],
    });
  });
});

describe('sent answers', () => {
  it('insertSentAnswers is INSERT IGNORE with times and the date converted', async () => {
    await repo.insertSentAnswers(many(26, (i) => sent({ id: `s${i}` })));
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.sql).toMatch(/^INSERT IGNORE INTO st_sent_answer/);
    expect(calls()[0]!.params.slice(0, 10)).toEqual(['s0', 'a-1', 'rev-1', 'Acme', D0, 'x-1', 'Nightly.', 'export', '2026-12-01', 'ok']);
  });

  it('read functions map sent rows (DATE as a Date or text) and order them', async () => {
    fp.onSql(/FROM st_sent_answer WHERE review_id = \?/, () => [rawSent]);
    expect(await repo.listSentForReview('rev-1')).toEqual([sent()]);
    expect(last().sql).toMatch(/ORDER BY exported_at, id$/);
    fp.onSql(/FROM st_sent_answer WHERE id IN/, () => [{ ...rawSent, sent_on: '2026-12-01' }]);
    expect(await repo.getSentAnswers(['s-1'])).toEqual([sent()]);
    fp.onSql(/FROM st_sent_answer ORDER BY exported_at, id/, () => [rawSent]);
    expect(await repo.listAllSent()).toEqual([sent()]);
  });

  it('listSentAtRisk filters on state, and on customer when given', async () => {
    fp.onSql(/FROM st_sent_answer WHERE state = \?/, () => [{ ...rawSent, state: 'at_risk' }]);
    expect(await repo.listSentAtRisk()).toEqual([sent({ state: 'at_risk' })]);
    expect(last().params).toEqual(['at_risk']);
    await repo.listSentAtRisk('Acme');
    expect(last().sql).toContain('AND customer = ?');
    expect(last().params).toEqual(['at_risk', 'Acme']);
  });

  it('setSentState updates by id in chunks', async () => {
    await repo.setSentState(many(26, (i) => `s${i}`), 'at_risk');
    expect(calls()).toHaveLength(2);
    expect(calls()[0]).toMatchObject({ kind: 'execute' });
    expect(calls()[0]!.sql).toMatch(/^UPDATE st_sent_answer SET state = \? WHERE id IN/);
    expect(calls()[0]!.params.slice(0, 2)).toEqual(['at_risk', 's0']);
  });

  const joined = {
    sa_id: 's-1', sa_answer_id: 'a-1', sa_review_id: 'rev-1', sa_customer: 'Acme', sa_exported_at: D0, sa_export_id: 'x-1', sa_answer_text_sent: 'Nightly.',
    sa_origin: 'export', sa_sent_on: '2026-12-01', sa_state: 'ok',
    c_id: 'c-1', c_answer_id: 'a-1', c_text: 'We back up nightly.', c_kept: 1, c_drop_reason: null,
    ci_id: 'ci-1', ci_claim_id: 'c-1', ci_kind: 'policy', ci_section_id: 'sec-1', ci_issue_key: null, ci_quote: 'back up nightly', ci_hash_at_cite: 'a'.repeat(64),
    ci_page_version_at_cite: 3, ci_status_at_cite: null, question: 'How often do you back up?',
  };

  it('listSentCitingPage joins to the page sections for kept claims and open sent answers', async () => {
    fp.onSql(/FROM st_sent_answer sa/, () => [joined]);
    expect(await repo.listSentCitingPage('p1')).toEqual([{ sent: sent(), claim: claim(), citation: citation(), question: 'How often do you back up?' }]);
    expect(last().sql).toContain('JOIN st_section s ON s.id = ci.section_id');
    expect(last().sql).toContain('c.kept = ?');
    expect(last().params).toEqual([1, 'p1', 'resolved']);
  });

  it('listSentCitingTicket filters done_work citations of the ticket', async () => {
    fp.onSql(/FROM st_sent_answer sa/, () => [{ ...joined, ci_kind: 'done_work', ci_section_id: null, ci_issue_key: 'SEC-10' }]);
    const [hit] = await repo.listSentCitingTicket('SEC-10');
    expect(hit!.citation).toEqual(citation({ kind: 'done_work', sectionId: null, issueKey: 'SEC-10' }));
    expect(last().sql).toContain('ci.kind = ? AND ci.issue_key = ?');
    expect(last().params).toEqual([1, 'done_work', 'SEC-10', 'resolved']);
  });
});

describe('change events, impacts, review tasks', () => {
  it('insertChangeEvent inserts with JSON sections and converted times, and returns inserted: true', async () => {
    fp.onSql(/FROM st_change_event WHERE id = \?/, () => [rawChange]);
    const res = await repo.insertChangeEvent(change());
    expect(res).toEqual({ event: change(), inserted: true });
    expect(calls()[0]!.sql).toMatch(/^INSERT INTO st_change_event/);
    expect(calls()[0]!.params).toEqual(['ce-1', 'page', 'p1', '4', 'event', JSON.stringify(change().changedSections), D0, D1, 90000]);
  });

  it('insertChangeEvent on uq_change returns the stored row with inserted: false', async () => {
    fp.onSql(/^INSERT INTO st_change_event/, () => {
      throw new DuplicateKeyError();
    });
    fp.onSql(/WHERE source_ref = \? AND source_version = \?/, () => [{ ...rawChange, id: 'ce-old' }]);
    const res = await repo.insertChangeEvent(change({ id: 'ce-new' }));
    expect(res.inserted).toBe(false);
    expect(res.event).toEqual(change({ id: 'ce-old' }));
    expect(last().params).toEqual(['p1', '4']);
  });

  it('insertChangeEvent rethrows when the duplicate is not on (source_ref, source_version)', async () => {
    fp.onSql(/^INSERT INTO st_change_event/, () => {
      throw new DuplicateKeyError();
    });
    await expect(repo.insertChangeEvent(change())).rejects.toBeInstanceOf(DuplicateKeyError);
  });

  it('insertChangeEvent rethrows other errors', async () => {
    fp.onSql(/^INSERT INTO st_change_event/, () => {
      throw new Error('boom');
    });
    await expect(repo.insertChangeEvent(change())).rejects.toThrow('boom');
  });

  it('getChangeEvent and listChangeEvents map rows (BIGINT text, JSON text, JSON already parsed)', async () => {
    fp.onSql(/FROM st_change_event WHERE id = \?/, () => [rawChange]);
    expect(await repo.getChangeEvent('ce-1')).toEqual(change());
    fp.onSql(/FROM st_change_event ORDER BY detected_at, id/, () => [{ ...rawChange, changed_sections: change().changedSections }]);
    expect(await repo.listChangeEvents()).toEqual([change()]);
  });

  it('insertImpacts is INSERT IGNORE in chunks and returns the affected row count', async () => {
    fp.onSql(/^INSERT IGNORE INTO st_impact/, (p) => ({ affectedRows: p.length / 10 - 1 }));
    const n = await repo.insertImpacts(many(26, (i) => impact({ id: `im${i}`, sentAnswerId: `s${i}`, ruleUpgraded: i === 0 })));
    expect(n).toBe(24);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.params.slice(0, 10)).toEqual(['im0', 'ce-1', 's0', 'needs_review', 'Backups moved from nightly to weekly.', 1, null, null, null, null]);
  });

  it('listImpacts, listImpactsForSent and getImpact map rows', async () => {
    fp.onSql(/WHERE change_event_id = \?/, () => [{ ...rawImpact, rule_upgraded: 1, reopened_at: D1, reopened_by: 'u1' }]);
    expect(await repo.listImpacts('ce-1')).toEqual([impact({ ruleUpgraded: true, reopenedAt: T1, reopenedBy: 'u1' })]);
    fp.onSql(/WHERE sent_answer_id IN/, () => [rawImpact]);
    expect(await repo.listImpactsForSent(['s-1'])).toEqual([impact()]);
    expect(await repo.getImpact('im-1')).toBeNull();
    fp.onSql(/FROM st_impact WHERE id = \?/, () => [rawImpact]);
    expect(await repo.getImpact('im-1')).toEqual(impact());
  });

  it('updateImpact sets only the given columns, converts the time, and skips an empty patch', async () => {
    await repo.updateImpact('im-1', { verdict: 'no_longer_true', suggestedAnswer: null, reopenedAt: T1 });
    expect(last()).toMatchObject({
      sql: 'UPDATE st_impact SET verdict = ?, suggested_answer = ?, reopened_at = ? WHERE id = ?', params: ['no_longer_true', null, D1, 'im-1'],
    });
    const n = calls().length;
    await repo.updateImpact('im-1', {});
    await repo.updateImpact('im-1', { reason: undefined });
    expect(calls()).toHaveLength(n);
  });

  it('lockReviewTask is true on insert and false on DuplicateKeyError; other errors pass through', async () => {
    expect(await repo.lockReviewTask('ce-1', 'rev-1', 'pending')).toBe(true);
    expect(last()).toMatchObject({ params: ['ce-1', 'rev-1', 'pending'] });
    expect(last().sql).toMatch(/^INSERT INTO st_review_task/);
    fp.onSql(/^INSERT INTO st_review_task/, () => {
      throw new DuplicateKeyError();
    });
    expect(await repo.lockReviewTask('ce-1', 'rev-1', 'pending')).toBe(false);
    setPlatform(null);
    installFakePlatform(new FakePlatform().onSql(/^INSERT INTO st_review_task/, () => {
      throw new Error('boom');
    }));
    await expect(repo.lockReviewTask('ce-1', 'rev-1', 'pending')).rejects.toThrow('boom');
  });

  it('setReviewTaskKey, unlockReviewTask and getReviewTask address the (change, review) key', async () => {
    await repo.setReviewTaskKey('ce-1', 'rev-1', 'DEAL-5');
    expect(last()).toMatchObject({ sql: 'UPDATE st_review_task SET jira_task_key = ? WHERE change_event_id = ? AND review_id = ?', params: ['DEAL-5', 'ce-1', 'rev-1'] });
    await repo.unlockReviewTask('ce-1', 'rev-1');
    expect(last()).toMatchObject({ sql: 'DELETE FROM st_review_task WHERE change_event_id = ? AND review_id = ?', params: ['ce-1', 'rev-1'] });
    expect(await repo.getReviewTask('ce-1', 'rev-1')).toBeNull();
    fp.onSql(/FROM st_review_task/, () => [{ change_event_id: 'ce-1', review_id: 'rev-1', jira_task_key: 'DEAL-5' }]);
    expect(await repo.getReviewTask('ce-1', 'rev-1')).toEqual({ changeEventId: 'ce-1', reviewId: 'rev-1', jiraTaskKey: 'DEAL-5' });
  });
});

describe('proof run', () => {
  it('insertProofRun and finishProofRun write JSON text and converted times', async () => {
    await repo.insertProofRun(proofRun());
    expect(last().sql).toMatch(/^INSERT IGNORE INTO st_proof_run/);
    expect(last().params).toEqual(['pr-1', D0, null, null, null, null]);
    await repo.finishProofRun('pr-1', T1, { rows: [1] }, { ok: 1 }, 41);
    expect(last()).toMatchObject({
      sql: 'UPDATE st_proof_run SET finished_at = ?, results = ?, counts = ?, cost_cents = ? WHERE id = ?', params: [D1, '{"rows":[1]}', '{"ok":1}', 41, 'pr-1'],
    });
  });

  it('getLastProofRun parses JSON text, takes the newest, and returns null when there is none', async () => {
    expect(await repo.getLastProofRun()).toBeNull();
    fp.onSql(/FROM st_proof_run/, () => [{ id: 'pr-1', started_at: D0, finished_at: D1, results: '{"rows":[1]}', counts: { ok: 1 }, cost_cents: '41' }]);
    expect(await repo.getLastProofRun()).toEqual(proofRun({ finishedAt: T1, results: { rows: [1] }, counts: { ok: 1 }, costCents: 41 }));
    expect(last().sql).toMatch(/ORDER BY started_at DESC, id DESC LIMIT 1$/);
  });

  it('listDelays excludes proof events', async () => {
    fp.onSql(/detected_by <> \?/, () => [{ detected_by: 'event', delay_ms: '120' }, { detected_by: 'sweep', delay_ms: 3_000_000 }]);
    expect(await repo.listDelays()).toEqual([{ detectedBy: 'event', delayMs: 120 }, { detectedBy: 'sweep', delayMs: 3_000_000 }]);
    expect(last().params).toEqual(['proof']);
  });
});

describe('sample data removal', () => {
  it('deleteReviewData runs eight deletes per chunk of reviews, children first, and sums the rows', async () => {
    fp.onSql(/^DELETE/, () => ({ affectedRows: 2 }));
    expect(await repo.deleteReviewData(many(26, (i) => `rev-${i}`))).toBe(2 * 8 * 2);
    expect(calls()).toHaveLength(16);
    expect(calls().slice(0, 8).map((c) => c.sql.split(' WHERE ')[0])).toEqual([
      'DELETE FROM st_impact', 'DELETE FROM st_review_task', 'DELETE FROM st_citation', 'DELETE FROM st_claim', 'DELETE FROM st_sent_answer',
      'DELETE FROM st_answer', 'DELETE FROM st_question', 'DELETE FROM st_review',
    ]);
    expect(calls()[0]!.params).toHaveLength(25);
    expect(calls()[8]!.params).toEqual(['rev-25']);
    const before = calls().length;
    expect(await repo.deleteReviewData([])).toBe(0);
    expect(calls()).toHaveLength(before);
  });
});

describe('statement safety', () => {
  it('never puts a value into the SQL text', async () => {
    const evil = "x'; DROP TABLE st_review; --";
    await repo.upsertSections([section({ id: evil, text: evil })], T0);
    await repo.ensureReview(review({ customer: evil })).catch(() => undefined);
    await repo.insertQuestions([question({ text: evil })]);
    await repo.upsertAnswer(answer({ draftText: evil }));
    await repo.replaceClaims(evil, [claim({ text: evil })], [citation({ quote: evil })]);
    await repo.insertSentAnswers([sent({ customer: evil, answerTextSent: evil })]);
    await repo.insertChangeEvent(change({ sourceRef: evil })).catch(() => undefined);
    await repo.insertImpacts([impact({ reason: evil })]);
    await repo.updateImpact('im-1', { reason: evil });
    await repo.listSentAtRisk(evil);
    await repo.getSectionsByIds([evil]);
    await repo.deleteReviewData([evil]);
    expect(calls().length).toBeGreaterThan(10);
    for (const c of calls()) {
      expect(c.sql).not.toContain('DROP');
      expect(c.sql).not.toContain("'x");
      expect(count(c.sql, '?')).toBe(c.params.length);
    }
  });

  it('writes times to the second and reads them back as ISO strings', async () => {
    await repo.upsertAnswer(answer({ approvedAt: '2026-12-01T10:00:00.987Z' }));
    expect(last().params[6]).toBe('2026-12-01 10:00:00');
    fp.onSql(/FROM st_answer WHERE id = \?/, () => [{ ...rawAnswer, approved_at: new Date('2026-12-01T10:00:00Z') }]);
    expect((await repo.getAnswer('a-1'))!.approvedAt).toBe('2026-12-01T10:00:00.000Z');
  });
});

describe('personal data (kit C20)', () => {
  it('listStoredAccounts reads the two account columns, grouped, without the non-account markers', async () => {
    fp.onSql(/FROM st_answer/, () => [{ account_id: 'acc-1', at: D1 }]);
    fp.onSql(/FROM st_impact/, () => [{ account_id: 'acc-2', at: null }]);
    expect(await repo.listStoredAccounts()).toEqual([
      { accountId: 'acc-1', at: '2026-12-02T11:30:00.000Z' },
      { accountId: 'acc-2', at: null },
    ]);
    expect(calls().map((c) => c.sql)).toEqual([
      "SELECT approved_by AS account_id, MAX(approved_at) AS at FROM st_answer WHERE approved_by IS NOT NULL AND approved_by <> '' AND approved_by NOT IN (?, ?) GROUP BY approved_by",
      "SELECT reopened_by AS account_id, MAX(reopened_at) AS at FROM st_impact WHERE reopened_by IS NOT NULL AND reopened_by <> '' AND reopened_by NOT IN (?, ?) GROUP BY reopened_by",
    ]);
    expect(calls().map((c) => c.params)).toEqual([['sample-data', 'unknown'], ['sample-data', 'unknown']]);
    // detected_by is how a change was found, never a person, so st_change_event is not read.
    expect(calls().some((c) => c.sql.includes('st_change_event'))).toBe(false);
  });

  it('eraseAccounts blanks both columns with bound ids and sums the rows; no ids, no statement', async () => {
    fp.onSql(/^UPDATE st_answer/, () => ({ affectedRows: 2 }));
    fp.onSql(/^UPDATE st_impact/, () => ({ affectedRows: 1 }));
    expect(await repo.eraseAccounts(['acc-1', 'acc-1', 'acc-3'])).toBe(3);
    expect(calls().map((c) => [c.sql, c.params])).toEqual([
      ['UPDATE st_answer SET approved_by = NULL WHERE approved_by IN (?, ?)', ['acc-1', 'acc-3']],
      ['UPDATE st_impact SET reopened_by = NULL WHERE reopened_by IN (?, ?)', ['acc-1', 'acc-3']],
    ]);
    expect(await repo.eraseAccounts([''])).toBe(0);
    expect(calls()).toHaveLength(2);
  });
});
