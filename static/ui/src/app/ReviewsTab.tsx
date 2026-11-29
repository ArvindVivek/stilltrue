// Reviews tab (design screen C): a ledger table of reviews, the way into one review's grid, and the
// "Record answers you already sent" link (screen G entry point, asks for the review issue first).
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Textfield from '@atlaskit/textfield';
import { call, type ReviewSummary } from '../shared/api';
import { formatDate, countsLine, plural } from '../shared/format';
import { EmptyState, ErrorState, PrimaryButton } from '../shared/kitUi';
import { useResource } from '../shared/useResource';
import { GridSkeleton, LinkButton, SentStateLozenge, mutedText } from '../shared/ui';
import { RecordSent } from '../record/RecordSent';
import { ReviewGrid } from './ReviewGrid';

const TEMPLATE = 'minmax(0,1.2fr) 100px minmax(0,0.9fr) minmax(0,2fr) 90px 110px minmax(0,1fr) 90px';
export const REVIEWS_ERROR = 'Something went wrong loading your reviews. Try again.';

export default function ReviewsTab(props: { initialReviewId?: string | null }): JSX.Element {
  const [openId, setOpenId] = useState<string | null>(props.initialReviewId ?? null);
  const [recording, setRecording] = useState<{ issueKey: string; customer: string | null } | null>(null);
  const res = useResource(() => call('listReviews', {}), []);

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

  return (
    <section aria-label="Reviews" style={{ display: 'grid', gap: token('space.150') }}>
      {res.status === 'loading' ? <GridSkeleton template={TEMPLATE} rows={5} /> : null}
      {res.status === 'error' ? <ErrorState title={REVIEWS_ERROR} onRetry={res.reload} /> : null}
      {res.status === 'ready' ? (
        <>
          <RecordEntry reviews={res.data} onStart={(issueKey, customer) => setRecording({ issueKey, customer })} />
          {res.data.length === 0 ? (
            <EmptyState title="No reviews yet" body="No reviews yet. Load sample data on Setup to see how it works." />
          ) : (
            <ReviewTable reviews={res.data} onOpen={setOpenId} />
          )}
        </>
      ) : null}
    </section>
  );
}

function RecordEntry(props: { reviews: ReviewSummary[]; onStart: (issueKey: string, customer: string | null) => void }): JSX.Element {
  const [asking, setAsking] = useState(false);
  const [key, setKey] = useState('');
  const match = props.reviews.find((r) => r.issueKey.toLowerCase() === key.trim().toLowerCase());
  if (!asking) {
    return <div><LinkButton onClick={() => setAsking(true)}>Record answers you already sent</LinkButton></div>;
  }
  return (
    <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'end', flexWrap: 'wrap' }}>
      <div style={{ display: 'grid', gap: token('space.050') }}>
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
    </div>
  );
}

function ReviewTable(props: { reviews: ReviewSummary[]; onOpen: (id: string) => void }): JSX.Element {
  const cell = { minWidth: 0 } as const;
  return (
    // The table keeps a readable width and scrolls inside its own box on a phone, so the page itself never scrolls
    // sideways (the fixed-width columns alone made the page 517 px wide at 390 px).
    <div style={{ overflowX: 'auto' }}>
    <div role="table" aria-label="Reviews" style={{ display: 'grid', gap: token('space.100'), minWidth: 880 }}>
      <div role="row" style={{ display: 'grid', gridTemplateColumns: TEMPLATE, gap: token('space.150'), font: token('font.body.small'), fontWeight: 600, color: token('color.text.subtle') }}>
        <span role="columnheader">Customer</span>
        <span role="columnheader">Issue</span>
        <span role="columnheader">Issue status</span>
        <span role="columnheader">Drafted answers</span>
        <span role="columnheader">Sent</span>
        <span role="columnheader">Last export</span>
        <span role="columnheader">At risk</span>
        <span role="columnheader" />
      </div>
      {props.reviews.map((r) => (
        <div key={r.id} role="row" style={{ display: 'grid', gridTemplateColumns: TEMPLATE, gap: token('space.150'), alignItems: 'center', paddingTop: token('space.100'), borderTop: `1px solid ${token('color.border')}` }}>
          <span role="cell" style={{ ...cell, fontWeight: 600 }}>{r.customer}</span>
          <span role="cell" style={cell}>{r.issueKey}</span>
          <span role="cell" style={cell}>{r.issueStatus ? r.issueStatus : <span style={mutedText}>Not known</span>}</span>
          <span role="cell" style={cell}>{countsLine(r.counts)}</span>
          <span role="cell" style={cell}>{plural(r.sentCount, 'answer', 'answers')}</span>
          <span role="cell" style={cell}>{r.lastExportedAt ? formatDate(r.lastExportedAt) : <span style={mutedText}>None</span>}</span>
          <span role="cell" style={{ ...cell, display: 'flex', alignItems: 'center', gap: token('space.075') }}>
            {r.atRisk > 0 ? (
              <>
                <SentStateLozenge state="at_risk" verdict="needs_review" />
                <span>{r.atRisk}</span>
              </>
            ) : (
              <span style={mutedText}>None</span>
            )}
          </span>
          <span role="cell" style={cell}>
            <LinkButton onClick={() => props.onOpen(r.id)}>Open grid</LinkButton>
          </span>
        </div>
      ))}
    </div>
    </div>
  );
}
