// WP-16 (hero): the proof run receipt. Props frozen in build-plan 3.5.
// Design screen E (receipt layout): the start control with its limits, then one receipt: the counts as
// plain sentences, the rule-based baselines in words, timing and cost lines, and one row per case, each
// part under a dashed rule. Failures are shown, not hidden. Targets are never printed. The last result
// stays on screen with its date. The case columns live in styles.ts (.st-cases) so header and rows line up.
import { useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import type { ProofView } from '../../../../src/contracts';
import { call } from '../shared/api';
import { AiLimitNote } from '../shared/AiLimitNote';
import { EmptyState, ErrorState, JobProgress, PrimaryButton, type FinishedJob } from '../shared/kitUi';
import { plural } from '../shared/format';
import { Bar, headText } from '../shared/ui';
import { useResumeJob } from '../shared/resume';
import { useResource } from '../shared/useResource';
import {
  PROOF_DAILY_REFUSED, baselineSentences, dateTimeText, delaySentences, dollars, draftTimeSentence, proofCountSentences,
} from './heroText';
import { InlineError, PassLozenge, SectionHeading, subtleText } from './heroUi';

export const PROOF_LOAD_ERROR = 'Could not load the proof run. Please try again.';
export const PROOF_START_ERROR = 'Could not start the proof run. Please try again.';
export const PROOF_RUN_FAILED = 'The proof run did not finish. Please try again.';
export const PROOF_NEVER_RUN = 'No proof run yet on this site.';
export const PROOF_INTRO = 'A proof run tests StillTrue on sample questions and changes with known answers, and shows every result, including the misses.';

/** A receipt is a narrow column: a line of results should not run the full width of a wide page. */
const RECEIPT_WIDTH = 760;
const receiptRule = `1px dashed ${token('color.border')}`;
const receiptStyle: CSSProperties = {
  // border-box: the padding counts inside the width, so the card's edge lines up with the button row above it.
  maxWidth: RECEIPT_WIDTH, boxSizing: 'border-box', border: `1px solid ${token('color.border')}`, borderRadius: token('radius.medium'),
  background: token('elevation.surface.raised'), boxShadow: token('elevation.shadow.raised'), padding: `${token('space.100')} ${token('space.250')}`,
};
const partStyle: CSSProperties = { display: 'grid', gap: token('space.075'), padding: `${token('space.200')} 0` };
const caseRow: CSSProperties = { padding: `${token('space.100')} 0`, borderTop: receiptRule };
const plainList: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: token('space.075') };

/** One part of the receipt, under a dashed rule (the first part has none). */
function Part(props: { first?: boolean; children: ReactNode }): JSX.Element {
  return <div style={{ ...partStyle, borderTop: props.first ? 'none' : receiptRule }}>{props.children}</div>;
}

/** The receipt in its final layout while the result loads or a run is in progress. */
function ReceiptSkeleton(): JSX.Element {
  return (
    <div role="status" aria-label="Loading" style={receiptStyle}>
      <Part first><Bar w={200} h={14} /></Part>
      <Part>{[85, 70, 80, 64].map((w) => <Bar key={w} w={`${w}%`} h={20} />)}</Part>
      <Part>{[60, 82, 74].map((w) => <Bar key={w} w={`${w}%`} />)}</Part>
      <Part>{[78, 56, 30].map((w) => <Bar key={w} w={`${w}%`} />)}</Part>
      <Part>
        <Bar w={240} h={20} />
        <div className="st-cases">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="st-row st-body" style={caseRow}>
              <span className="st-c-case"><Bar w="80%" /></span>
              <span className="st-c-expected"><Bar w="70%" /></span>
              <span className="st-c-got"><Bar w="70%" /></span>
              <span className="st-c-result"><Bar w={56} h={20} /></span>
            </div>
          ))}
        </div>
      </Part>
    </div>
  );
}

