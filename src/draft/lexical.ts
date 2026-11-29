// WP-05: BM25 over sections and tickets with a small security synonym list (about 40 pairs:
// MFA / 2FA / multi-factor, encryption at rest / AES, pen test / penetration, ...).
// Source ids: "P:<sectionId>" for sections (kind policy), "T:<issueKey>" for tickets (kind done_work).
// Only tickets in the done status category count as done_work candidates; others are left out.
// Pure code: no I/O, no clock, no model. The kind comes from the source type here, never from text.
import type { Section, SourceRef, Ticket } from '../contracts';
import { CANDIDATE_SNIPPET_CHARS, LEXICAL_TOP_K } from '../config';

export interface Candidate {
  ref: SourceRef;
  score: number;
  /** Heading (or ticket summary) and the first CANDIDATE_SNIPPET_CHARS characters of the text. */
  snippet: string;
}

export interface LexicalIndex {
  readonly size: number;
}

// ---- Tuning ----
/** Standard BM25 saturation: a second mention of a term helps, the tenth barely does. Policy sections are short. */
const K1 = 1.2;
/**
 * Length normalization a little below the textbook 0.75: sections run from one sentence to a few hundred words, and the
 * answer to a questionnaire row is often a short, dense section that should not lose to a long page that mentions
 * the word in passing.
 */
const B = 0.6;
/** A heading or ticket summary names the topic, so one hit there counts like three hits in the body. */
const HEADING_BOOST = 3;
/** A synonym hit is weaker evidence than the asker's own word: it can promote a source but not outrank a literal match. */
const SYNONYM_WEIGHT = 0.6;

// ---- Tokenizing ----
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'by', 'can', 'do', 'does', 'for', 'from', 'has', 'have', 'how', 'if',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'our', 'that', 'the', 'their', 'there', 'these', 'this', 'to', 'we', 'was',
  'were', 'what', 'when', 'where', 'which', 'who', 'will', 'with', 'you', 'your', 'any', 'all', 'also', 'into', 'than',
  'then', 'they', 'them', 'such', 'should', 'would', 'could', 'may', 'must', 'not', 'no', 'us', 'per', 'via', 'etc',
]);

/** Light suffix stripping so "encrypted", "encryption" and "encrypts" meet. Applied to plain letter words only. */
function stem(word: string): string {
  if (word.length < 5 || !/^[a-z]+$/.test(word)) return word;
  const rules: [string, string][] = [
    ['ations', ''], ['ation', ''], ['ions', ''], ['ion', ''], ['ies', 'y'], ['sses', 'ss'], ['ing', ''], ['ed', ''],
    ['es', ''], ['ly', ''], ['s', ''],
  ];
  for (const [suffix, repl] of rules) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 4) {
      if (suffix === 's' && word.endsWith('ss')) return word;
      return word.slice(0, word.length - suffix.length) + repl;
    }
  }
  return word;
}

/**
 * Lowercased word tokens with stop words removed and a light stem. Tokens that carry meaning in a security
 * questionnaire stay whole: "aes-256", "soc2", "2fa", "iso27001", "1.3". A hyphenated word also yields its parts
 * ("aes-256" gives "aes-256", "aes" and "256") so "AES 256" and "AES" both find it. Synonyms are not expanded here
 * (documents must not be expanded); see expandQuery.
 */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  const words = text.toLowerCase().match(/[a-z0-9]+(?:[-.][a-z0-9]+)*/g) ?? [];
  for (const word of words) {
    const parts = word.split(/[-.]/).filter(Boolean);
    const push = (t: string): void => {
      if (t.length > 0 && !STOP_WORDS.has(t) && !(t.length === 1 && /[a-z]/.test(t))) out.push(stem(t));
    };
    if (parts.length > 1) {
      push(word);
      // Version numbers like "1.3" stay whole only: "1" and "3" alone would match everything.
      if (!/^\d+(\.\d+)+$/.test(word)) for (const p of parts) push(p);
    } else {
      push(word);
    }
  }
  return out;
}

