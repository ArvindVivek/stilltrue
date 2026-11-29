import { describe, expect, it } from 'vitest';
import { loadSeedContent } from '../../src/seed/seeder';
import { changeCases, citedOnly, editedPage, flagAny, seedChanges, type ChangeCase } from '../../src/proof/baselines';

const content = loadSeedContent();

describe('rule-only baselines on seed/changes.json', () => {
  const cases = changeCases(content);

  it('has the 24 cases in their four groups', () => {
    const by = (kind: ChangeCase['kind']): number => cases.filter((c) => c.kind === kind).length;
    expect(cases).toHaveLength(24);
    expect([by('in_section'), by('out_of_section'), by('cosmetic'), by('reopen')]).toEqual([10, 4, 6, 4]);
  });

  it('flag any edit: 18 of 18 real and 6 of 6 wording changes', () => {
    expect(flagAny(cases)).toEqual({ real: [18, 18], cosmetic: [6, 6] });
  });

  it('cited sentence only: 14 of 18 real, missing all 4 exceptions added elsewhere', () => {
    expect(citedOnly(cases)).toEqual({ real: [14, 18], outOfSection: [0, 4] });
    const missed = cases.filter((c) => c.kind !== 'cosmetic' && citedOnly([c]).real[0] === 0).map((c) => c.id);
    expect(missed).toEqual(['C11', 'C12', 'C13', 'C14']);
  });
});

describe('editedPage', () => {
  const c01 = seedChanges().find((c) => c.id === 'C01')!;
  const encryption = content.pages.find((p) => p.key === 'encryption')!;

  it('applies the edit to one section and leaves the seed page as it was', () => {
    const before = JSON.stringify(encryption);
    const after = editedPage(encryption, c01);
    expect(JSON.stringify(encryption)).toBe(before);
    const changed = after.sections.filter((s, i) => s.body !== encryption.sections[i].body || s.heading !== encryption.sections[i].heading);
    expect(changed).toHaveLength(1);
    expect(changed[0].body).toContain('except legacy archives created before 2024');
  });

  it('throws when the old text is not on the page', () => {
    const other = content.pages.find((p) => p.key === 'backup-recovery')!;
    expect(() => editedPage(other, c01)).toThrow(/C01 does not match/);
  });
});
