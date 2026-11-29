// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deferred, mockBridge, resetBridge, type Handler } from '../../../static/ui/src/shared/testing';
import type { Chip, RecordProposal, RecordRowInput } from '../../../src/contracts';
import {
  LOAD_PROPOSALS_ERROR, PARSE_ERROR, PROPOSE_ERROR, RECORD_LIMIT_NOTE, RecordSent, SAVE_ERROR, TEXT_MATCH_BANNER,
} from '../../../static/ui/src/record/RecordSent';

const POLICY: Chip = { kind: 'policy', label: 'Encryption Policy › Backups', href: '/wiki/p/1#backups' };
const WORK: Chip = { kind: 'done_work', label: 'SEC-118 Rotate backup keys', href: '/browse/SEC-118' };

const proposal = (ordinal: number, o: Partial<RecordProposal> = {}): RecordProposal => ({
  ordinal, question: `Question ${ordinal}?`, answer: `Answer ${ordinal}.`, customer: 'Globex', sentOn: '2026-11-20',
  suggestions: [POLICY, WORK], suggestedBy: 'model', error: null, ...o,
});
const rowsOf = (n: number): RecordRowInput[] =>
  Array.from({ length: n }, (_, i) => ({ ordinal: i + 1, question: `Question ${i + 1}?`, answer: `Answer ${i + 1}.`, customer: 'Globex', sentOn: '2026-11-20' }));

