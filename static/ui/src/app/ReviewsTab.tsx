// Reviews tab (design screen C): a ledger table of reviews, the way into one review's grid, and the
// "Record answers you already sent" entry (screen G entry point, asks for the review issue first).
// The first line says how much is being watched and, when a source changed, how many sent answers are at
// risk, with the way to the Changes tab. The table layout lives in styles.ts (.st-reviews), where it
// turns into one labeled card per review on a narrow page.
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Textfield from '@atlaskit/textfield';
import { call, type ReviewSummary } from '../shared/api';
import { formatDate, countsLine, plural } from '../shared/format';
import { EmptyState, ErrorState, PrimaryButton } from '../shared/kitUi';
import { useResource } from '../shared/useResource';
import { Banner, Bar, LinkButton, SecondaryButton, SentStateLozenge, headText, mutedText } from '../shared/ui';
import { RecordSent } from '../record/RecordSent';
import { ReviewGrid } from './ReviewGrid';

export const REVIEWS_ERROR = 'Something went wrong loading your reviews. Try again.';
/** Rows in the loading skeleton: enough to fill the first screen without a long gray wall. */
const SKELETON_ROWS = 5;
const HEADERS = ['Customer', 'Issue', 'Issue status', 'Drafted answers', 'Sent', 'Last export', 'At risk', ''];

/** "StillTrue is watching 58 sent answers across 3 reviews." */
export function watchingLine(reviews: ReviewSummary[]): string {
  const sent = reviews.reduce((n, r) => n + r.sentCount, 0);
  if (sent === 0) return 'Nothing is being watched yet. Export a review, or record answers you already sent.';
  return `StillTrue is watching ${plural(sent, 'sent answer', 'sent answers')} across ${plural(reviews.length, 'review', 'reviews')}.`;
}

/** "2 sent answers are at risk because a page or ticket they cite changed." Null when nothing is at risk. */
export function atRiskLine(reviews: ReviewSummary[]): string | null {
  const n = reviews.reduce((sum, r) => sum + r.atRisk, 0);
  if (n === 0) return null;
  return `${n} sent ${n === 1 ? 'answer is' : 'answers are'} at risk because a page or ticket ${n === 1 ? 'it cites' : 'they cite'} changed.`;
}

export default function ReviewsTab(props: { initialReviewId?: string | null; onOpenTab?: (tab: 'changes' | 'setup') => void }): JSX.Element {
  const [openId, setOpenId] = useState<string | null>(props.initialReviewId ?? null);
  const [recording, setRecording] = useState<{ issueKey: string; customer: string | null } | null>(null);
  const res = useResource(() => call('listReviews', {}), []);
  const openTab = props.onOpenTab;

  if (openId) return <ReviewGrid reviewId={openId} onBack={() => setOpenId(null)} />;
  if (recording) {
    return (
      <RecordSent
        issueKey={recording.issueKey}
        customer={recording.customer}
        onClose={(saved) => {
          setRecording(null);
          if (saved > 0) res.refresh();
        }}
      />
    );
  }

  const risk = res.status === 'ready' ? atRiskLine(res.data) : null;
  return (
    <section aria-label="Reviews" style={{ display: 'grid', gap: token('space.200') }}>
      {res.status === 'loading' ? <ReviewsLoading /> : null}
      {res.status === 'error' ? <ErrorState title={REVIEWS_ERROR} onRetry={res.reload} /> : null}
      {res.status === 'ready' ? (
        <>
          <RecordEntry reviews={res.data} onStart={(issueKey, customer) => setRecording({ issueKey, customer })} />
          {risk ? (
            <Banner tone="warning" action={openTab ? <SecondaryButton onClick={() => openTab('changes')}>See the changes</SecondaryButton> : null}>
              {risk}
            </Banner>
          ) : null}
          {res.data.length === 0 ? (
            <EmptyState
              title="Your reviews will show up here"
              body="No reviews yet. Load sample data on Setup to see how it works."
              action={openTab ? <SecondaryButton onClick={() => openTab('setup')}>Open Setup</SecondaryButton> : undefined}
            />
          ) : (
            <ReviewTable reviews={res.data} onOpen={setOpenId} />
          )}
        </>
      ) : null}
    </section>
  );
}

const topRow = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `${token('space.100')} ${token('space.200')}`, minHeight: 32 } as const;

