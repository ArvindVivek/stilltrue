// @vitest-environment happy-dom
import { deferred, mockBridge, resetBridge, type Handler } from '../../../static/ui/src/shared/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ProofView } from '../../../src/contracts';
import { PROOF_LOAD_ERROR, PROOF_NEVER_RUN, PROOF_RUN_FAILED, PROOF_START_ERROR, ProofRunTab } from '../../../static/ui/src/hero/ProofRunTab';
import { PROOF_DAILY_REFUSED } from '../../../static/ui/src/hero/heroText';
import { accentElements, expectCopyRules, expectNoAccentOnStates, expectNoRawError, proofView } from './helpers';

function runButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Run the proof' });
}

/** Start buttons stay disabled until the page has asked whether a job is still running from before a reload (C21). */
async function clickWhenReady(el: () => HTMLElement): Promise<void> {
  await waitFor(() => expect(el()).toBeEnabled());
  fireEvent.click(el());
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('ProofRunTab', () => {
  it('shows skeleton receipt rows with the start control in place while loading', async () => {
    const d = deferred<ProofView | null>();
    mockBridge({ getProofRun: () => d.promise });
    render(<ProofRunTab />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
    expect(screen.getByText('2 runs per site per day.')).toBeInTheDocument();
    d.resolve(null);
    expect(await screen.findByText(PROOF_NEVER_RUN)).toBeInTheDocument();
    expect(runButton()).not.toBeDisabled();
  });

  it('shows the never-run state', async () => {
    mockBridge({ getProofRun: () => null });
    render(<ProofRunTab />);
    expect(await screen.findByText(PROOF_NEVER_RUN)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expectCopyRules();
  });

  it('renders the receipt: counts as sentences, baselines in words, times, cost and every case', async () => {
    mockBridge({ getProofRun: () => proofView() });
    render(<ProofRunTab />);
    expect(await screen.findByText('Flagged 17 of 18 real changes, including 4 of 4 edits elsewhere on the cited page.')).toBeInTheDocument();
    expect(screen.getByText('112 of 118 claims were backed by a correct source.')).toBeInTheDocument();
    expect(screen.getByText('9 of 10 questions with no evidence were correctly answered No evidence.')).toBeInTheDocument();
    expect(screen.getByText('6 of 6 cosmetic edits were cleared as Wording only.')).toBeInTheDocument();
    expect(screen.getByText('Flagged 4 of 4 finished tickets that were reopened.')).toBeInTheDocument();
    expect(screen.getByText('Compared with simpler checks (plain rules, no AI, on the same 24 changes):')).toBeInTheDocument();
    expect(screen.getByText('Flag any edit: flagged 18 of 18 real changes, but also flagged 6 of 6 cosmetic edits.')).toBeInTheDocument();
    expect(screen.getByText('Watch just the cited sentence: flagged 14 of 18 real changes and caught 0 of 4 edits elsewhere on the page.')).toBeInTheDocument();
    expect(screen.getByText('Time to flag a real change (ticket events): median 2 min 10 s, worst 3 min 40 s, over 12 changes.')).toBeInTheDocument();
    expect(screen.queryByText(/hourly check\)/)).toBeNull(); // a source with no measured changes is left out
    expect(screen.getByText('Draft time, before human review: 3.1 s per question.')).toBeInTheDocument();
    expect(screen.getByText('Cost of this run: $0.63.')).toBeInTheDocument();
    expect(screen.getByText('2 runs per site per day. A run costs about $0.63 of AI use.')).toBeInTheDocument();
    expect(screen.getByText(/^Run on .+\.$/)).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Each case: 2 of 3 cases passed' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Cases' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Case', 'Expected', 'Got', 'Result']);
    const fail = within(table).getByRole('row', { name: 'Retention cut to 30 days' });
    expect(within(fail).getByText('Fail')).toBeInTheDocument();
    expect(within(fail).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Retention cut to 30 days', 'Needs review', 'Wording only', 'Fail']);
    // On a phone the header row is hidden, so the two verdict cells carry their own labels.
    expect(within(fail).getAllByRole('cell').map((c) => c.getAttribute('data-label'))).toEqual([null, 'Expected', 'Got', null]);
    expect(within(table).getAllByText('Pass')).toHaveLength(2);
    expectCopyRules();
    expectNoAccentOnStates();
  });

  it('shows a themed one-liner on a load error, never the raw error, and retries', async () => {
    let n = 0;
    mockBridge({ getProofRun: () => { if (n++ === 0) throw new Error('SQLSTATE 42S02 st_proof_run'); return null; } });
    render(<ProofRunTab />);
    expect(await screen.findByText(PROOF_LOAD_ERROR)).toBeInTheDocument();
    expectNoRawError();
    expectNoAccentOnStates();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(PROOF_NEVER_RUN)).toBeInTheDocument();
  });

  it('runs the proof with progress and skeleton rows, then shows the new receipt without the old one flashing back', async () => {
    let ran = false;
    const job = deferred<unknown>();
    const bridge = mockBridge({
      getProofRun: () => (ran ? proofView({ costCents: 71 }) : proofView()),
      startProofRun: () => ({ jobId: 'proof-1' }),
      'kit.getJob': () => job.promise,
    });
    render(<ProofRunTab />);
    await screen.findByText('Cost of this run: $0.63.');
    await clickWhenReady(runButton);
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText('Cost of this run: $0.63.')).toBeNull();
    expect(runButton()).toBeDisabled();
    expectNoAccentOnStates();
    ran = true;
    job.resolve({ status: 'done', step: 4, total: 4, message: 'Done' });
    expect(await screen.findByText('Cost of this run: $0.71.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(bridge.calls.map((c) => c.key)).toEqual(['getProofRun', 'resumeJob', 'startProofRun', 'kit.getJob', 'getProofRun']);
  });

  it('disables the start button with a plain reason when today\'s 2 runs are used', async () => {
    mockBridge({ getProofRun: () => proofView(), startProofRun: () => ({ refused: 'daily_limit' }) });
    render(<ProofRunTab />);
    await screen.findByText('Cost of this run: $0.63.');
    await clickWhenReady(runButton);
    expect(await screen.findByText(PROOF_DAILY_REFUSED)).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
    expect(screen.getByText('Cost of this run: $0.63.')).toBeInTheDocument(); // the last result stays
    expectCopyRules();
  });

  it('disables the start button with a plain reason at the AI cap', async () => {
    mockBridge({ getProofRun: () => null, startProofRun: () => ({ limit: true }) });
    render(<ProofRunTab />);
    await screen.findByText(PROOF_NEVER_RUN);
    await clickWhenReady(runButton);
    expect(await screen.findByText(/This sample has used today's AI limit\. Everything else still works\./)).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it('says so in one line when the run cannot start or does not finish', async () => {
    let n = 0;
    const handlers: Record<string, Handler> = {
      getProofRun: () => null,
      startProofRun: () => { if (n++ === 0) throw new Error('kit enqueue failed'); return { jobId: 'proof-2' }; },
      'kit.getJob': () => ({ status: 'failed', step: 2, total: 4, message: 'Error: provider_error' }),
    };
    mockBridge(handlers);
    render(<ProofRunTab />);
    await screen.findByText(PROOF_NEVER_RUN);
    await clickWhenReady(runButton);
    expect(await screen.findByText(PROOF_START_ERROR)).toBeInTheDocument();
    await clickWhenReady(runButton);
    expect(await screen.findByText(PROOF_RUN_FAILED)).toBeInTheDocument();
    expect(screen.getByText(PROOF_NEVER_RUN)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/kit enqueue|provider_error/);
  });

  it('puts the accent on the primary button and nowhere else', async () => {
    mockBridge({ getProofRun: () => proofView() });
    render(<ProofRunTab />);
    await screen.findByText('Cost of this run: $0.63.');
    const accented = accentElements();
    expect(accented).toEqual([runButton()]); // positive control: the DOM keeps var(--st-accent) in inline styles
  });
});
