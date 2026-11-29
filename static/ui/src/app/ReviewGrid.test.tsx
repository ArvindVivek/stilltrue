// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deferred, gridRow, mockBridge, mockNavigator, resetBridge } from '../shared/testing';
import { setFileSaver } from '../shared/format';
import { GRID_LOAD_ERROR, GRID_SAVE_ERROR, ReviewGrid } from './ReviewGrid';

const review = { id: 'r1', customer: 'Globex', issueKey: 'DEAL-1' };
const rows = [
  gridRow({ answerId: 'a1', ordinal: 1, status: 'supported' }),
  gridRow({ answerId: 'a2', ordinal: 2, question: 'Do you use MFA?', status: 'policy_only', final: 'MFA on admin consoles.', draft: 'MFA on admin consoles.',
    dropped: [{ text: 'MFA on all servers', reason: 'the cited text does not say this' }],
    chips: [{ kind: 'policy', label: 'Access Control › MFA', href: 'https://example.atlassian.net/wiki/p/2#mfa' }] }),
  gridRow({ answerId: 'a3', ordinal: 3, question: 'Do you hold ISO 27001?', status: 'no_evidence', final: '', draft: '', chips: [], askExpert: 'Dana Lee' }),
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mockNavigator();
});
afterEach(() => {
  resetBridge();
  setFileSaver(null);
});

