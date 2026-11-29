// WP-06: the five JSON schemas from design 2.7 (strict: additionalProperties false, every field
// required) and in-code validators that check the same shape again.
// Claude structured output does not support maxLength or maxItems, so `conforms` checks them here, and
// the wrappers in calls.ts first trim what is harmless to trim (reasons, id lists) and reject the rest
// (answers). The kit gets `kitSchema(...)`, the same shape without those two limits: its strict check
// refuses maxItems outright, and it would enforce maxLength itself and fail a call we mean to trim.
import type { CheckOut, DraftOut, FixOut, JudgeOut, PickOut } from '../contracts';
import type { JsonSchema } from '../kitAdapter';
import { MAX_TERMS, SOURCES_PER_QUESTION } from '../config';

/** An answer a customer reads in a questionnaire cell; 800 characters is a long paragraph (design 2.7). */
export const ANSWER_MAX_CHARS = 800;
/** Up to 6 claims per answer (design 2.7): one or two per source is plenty for a short answer. */
export const MAX_CLAIMS = 6;
/** One line explaining a check result (design 2.7). */
export const CHECK_REASON_MAX_CHARS = 200;
/** One or two sentences explaining a verdict, shown on the alert and in the task (design 2.7). */
export const JUDGE_REASON_MAX_CHARS = 300;

const str = (maxLength?: number): JsonSchema => (maxLength === undefined ? { type: 'string' } : { type: 'string', maxLength });

export const PICK_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    sourceIds: { type: 'array', items: str(), maxItems: SOURCES_PER_QUESTION },
    terms: { type: 'array', items: str(), maxItems: MAX_TERMS },
  },
  required: ['sourceIds', 'terms'],
};

export const DRAFT_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    abstain: { type: 'boolean' },
    answer: str(ANSWER_MAX_CHARS),
    claims: {
      type: 'array',
      maxItems: MAX_CLAIMS,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { text: str(), citeIds: { type: 'array', items: str(), minItems: 1 } },
        required: ['text', 'citeIds'],
      },
    },
  },
  required: ['abstain', 'answer', 'claims'],
};

export const CHECK_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: { claimId: str(), kept: { type: 'boolean' }, reason: str(CHECK_REASON_MAX_CHARS) },
        required: ['claimId', 'kept', 'reason'],
      },
    },
  },
  required: ['results'],
};

export const JUDGE_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    verdict: { type: 'string', enum: ['wording_only', 'needs_review', 'no_longer_true'] },
    reason: str(JUDGE_REASON_MAX_CHARS),
  },
  required: ['verdict', 'reason'],
};

export const FIX_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { answer: str(ANSWER_MAX_CHARS) },
  required: ['answer'],
};

/** A copy of `schema` without maxItems or maxLength at any depth, for the kit (see the header). */
export function kitSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'maxItems' || key === 'maxLength') continue;
    if (key === 'properties') {
      out.properties = Object.fromEntries(Object.entries(value as Record<string, JsonSchema>).map(([k, v]) => [k, kitSchema(v)]));
    } else if (key === 'items') out.items = kitSchema(value as JsonSchema);
    else out[key] = value;
  }
  return out;
}

export const KIT_SCHEMAS = {
  pick: kitSchema(PICK_SCHEMA), draft: kitSchema(DRAFT_SCHEMA), check: kitSchema(CHECK_SCHEMA), judge: kitSchema(JUDGE_SCHEMA), fix: kitSchema(FIX_SCHEMA),
};

/**
 * True when `x` has exactly the shape `schema` describes: the right types, every required key, no
 * other key, enum values, and (unless `lengths` is false) maxLength, maxItems and minItems.
 * Supports the keywords the five schemas use and nothing else; an unknown type never conforms.
 */
export function conforms(schema: JsonSchema, x: unknown, opts: { lengths?: boolean } = {}): boolean {
  const lengths = opts.lengths ?? true;
  if (Array.isArray(schema.enum) && !schema.enum.includes(x)) return false;
  switch (schema.type) {
    case 'object': {
      if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
      const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
      const rec = x as Record<string, unknown>;
      const required = (schema.required ?? []) as string[];
      if (!required.every((k) => Object.hasOwn(rec, k))) return false;
      return Object.keys(rec).every((k) => Object.hasOwn(props, k) && conforms(props[k], rec[k], opts));
    }
    case 'array': {
      if (!Array.isArray(x)) return false;
      if (typeof schema.minItems === 'number' && x.length < schema.minItems) return false;
      if (lengths && typeof schema.maxItems === 'number' && x.length > schema.maxItems) return false;
      return x.every((v) => conforms(schema.items as JsonSchema, v, opts));
    }
    case 'string':
      return typeof x === 'string' && !(lengths && typeof schema.maxLength === 'number' && x.length > schema.maxLength);
    case 'boolean':
      return typeof x === 'boolean';
    default:
      return false;
  }
}

export function isPickOut(x: unknown): x is PickOut { return conforms(PICK_SCHEMA, x); }
export function isDraftOut(x: unknown): x is DraftOut { return conforms(DRAFT_SCHEMA, x); }
export function isCheckOut(x: unknown): x is CheckOut { return conforms(CHECK_SCHEMA, x); }
export function isJudgeOut(x: unknown): x is JudgeOut { return conforms(JUDGE_SCHEMA, x); }
export function isFixOut(x: unknown): x is FixOut { return conforms(FIX_SCHEMA, x); }
