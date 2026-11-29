// WP-23: "Record answers you already sent" (design screen G). Opened from the two links in WP-10's panel.
// Steps: paste (with default customer and date), the app proposes sources (a job), a person confirms, save.
// Errors are themed one-liners; details go to the console only.
import { useRef, useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Textarea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { Chip, RecordProposal } from '../../../../src/contracts';
import { call } from '../shared/api';
import { plural } from '../shared/format';
import { EmptyState, ErrorState, JobProgress, PrimaryButton } from '../shared/kitUi';
import { useResource } from '../shared/useResource';
import { Banner, Bar, SecondaryButton, mutedText } from '../shared/ui';
import { ProposalRow } from './ProposalRow';

/** The rows to confirm before they land: one bordered row each, stacked like the real list. */
function RowsSkeleton(): JSX.Element {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: token('space.100') }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ display: 'grid', gap: token('space.100'), padding: token('space.150'), border: `1px solid ${token('color.border')}`, borderRadius: token('radius.medium') }}>
          <Bar w="55%" />
          <Bar w="85%" />
          <Bar w="40%" h={14} />
          <Bar w="62%" h={20} />
        </div>
      ))}
    </div>
  );
}

export interface RecordSentProps {
  issueKey: string;
  /** The review's customer, prefilled as the default customer. */
  customer: string | null;
  onClose: (saved: number) => void;
}

export const RECORD_HINT =
  'Paste a block from Excel or Google Sheets with a question and the answer you sent on each row, and optionally the customer and the date sent. Lines like "question | answer" work too. Up to 100 rows at a time.';
export const RECORD_LIMIT_NOTE = 'StillTrue watches these answers from today. Edits made between the send date and today are not compared.';
export const TEXT_MATCH_BANNER =
  'The AI was not available for some rows, so those suggestions come from matching words in the question and answer. You can still confirm them.';
export const PARSE_ERROR = 'Something went wrong reading your paste. Try again.';
export const PROPOSE_ERROR = 'Looking for sources stopped before it finished. Try again.';
export const LOAD_PROPOSALS_ERROR = 'Something went wrong loading the suggestions. Try again.';
export const SAVE_ERROR = 'Saving stopped before it finished. Try again.';

interface Decision { confirmed: Chip[]; unwatched: boolean }

/** Today as YYYY-MM-DD in the viewer's zone, the default for "Sent on". */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const inputStyle = {
  font: token('font.body'), color: token('color.text'), background: token('color.background.input'), border: `1px solid ${token('color.border.input')}`,
  borderRadius: token('radius.small'), padding: `${token('space.075')} ${token('space.100')}`,
} as const;

type Step =
  | { kind: 'paste' }
  | { kind: 'proposing'; jobId: string; warnings: string[] }
  | { kind: 'confirm'; jobId: string; warnings: string[] }
  | { kind: 'saved'; saved: number; unwatched: number; customer: string };

