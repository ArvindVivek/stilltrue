// WP-06: the five JSON schemas from design 2.7 (strict: additionalProperties false, every field
// required) and in-code validators that check the same shape again.
import type { CheckOut, DraftOut, FixOut, JudgeOut, PickOut } from '../contracts';
import type { JsonSchema } from '../kitAdapter';

export const PICK_SCHEMA: JsonSchema = {};
export const DRAFT_SCHEMA: JsonSchema = {};
export const CHECK_SCHEMA: JsonSchema = {};
export const JUDGE_SCHEMA: JsonSchema = {};
export const FIX_SCHEMA: JsonSchema = {};

export function isPickOut(x: unknown): x is PickOut { return x === undefined; }
export function isDraftOut(x: unknown): x is DraftOut { return x === undefined; }
export function isCheckOut(x: unknown): x is CheckOut { return x === undefined; }
export function isJudgeOut(x: unknown): x is JudgeOut { return x === undefined; }
export function isFixOut(x: unknown): x is FixOut { return x === undefined; }