describe('ReviewGrid', () => {
  it('shows ten skeleton rows in the grid layout until the grid loads', async () => {
    const d = deferred<unknown>();
    mockBridge({ getGrid: () => d.promise });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const sk = screen.getByRole('status', { name: 'Loading' });
    expect(sk.children).toHaveLength(10);
    d.resolve({ review, rows });
    await screen.findByText('Do you use MFA?');
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('shows a themed error and no raw text when the grid cannot load', async () => {
    mockBridge({ getGrid: () => { throw new Error('KVS timeout at resolver.ts:44'); } });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    expect(await screen.findByText(GRID_LOAD_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/KVS|resolver\.ts/);
  });

  it('shows the empty state when the review has no questions', async () => {
    mockBridge({ getGrid: () => ({ review, rows: [] }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    expect(await screen.findByText('No questions yet. Paste them on the review issue.')).toBeInTheDocument();
  });

  it('shows the legend, status words, chips, removed claims and the expert to ask', async () => {
    mockBridge({ getGrid: () => ({ review, rows }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    await screen.findByText('Do you use MFA?');
    const legend = screen.getByRole('list', { name: 'Status legend' });
    for (const w of ['Supported', 'Policy only', 'No evidence']) expect(within(legend).getByText(w)).toBeInTheDocument();
    expect(screen.getByText('Done work: SEC-118 Rotate backup keys')).toBeInTheDocument();
    expect(screen.getByText('Policy: Access Control › MFA')).toBeInTheDocument();
    expect(screen.getByText('MFA on all servers').tagName).toBe('S');
    expect(screen.getByText(/Removed: the cited text does not say this/)).toBeInTheDocument();
    expect(screen.getByText('No evidence found. Ask Dana Lee.')).toBeInTheDocument();
    expect(screen.getByText('Export records what you send to Globex, so StillTrue can warn you if it changes.')).toBeInTheDocument();
  });

  it('edits the final text, saves it on blur, and approves the saved answer', async () => {
    const { calls } = mockBridge({
      getGrid: () => ({ review, rows }),
      saveAnswer: () => ({ ok: true }),
      approve: (p) => ({ approved: (p as { answerIds: string[] }).answerIds.length }),
    });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const box = await screen.findByRole('textbox', { name: 'Answer 1' });
    fireEvent.change(box, { target: { value: 'Backups are encrypted with AES-256.' } });
    fireEvent.blur(box);
    await waitFor(() => expect(calls.find((c) => c.key === 'saveAnswer')?.payload).toEqual({ answerId: 'a1', finalText: 'Backups are encrypted with AES-256.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve answer 1' }));
    await waitFor(() => expect(calls.find((c) => c.key === 'approve')?.payload).toEqual({ answerIds: ['a1'] }));
    await waitFor(() => expect(screen.getAllByText('Approved')).toHaveLength(1));
  });

  it('saves a pending edit before approving it', async () => {
    const { calls } = mockBridge({
      getGrid: () => ({ review, rows }),
      saveAnswer: () => ({ ok: true }),
      approve: () => ({ approved: 1 }),
    });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const box = await screen.findByRole('textbox', { name: 'Answer 1' });
    fireEvent.change(box, { target: { value: 'Edited.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve answer 1' }));
    await screen.findByText('Approved');
    expect(calls.map((c) => c.key).filter((k) => k !== 'getGrid')).toEqual(['saveAnswer', 'approve']);
  });

  it('does not allow approving an empty No evidence answer', async () => {
    mockBridge({ getGrid: () => ({ review, rows }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    await screen.findByText('Do you hold ISO 27001?');
    expect(screen.getByRole('button', { name: 'Approve answer 3' })).toBeDisabled();
  });

  it('approves all supported answers and only those', async () => {
    const { calls } = mockBridge({ getGrid: () => ({ review, rows }), approve: () => ({ approved: 1 }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    await screen.findByText('Do you use MFA?');
    fireEvent.click(screen.getByRole('button', { name: 'Approve all supported' }));
    await screen.findByText('Approved');
    expect(calls.find((c) => c.key === 'approve')?.payload).toEqual({ answerIds: ['a1'] });
  });

  it('approves the selected answers', async () => {
    const { calls } = mockBridge({ getGrid: () => ({ review, rows }), approve: () => ({ approved: 1 }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    await screen.findByText('Do you use MFA?');
    expect(screen.getByRole('button', { name: 'Approve selected' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select answer 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve selected' }));
    await screen.findByText('Approved');
    expect(calls.find((c) => c.key === 'approve')?.payload).toEqual({ answerIds: ['a2'] });
  });

  it('exports CSV and TSV through the resolver and saves the file', async () => {
    const saved: { name: string; content: string; mime: string }[] = [];
    setFileSaver((name, content, mime) => void saved.push({ name, content, mime }));
    const { calls } = mockBridge({
      getGrid: () => ({ review, rows }),
      exportReview: (p) => ({ fileName: `globex.${(p as { format: string }).format}`, content: 'a,b', sentCount: 2 }),
    });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    await screen.findByText('Do you use MFA?');
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('Exported 2 answers to globex.csv. StillTrue now watches them for changes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Export TSV' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[0]).toEqual({ name: 'globex.csv', content: 'a,b', mime: 'text/csv' });
    expect(saved[1].mime).toBe('text/tab-separated-values');
    expect(calls.filter((c) => c.key === 'exportReview').map((c) => c.payload)).toEqual([
      { reviewId: 'r1', format: 'csv' }, { reviewId: 'r1', format: 'tsv' },
    ]);
  });

  it('shows a themed one-liner when saving fails, never the raw error', async () => {
    mockBridge({
      getGrid: () => ({ review, rows }),
      saveAnswer: () => { throw new Error('FORBIDDEN st_answer update'); },
    });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const box = await screen.findByRole('textbox', { name: 'Answer 1' });
    fireEvent.change(box, { target: { value: 'x' } });
    fireEvent.blur(box);
    expect(await screen.findByText(GRID_SAVE_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/FORBIDDEN|st_answer/);
  });

  it('retries the failed save from the error line and clears it when the save goes through', async () => {
    let fail = true;
    const { calls } = mockBridge({
      getGrid: () => ({ review, rows }),
      saveAnswer: () => {
        if (fail) throw new Error('FORBIDDEN st_answer update');
        return { ok: true };
      },
    });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const box = await screen.findByRole('textbox', { name: 'Answer 1' });
    fireEvent.change(box, { target: { value: 'Edited answer' } });
    fireEvent.blur(box);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(GRID_SAVE_ERROR);
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    const saves = calls.filter((c) => c.key === 'saveAnswer');
    expect(saves).toHaveLength(2);
    expect(saves[1].payload).toEqual({ answerId: 'a1', finalText: 'Edited answer' });
  });

  it('sums the review up in one sentence and counts the approved answers', async () => {
    mockBridge({ getGrid: () => ({ review, rows }), approve: () => ({ approved: 1 }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    expect(await screen.findByText('3 answers: 1 supported · 1 policy only · 1 no evidence.')).toBeInTheDocument();
    expect(screen.getByText('0 of 3 approved')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve answer 1' }));
    expect(await screen.findByText('1 of 3 approved')).toBeInTheDocument();
  });

  it('keeps the frame, legend and column headers on screen while the answers load', () => {
    mockBridge({ getGrid: () => deferred<unknown>().promise });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    const legend = screen.getByRole('list', { name: 'Status legend' });
    for (const w of ['Supported', 'Policy only', 'No evidence']) expect(within(legend).getByText(w)).toBeInTheDocument();
    for (const h of ['Question', 'Answer', 'Status', 'Sources', 'Approve']) expect(screen.getByText(h)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to reviews' })).toBeInTheDocument();
  });

  it('names the review and opens its issue from the empty state', async () => {
    const nav = mockNavigator();
    mockBridge({ getGrid: () => ({ review, rows: [] }) });
    render(<ReviewGrid reviewId="r1" onBack={() => undefined} />);
    expect(await screen.findByRole('heading', { name: 'Globex (DEAL-1)' })).toBeInTheDocument();
    expect(screen.getAllByText(/No questions yet/)).toHaveLength(1); // said once, not in the title and the body
    fireEvent.click(screen.getByRole('button', { name: 'Open DEAL-1' }));
    expect(nav.links).toEqual(['/browse/DEAL-1']);
  });

  it('goes back to the reviews list', async () => {
    const onBack = vi.fn();
    mockBridge({ getGrid: () => ({ review, rows }) });
    render(<ReviewGrid reviewId="r1" onBack={onBack} />);
    await screen.findByText('Do you use MFA?');
    fireEvent.click(screen.getByRole('button', { name: 'Back to reviews' }));
    expect(onBack).toHaveBeenCalled();
  });
});
