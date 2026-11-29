// WP-23: parseRecorded, startRecord, getRecordProposals, saveRecorded (build-plan 3.3) and the
// `st.record` job (batches of RECORD_BATCH rows; proposals live in the job state, not in tables).
// The model never confirms a source: saveRecorded writes only the chips a person confirmed.
import type Resolver from '@forge/resolver';
import type { RecordProposal, RecordRowInput } from '../contracts';
import type { JobStep } from '../kitAdapter';
import { notImplemented } from '../stub';

export const RECORD_JOB = 'st.record';

export interface RecordPayload {
  issueKey: string;
  rows: RecordRowInput[];
}
export interface RecordState {
  proposals: RecordProposal[];
}

export const recordSteps: JobStep<RecordPayload, RecordState>[] = [];

export function registerRecordJob(): void { notImplemented('WP-23'); }

export function registerRecordResolvers(resolver: Resolver): void { notImplemented('WP-23', resolver); }
