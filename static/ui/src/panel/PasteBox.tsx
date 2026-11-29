// Panel state "No questionnaire yet": paste or upload the questions, then Draft answers (design screen A).
import { useRef, useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Textarea from '@atlaskit/textarea';
import { call } from '../shared/api';
import { AiLimitNote } from '../shared/AiLimitNote';
import { PrimaryButton } from '../shared/kitUi';
import { Banner, LinkButton, SecondaryButton, mutedText } from '../shared/ui';

export const PASTE_HINT = 'Paste a column from Excel or Google Sheets, one question per line, or upload a CSV.';
export const SEND_DISCLOSURE =
  "We send each question and the policy text we found to Anthropic's Claude to write the draft. Nothing is sent until you press Draft.";
export const DRAFT_START_ERROR = 'Something went wrong starting the draft. Try again.';
/** What still works on the panel once today's AI limit is used (shown under the kit's limit message). */
export const LIMIT_STILL_WORKS =
  'Drafting is paused until then, and your questions stay in the box. Recording answers you already sent still works, and sent answers are still watched.';

export interface PasteBoxProps {
  issueKey: string;
  /** A draft job started; the panel switches to the drafting state. */
  onDrafting: (reviewId: string, jobId: string, warnings: string[]) => void;
  onLimit: () => void;
  onRecordSent: () => void;
  /** Today's AI limit is used: the box keeps its place and its text, Draft is off, and a note says what still works. */
  limited?: boolean;
}

export function PasteBox(props: PasteBoxProps): JSX.Element {
  const [text, setText] = useState('');
  const [format, setFormat] = useState<'auto' | 'csv'>('auto');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function draft(): Promise<void> {
    setBusy(true);
    setFailed(false);
    try {
      const imported = await call('importQuestions', { issueKey: props.issueKey, text, format });
      const started = await call('startDraft', { reviewId: imported.reviewId });
      if ('limit' in started) props.onLimit();
      else props.onDrafting(imported.reviewId, started.jobId, imported.warnings);
    } catch (e) {
      console.error('StillTrue: draft start failed', e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      setText(await file.text());
      setFormat('csv');
    } catch (e) {
      console.error('StillTrue: could not read the file', e);
      setFailed(true);
    }
  }

  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <label htmlFor="st-paste" style={mutedText}>{PASTE_HINT}</label>
      <Textarea
        id="st-paste"
        name="questions"
        minimumRows={6}
        value={text}
        placeholder="Does your company encrypt customer data at rest?"
        onChange={(e) => {
          setText(e.currentTarget.value);
          setFormat('auto');
        }}
      />
      {props.limited ? <AiLimitNote stillWorks={LIMIT_STILL_WORKS} /> : null}
      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void draft()} disabled={busy || props.limited === true || text.trim() === ''}>Draft answers</PrimaryButton>
        <SecondaryButton onClick={() => fileRef.current?.click()}>Upload a CSV</SecondaryButton>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Upload a CSV file of questions"
          hidden
          onChange={(e) => void onFile(e.currentTarget.files?.[0])}
        />
      </div>
      {failed ? (
        <Banner tone="danger" role="alert" action={<SecondaryButton onClick={() => void draft()}>Try again</SecondaryButton>}>{DRAFT_START_ERROR}</Banner>
      ) : null}
      <div style={mutedText}>{SEND_DISCLOSURE}</div>
      <div style={mutedText}>
        Already sent answers to this customer? <LinkButton onClick={props.onRecordSent}>Record answers you already sent</LinkButton>
      </div>
    </div>
  );
}