function Receipt(props: { view: ProofView }): JSX.Element {
  const v = props.view;
  const passed = v.rows.filter((r) => r.pass).length;
  const base = baselineSentences(v.baselines);
  return (
    <section aria-label="Receipt" style={receiptStyle}>
      <Part first><div style={subtleText}>{`Run on ${dateTimeText(v.ranAt)}.`}</div></Part>
      <Part>
        <ul aria-label="Results" style={plainList}>
          {proofCountSentences(v.counts).map((s) => <li key={s} style={{ font: token('font.body.large') }}>{s}</li>)}
        </ul>
      </Part>
      <Part>
        <div style={{ fontWeight: 600 }}>{base.intro}</div>
        <ul style={plainList}>
          {base.lines.map((s) => <li key={s}>{s}</li>)}
        </ul>
      </Part>
      <Part>
        {delaySentences(v.delay).map((s) => <div key={s}>{s}</div>)}
        <div>{draftTimeSentence(v.draftMsPerQuestion)}</div>
        <div>{`Cost of this run: ${dollars(v.costCents)}.`}</div>
      </Part>
      <Part>
        <SectionHeading>{`Each case: ${passed} of ${plural(v.rows.length, 'case', 'cases')} passed`}</SectionHeading>
        <div role="table" aria-label="Cases" className="st-cases" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <div role="row" className="st-row st-head" style={{ ...headText, padding: `${token('space.075')} 0` }}>
            <span role="columnheader">Case</span>
            <span role="columnheader">Expected</span>
            <span role="columnheader">Got</span>
            <span role="columnheader">Result</span>
          </div>
          {/* data-label: on a phone the header row is hidden and each cell carries its own label (shared/styles.ts). */}
          {v.rows.map((r) => (
            <div role="row" key={r.caseId} aria-label={r.label} className="st-row st-body" style={caseRow}>
              <span role="cell" className="st-c-case" style={{ overflowWrap: 'anywhere' }}>{r.label}</span>
              <span role="cell" className="st-c-expected" data-label="Expected">{r.expected}</span>
              <span role="cell" className="st-c-got" data-label="Got">{r.got}</span>
              <span role="cell" className="st-c-result"><PassLozenge pass={r.pass} /></span>
            </div>
          ))}
        </div>
      </Part>
    </section>
  );
}

export function ProofRunTab(): JSX.Element {
  const res = useResource(() => call('getProofRun', {}), []);
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [refused, setRefused] = useState<'daily_limit' | 'cap' | null>(null);
  const resuming = useResumeJob('proof', (job) => setJobId((cur) => cur ?? job.jobId));
  const [message, setMessage] = useState<string | null>(null);

  const start = async (): Promise<void> => {
    setMessage(null);
    setStarting(true);
    try {
      const r = await call('startProofRun', {});
      if ('jobId' in r) setJobId(r.jobId);
      else if ('refused' in r) setRefused('daily_limit');
      else setRefused('cap');
    } catch (e) {
      console.error('startProofRun failed', e);
      setMessage(PROOF_START_ERROR);
    } finally {
      setStarting(false);
    }
  };

  const done = (job: FinishedJob): void => {
    setJobId(null);
    if (job.status === 'failed') {
      console.error('Proof run job failed', jobId, job.message);
      setMessage(PROOF_RUN_FAILED);
      return;
    }
    res.reload(); // the job skeleton hands over to the load skeleton, so the old receipt never flashes back
  };

  const last = res.status === 'ready' ? res.data : null;
  // At the AI cap the kit's own limit message says so, below the button; this line keeps the run limits.
  const refusedText = refused === 'daily_limit' ? PROOF_DAILY_REFUSED : null;
  const limitsText = `2 runs per site per day.${last ? ` A run costs about ${dollars(last.costCents)} of AI use.` : ''}`;
  const disabled = jobId !== null || resuming || starting || refused !== null || res.status === 'loading';

  let body: JSX.Element;
  if (jobId) {
    body = (
      <div style={{ display: 'grid', gap: token('space.150') }}>
        <div style={{ maxWidth: RECEIPT_WIDTH }}><JobProgress jobId={jobId} onDone={done} /></div>
        <ReceiptSkeleton />
      </div>
    );
  } else if (res.status === 'loading') body = <ReceiptSkeleton />;
  else if (res.status === 'error') body = <ErrorState title={PROOF_LOAD_ERROR} onRetry={res.reload} />;
  else if (res.data === null) {
    body = (
      <div style={{ maxWidth: RECEIPT_WIDTH, border: `1px dashed ${token('color.border')}`, borderRadius: token('radius.medium') }}>
        <EmptyState title={PROOF_NEVER_RUN} body="Press Run the proof and the receipt shows up here." />
      </div>
    );
  } else body = <Receipt view={res.data} />;

  return (
    <div style={{ display: 'grid', gap: token('space.200') }}>
      <div style={{ maxWidth: RECEIPT_WIDTH, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `${token('space.150')} ${token('space.200')}` }}>
        <div style={{ display: 'grid', gap: token('space.050'), flex: '1 1 320px', minWidth: 0 }}>
          <span>{PROOF_INTRO}</span>
          <span style={subtleText}>{refusedText ?? limitsText}</span>
        </div>
        <PrimaryButton onClick={() => void start()} disabled={disabled}>Run the proof</PrimaryButton>
      </div>
      {refused === 'cap' ? <div style={{ maxWidth: RECEIPT_WIDTH }}><AiLimitNote /></div> : null}
      {message ? <InlineError>{message}</InlineError> : null}
      {body}
    </div>
  );
}
