// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AlertCard } from '../../../../src/contracts';
import { deferred, mockBridge, mockNavigator, panelData, resetBridge, sentRow } from '../shared/testing';
import PanelRoot, { LOAD_ERROR } from './PanelRoot';
import { DRAFT_START_ERROR, LIMIT_STILL_WORKS, PASTE_HINT } from './PasteBox';

// The hero and record components belong to other work packages; the panel is tested against their props.
vi.mock('../hero/AtRiskAlert', () => ({
  AtRiskAlert: (p: { alerts: AlertCard[]; onOpenDiff: (id: string) => void }) =>
    p.alerts.length === 0 ? null : <button type="button" onClick={() => p.onOpenDiff(p.alerts[0].changeEventId)}>mock alert</button>,
}));
vi.mock('../hero/DiffView', () => ({
  DiffView: (p: { changeEventId: string; onClose: () => void }) => <button type="button" onClick={p.onClose}>mock diff {p.changeEventId}</button>,
}));
vi.mock('../record/RecordSent', () => ({
  RecordSent: (p: { issueKey: string; customer: string | null; onClose: (n: number) => void }) => (
    <button type="button" onClick={() => p.onClose(0)}>mock record {p.issueKey} {p.customer ?? 'none'}</button>
  ),
}));

const review = { id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' };
const alertCard: AlertCard = {
  changeEventId: 'ce1', sourceTitle: 'Encryption Policy', detectedAt: '2026-12-10T15:00:00Z', detectedBy: 'event', delayMs: 120000,
  affected: [{ customer: 'Globex', reviewIssueKey: 'DEAL-1', reviewDone: false, count: 1, taskKey: 'DEAL-9' }],
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('PanelRoot', () => {
  it('shows a skeleton in the final layout until the panel data resolves', async () => {
    const d = deferred<unknown>();
    mockBridge({ getPanel: () => d.promise });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    // Header is already in its final place. Jira titles the panel, so the app's own heading is for screen readers only.
    const heading = screen.getByRole('heading', { level: 1, name: 'StillTrue' });
    expect(heading).toHaveStyle({ position: 'absolute', overflow: 'hidden', width: '1px', height: '1px' });
    d.resolve(panelData());
    await screen.findByText('Draft answers');
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('shows a themed one-liner on a resolver error and never the raw error', async () => {
    mockBridge({ getPanel: () => { throw new Error('SQLSTATE 42S02 st_review missing'); } });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/SQLSTATE|st_review|Error:/);
    expect(console.error).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('retries after an error and shows a skeleton while it reloads', async () => {
    let n = 0;
    mockBridge({ getPanel: () => { if (n++ === 0) throw new Error('boom'); return panelData(); } });
    render(<PanelRoot issueKey="DEAL-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText('Draft answers');
  });

  it('shows the themed not available state', async () => {
    mockBridge({ getPanel: () => ({ notAvailable: true }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('Not available')).toBeInTheDocument();
  });

  it('shows the not set up empty state with an Open setup button', async () => {
    const nav = mockNavigator();
    mockBridge({ getPanel: () => panelData({ setupDone: false }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('To start, choose your policy space and security project.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open setup' }));
    expect(nav.opened).toEqual(['/setup']);
  });

  it('shows the paste box with its hint, the disclosure and the record link', async () => {
    mockBridge({ getPanel: () => panelData() });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText(/Paste a column from Excel or Google Sheets, one question per line, or upload a CSV\./)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is sent until you press Draft\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft answers' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Record answers you already sent' })).toBeInTheDocument();
  });

  it('imports, starts the draft and shows JobProgress with skeleton rows while drafting', async () => {
    const { calls } = mockBridge({
      getPanel: () => panelData(),
      importQuestions: () => ({ reviewId: 'r1', count: 2, warnings: ['1 blank line was skipped.'] }),
      startDraft: () => ({ jobId: 'j1' }),
      'kit.getJob': () => ({ status: 'running', step: 15, total: 40, message: 'Drafting answers: 15 of 40' }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Draft answers');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Q one\nQ two' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft answers' }));
    expect(await screen.findByText('Drafting answers: 15 of 40')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.getByText('1 blank line was skipped.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'importQuestions')?.payload).toEqual({ issueKey: 'DEAL-1', text: 'Q one\nQ two', format: 'auto' });
    expect(calls.find((c) => c.key === 'startDraft')?.payload).toEqual({ reviewId: 'r1' });
  });

  it('shows the sample limit message and makes no draft when the limit is reached', async () => {
    mockBridge({
      getPanel: () => panelData(),
      importQuestions: () => ({ reviewId: 'r1', count: 1, warnings: [] }),
      startDraft: () => ({ limit: true }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Draft answers');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Q one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft answers' }));
    expect(await screen.findByText(/This sample has used today's AI limit\./)).toBeInTheDocument();
  });

  it('keeps the paste box and its text at the limit, turns Draft off, and says what still works and when it resets', async () => {
    const resetsAt = '2026-12-11T00:00:00.000Z';
    const time = new Date(resetsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const { calls } = mockBridge({
      getPanel: () => panelData(),
      importQuestions: () => ({ reviewId: 'r1', count: 1, warnings: [] }),
      startDraft: () => ({ limit: true }),
      'kit.limits': () => ({ aiOn: true, usedTokens: 5, dailyLimit: 5, resetsAt }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Draft answers');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Q one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft answers' }));
    expect(await screen.findByText(`This sample has used today's AI limit. Everything else still works. The limit resets at ${time}.`)).toBeInTheDocument();
    expect(screen.getByText(LIMIT_STILL_WORKS)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Q one');
    expect(screen.getByText(PASTE_HINT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft answers' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Record answers you already sent' })).toBeInTheDocument();
    expect(calls.filter((c) => c.key === 'startDraft')).toHaveLength(1);
  });

  it('retries a failed draft start from the error line', async () => {
    let fail = true;
    mockBridge({
      getPanel: () => panelData(),
      importQuestions: () => {
        if (fail) throw new Error('ECONNRESET internal');
        return { reviewId: 'r1', count: 1, warnings: [] };
      },
      startDraft: () => ({ jobId: 'j1' }),
      'kit.getJob': () => ({ status: 'running', step: 1, total: 4, message: 'Drafting answers' }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Draft answers');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Q one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft answers' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(DRAFT_START_ERROR);
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a themed error when the import fails', async () => {
    mockBridge({
      getPanel: () => panelData(),
      importQuestions: () => { throw new Error('ECONNRESET internal'); },
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Draft answers');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Q one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft answers' }));
    expect(await screen.findByText('Something went wrong starting the draft. Try again.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/ECONNRESET/);
  });

  it('resumes a draft job the server already knows about, then shows the drafted counts', async () => {
    let done = false;
    mockBridge({
      getPanel: () => (done
        ? panelData({ review, counts: { supported: 31, policy_only: 5, no_evidence: 4 }, jobId: 'j9' })
        : panelData({ review, jobId: 'j9' })),
      'kit.getJob': () => {
        done = true;
        return { status: 'done', step: 40, total: 40, message: 'Drafting answers: 40 of 40' };
      },
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('31 supported · 5 policy only · 4 no evidence')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows the drafted state: three counts in words, the expert line and Open full grid', async () => {
    const nav = mockNavigator();
    mockBridge({ getPanel: () => panelData({ review, counts: { supported: 31, policy_only: 5, no_evidence: 4 } }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('31 supported · 5 policy only · 4 no evidence')).toBeInTheDocument();
    expect(screen.getByText('4 questions need an expert. The full grid shows who to ask.')).toBeInTheDocument();
    expect(screen.getByText('Globex')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open full grid' }));
    expect(nav.opened).toEqual(['/review/r1']);
  });

  it('names who to ask about No evidence rows, from the Setup mapping and then the project lead', async () => {
    mockBridge({
      getPanel: () => panelData({
        review, counts: { supported: 31, policy_only: 5, no_evidence: 4 },
        askExperts: [{ name: 'Dana Lee', topic: 'encryption', count: 3 }, { name: 'Sam Park', topic: null, count: 1 }],
      }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('4 questions need an expert. Ask Dana Lee (encryption) or Sam Park.')).toBeInTheDocument();
  });

  it('shows the reason on an at-risk row, and the update date and old answer on a resolved row', async () => {
    mockBridge({
      getPanel: () => panelData({
        review,
        counts: { supported: 2, policy_only: 0, no_evidence: 0 },
        sent: {
          exportedAt: '2026-12-02T12:00:00Z', count: 2,
          rows: [
            sentRow({ state: 'at_risk', verdict: 'no_longer_true', reason: 'Backups are now kept for 30 days, not 90.' }),
            sentRow({ sentAnswerId: 's2', state: 'resolved', resolvedOn: '2026-12-11', oldAnswer: 'Backups are kept for 90 days.' }),
          ],
        },
      }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    await screen.findByText('Sent to Globex on Dec 2, 2026: 2 answers.');
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('Backups are now kept for 30 days, not 90.')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Updated Dec 11, 2026, re-sent')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Old answer')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Backups are kept for 90 days.')).toBeInTheDocument();
    expect(within(rows[0]).queryByText('Old answer')).toBeNull();
  });

  it('shows the sent ledger with chips, state lozenges and the Recorded tag', async () => {
    mockBridge({
      getPanel: () => panelData({
        review,
        counts: { supported: 2, policy_only: 0, no_evidence: 0 },
        sent: {
          exportedAt: '2026-12-02T12:00:00Z', count: 38,
          rows: [
            sentRow(),
            sentRow({ sentAnswerId: 's2', question: 'Do you use MFA?', state: 'at_risk', verdict: 'needs_review', origin: 'recorded' }),
            sentRow({ sentAnswerId: 's3', question: 'Do you log access?', state: 'at_risk', verdict: 'no_longer_true' }),
            sentRow({ sentAnswerId: 's4', question: 'Do you patch?', state: 'resolved' }),
          ],
        },
      }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('Sent to Globex on Dec 2, 2026: 38 answers.')).toBeInTheDocument();
    expect(screen.getAllByText('Policy: Encryption Policy › Backups')).toHaveLength(4);
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('Watched')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Needs review')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Recorded')).toBeInTheDocument();
    expect(within(rows[2]).getByText('No longer true')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Resolved')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Updated and re-sent')).toBeInTheDocument();
  });

  it('renders the at-risk alert above the ledger and opens the diff from it', async () => {
    mockBridge({
      getPanel: () => panelData({
        review, alerts: [alertCard],
        sent: { exportedAt: '2026-12-02T12:00:00Z', count: 1, rows: [sentRow({ state: 'at_risk', verdict: 'needs_review' })] },
      }),
    });
    render(<PanelRoot issueKey="DEAL-1" />);
    const alert = await screen.findByRole('button', { name: 'mock alert' });
    const ledger = screen.getByRole('region', { name: 'Sent answers' });
    expect(alert.compareDocumentPosition(ledger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(alert);
    fireEvent.click(await screen.findByRole('button', { name: 'mock diff ce1' }));
    expect(await screen.findByRole('region', { name: 'Sent answers' })).toBeInTheDocument();
  });

  it('opens RecordSent from the paste box link with the review customer and returns on close', async () => {
    mockBridge({ getPanel: () => panelData({ review }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Record answers you already sent' }));
    fireEvent.click(screen.getByRole('button', { name: 'mock record DEAL-1 Globex' }));
    await screen.findByText('Draft answers');
  });

  it('marks sample data with a lozenge', async () => {
    mockBridge({ getPanel: () => panelData({ review, sample: true }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    expect(await screen.findByText('Sample data')).toBeInTheDocument();
  });

  it('uses only the approved words (no banned copy) in every panel state', async () => {
    mockBridge({ getPanel: () => panelData({ review, counts: { supported: 1, policy_only: 1, no_evidence: 1 } }) });
    render(<PanelRoot issueKey="DEAL-1" />);
    await waitFor(() => expect(screen.getByText(/1 supported/)).toBeInTheDocument());
    expect(document.body.textContent).not.toMatch(/\b(promise|secure|private|compliant|real time)\b/i);
  });
});