/** The list before it lands: the top line, the real column headers and gray rows in the table's own columns. */
function ReviewsLoading(): JSX.Element {
  return (
    <>
      <div style={topRow}><Bar w={360} h={16} /><Bar w={248} h={32} /></div>
      <div className="st-reviews">
        <div className="st-row st-head" aria-hidden="true" style={headText}>
          {HEADERS.map((h, i) => <span key={i}>{h}</span>)}
        </div>
        <div role="status" aria-label="Loading">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className="st-row st-body">
              <Bar w="70%" /><Bar w={56} /><Bar w="60%" /><Bar w="85%" /><Bar w={72} /><Bar w={84} /><Bar w="70%" h={20} /><Bar w={64} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function RecordEntry(props: { reviews: ReviewSummary[]; onStart: (issueKey: string, customer: string | null) => void }): JSX.Element {
  const [asking, setAsking] = useState(false);
  const [key, setKey] = useState('');
  const match = props.reviews.find((r) => r.issueKey.toLowerCase() === key.trim().toLowerCase());
  if (!asking) {
    return (
      <div style={topRow}>
        <span style={{ color: token('color.text.subtle'), flex: '1 1 280px', minWidth: 0 }}>{watchingLine(props.reviews)}</span>
        <SecondaryButton onClick={() => setAsking(true)}>Record answers you already sent</SecondaryButton>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'end', flexWrap: 'wrap' }}>
      <div style={{ display: 'grid', gap: token('space.050'), flex: '0 1 320px', minWidth: 0 }}>
        <label htmlFor="st-record-issue" style={mutedText}>Which review issue were the answers sent for?</label>
        <Textfield
          id="st-record-issue"
          list="st-review-issues"
          value={key}
          placeholder="DEAL-12"
          onChange={(e) => setKey(e.currentTarget.value)}
        />
        <datalist id="st-review-issues">
          {props.reviews.map((r) => <option key={r.id} value={r.issueKey}>{r.customer}</option>)}
        </datalist>
      </div>
      <PrimaryButton onClick={() => props.onStart(key.trim(), match?.customer ?? null)} disabled={key.trim() === ''}>Continue</PrimaryButton>
      <SecondaryButton subtle onClick={() => { setAsking(false); setKey(''); }}>Cancel</SecondaryButton>
    </div>
  );
}

function ReviewTable(props: { reviews: ReviewSummary[]; onOpen: (id: string) => void }): JSX.Element {
  const cell = { minWidth: 0, overflowWrap: 'anywhere' } as const;
  // An empty cell keeps the row's own font size (a smaller gray "None" was hard to read on the live site);
  // only the color is softer. color.text.subtle measures at least 4.5:1 on the page surface in both modes.
  const none = (text: string): JSX.Element => <span className="st-none" style={{ color: token('color.text.subtle') }}>{text}</span>;
  return (
    <div role="table" aria-label="Reviews" className="st-reviews">
      <div role="row" className="st-row st-head" style={headText}>
        {HEADERS.map((h, i) => <span key={i} role="columnheader">{h}</span>)}
      </div>
      {props.reviews.map((r) => {
        const drafted = r.counts.supported + r.counts.policy_only + r.counts.no_evidence;
        return (
          <div key={r.id} role="row" className="st-row st-body">
            <span role="cell" style={{ ...cell, fontWeight: 600 }}>{r.customer}</span>
            <span role="cell" data-label="Issue" style={cell}><span>{r.issueKey}</span></span>
            <span role="cell" data-label="Issue status" style={cell}><span>{r.issueStatus ? r.issueStatus : none('Not known')}</span></span>
            <span role="cell" data-label="Drafted answers" style={cell}><span>{drafted > 0 ? countsLine(r.counts) : none('None')}</span></span>
            <span role="cell" data-label="Sent" style={cell}><span>{r.sentCount > 0 ? plural(r.sentCount, 'answer', 'answers') : none('None')}</span></span>
            <span role="cell" data-label="Last export" style={cell}><span>{r.lastExportedAt ? formatDate(r.lastExportedAt) : none('None')}</span></span>
            <span role="cell" data-label="At risk" style={cell}>
              <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.075') }}>
                {r.atRisk > 0 ? (
                  <>
                    <SentStateLozenge state="at_risk" verdict="needs_review" />
                    <span>{plural(r.atRisk, 'answer', 'answers')}</span>
                  </>
                ) : none('None')}
              </span>
            </span>
            <span role="cell" className="st-c-open" style={cell}>
              <LinkButton onClick={() => props.onOpen(r.id)}>Open grid</LinkButton>
            </span>
          </div>
        );
      })}
    </div>
  );
}
