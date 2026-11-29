import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../../src/db/migrations';

const tableOf = (ddl: string): string => /CREATE TABLE IF NOT EXISTS (\w+)/.exec(ddl)![1]!;

describe('migrations', () => {
  it('has the twelve st_ tables from design 2.3, each created with IF NOT EXISTS', () => {
    expect(MIGRATIONS.map((m) => tableOf(m.ddl))).toEqual([
      'st_section', 'st_ticket', 'st_review', 'st_question', 'st_answer', 'st_claim', 'st_citation', 'st_sent_answer', 'st_change_event',
      'st_impact', 'st_review_task', 'st_proof_run',
    ]);
    for (const m of MIGRATIONS) expect(m.ddl).toMatch(/^CREATE TABLE IF NOT EXISTS st_\w+ \(/);
  });

  it('prefixes every table with st_ and never touches kit tables', () => {
    for (const m of MIGRATIONS) {
      expect(tableOf(m.ddl)).toMatch(/^st_/);
      expect(m.ddl).not.toMatch(/\bkit_/);
    }
  });

  it('uses unique names that sort in run order', () => {
    const names = MIGRATIONS.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual(names);
    for (const n of names) expect(n).toMatch(/^\d{3}_st_\w+$/);
  });

  it('runs each migration as one statement', () => {
    for (const m of MIGRATIONS) expect(m.ddl).not.toContain(';');
  });

  it('keeps the three keys that give idempotency', () => {
    const ddl = (table: string): string => MIGRATIONS.find((m) => tableOf(m.ddl) === table)!.ddl;
    expect(ddl('st_change_event')).toContain('UNIQUE KEY uq_change (source_ref, source_version)');
    expect(ddl('st_impact')).toContain('UNIQUE KEY uq_impact (change_event_id, sent_answer_id)');
    expect(ddl('st_review_task')).toContain('PRIMARY KEY (change_event_id, review_id)');
  });

  it('keeps the other unique keys the repo relies on', () => {
    const all = MIGRATIONS.map((m) => m.ddl).join('\n');
    expect(all).toContain('jira_issue_key VARCHAR(32) NOT NULL UNIQUE');
    expect(all).toContain('question_id VARCHAR(36) NOT NULL UNIQUE');
  });
});
