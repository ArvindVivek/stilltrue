// Runs the shared behavior suite against the in-memory twin, and pins what only the twin offers.
import { describe, expect, it } from 'vitest';
import * as repo from '../../src/db/repo';
import * as memory from '../fakes/memoryRepo';
import { memoryTables, resetMemoryRepo } from '../fakes/memoryRepo';
import { change, impact, review, section } from '../fixtures/wp01/rows';
import { repoContract } from './repoContract';

repoContract('memoryRepo', memory, resetMemoryRepo);

describe('memoryRepo extras', () => {
  it('exports every function the real repo exports', () => {
    const real = Object.keys(repo).filter((k) => typeof (repo as Record<string, unknown>)[k] === 'function').sort();
    const twin = Object.keys(memory).filter((k) => typeof (memory as Record<string, unknown>)[k] === 'function' && !['resetMemoryRepo', 'memoryTables'].includes(k)).sort();
    expect(twin).toEqual(real);
  });

  it('memoryTables returns a copy, and resetMemoryRepo empties it', async () => {
    resetMemoryRepo();
    await memory.ensureReview(review());
    await memory.upsertSections([section()], '2026-12-01T10:00:00.456Z');
    await memory.insertChangeEvent(change());
    await memory.insertImpacts([impact()]);
    const tables = memoryTables();
    expect(tables.reviews).toHaveLength(1);
    expect(tables.sections[0]!.indexedAt).toBe('2026-12-01T10:00:00.000Z'); // DATETIME keeps whole seconds
    tables.reviews.pop();
    expect(memoryTables().reviews).toHaveLength(1);
    resetMemoryRepo();
    expect(Object.values(memoryTables()).every((rows) => rows.length === 0)).toBe(true);
  });

  it('does not let a caller change stored rows through a returned object', async () => {
    resetMemoryRepo();
    await memory.ensureReview(review());
    const got = (await memory.getReview('rev-1'))!;
    got.customer = 'Changed';
    expect((await memory.getReview('rev-1'))!.customer).toBe('Acme');
  });
});
