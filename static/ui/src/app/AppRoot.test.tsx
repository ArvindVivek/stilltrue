// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReviewSummary } from '../shared/api';
import { deferred, gridRow, mockBridge, resetBridge } from '../shared/testing';
import { TAGLINE } from '../shared/kitUi';
import AppRoot from './AppRoot';
import { REVIEWS_ERROR, atRiskLine, watchingLine } from './ReviewsTab';

vi.mock('../hero/ChangesTab', () => ({ ChangesTab: () => <div>changes tab body</div> }));
vi.mock('../hero/ProofRunTab', () => ({ ProofRunTab: () => <div>proof tab body</div> }));
vi.mock('../record/RecordSent', () => ({
  RecordSent: (p: { issueKey: string; customer: string | null; onClose: (n: number) => void }) => (
    <button type="button" onClick={() => p.onClose(0)}>mock record {p.issueKey} {p.customer ?? 'none'}</button>
  ),
}));

const reviews: ReviewSummary[] = [
  { id: 'r1', issueKey: 'DEAL-1', customer: 'Globex', createdAt: '2026-11-30T12:00:00Z', counts: { supported: 31, policy_only: 5, no_evidence: 4 }, sentCount: 38, atRisk: 2,
    issueStatus: 'In Progress', lastExportedAt: '2026-12-02T12:00:00Z' },
  { id: 'r2', issueKey: 'DEAL-2', customer: 'Initech', createdAt: '2026-08-10T12:00:00Z', counts: { supported: 20, policy_only: 0, no_evidence: 0 }, sentCount: 20, atRisk: 0,
    issueStatus: 'Done', lastExportedAt: '2026-08-12T12:00:00Z' },
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('AppRoot tabs', () => {
  it('leaves the StillTrue title to Jira\'s own page header, so the name shows once, and keeps the tagline', async () => {
    mockBridge({ listReviews: () => reviews });
    render(<AppRoot />);
    await screen.findByText('Globex');
    // Jira's page header already reads "StillTrue" above the app (live on cg26-build); a second visible title doubled it.
    expect(screen.queryByRole('heading', { name: 'StillTrue' })).toBeNull();
    expect(screen.queryByText('StillTrue', { exact: true })).toBeNull();
    expect(screen.getByRole('main', { name: 'StillTrue' })).toBeInTheDocument();
    // The tagline sits left under the tabs; the kit's header row would leave it alone on the right over a gap.
    expect(screen.getByRole('tablist').nextElementSibling).toBe(screen.getByText(TAGLINE));
    expect(document.querySelector('header')).toBeNull();
  });

  it('shows the four tabs with Reviews selected, and switches to Changes, Proof run and Setup', async () => {
    mockBridge({
      listReviews: () => reviews,
      getSetup: () => ({ spaces: [], projectKey: null, dealProjectKey: null, expertMap: [], index: { pages: 0, sections: 0, tickets: 0, at: null }, provider: 'off', sampleLoaded: false }),
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<AppRoot />);
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Reviews', 'Changes', 'Proof run', 'Setup']);
    expect(screen.getByRole('tab', { name: 'Reviews' })).toHaveAttribute('aria-selected', 'true');
    await screen.findByText('Globex');

    fireEvent.click(screen.getByRole('tab', { name: 'Changes' }));
    expect(screen.getByText('changes tab body')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Changes' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Proof run' }));
    expect(screen.getByText('proof tab body')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Setup' }));
    expect(await screen.findByText('Nothing is indexed yet.')).toBeInTheDocument();
  });

  it('opens on the Setup tab or a review grid from a deep link', async () => {
    mockBridge({
      listReviews: () => reviews,
      getGrid: () => ({ review: { id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' }, rows: [gridRow()] }),
    });
    render(<AppRoot initialRoute={{ tab: 'reviews', reviewId: 'r1' }} />);
    expect(await screen.findByText('Do you encrypt backups?')).toBeInTheDocument();
  });
});

describe('Reviews tab', () => {
  it('shows a skeleton in the table layout until the list resolves', async () => {
    const d = deferred<unknown>();
    mockBridge({ listReviews: () => d.promise });
    render(<AppRoot />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    d.resolve(reviews);
    await screen.findByText('Globex');
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('lists reviews as a ledger with counts in words, sent count, date and at-risk state', async () => {
    mockBridge({ listReviews: () => reviews });
    render(<AppRoot />);
    await screen.findByText('Globex');
    const rows = screen.getAllByRole('row');
    const globex = rows.find((r) => within(r).queryByText('Globex'))!;
    expect(within(globex).getByText('31 supported · 5 policy only · 4 no evidence')).toBeInTheDocument();
    expect(within(globex).getByText('38 answers')).toBeInTheDocument();
    expect(within(globex).getByText('In Progress')).toBeInTheDocument();
    expect(within(globex).getByText('Dec 2, 2026')).toBeInTheDocument(); // the last export, not the Nov 30 creation
    expect(within(globex).queryByText('Nov 30, 2026')).toBeNull();
    expect(within(globex).getByText('Needs review')).toBeInTheDocument();
    const initech = rows.find((r) => within(r).queryByText('Initech'))!;
    expect(within(initech).getByText('Done')).toBeInTheDocument();
    expect(within(initech).getByText('Aug 12, 2026')).toBeInTheDocument();
    expect(within(initech).getByText('None')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(
      ['Customer', 'Issue', 'Issue status', 'Drafted answers', 'Sent', 'Last export', 'At risk', ''],
    );
  });

  it('says so in words when the issue status or the last export is not known', async () => {
    mockBridge({ listReviews: () => [{ ...reviews[0], issueStatus: null, lastExportedAt: undefined }] });
    render(<AppRoot />);
    await screen.findByText('Globex');
    const row = screen.getAllByRole('row').find((r) => within(r).queryByText('Globex'))!;
    expect(within(row).getByText('Not known')).toBeInTheDocument();
    expect(within(row).getByText('None')).toBeInTheDocument(); // the last export; at risk shows the lozenge
  });

  it('shows the empty state when there are no reviews', async () => {
    mockBridge({ listReviews: () => [] });
    render(<AppRoot />);
    expect(await screen.findByText('No reviews yet. Load sample data on Setup to see how it works.')).toBeInTheDocument();
  });

  it('shows a themed one-liner on a resolver error and never the raw error', async () => {
    mockBridge({ listReviews: () => { throw new Error('SQL_TIMEOUT select * from st_review'); } });
    render(<AppRoot />);
    expect(await screen.findByText(REVIEWS_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/SQL_TIMEOUT|select \*/);
  });

  it('opens one review in the full grid and goes back', async () => {
    mockBridge({
      listReviews: () => reviews,
      getGrid: () => ({ review: { id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' }, rows: [gridRow()] }),
    });
    render(<AppRoot />);
    await screen.findByText('Globex');
    fireEvent.click(screen.getAllByRole('button', { name: 'Open grid' })[0]);
    expect(await screen.findByText('Do you encrypt backups?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to reviews' }));
    expect(await screen.findByText('Initech')).toBeInTheDocument();
  });

  it('asks for the review issue first, then opens RecordSent with that review customer', async () => {
    mockBridge({ listReviews: () => reviews });
    render(<AppRoot />);
    fireEvent.click(await screen.findByRole('button', { name: 'Record answers you already sent' }));
    const input = screen.getByLabelText('Which review issue were the answers sent for?');
    fireEvent.change(input, { target: { value: 'deal-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'mock record deal-2 Initech' }));
    expect(await screen.findByText('Globex')).toBeInTheDocument();
  });

  it('backs out of the review issue question without starting a record', async () => {
    mockBridge({ listReviews: () => reviews });
    render(<AppRoot />);
    fireEvent.click(await screen.findByRole('button', { name: 'Record answers you already sent' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Which review issue were the answers sent for?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Record answers you already sent' })).toBeInTheDocument();
  });

  it('says in one sentence how much is watched, and takes at-risk answers to the Changes tab', async () => {
    mockBridge({ listReviews: () => reviews });
    render(<AppRoot />);
    expect(await screen.findByText('StillTrue is watching 58 sent answers across 2 reviews.')).toBeInTheDocument();
    expect(screen.getByText('2 sent answers are at risk because a page or ticket they cite changed.')).toBeInTheDocument();
    const globex = screen.getAllByRole('row').find((r) => within(r).queryByText('Globex'))!;
    expect(within(globex).getByText('2 answers')).toBeInTheDocument(); // the count is a phrase, not a bare number
    fireEvent.click(screen.getByRole('button', { name: 'See the changes' }));
    expect(screen.getByRole('tab', { name: 'Changes' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('changes tab body')).toBeInTheDocument();
  });

  it('shows no at-risk line when nothing is at risk', async () => {
    mockBridge({ listReviews: () => [reviews[1]] });
    render(<AppRoot />);
    expect(await screen.findByText('StillTrue is watching 20 sent answers across 1 review.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See the changes' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/at risk because/);
  });
});

describe('Reviews tab wording', () => {
  it('counts sent answers and at-risk answers in plain sentences', () => {
    expect(watchingLine(reviews)).toBe('StillTrue is watching 58 sent answers across 2 reviews.');
    expect(watchingLine([{ ...reviews[1], sentCount: 1 }])).toBe('StillTrue is watching 1 sent answer across 1 review.');
    expect(watchingLine([])).toBe('Nothing is being watched yet. Export a review, or record answers you already sent.');
    expect(atRiskLine(reviews)).toBe('2 sent answers are at risk because a page or ticket they cite changed.');
    expect(atRiskLine([{ ...reviews[0], atRisk: 1 }])).toBe('1 sent answer is at risk because a page or ticket it cites changed.');
    expect(atRiskLine([reviews[1]])).toBeNull();
  });

  it('says None in words, never a row of zeros, at the row text size', async () => {
    mockBridge({ listReviews: () => [{ ...reviews[1], counts: { supported: 0, policy_only: 0, no_evidence: 0 }, sentCount: 0 }] });
    render(<AppRoot />);
    const row = (await screen.findAllByRole('row')).find((r) => within(r).queryByText('Initech'))!;
    const cellText = (label: string): string => row.querySelector(`[data-label="${label}"]`)!.textContent!;
    expect(cellText('Drafted answers')).toBe('None');
    expect(cellText('Sent')).toBe('None');
    expect(cellText('At risk')).toBe('None');
    expect(row.textContent).not.toMatch(/0 supported|0 answers/);
    // One wording, and no smaller font: an empty cell sets only its color, so it inherits the row's size.
    for (const el of row.querySelectorAll<HTMLElement>('.st-none')) expect(el.style.font).toBe('');
  });

  it('offers Setup from the empty state', async () => {
    mockBridge({
      listReviews: () => [],
      getSetup: () => ({ spaces: [], projectKey: null, dealProjectKey: null, expertMap: [], index: { pages: 0, sections: 0, tickets: 0, at: null }, provider: 'off', sampleLoaded: false }),
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<AppRoot />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Setup' }));
    expect(screen.getByRole('tab', { name: 'Setup' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Nothing is indexed yet.')).toBeInTheDocument();
  });
});
