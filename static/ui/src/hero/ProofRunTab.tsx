// WP-16 (hero): the proof run receipt. Props frozen in build-plan 3.5.
// Design screen E (receipt layout): the start control with its limits, the counts as plain sentences,
// the rule-based baselines in words, timing and cost lines, then one receipt row per case. Failures are
// shown, not hidden. Targets are never printed. The last result stays on screen with its date.
import { useState, type CSSProperties, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import type { ProofView } from '../../../../src/contracts';
import { call } from '../shared/api';
import { ErrorState, JobProgress, PrimaryButton, SampleLimitReached, type FinishedJob } from '../shared/kitUi';
import { plural } from '../shared/format';
import { useResource } from '../shared/useResource';
import {
  PROOF_DAILY_REFUSED, baselineSentences, dateTimeText, delaySentences, dollars, draftTimeSentence, proofCountSentences,
} from './heroText';
import { InlineError, PassLozenge, SectionHeading, subtleText } from './heroUi';

export const PROOF_LOAD_ERROR = 'Could not load the proof run. Please try again.';
export const PROOF_START_ERROR = 'Could not start the proof run. Please try again.';
export const PROOF_RUN_FAILED = 'The proof run did not finish. Please try again.';
export const PROOF_NEVER_RUN = 'No proof run yet on this site.';

const RECEIPT_COLUMNS = 'minmax(120px,1.2fr) minmax(0,1fr) minmax(0,1fr) auto';
const receiptRule = `1px dashed ${token('color.border')}`;
const rowStyle: CSSProperties = {
  display: 'grid', gridTemplateColumns: RECEIPT_COLUMNS, gap: token('space.150'), alignItems: 'center',
  padding: `${token('space.075')} 0`, borderTop: receiptRule,
};

function bar(h: number, w = '100%'): JSX.Element {
  return <div style={{ height: h, width: w, background: token('color.skeleton'), borderRadius: token('radius.small') }} />;
}

/** The receipt in its final layout while the result loads or a run is in progress. */
function ReceiptSkeleton(): JSX.Element {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: token('space.150') }}>
      <div style={{ display: 'grid', gap: token('space.100') }}>
        {[0, 1, 2, 3, 4].map((i) => <div key={i}>{bar(18, i % 2 ? '70%' : '85%')}</div>)}
      </div>
      <div>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} style={rowStyle}>
            {bar(16)}
            {bar(16)}
            {bar(16)}
            {bar(16, '56px')}
          </div>
        ))}
      </div>
    </div>
  );
}

function Receipt(props: { view: ProofView }): JSX.Element {
  const v = props.view;
  const passed = v.rows.filter((r) => r.pass).length;
  const base = baselineSentences(v.baselines);
  return (
    <div style={{ display: 'grid', gap: token('space.200') }}>
      <div style={subtleText}>{`Run on ${dateTimeText(v.ranAt)}.`}</div>
      <ul aria-label="Results" style={{ margin: 0, paddingLeft: token('space.250'), display: 'grid', gap: token('space.050') }}>
        {proofCountSentences(v.counts).map((s) => <li key={s} style={{ font: token('font.body.large') }}>{s}</li>)}
      </ul>
      <div style={{ display: 'grid', gap: token('space.050') }}>
        <div style={{ fontWeight: 600 }}>{base.intro}</div>
        <ul style={{ margin: 0, paddingLeft: token('space.250') }}>
          {base.lines.map((s) => <li key={s}>{s}</li>)}
        </ul>
      </div>
      <div style={{ display: 'grid', gap: token('space.050') }}>
        {delaySentences(v.delay).map((s) => <div key={s}>{s}</div>)}
        <div>{draftTimeSentence(v.draftMsPerQuestion)}</div>
        <div>{`Cost of this run: ${dollars(v.costCents)}.`}</div>
      </div>
      <section aria-label="Receipt" style={{ display: 'grid', gap: token('space.100') }}>
        <SectionHeading>{`Each case: ${passed} of ${plural(v.rows.length, 'case', 'cases')} passed`}</SectionHeading>
        <div role="table" aria-label="Cases" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <div role="row" style={{ ...rowStyle, borderTop: 'none', ...subtleText, fontWeight: 600 }}>
            <span role="columnheader">Case</span>
            <span role="columnheader">Expected</span>
            <span role="columnheader">Got</span>
            <span role="columnheader">Result</span>
          </div>
          {v.rows.map((r) => (
            <div role="row" key={r.caseId} aria-label={r.label} style={rowStyle}>
              <span role="cell" style={{ overflowWrap: 'anywhere' }}>{r.label}</span>
              <span role="cell">{r.expected}</span>
              <span role="cell">{r.got}</span>
              <span role="cell"><PassLozenge pass={r.pass} /></span>
            </div>
          ))}
          <div style={{ borderTop: receiptRule }} />
        </div>
      </section>
    </div>
  );
}

export function ProofRunTab(): JSX.Element {
  const res = useResource(() => call('getProofRun', {}), []);
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [refused, setRefused] = useState<'daily_limit' | 'cap' | null>(null);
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
  // At the AI cap the kit's own SampleLimitReached says so, below the button; this line keeps the run limits.
  const refusedText = refused === 'daily_limit' ? PROOF_DAILY_REFUSED : null;
  const limitsText = `2 runs per site per day.${last ? ` A run costs about ${dollars(last.costCents)} of AI use.` : ''}`;
  const disabled = jobId !== null || starting || refused !== null || res.status === 'loading';

  let body: JSX.Element;
  if (jobId) {
    body = (
      <div style={{ display: 'grid', gap: token('space.150') }}>
        <JobProgress jobId={jobId} onDone={done} />
        <ReceiptSkeleton />
      </div>
    );
  } else if (res.status === 'loading') body = <ReceiptSkeleton />;
  else if (res.status === 'error') body = <ErrorState title={PROOF_LOAD_ERROR} onRetry={res.reload} />;
  else if (res.data === null) body = <p style={{ margin: 0 }}>{PROOF_NEVER_RUN}</p>;
  else body = <Receipt view={res.data} />;

  return (
    <div style={{ display: 'grid', gap: token('space.200') }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.150') }}>
        <PrimaryButton onClick={() => void start()} disabled={disabled}>Run the proof</PrimaryButton>
        <span style={subtleText}>{refusedText ?? limitsText}</span>
      </div>
      {refused === 'cap' ? <SampleLimitReached /> : null}
      {message ? <InlineError>{message}</InlineError> : null}
      {body}
    </div>
  );
}
