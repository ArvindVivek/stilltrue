// WP-06: judgeChange prompt (design 2.7). It has no customer field, and must never get one
// (design 2.9; pinned by a unit test).
import type { JudgeInput } from '../calls';

export const JUDGE_SYSTEM = '';

export function judgeUser(input: JudgeInput): string { return input.answerTextSent; }