// ---- Synonyms ----
/**
 * Pairs of phrases that mean the same thing in a security questionnaire, matched in both directions. Either side
 * found in the query adds the other side's tokens at SYNONYM_WEIGHT. Phrases are tokenized with `tokenize`, so
 * stop words and plurals do not matter ("pen test" matches "pen tests").
 */
export const SYNONYMS: readonly (readonly [string, string])[] = [
  ['mfa', 'multi-factor authentication'],
  ['2fa', 'two-factor authentication'],
  ['mfa', '2fa'],
  ['mfa', 'two factor'],
  ['encryption at rest', 'aes'],
  ['encryption at rest', 'data at rest'],
  ['encryption in transit', 'tls'],
  ['encryption in transit', 'data in transit'],
  ['tls', 'ssl'],
  ['pen test', 'penetration test'],
  ['pen test', 'penetration testing'],
  ['vulnerability scan', 'vulnerability scanning'],
  ['sso', 'single sign-on'],
  ['sso', 'saml'],
  ['rto', 'recovery time objective'],
  ['rpo', 'recovery point objective'],
  ['rto', 'disaster recovery'],
  ['rpo', 'disaster recovery'],
  ['dr', 'disaster recovery'],
  ['bcp', 'business continuity'],
  ['backup', 'restore'],
  ['backup', 'snapshot'],
  ['rbac', 'role-based access'],
  ['least privilege', 'access control'],
  ['access review', 'user access review'],
  ['offboarding', 'termination'],
  ['offboarding', 'deprovisioning'],
  ['soc2', 'soc 2'],
  ['soc 2', 'audit report'],
  ['iso27001', 'iso 27001'],
  ['iso 27001', 'certification'],
  ['kms', 'key management'],
  ['key management', 'key rotation'],
  ['siem', 'log monitoring'],
  ['logging', 'audit log'],
  ['incident response', 'security incident'],
  ['breach notification', 'data breach'],
  ['gdpr', 'data protection'],
  ['dpa', 'data processing agreement'],
  ['pii', 'personal data'],
  ['subprocessor', 'third-party vendor'],
  ['vendor', 'supplier'],
  ['firewall', 'network security'],
  ['waf', 'web application firewall'],
  ['ddos', 'denial of service'],
  ['antivirus', 'malware protection'],
  ['edr', 'endpoint detection'],
  ['mdm', 'device management'],
  ['full-disk encryption', 'laptop encryption'],
  ['password', 'credential'],
  ['sdlc', 'secure development'],
  ['code review', 'pull request'],
  ['patching', 'vulnerability management'],
  ['retention', 'data deletion'],
];

interface WeightedTerm { term: string; weight: number }

const PHRASES = SYNONYMS.map(([a, b]) => ({ a: tokenize(a), b: tokenize(b) }));

function containsRun(haystack: string[], run: string[]): boolean {
  if (run.length === 0 || run.length > haystack.length) return false;
  outer: for (let i = 0; i + run.length <= haystack.length; i++) {
    for (let j = 0; j < run.length; j++) if (haystack[i + j] !== run[j]) continue outer;
    return true;
  }
  return false;
}

/** Query tokens at weight 1 plus the tokens of every synonym phrase found in the query at SYNONYM_WEIGHT. */
export function expandQuery(text: string): WeightedTerm[] {
  const base = tokenize(text);
  const weights = new Map<string, number>();
  for (const t of base) weights.set(t, 1);
  for (const { a, b } of PHRASES) {
    for (const [from, to] of [[a, b], [b, a]] as const) {
      if (!containsRun(base, from)) continue;
      for (const t of to) if (!weights.has(t)) weights.set(t, SYNONYM_WEIGHT);
    }
  }
  return [...weights].map(([term, weight]) => ({ term, weight }));
}