export function RecordSent(props: RecordSentProps): JSX.Element {
  const [step, setStep] = useState<Step>({ kind: 'paste' });
  // The paste and its defaults survive a failed attempt, so "Try again" never loses the work.
  const [text, setText] = useState('');
  const [customer, setCustomer] = useState(props.customer ?? '');
  const [sentOn, setSentOn] = useState(today);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>Record answers you already sent</h2>
      {step.kind === 'paste' ? (
        <PasteStep
          issueKey={props.issueKey}
          text={text}
          setText={setText}
          customer={customer}
          setCustomer={setCustomer}
          sentOn={sentOn}
          setSentOn={setSentOn}
          notice={notice}
          onStarted={(jobId, warnings) => {
            setNotice(null);
            setStep({ kind: 'proposing', jobId, warnings });
          }}
          onNotice={setNotice}
          onCancel={() => props.onClose(0)}
        />
      ) : null}
      {step.kind === 'proposing' ? (
        <ProposingStep
          jobId={step.jobId}
          warnings={step.warnings}
          onDone={(ok) => {
            if (ok) setStep({ kind: 'confirm', jobId: step.jobId, warnings: step.warnings });
            else {
              setNotice(PROPOSE_ERROR);
              setStep({ kind: 'paste' });
            }
          }}
          onCancel={() => props.onClose(0)}
        />
      ) : null}
      {step.kind === 'confirm' ? (
        <ConfirmStep
          issueKey={props.issueKey}
          jobId={step.jobId}
          warnings={step.warnings}
          onSaved={(saved, unwatched, who) => setStep({ kind: 'saved', saved, unwatched, customer: who })}
          onCancel={() => props.onClose(0)}
        />
      ) : null}
      {step.kind === 'saved' ? (
        <div style={{ display: 'grid', gap: token('space.100') }}>
          <SavedMessage saved={step.saved} unwatched={step.unwatched} customer={step.customer} />
          <div>
            <PrimaryButton onClick={() => props.onClose(step.saved)}>Done</PrimaryButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function SavedMessage(props: { saved: number; unwatched: number; customer: string }): JSX.Element {
  const { saved, unwatched, customer } = props;
  const watched = saved === 0
    ? 'No answers were recorded.'
    : `${plural(saved, 'answer', 'answers')} recorded for ${customer}. ${saved === 1 ? 'It is' : 'They are'} watched from now on.`;
  return (
    <div role="status">
      <div style={{ font: token('font.body'), fontWeight: 600 }}>{watched}</div>
      {unwatched > 0 ? <div style={mutedText}>{plural(unwatched, 'answer was', 'answers were')} left unwatched, as you chose.</div> : null}
    </div>
  );
}

// ---- Step 1: paste ----

interface PasteStepProps {
  issueKey: string;
  text: string;
  setText: (v: string) => void;
  customer: string;
  setCustomer: (v: string) => void;
  sentOn: string;
  setSentOn: (v: string) => void;
  notice: string | null;
  onStarted: (jobId: string, warnings: string[]) => void;
  onNotice: (m: string | null) => void;
  onCancel: () => void;
}

function PasteStep(p: PasteStepProps): JSX.Element {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function find(): Promise<void> {
    setBusy(true);
    p.onNotice(null);
    try {
      const parsed = await call('parseRecorded', {
        issueKey: p.issueKey, text: p.text, defaultCustomer: p.customer.trim() || null, defaultSentOn: p.sentOn || null,
      });
      if (parsed.rows.length === 0) {
        p.onNotice(parsed.warnings[0] ?? 'We did not find any rows in that text.');
        return;
      }
      const started = await call('startRecord', { issueKey: p.issueKey, rows: parsed.rows });
      p.onStarted(started.jobId, parsed.warnings);
    } catch (e) {
      console.error('StillTrue: record start failed', e);
      p.onNotice(PARSE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      p.setText(await file.text());
    } catch (e) {
      console.error('StillTrue: could not read the file', e);
      p.onNotice(PARSE_ERROR);
    }
  }

  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <div style={mutedText}>{RECORD_HINT}</div>
      <div style={{ display: 'flex', gap: token('space.200'), flexWrap: 'wrap' }}>
        <div style={{ display: 'grid', gap: token('space.050'), minWidth: 200 }}>
          <label htmlFor="st-record-customer" style={mutedText}>Customer, when a row has none</label>
          <Textfield id="st-record-customer" value={p.customer} onChange={(e) => p.setCustomer(e.currentTarget.value)} />
        </div>
        <div style={{ display: 'grid', gap: token('space.050') }}>
          <label htmlFor="st-record-date" style={mutedText}>Sent on, when a row has no date</label>
          <input id="st-record-date" type="date" value={p.sentOn} onChange={(e) => p.setSentOn(e.currentTarget.value)} style={inputStyle} />
        </div>
      </div>
      <label htmlFor="st-record-paste" style={mutedText}>Question and answer sent, one row per line</label>
      <Textarea
        id="st-record-paste"
        name="sent-answers"
        minimumRows={6}
        value={p.text}
        placeholder={'Do you encrypt backups?\tYes, all backups use AES-256.'}
        onChange={(e) => p.setText(e.currentTarget.value)}
      />
      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void find()} disabled={busy || p.text.trim() === ''}>Find sources</PrimaryButton>
        <SecondaryButton onClick={() => fileRef.current?.click()}>Upload a CSV</SecondaryButton>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Upload a CSV file of sent answers"
          hidden
          onChange={(e) => void onFile(e.currentTarget.files?.[0])}
        />
        <SecondaryButton onClick={p.onCancel} subtle>Cancel</SecondaryButton>
      </div>
      {p.notice ? <Banner tone="danger" role="alert">{p.notice}</Banner> : null}
      <div style={mutedText}>
        We send each answer and the text of matching policy sections and tickets to Anthropic&apos;s Claude to suggest sources. Nothing is saved until you confirm it.
      </div>
    </div>
  );
}

// ---- Step 2: proposing ----

function ProposingStep(props: { jobId: string; warnings: string[]; onDone: (ok: boolean) => void; onCancel: () => void }): JSX.Element {
  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <JobProgress jobId={props.jobId} onDone={(job) => props.onDone(job.status === 'done')} />
      <RowsSkeleton />
      <div>
        <SecondaryButton onClick={props.onCancel} subtle>Cancel</SecondaryButton>
      </div>
    </div>
  );
}

// ---- Step 3: confirm and save ----

interface ConfirmProps {
  issueKey: string;
  jobId: string;
  warnings: string[];
  onSaved: (saved: number, unwatched: number, customer: string) => void;
  onCancel: () => void;
}

function ConfirmStep(props: ConfirmProps): JSX.Element {
  const res = useResource(() => call('getRecordProposals', { jobId: props.jobId }), [props.jobId]);
  if (res.status === 'loading') return <RowsSkeleton />;
  if (res.status === 'error') return <ErrorState title={LOAD_PROPOSALS_ERROR} onRetry={res.reload} />;
  if (res.data.length === 0) {
    return <EmptyState title="Nothing to confirm" body="We did not find any rows in that paste. Go back and check it." action={<SecondaryButton onClick={props.onCancel}>Close</SecondaryButton>} />;
  }
  return <Confirm {...props} proposals={res.data} />;
}

function Confirm(props: ConfirmProps & { proposals: RecordProposal[] }): JSX.Element {
  const { proposals } = props;
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const usable = proposals.filter((p) => p.error === null);
  const decided = usable.filter((p) => {
    const d = decisions[p.ordinal];
    return d !== undefined && (d.confirmed.length > 0 || d.unwatched);
  });
  const watched = decided.filter((p) => (decisions[p.ordinal]?.confirmed.length ?? 0) > 0).length;
  const unwatched = decided.length - watched;
  const undecided = usable.length - decided.length;
  const textMatch = usable.some((p) => p.suggestedBy === 'text_match');

  function confirmTopForAll(): void {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const p of usable) if (p.suggestions.length > 0) next[p.ordinal] = { confirmed: [p.suggestions[0]!], unwatched: false };
      return next;
    });
  }

  async function save(): Promise<void> {
    setSaving(true);
    setFailed(false);
    try {
      const out = await call('saveRecorded', {
        issueKey: props.issueKey,
        rows: decided.map((p) => ({ ordinal: p.ordinal, confirmed: decisions[p.ordinal]?.confirmed ?? [] })),
      });
      const customers = [...new Set(proposals.map((p) => p.customer).filter((c) => c !== ''))];
      props.onSaved(out.saved, out.unwatched, customers.length === 1 ? customers[0]! : plural(customers.length, 'customer', 'customers'));
    } catch (e) {
      console.error('StillTrue: saving recorded answers failed', e);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      {props.warnings.map((w) => <div key={w} style={mutedText}>{w}</div>)}
      {textMatch ? <Banner tone="info" role="status">{TEXT_MATCH_BANNER}</Banner> : null}
      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <SecondaryButton onClick={confirmTopForAll} isDisabled={usable.every((p) => p.suggestions.length === 0)}>
          Confirm top suggestion for all rows
        </SecondaryButton>
        <span style={mutedText}>
          {plural(watched, 'answer', 'answers')} to watch, {unwatched} not watched, {undecided} still to decide.
        </span>
      </div>
      <ul aria-label="Answers to record" style={{ margin: 0, padding: 0, display: 'grid', gap: token('space.100') }}>
        {proposals.map((p) => (
          <ProposalRow
            key={p.ordinal}
            proposal={p}
            confirmed={decisions[p.ordinal]?.confirmed ?? []}
            unwatched={decisions[p.ordinal]?.unwatched ?? false}
            onChange={(confirmed, unwatchedNow) => setDecisions((prev) => ({ ...prev, [p.ordinal]: { confirmed, unwatched: unwatchedNow } }))}
          />
        ))}
      </ul>
      {failed ? (
        <Banner tone="danger" role="alert" action={<SecondaryButton onClick={() => void save()}>Try again</SecondaryButton>}>{SAVE_ERROR}</Banner>
      ) : null}
      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void save()} disabled={saving || decided.length === 0}>
          {saving ? 'Saving…' : 'Save to the record'}
        </PrimaryButton>
        <SecondaryButton onClick={props.onCancel} subtle>Cancel</SecondaryButton>
      </div>
      <div style={mutedText}>{RECORD_LIMIT_NOTE}</div>
    </div>
  );
}
