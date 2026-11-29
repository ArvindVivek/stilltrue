// WP-12: `detect(sourceKind, sourceRef, detectedBy)`, the one function behind events, the sweep, Check now
// and the proof run (design 2.5, all 10 steps). Also the `st.detect` job that wraps it.
import type { DetectedBy, ImpactRow, Section } from '../contracts';
import type { JobStep } from '../kitAdapter';
import { notImplemented } from '../stub';

export const DETECT_JOB = 'st.detect';

export interface DetectPayload {
  sourceKind: 'page' | 'ticket';
  sourceRef: string;
  detectedBy: DetectedBy;
}

export interface DetectResult {
  changeEventId: string | null;
  /** 'no_change' (no hash changed), 'not_cited', 'duplicate' (uq_change), or 'recorded'. */
  outcome: 'no_change' | 'not_cited' | 'duplicate' | 'recorded';
  impacts: number;
}

export async function detect(sourceKind: 'page' | 'ticket', sourceRef: string, detectedBy: DetectedBy): Promise<DetectResult> { notImplemented('WP-12', sourceKind, sourceRef, detectedBy); }

/** The proof run's path: steps 2 and 6 to 7 on in-memory sections, with no storage and no tasks. */
export async function judgeInMemory(oldSections: Section[], newSections: Section[], sent: { answerTextSent: string; sentOn: string; claims: string[]; citedBefore: string[]; citedAnchors: string[] }): Promise<Pick<ImpactRow, 'verdict' | 'reason' | 'ruleUpgraded'>> { notImplemented('WP-12', oldSections, newSections, sent); }

export const detectSteps: JobStep<DetectPayload, DetectResult>[] = [];

export function registerDetectJob(): void { notImplemented('WP-12'); }