// ---- Source refs ----
export function toSourceRef(source: Section | Ticket): SourceRef {
  if ('issueKey' in source) {
    return { id: `T:${source.issueKey}`, kind: 'done_work', title: `${source.issueKey}: ${source.summary}`, text: source.text };
  }
  return { id: `P:${source.id}`, kind: 'policy', title: `${source.pageTitle}: ${source.heading}`, text: source.text };
}

// ---- Index ----
interface Doc {
  ref: SourceRef;
  /** What a model sees first: heading or summary, then the opening of the text. */
  snippet: string;
  len: number;
}

interface Index extends LexicalIndex {
  docs: Doc[];
  postings: Map<string, [number, number][]>;
  avgLen: number;
}

function snippetOf(headline: string, text: string): string {
  const body = text.trim();
  const head = body.startsWith(headline) ? '' : `${headline}\n`;
  return `${head}${body.slice(0, CANDIDATE_SNIPPET_CHARS)}`;
}

export function buildLexicalIndex(sections: Section[], tickets: Ticket[]): LexicalIndex {
  const docs: Doc[] = [];
  const postings = new Map<string, [number, number][]>();
  let totalLen = 0;

  const add = (ref: SourceRef, headline: string, headingText: string, bodyText: string): void => {
    const tf = new Map<string, number>();
    let len = 0;
    for (const t of tokenize(headingText)) { tf.set(t, (tf.get(t) ?? 0) + HEADING_BOOST); len += HEADING_BOOST; }
    for (const t of tokenize(bodyText)) { tf.set(t, (tf.get(t) ?? 0) + 1); len += 1; }
    const idx = docs.length;
    docs.push({ ref, snippet: snippetOf(headline, ref.text), len });
    totalLen += len;
    for (const [term, count] of tf) {
      const list = postings.get(term);
      if (list) list.push([idx, count]);
      else postings.set(term, [[idx, count]]);
    }
  };

  for (const s of sections) add(toSourceRef(s), s.heading, s.heading, `${s.pageTitle}\n${s.text}`);
  // Open or in-progress tickets are work that may not have shipped: never evidence for an answer.
  for (const t of tickets) if (t.statusCategory === 'done') add(toSourceRef(t), t.summary, t.summary, t.text);

  const index: Index = { size: docs.length, docs, postings, avgLen: docs.length > 0 ? totalLen / docs.length : 0 };
  return index;
}

/** Top `k` (default LEXICAL_TOP_K) candidates for the query plus optional extra terms, best first. */
export function searchLexical(index: LexicalIndex, query: string, k: number = LEXICAL_TOP_K, extraTerms: string[] = []): Candidate[] {
  const { docs, postings, avgLen } = index as Index;
  if (docs.length === 0 || k <= 0) return [];

  // Extra terms come from the model: weight them like the asker's own words.
  const terms = expandQuery(`${query}\n${extraTerms.join('\n')}`);
  const n = docs.length;
  const scores = new Map<number, number>();
  for (const { term, weight } of terms) {
    const list = postings.get(term);
    if (!list) continue;
    // The +1 inside the log keeps IDF positive even for a term in more than half of the documents.
    const idf = Math.log(1 + (n - list.length + 0.5) / (list.length + 0.5));
    for (const [d, tf] of list) {
      const norm = tf + K1 * (1 - B + B * (docs[d].len / avgLen));
      const part = weight * idf * ((tf * (K1 + 1)) / norm);
      scores.set(d, (scores.get(d) ?? 0) + part);
    }
  }

  // Ties break on the source id so the same question always shows the same candidates in the same order.
  return [...scores]
    .sort((x, y) => y[1] - x[1] || (docs[x[0]].ref.id < docs[y[0]].ref.id ? -1 : docs[x[0]].ref.id > docs[y[0]].ref.id ? 1 : 0))
    .slice(0, k)
    .map(([d, score]) => ({ ref: docs[d].ref, score, snippet: docs[d].snippet }));
}
