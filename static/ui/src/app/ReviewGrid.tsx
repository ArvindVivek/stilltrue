// Full grid for one review (design screen B): edit the final text, approve, export.
// Top to bottom: who the review is for and what export does, the three status words explained once, the
// approve actions, then one row per answer. The column layout lives in styles.ts (.st-answers), where it
// turns into one card per answer on a narrow page. The loading state renders the same frame.
import { useState, type JSX, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import Checkbox from '@atlaskit/checkbox';
import Textarea from '@atlaskit/textarea';
import type { AnswerStatus, GridRow } from '../../../../src/contracts';
import { call } from '../shared/api';
import { countsLine, plural, saveFile } from '../shared/format';
import { EmptyState, ErrorState, PrimaryButton } from '../shared/kitUi';
import { openLink } from '../shared/nav';
import { useResource } from '../shared/useResource';
import { ApprovedLozenge, BackLink, Banner, Bar, ChipLink, SecondaryButton, StatusLozenge, headText, mutedText } from '../shared/ui';

export const GRID_LOAD_ERROR = 'Something went wrong loading this review. Try again.';
export const GRID_SAVE_ERROR = 'Something went wrong saving. Try again.';
/** Rows in the loading skeleton (design screen B: "skeleton rows (10) in the grid layout"). */
const SKELETON_ROWS = 10;

const LEGEND: { status: AnswerStatus; help: string }[] = [
  { status: 'supported', help: 'Backed by finished Jira work, or by policy text plus finished work.' },
  { status: 'policy_only', help: 'No finished work found that shows this is in place.' },
  { status: 'no_evidence', help: 'No evidence found. Ask the expert for that topic (named in Setup).' },
];

function helpFor(row: GridRow): string {
  if (row.status === 'no_evidence') return `No evidence found. Ask ${row.askExpert ?? 'an expert'}.`;
  return LEGEND.find((l) => l.status === row.status)?.help ?? '';
}

// The frame, the export box and the legend are laid out in styles.ts (.st-grid-frame, .st-export, .st-legend),
// where they tighten on a narrow page so the first answer shows sooner.
const buttonRow = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100') } as const;

/** The three status words, each explained once. The same on the loading and the loaded grid. */
function Legend(): JSX.Element {
  return (
    <ul aria-label="Status legend" className="st-legend" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {LEGEND.map((l) => (
        <li key={l.status}>
          <StatusLozenge status={l.status} />
          <span style={mutedText}>{l.help}</span>
        </li>
      ))}
    </ul>
  );
}

const HEADERS = ['#', 'Question', 'Answer', 'Status', 'Sources', 'Approve'];

/** The grid before its data lands: the real frame, legend and column headers, with gray bars where the answers go. */
function GridLoading(): JSX.Element {
  return (
    <div className="st-grid-frame">
      {/* 24px and 20px lines, the heights of the title and the summary sentence they stand in for. */}
      <div style={{ display: 'grid', gap: token('space.050') }}>
        <div style={{ height: 24, display: 'flex', alignItems: 'center' }}><Bar w={220} h={20} /></div>
        <div style={{ height: 20, display: 'flex', alignItems: 'center' }}><Bar w={340} h={14} /></div>
      </div>
      <div className="st-export">
        {/* One line on a wide page; on a narrow one the sentence is two small lines, so a second bar shows there. */}
        <div className="st-export-text" style={{ display: 'grid', gap: token('space.050'), padding: '2px 0' }}>
          <Bar w={460} h={12} />
          <div className="st-narrow-only"><Bar w="60%" h={12} /></div>
        </div>
        <div style={buttonRow}><Bar w={96} h={32} /><Bar w={96} h={32} /></div>
      </div>
      <Legend />
      <div style={buttonRow}><Bar w={176} h={32} /><Bar w={140} h={32} /></div>
      <div className="st-answers">
        <div className="st-row st-head" aria-hidden="true" style={headText}>
          {HEADERS.map((h) => <span key={h}>{h}</span>)}
        </div>
        <div role="status" aria-label="Loading">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className="st-row st-body">
              <span className="st-c-num"><Bar w={32} h={20} /></span>
              <span className="st-c-question" style={{ display: 'grid', gap: token('space.075') }}><Bar /><Bar w="70%" /></span>
              <span className="st-c-answer"><Bar h={56} /></span>
              <span className="st-c-status"><Bar w={104} h={20} /></span>
              <span className="st-c-sources" style={{ display: 'grid', gap: token('space.075') }}><Bar w="90%" h={20} /><Bar w="60%" h={20} /></span>
              <span className="st-c-approve"><Bar w={80} h={32} /></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Shell(props: { onBack: () => void; children: ReactNode }): JSX.Element {
  return (
    <section aria-label="Review grid" style={{ display: 'grid', gap: token('space.150') }}>
      <div><BackLink onClick={props.onBack}>Back to reviews</BackLink></div>
      {props.children}
    </section>
  );
}

export function ReviewGrid(props: { reviewId: string; onBack: () => void }): JSX.Element {
  const res = useResource(() => call('getGrid', { reviewId: props.reviewId }), [props.reviewId]);
  return (
    <Shell onBack={props.onBack}>
      {res.status === 'loading' ? <GridLoading /> : null}
      {res.status === 'error' ? <ErrorState title={GRID_LOAD_ERROR} onRetry={res.reload} /> : null}
      {res.status === 'ready' ? <GridBody review={res.data.review} initial={res.data.rows} /> : null}
    </Shell>
  );
}

function Title(props: { review: { customer: string; issueKey: string } }): JSX.Element {
  return (
    <h2 style={{ font: token('font.heading.medium'), margin: 0 }}>
      {props.review.customer} <span style={{ color: token('color.text.subtle'), fontWeight: 400 }}>({props.review.issueKey})</span>
    </h2>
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
    return (
      <div className="st-grid-frame">
        <Title review={review} />
        <EmptyState
          title="This review is empty"
          body="No questions yet. Paste them on the review issue."
          action={<SecondaryButton onClick={() => openLink(`/browse/${encodeURIComponent(review.issueKey)}`)}>{`Open ${review.issueKey}`}</SecondaryButton>}
        />
      </div>
    );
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
  const counts: Record<AnswerStatus, number> = { supported: 0, policy_only: 0, no_evidence: 0 };
  for (const r of rows) counts[r.status] += 1;
  const approvedCount = rows.filter((r) => r.approved).length;

  return (
    <div className="st-grid-frame">
      <div style={{ display: 'grid', gap: token('space.050') }}>
        <Title review={review} />
        <div style={{ color: token('color.text.subtle') }}>{`${plural(rows.length, 'answer', 'answers')}: ${countsLine(counts)}.`}</div>
      </div>

      <div className="st-export">
        <span className="st-export-text">{`Export records what you send to ${review.customer}, so StillTrue can warn you if it changes.`}</span>
        <div style={buttonRow}>
          <PrimaryButton onClick={() => void doExport('csv')} disabled={busy}>Export CSV</PrimaryButton>
          <SecondaryButton onClick={() => void doExport('tsv')} isDisabled={busy}>Export TSV</SecondaryButton>
        </div>
      </div>
      {exported ? <Banner tone="success" role="status">{exported}</Banner> : null}

      <Legend />

      <div style={{ ...buttonRow, justifyContent: 'space-between' }}>
        <div style={buttonRow}>
          <SecondaryButton onClick={() => void approve(supportedIds)} isDisabled={busy || supportedIds.length === 0}>Approve all supported</SecondaryButton>
          <SecondaryButton onClick={() => void approve(selectedIds)} isDisabled={busy || selectedIds.length === 0}>Approve selected</SecondaryButton>
        </div>
        <span style={mutedText}>{`${approvedCount} of ${rows.length} approved`}</span>
      </div>
      {failed ? (
        // Try again saves the edits that did not save. A failed approve or export clears here and is pressed again.
        <Banner tone="danger" role="alert" action={<SecondaryButton onClick={() => void guarded(async () => { await flush(); })}>Try again</SecondaryButton>}>
          {GRID_SAVE_ERROR}
        </Banner>
      ) : null}

      <div role="table" aria-label="Answers" className="st-answers">
        <div role="row" className="st-row st-head" style={headText}>
          {HEADERS.map((h) => <span key={h} role="columnheader">{h}</span>)}
        </div>
        {rows.map((r) => (
          <div key={r.answerId} role="row" className="st-row st-body">
            <span role="cell" className="st-c-num" style={{ display: 'flex', alignItems: 'center', gap: token('space.050') }}>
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
              <span style={{ color: token('color.text.subtle') }}>{r.ordinal}</span>
            </span>
            <span role="cell" className="st-c-question" style={{ overflowWrap: 'anywhere' }}>{r.question}</span>
            <span role="cell" className="st-c-answer" style={{ display: 'grid', gap: token('space.075'), minWidth: 0 }}>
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
            <span role="cell" className="st-c-status" title={helpFor(r)}>
              <StatusLozenge status={r.status} />
            </span>
            <span role="cell" className="st-c-sources" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: token('space.050'), minWidth: 0 }}>
              {r.chips.length === 0 ? <span style={mutedText}>None</span> : r.chips.map((c) => <ChipLink key={`${c.kind}|${c.href}`} chip={c} />)}
            </span>
            <span role="cell" className="st-c-approve">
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