function handlers(proposals: RecordProposal[], over: Record<string, Handler> = {}): Record<string, Handler> {
  return {
    parseRecorded: () => ({ rows: rowsOf(proposals.length), warnings: [] }),
    startRecord: () => ({ jobId: 'job-1' }),
    'kit.getJob': () => ({ status: 'done', step: 10, total: 10, message: 'Found sources.' }),
    getRecordProposals: () => proposals,
    saveRecorded: (p) => ({ saved: (p as { rows: { confirmed: Chip[] }[] }).rows.filter((r) => r.confirmed.length > 0).length, unwatched: (p as { rows: { confirmed: Chip[] }[] }).rows.filter((r) => r.confirmed.length === 0).length }),
    ...over,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => resetBridge());

async function paste(text = 'Question 1?\tAnswer 1.') {
  fireEvent.change(screen.getByLabelText('Question and answer sent, one row per line'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Find sources' }));
}

describe('RecordSent', () => {
  it('starts with the hint, the customer and the date defaults, and Find sources disabled until there is text', () => {
    mockBridge({});
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Record answers you already sent' })).toBeInTheDocument();
    expect(screen.getByText(/Paste a block from Excel or Google Sheets/)).toBeInTheDocument();
    expect(screen.getByLabelText('Customer, when a row has none')).toHaveValue('Globex');
    expect((screen.getByLabelText('Sent on, when a row has no date') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/); // today
    expect(screen.getByRole('button', { name: 'Find sources' })).toBeDisabled();
  });

  it('sends the paste with the defaults, shows a skeleton and progress, then one row per proposal', async () => {
    const proposals = [proposal(1), proposal(2), proposal(3)];
    const job = deferred<unknown>();
    const bridge = mockBridge(handlers(proposals, { 'kit.getJob': () => job.promise }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Sent on, when a row has no date'), { target: { value: '2026-11-20' } });
    await paste();
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument(); // skeleton rows in the final layout
    expect(bridge.calls.find((c) => c.key === 'parseRecorded')?.payload).toEqual({
      issueKey: 'DEAL-1', text: 'Question 1?\tAnswer 1.', defaultCustomer: 'Globex', defaultSentOn: '2026-11-20',
    });
    expect(bridge.calls.find((c) => c.key === 'startRecord')?.payload).toEqual({ issueKey: 'DEAL-1', rows: rowsOf(3) });
    job.resolve({ status: 'done', step: 10, total: 10, message: '' });
    expect(await screen.findAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByText('Sent to Globex on Nov 20, 2026')).toHaveLength(3); // the parsed date, on every row
    expect(screen.getByText(RECORD_LIMIT_NOTE)).toBeInTheDocument();
  });

  it('saves nothing until a person clicks: the Save button stays off with no decision', async () => {
    const bridge = mockBridge(handlers([proposal(1), proposal(2)]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    expect(screen.getByRole('button', { name: 'Save to the record' })).toBeDisabled();
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked(); // nothing is pre-confirmed
    fireEvent.click(screen.getByRole('button', { name: 'Save to the record' }));
    expect(bridge.calls.some((c) => c.key === 'saveRecorded')).toBe(false);
  });

  it('confirms the top suggestion for all rows, saves, and says how many are watched', async () => {
    const onClose = vi.fn();
    const bridge = mockBridge(handlers([proposal(1), proposal(2), proposal(3)]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={onClose} />);
    await paste();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm top suggestion for all rows' }));
    expect(screen.getByText('3 answers to watch, 0 not watched, 0 still to decide.')).toBeInTheDocument();
    // Row 3 is switched to "do not watch" instead.
    const row3 = screen.getByRole('listitem', { name: 'Row 3' });
    fireEvent.click(within(row3).getByRole('checkbox', { name: 'No source, do not watch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save to the record' }));
    expect(await screen.findByText('2 answers recorded for Globex. They are watched from now on.')).toBeInTheDocument();
    expect(screen.getByText('1 answer was left unwatched, as you chose.')).toBeInTheDocument();
    expect(bridge.calls.find((c) => c.key === 'saveRecorded')?.payload).toEqual({
      issueKey: 'DEAL-1',
      rows: [{ ordinal: 1, confirmed: [POLICY] }, { ordinal: 2, confirmed: [POLICY] }, { ordinal: 3, confirmed: [] }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledWith(2);
  });

  it('a person can tick a different chip per row', async () => {
    const bridge = mockBridge(handlers([proposal(1)]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done work: SEC-118 Rotate backup keys' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save to the record' }));
    await screen.findByText('1 answer recorded for Globex. It is watched from now on.');
    expect((bridge.calls.find((c) => c.key === 'saveRecorded')?.payload as { rows: unknown[] }).rows).toEqual([{ ordinal: 1, confirmed: [WORK] }]);
  });

  it('at the limit the suggestions are text match only, and the screen says so', async () => {
    mockBridge(handlers([proposal(1, { suggestedBy: 'text_match' }), proposal(2, { suggestedBy: 'text_match' })]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    expect(screen.getByText(TEXT_MATCH_BANNER)).toBeInTheDocument();
    expect(screen.getAllByText(/Suggested by text match/)).toHaveLength(2);
  });

  it('shows no text-match banner when the model made the suggestions', async () => {
    mockBridge(handlers([proposal(1)]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    expect(screen.queryByText(TEXT_MATCH_BANNER)).toBeNull();
  });

  it('shows "Row N has no answer" on the row and leaves that row out of the save', async () => {
    const bridge = mockBridge(handlers([proposal(1), proposal(2, { answer: '', suggestions: [], error: 'Row 2 has no answer' })]));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    expect(screen.getByRole('alert')).toHaveTextContent('Row 2 has no answer');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm top suggestion for all rows' }));
    expect(screen.getByText('1 answer to watch, 0 not watched, 0 still to decide.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save to the record' }));
    await screen.findByText(/recorded for Globex/);
    expect((bridge.calls.find((c) => c.key === 'saveRecorded')?.payload as { rows: unknown[] }).rows).toHaveLength(1);
  });

  it('says plainly when the paste has no rows, and does not start a job', async () => {
    const bridge = mockBridge(handlers([], { parseRecorded: () => ({ rows: [], warnings: ['We did not find any rows in that text.'] }) }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste('???');
    expect(await screen.findByRole('alert')).toHaveTextContent('We did not find any rows in that text.');
    expect(bridge.calls.some((c) => c.key === 'startRecord')).toBe(false);
  });

  it('shows a themed one-liner, never the raw error, when starting fails', async () => {
    mockBridge(handlers([proposal(1)], { startRecord: () => { throw new Error('SQLSTATE 42S02 st_review missing'); } }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    expect(await screen.findByText(PARSE_ERROR)).toBeInTheDocument();
    expect(screen.queryByText(/SQLSTATE/)).toBeNull();
  });

  it('goes back to the paste with the text kept when the job fails', async () => {
    mockBridge(handlers([proposal(1)], { 'kit.getJob': () => ({ status: 'failed', step: 2, total: 10, message: 'x' }) }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste('Question 1?\tAnswer 1.');
    expect(await screen.findByText(PROPOSE_ERROR)).toBeInTheDocument();
    expect(screen.getByLabelText('Question and answer sent, one row per line')).toHaveValue('Question 1?\tAnswer 1.');
  });

  it('shows a skeleton while the suggestions load, and a themed error with a retry when they fail', async () => {
    let attempts = 0;
    mockBridge(handlers([proposal(1)], { getRecordProposals: () => { attempts += 1; if (attempts === 1) throw new Error('boom'); return [proposal(1)]; } }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    expect(await screen.findByText(LOAD_PROPOSALS_ERROR)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
  });

  it('keeps the choices and offers a retry when saving fails', async () => {
    let saves = 0;
    mockBridge(handlers([proposal(1)], { saveRecorded: () => { saves += 1; if (saves === 1) throw new Error('boom'); return { saved: 1, unwatched: 0 }; } }));
    render(<RecordSent issueKey="DEAL-1" customer="Globex" onClose={() => undefined} />);
    await paste();
    await screen.findAllByRole('listitem');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Policy: Encryption Policy › Backups' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save to the record' }));
    expect(await screen.findByText(SAVE_ERROR)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Policy: Encryption Policy › Backups' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('1 answer recorded for Globex. It is watched from now on.')).toBeInTheDocument());
  });

  it('Cancel closes without saving', () => {
    const onClose = vi.fn();
    const bridge = mockBridge({});
    render(<RecordSent issueKey="DEAL-1" customer={null} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledWith(0);
    expect(bridge.calls).toHaveLength(0);
  });
});
