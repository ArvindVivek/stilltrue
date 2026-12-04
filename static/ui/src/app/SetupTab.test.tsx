// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { SetupData } from '../../../../src/contracts';
import { deferred, mockBridge, resetBridge } from '../shared/testing';
import SetupTab, { DONE_NOTE, JOB_FAILED, SETUP_LOAD_ERROR, SETUP_SAVE_ERROR } from './SetupTab';

/** Start buttons stay disabled until the page has asked whether a job is still running from before a reload (C21). */
async function clickWhenReady(el: () => HTMLElement): Promise<void> {
  await waitFor(() => expect(el()).toBeEnabled());
  fireEvent.click(el());
}

const setup: SetupData = {
  spaces: ['NWSEC'], projectKey: 'SEC', dealProjectKey: 'DEAL', expertMap: [{ keyword: 'encryption', accountId: 'acc-1', displayName: 'Sam Okafor' }],
  index: { pages: 12, sections: 61, tickets: 30, at: new Date(Date.now() - 2 * 60000).toISOString() }, provider: 'claude', sampleLoaded: false,
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('SetupTab', () => {
  it('shows a skeleton until Setup loads', async () => {
    const d = deferred<unknown>();
    mockBridge({ getSetup: () => d.promise });
    render(<SetupTab />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    d.resolve(setup);
    await screen.findByText('Save setup');
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('shows a themed one-liner when Setup cannot load', async () => {
    mockBridge({ getSetup: () => { throw new Error('403 Forbidden /rest/api/3/project'); } });
    render(<SetupTab />);
    expect(await screen.findByText(SETUP_LOAD_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/403|rest\/api/);
  });

  it('shows index status, the Done explanation, the provider in words and the Anthropic disclosure', async () => {
    mockBridge({ getSetup: () => setup, 'kit.limits': () => ({ aiOn: true, usedTokens: 156_000, dailyLimit: 1_300_000, resetsAt: '2026-12-11T00:00:00Z' }) });
    // The kit shows the reset in the viewer's local time, so the expected text uses the same formatting.
    const resetsAt = new Date('2026-12-11T00:00:00Z').toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    render(<SetupTab />);
    expect(await screen.findByText('Indexed 12 pages (61 sections) and 30 tickets, 2 min ago.')).toBeInTheDocument();
    expect(screen.getByText(DONE_NOTE)).toBeInTheDocument();
    expect(screen.getByText("Drafts are written by Anthropic's Claude.")).toBeInTheDocument();
    expect(screen.getByText(/sends each question and the text of up to 6 matching policy sections/)).toBeInTheDocument();
    expect(await screen.findByText(`AI used today: 12% of today's limit. Resets at ${resetsAt}.`)).toBeInTheDocument();
  });

  it('saves the edited setup with trimmed values and the expert mapping', async () => {
    const { calls } = mockBridge({
      getSetup: () => setup, saveSetup: () => setup, searchUsers: () => [{ accountId: 'acc-2', displayName: 'Dana Lee' }],
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<SetupTab />);
    const spaces = await screen.findByLabelText(/Policy spaces/);
    fireEvent.change(spaces, { target: { value: 'NWSEC, POL ' } });
    fireEvent.change(screen.getByLabelText(/Security project/), { target: { value: ' SEC2 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add a topic' }));
    fireEvent.change(screen.getByLabelText('Topic word 2'), { target: { value: 'backup' } });
    // The person is picked by name; the account id is what gets saved.
    fireEvent.change(screen.getByLabelText('Person 2'), { target: { value: 'dana' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Dana Lee' }, { timeout: 3000 }));
    expect(screen.getByRole('button', { name: 'Person 2: Dana Lee. Change' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a topic' })); // a blank row is dropped on save
    fireEvent.click(screen.getByRole('button', { name: 'Save setup' }));
    expect(await screen.findByText('Setup saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'saveSetup')?.payload).toEqual({
      spaces: ['NWSEC', 'POL'], projectKey: 'SEC2', dealProjectKey: 'DEAL',
      expertMap: [{ keyword: 'encryption', accountId: 'acc-1' }, { keyword: 'backup', accountId: 'acc-2' }],
    });
  });

  it('shows each person by name, never the account id, and says so when Jira no longer knows the person', async () => {
    const gone: SetupData = { ...setup, expertMap: [...setup.expertMap, { keyword: 'hosting', accountId: '712020:6c0c2a1e-93d1-4a7e', displayName: null }] };
    mockBridge({ getSetup: () => gone, 'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }) });
    render(<SetupTab />);
    expect(await screen.findByRole('button', { name: 'Person 1: Sam Okafor. Change' })).toHaveTextContent('Sam Okafor');
    expect(screen.getByRole('button', { name: 'Person 2: Person not found. Change' })).toHaveTextContent('Person not found');
    expect(document.body.textContent).not.toMatch(/acc-1|712020/);
    expect(document.body.innerHTML).not.toMatch(/acc-1|712020/); // not in a title or a label either
  });

  it('keeps a row a person was not picked for out of the save, and a row whose person Jira lost in it', async () => {
    const gone: SetupData = { ...setup, expertMap: [{ keyword: 'hosting', accountId: 'acc-gone', displayName: null }] };
    const { calls } = mockBridge({ getSetup: () => gone, saveSetup: () => gone, 'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }) });
    render(<SetupTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Add a topic' }));
    fireEvent.change(screen.getByLabelText('Topic word 2'), { target: { value: 'backup' } }); // a word with no person
    fireEvent.click(screen.getByRole('button', { name: 'Save setup' }));
    expect(await screen.findByText('Setup saved.')).toBeInTheDocument();
    expect((calls.find((c) => c.key === 'saveSetup')?.payload as { expertMap: unknown }).expertMap).toEqual([{ keyword: 'hosting', accountId: 'acc-gone' }]);
  });

  it('shows a themed one-liner when saving fails', async () => {
    mockBridge({ getSetup: () => setup, saveSetup: () => { throw new Error('PERMISSION_DENIED admin only'); }, 'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }) });
    render(<SetupTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Save setup' }));
    expect(await screen.findByText(SETUP_SAVE_ERROR)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/PERMISSION_DENIED/);
  });

  it('after a reload, shows a running sample load in the section that started it', async () => {
    const job = deferred<unknown>();
    mockBridge({
      getSetup: () => setup,
      resumeJob: () => ({ jobId: 'j9', startedBy: 'loadSample' }),
      'kit.getJob': () => job.promise,
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<SetupTab />);
    const bar = await screen.findByRole('progressbar');
    expect(bar.closest('section')).toBe(screen.getByRole('heading', { name: 'Sample data' }).closest('section'));
    expect(screen.getByRole('button', { name: 'Re-index' })).toBeDisabled();
  });

  it('runs Re-index as a job with progress, then reloads Setup', async () => {
    let loads = 0;
    mockBridge({
      getSetup: () => { loads++; return setup; },
      reindex: () => ({ jobId: 'j1' }),
      'kit.getJob': () => ({ status: 'done', step: 3, total: 3, message: 'Indexed' }),
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<SetupTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Re-index' }));
    await waitFor(() => expect(loads).toBe(2));
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows a failed job in the section that started it, and Try again starts it again', async () => {
    let started = 0;
    mockBridge({
      getSetup: () => setup,
      reindex: () => ({ jobId: `j${++started}` }),
      'kit.getJob': () => ({ status: 'failed', step: 1, total: 3, message: 'SQLSTATE 42000 at step 2' }),
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    render(<SetupTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Re-index' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(JOB_FAILED);
    expect(alert.closest('section')).toBe(screen.getByRole('heading', { name: 'Index' }).closest('section'));
    expect(document.body.textContent).not.toMatch(/SQLSTATE/);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(started).toBe(2));
  });

  it('labels the who-to-ask columns and says in one line what the index is', async () => {
    mockBridge({ getSetup: () => setup, 'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }) });
    render(<SetupTab />);
    expect(await screen.findByText('Topic word')).toBeInTheDocument();
    expect(screen.getByText('Person')).toBeInTheDocument();
    expect(screen.queryByText(/Jira user ID/)).toBeNull();
    expect(screen.getByText(/The index is StillTrue's copy of your policy pages and finished tickets\./)).toBeInTheDocument();
  });

  it('offers Load sample data, then Remove sample data with a Sample data lozenge', async () => {
    const { calls } = mockBridge({
      getSetup: () => setup,
      loadSample: () => ({ jobId: 'j2' }),
      'kit.getJob': () => new Promise(() => undefined), // stays running
      'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }),
    });
    const { unmount } = render(<SetupTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Load sample data' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(calls.some((c) => c.key === 'loadSample')).toBe(true);
    unmount();

    mockBridge({ getSetup: () => ({ ...setup, sampleLoaded: true }), 'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 1, resetsAt: '' }) });
    render(<SetupTab />);
    expect(await screen.findByRole('button', { name: 'Remove sample data' })).toBeInTheDocument();
    expect(screen.getAllByText('Sample data')).toHaveLength(2); // the section heading and the lozenge
  });
});
