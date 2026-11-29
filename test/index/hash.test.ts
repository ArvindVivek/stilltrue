// WP-02: normalizer, hashes and slugs.
// Invisible and look-alike characters are written as \u escapes so a reader can see them.
import { describe, expect, it } from 'vitest';
import { normalizeText, sectionHash, sectionId, sha256Hex, slugify } from '../../src/index/hash';
import { rng } from '../fixtures/wp02/rng';

const WORDS = ['customer', 'data', 'is', 'encrypted', 'with', 'AES-256', 'keys', 'rotate', 'every', '90', 'days',
  'SOC', '2', 'Type', 'II', 'backups', 'EU', 'région', 'naïve', 'café', 'MFA', 'except', 'all'];
// Includes no-break space, thin space and narrow no-break space.
const NOISE = [' ', '  ', '\t', '\n', '\r\n', '\u00A0', '\u2009', '\u202F', ' \n\t '];

describe('normalizeText', () => {
  it('collapses whitespace of every kind and trims', () => {
    expect(normalizeText('  a \t b\n\nc\u00A0d\u2009e\u3000f  ')).toBe('a b c d e f');
  });

  it('unifies smart quotes, dashes and ellipses', () => {
    expect(normalizeText('Acme’s “least privilege” rule – AES—256 − 1…'))
      .toBe('Acme\'s "least privilege" rule - AES-256 - 1...');
  });

  it('drops invisible characters', () => {
    // Zero-width space, byte-order mark and soft hyphen.
    expect(normalizeText('AES\u200B-256\uFEFF soft\u00ADhyphen')).toBe('AES-256 softhyphen');
  });

  it('applies NFC so composed and decomposed accents are equal', () => {
    expect(normalizeText('re\u0301gion')).toBe(normalizeText('région'));
  });

  it('keeps case, because case can carry meaning in names and codes', () => {
    expect(normalizeText('EU region')).not.toBe(normalizeText('eu region'));
    expect(sectionHash('Type II')).not.toBe(sectionHash('type ii'));
  });
});

describe('hashes', () => {
  it('sha256Hex matches the standard test vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('sectionHash ignores whitespace and quote style but sees a number change', () => {
    expect(sectionHash('Data uses  AES–256.')).toBe(sectionHash('Data uses AES-256.'));
    expect(sectionHash('Data uses AES-256.')).not.toBe(sectionHash('Data uses AES-128.'));
  });

  it('sectionId is a sha1 hex of page id and anchor, with no concatenation collisions', () => {
    const id = sectionId('101', 'intro');
    expect(id).toMatch(/^[0-9a-f]{40}$/);
    expect(sectionId('101', 'intro')).toBe(id);
    expect(sectionId('1', '23-keys')).not.toBe(sectionId('12', '3-keys'));
  });

  it('property: the hash is stable under random whitespace noise', () => {
    const r = rng(7);
    for (let run = 0; run < 300; run++) {
      const n = 1 + Math.floor(r() * 25);
      const words = Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]);
      const clean = words.join(' ');
      const pad = () => NOISE[Math.floor(r() * NOISE.length)];
      const noisy = pad() + words.map((w) => w + pad()).join('') + (r() < 0.5 ? pad() : '');
      expect(sectionHash(noisy)).toBe(sectionHash(clean));
      expect(normalizeText(noisy)).toBe(clean);
    }
  });

  it('property: changing one word always changes the hash', () => {
    const r = rng(11);
    for (let run = 0; run < 200; run++) {
      const words = Array.from({ length: 3 + Math.floor(r() * 10) }, () => WORDS[Math.floor(r() * WORDS.length)]);
      const k = Math.floor(r() * words.length);
      const edited = [...words];
      edited[k] = `${edited[k]}x`;
      expect(sectionHash(edited.join(' '))).not.toBe(sectionHash(words.join(' ')));
    }
  });
});

describe('slugify', () => {
  it.each([
    ['Backups & Restore', 'backups-restore'],
    ['Access control', 'access-control'],
    ['  2FA / MFA policy  ', '2fa-mfa-policy'],
    ['Données à caractère personnel', 'donnees-a-caractere-personnel'],
    ['SOC 2 (Type II)', 'soc-2-type-ii'],
    ['---', ''],
    ['日本語', ''],
  ])('%s -> %s', (heading, slug) => {
    expect(slugify(heading)).toBe(slug);
  });
});
