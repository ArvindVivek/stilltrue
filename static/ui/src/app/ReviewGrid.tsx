// Full grid for one review (design screen B): edit the final text, approve, export.
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Checkbox from '@atlaskit/checkbox';
import Textarea from '@atlaskit/textarea';
import type { AnswerStatus, GridRow } from '../../../../src/contracts';
import { call } from '../shared/api';
import { plural, saveFile } from '../shared/format';
import { EmptyState, ErrorState, PrimaryButton } from '../shared/kitUi';
import { useResource } from '../shared/useResource';
import { ApprovedLozenge, ChipLink, GridSkeleton, LinkButton, SecondaryButton, StatusLozenge, mutedText } from '../shared/ui';

export const GRID_TEMPLATE = '36px minmax(0,1.2fr) minmax(0,2fr) 132px minmax(0,1.2fr) 110px';
export const GRID_LOAD_ERROR = 'Something went wrong loading this review. Try again.';
export const GRID_SAVE_ERROR = 'Something went wrong saving. Try again.';

const LEGEND: { status: AnswerStatus; help: string }[] = [
  { status: 'supported', help: 'Backed by finished Jira work, or by policy text plus finished work.' },
  { status: 'policy_only', help: 'No finished work found that shows this is in place.' },
  { status: 'no_evidence', help: 'No evidence found. Ask the expert for that topic (named in Setup).' },
];

function helpFor(row: GridRow): string {
  if (row.status === 'no_evidence') return `No evidence found. Ask ${row.askExpert ?? 'an expert'}.`;
  return LEGEND.find((l) => l.status === row.status)?.help ?? '';
}

export function ReviewGrid(props: { reviewId: string; onBack: () => void }): JSX.Element {
  const res = useResource(() => call('getGrid', { reviewId: props.reviewId }), [props.reviewId]);
  return (
    <section aria-label="Review grid" style={{ display: 'grid', gap: token('space.150') }}>
      <div><LinkButton onClick={props.onBack}>Back to reviews</LinkButton></div>
      {res.status === 'loading' ? <GridSkeleton template={GRID_TEMPLATE} rows={10} /> : null}
      {res.status === 'error' ? <ErrorState title={GRID_LOAD_ERROR} onRetry={res.reload} /> : null}
      {res.status === 'ready' ? <GridBody review={res.data.review} initial={res.data.rows} /> : null}
    </section>
  );
}

