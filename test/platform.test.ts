import { afterEach, describe, expect, it, vi } from 'vitest';

/** The error Forge SQL threw on cg26-build for a second insert into st_review_task (trimmed from `forge logs`). */
function siteDuplicateError(): Error {
  const e = new Error('Unknown SQL execution error') as Error & Record<string, unknown>;
  e.name = 'ForgeSQLAPIError';
  e.code = 'SQL_EXECUTION_ERROR';
  e.responseDetails = { status: 400, statusText: 'Bad Request', traceId: null };
  e.context = { debug: { message: "ERROR 1062 (23000): Duplicate entry '?' for key 'st_review_task.PRIMARY'", code: 'ER_DUP_ENTRY' }, queryType: 'insert' };
  return e;
}

let failWith: Error | null = null;

vi.mock('@forge/sql', () => ({
  errorCodes: { SQL_EXECUTION_ERROR: 'SQL_EXECUTION_ERROR' },
  sql: {
    prepare: () => ({
      bindParams: () => ({
        execute: async () => {
          if (failWith) throw failWith;
          return { rows: { affectedRows: 1 } };
        },
      }),
    }),
  },
}));

const { DuplicateKeyError, isDuplicateEntry, platform, setPlatform } = await import('../src/platform');

afterEach(() => {
  failWith = null;
  setPlatform(null);
});

describe('isDuplicateEntry', () => {
  it('spots the duplicate key in the error a real site throws, whose message says nothing about it', () => {
    expect(isDuplicateEntry(siteDuplicateError())).toBe(true);
  });

  it('still spots it in the message, and ignores other SQL errors', () => {
    expect(isDuplicateEntry(new Error("Duplicate entry 'x' for key 'PRIMARY'"))).toBe(true);
    const other = Object.assign(new Error('Unknown SQL execution error'), { code: 'SQL_EXECUTION_ERROR', context: { debug: { code: 'ER_PARSE_ERROR', message: 'syntax' } } });
    expect(isDuplicateEntry(other)).toBe(false);
    expect(isDuplicateEntry(null)).toBe(false);
  });
});

describe('the Forge SQL executor', () => {
  it('turns the site duplicate error into a DuplicateKeyError, so lockReviewTask can answer false', async () => {
    // On cg26-build Reopen failed with "Something went wrong": the lock insert's duplicate passed through as a raw error.
    failWith = siteDuplicateError();
    await expect(platform().sql.execute('INSERT INTO st_review_task VALUES (?, ?, ?)', ['e', 'r', 'PENDING'])).rejects.toBeInstanceOf(DuplicateKeyError);
  });

  it('passes other errors through unchanged', async () => {
    failWith = new Error('boom');
    await expect(platform().sql.execute('SELECT 1')).rejects.toThrow('boom');
  });
});
