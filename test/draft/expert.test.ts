import { describe, expect, it } from 'vitest';
import { expertFor } from '../../src/draft/expert';

const map = [
  { keyword: 'encryption', accountId: 'acc-crypto' },
  { keyword: 'MFA', accountId: 'acc-iam' },
  { keyword: 'pen test', accountId: 'acc-appsec' },
];

describe('expertFor', () => {
  it('names the first entry whose keyword is a whole word in the question, any case', () => {
    expect(expertFor('How is ENCRYPTION handled?', map, 'lead')).toBe('acc-crypto');
    expect(expertFor('Do you enforce mfa and encryption?', map, 'lead')).toBe('acc-crypto');
    expect(expertFor('Is MFA required?', map, 'lead')).toBe('acc-iam');
  });

  it('matches multi-word keywords across any whitespace', () => {
    expect(expertFor('When was your last pen\n test?', map, 'lead')).toBe('acc-appsec');
  });

  it('does not match inside another word', () => {
    expect(expertFor('Do you use MFAs?', map, 'lead')).toBe('lead');
    expect(expertFor('Is data encrypted?', map, 'lead')).toBe('lead');
  });

  it('falls back to the project lead, or null without one', () => {
    expect(expertFor('Do you carry cyber insurance?', map, 'lead')).toBe('lead');
    expect(expertFor('Do you carry cyber insurance?', map, null)).toBeNull();
    expect(expertFor('Do you carry cyber insurance?', [], '  ')).toBeNull();
  });

  it('skips entries with an empty keyword or account and treats keywords as plain text', () => {
    expect(expertFor('anything at all', [{ keyword: ' ', accountId: 'x' }, { keyword: 'anything', accountId: '' }], 'lead')).toBe('lead');
    expect(expertFor('Is C++ used?', [{ keyword: 'c++', accountId: 'acc-cpp' }], 'lead')).toBe('acc-cpp');
    expect(expertFor('Is C used?', [{ keyword: 'c.', accountId: 'acc-dot' }], 'lead')).toBe('lead');
  });
});