function GridBody(props: { review: { id: string; customer: string; issueKey: string }; initial: GridRow[] }): JSX.Element {
  const { review } = props;
  const [rows, setRows] = useState<GridRow[]>(props.initial);
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [exported, setExported] = useState<string | null>(null);

  if (rows.length === 0) {
    return <EmptyState title="No questions yet" body="No questions yet. Paste them on the review issue." />;
  }

  function edit(answerId: string, text: string): void {
    setRows((rs) => rs.map((r) => (r.answerId === answerId ? { ...r, final: text } : r)));
    setDirty((d) => new Set(d).add(answerId));
  }

  /** Saves every edited answer in `ids` (all edited answers when omitted). Returns false if a save failed. */
  async function flush(ids?: string[]): Promise<boolean> {
    const todo = rows.filter((r) => dirty.has(r.answerId) && (!ids || ids.includes(r.answerId)));
    try {
      for (const r of todo) await call('saveAnswer', { answerId: r.answerId, finalText: r.final });
    } catch (e) {
      console.error('StillTrue: save failed', e);
      setFailed(true);
      return false;
    }
    if (todo.length > 0) {
      setDirty((d) => {
        const n = new Set(d);
        todo.forEach((r) => n.delete(r.answerId));
        return n;
      });
    }
    return true;
  }

  async function guarded(work: () => Promise<void>): Promise<void> {
    setBusy(true);
    setFailed(false);
    try {
      await work();
    } catch (e) {
      console.error('StillTrue: grid action failed', e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function approve(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await guarded(async () => {
      if (!(await flush(ids))) return;
      await call('approve', { answerIds: ids });
      setRows((rs) => rs.map((r) => (ids.includes(r.answerId) ? { ...r, approved: true } : r)));
      setSelected((s) => new Set([...s].filter((id) => !ids.includes(id))));
    });
  }

  async function doExport(format: 'csv' | 'tsv'): Promise<void> {
    await guarded(async () => {
      if (!(await flush())) return;
      const out = await call('exportReview', { reviewId: review.id, format });
      saveFile(out.fileName, out.content, format === 'csv' ? 'text/csv' : 'text/tab-separated-values');
      setExported(`Exported ${plural(out.sentCount, 'answer', 'answers')} to ${out.fileName}. StillTrue now watches them for changes.`);
    });
  }

  const ready = (r: GridRow): boolean => !r.approved && r.final.trim() !== '';
  const supportedIds = rows.filter((r) => r.status === 'supported' && ready(r)).map((r) => r.answerId);
  const selectedIds = rows.filter((r) => selected.has(r.answerId) && ready(r)).map((r) => r.answerId);

  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>
        {review.customer} <span style={{ color: token('color.text.subtle'), fontWeight: 400 }}>({review.issueKey})</span>
      </h2>

      <ul aria-label="Status legend" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: token('space.050') }}>
        {LEGEND.map((l) => (
          <li key={l.status} style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusLozenge status={l.status} />
            <span style={mutedText}>{l.help}</span>
          </li>
        ))}
      </ul>

      <div style={{ ...mutedText, padding: token('space.100'), border: `1px solid ${token('color.border')}`, borderRadius: token('radius.small') }}>
        Export records what you send to {review.customer}, so StillTrue can warn you if it changes.
      </div>

      <div style={{ display: 'flex', gap: token('space.100'), flexWrap: 'wrap', alignItems: 'center' }}>
        <SecondaryButton onClick={() => void approve(supportedIds)} isDisabled={busy || supportedIds.length === 0}>Approve all supported</SecondaryButton>
        <SecondaryButton onClick={() => void approve(selectedIds)} isDisabled={busy || selectedIds.length === 0}>Approve selected</SecondaryButton>
        <PrimaryButton onClick={() => void doExport('csv')} disabled={busy}>Export CSV</PrimaryButton>
        <SecondaryButton onClick={() => void doExport('tsv')} isDisabled={busy}>Export TSV</SecondaryButton>
      </div>
      {failed ? <ErrorState title={GRID_SAVE_ERROR} onRetry={() => setFailed(false)} /> : null}
      {exported ? <div role="status" style={mutedText}>{exported}</div> : null}

      <div role="table" aria-label="Answers" style={{ display: 'grid', gap: token('space.100') }}>
        <div role="row" style={{ display: 'grid', gridTemplateColumns: GRID_TEMPLATE, gap: token('space.150'), font: token('font.body.small'), fontWeight: 600, color: token('color.text.subtle') }}>
          <span role="columnheader">#</span>
          <span role="columnheader">Question</span>
          <span role="columnheader">Answer</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Sources</span>
          <span role="columnheader">Approve</span>
        </div>
        {rows.map((r) => (
          <div
            key={r.answerId}
            role="row"
            style={{ display: 'grid', gridTemplateColumns: GRID_TEMPLATE, gap: token('space.150'), alignItems: 'start', paddingTop: token('space.100'), borderTop: `1px solid ${token('color.border')}` }}
          >
            <span role="cell" style={{ display: 'flex', alignItems: 'center', gap: token('space.050') }}>
              <Checkbox
                aria-label={`Select answer ${r.ordinal}`}
                isChecked={selected.has(r.answerId)}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  setSelected((s) => {
                    const n = new Set(s);
                    if (on) n.add(r.answerId);
                    else n.delete(r.answerId);
                    return n;
                  });
                }}
              />
              <span>{r.ordinal}</span>
            </span>
            <span role="cell">{r.question}</span>
            <span role="cell" style={{ display: 'grid', gap: token('space.050') }}>
              <Textarea
                aria-label={`Answer ${r.ordinal}`}
                minimumRows={2}
                value={r.final}
                placeholder={r.status === 'no_evidence' ? 'No evidence found.' : ''}
                onChange={(e) => edit(r.answerId, e.currentTarget.value)}
                onBlur={() => {
                  // Not `guarded`: disabling the buttons on blur would swallow the click that caused the blur.
                  if (dirty.has(r.answerId)) void flush([r.answerId]);
                }}
              />
              {r.dropped.map((d) => (
                <div key={d.text} style={mutedText}>
                  <s>{d.text}</s> Removed: {d.reason}
                </div>
              ))}
              {r.status === 'no_evidence' ? <div style={mutedText}>{helpFor(r)}</div> : null}
            </span>
            <span role="cell" title={helpFor(r)}>
              <StatusLozenge status={r.status} />
            </span>
            <span role="cell" style={{ display: 'flex', flexWrap: 'wrap', gap: token('space.050') }}>
              {r.chips.length === 0 ? <span style={mutedText}>None</span> : r.chips.map((c) => <ChipLink key={`${c.kind}|${c.href}`} chip={c} />)}
            </span>
            <span role="cell">
              {r.approved ? (
                <ApprovedLozenge />
              ) : (
                <SecondaryButton label={`Approve answer ${r.ordinal}`} onClick={() => void approve([r.answerId])} isDisabled={busy || r.final.trim() === ''}>
                  Approve
                </SecondaryButton>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
