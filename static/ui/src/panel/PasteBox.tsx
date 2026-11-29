// Panel state "No questionnaire yet": paste or upload the questions, then Draft answers (design screen A).
import { useRef, useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Textarea from '@atlaskit/textarea';
import { call } from '../shared/api';
import { ErrorState, PrimaryButton } from '../shared/kitUi';
import { LinkButton, SecondaryButton, mutedText } from '../shared/ui';

export const PASTE_HINT = 'Paste a column from Excel or Google Sheets, one question per line, or upload a CSV.';
export const SEND_DISCLOSURE =
  "We send each question and the policy text we found to Anthropic's Claude to write the draft. Nothing is sent until you press Draft.";

export interface PasteBoxProps {
  issueKey: string;
  /** A draft job started; the panel switches to the drafting state. */
  onDrafting: (reviewId: string, jobId: string, warnings: string[]) => void;
  onLimit: () => void;
  onRecordSent: () => void;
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
      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void draft()} disabled={busy || text.trim() === ''}>Draft answers</PrimaryButton>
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
      {failed ? <ErrorState title="Something went wrong starting the draft. Try again." onRetry={() => void draft()} /> : null}
      <div style={mutedText}>{SEND_DISCLOSURE}</div>
      <div style={mutedText}>
        Already sent answers to this customer? <LinkButton onClick={props.onRecordSent}>Record answers you already sent</LinkButton>
      </div>
    </div>
  );
}
