// @vitest-environment happy-dom
import { deferred, mockBridge, mockNavigator, resetBridge, type Handler } from '../../../static/ui/src/shared/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ChangeCard } from '../../../src/contracts';
import {
  AT_RISK_LOAD_ERROR, CHANGES_LOAD_ERROR, CHECK_FAILED, CHECK_START_ERROR, ChangesTab, REOPEN_ERROR, RESOLVE_ERROR, STATED_LIMIT, SWEEP_LOAD_ERROR,
  WORDING_LOAD_ERROR, affectsLine, mergeMoved, sweepLine,
} from '../../../static/ui/src/hero/ChangesTab';
import { changeCard, diffData, expectCopyRules, expectNoAccentOnStates, expectNoRawError, impact, wordingCard } from './helpers';

const sweepStatus = { lastAt: '2026-12-10T14:00:00Z', pagesChecked: 12, ticketsChecked: 30 };

function lists(atRisk: () => ChangeCard[], wording: () => ChangeCard[]): Handler {
  return (p) => ((p as { list: string }).list === 'at_risk' ? atRisk() : wording());
}

function handlers(over: Record<string, Handler> = {}): Record<string, Handler> {
  return {
    listChanges: lists(() => [changeCard()], () => [wordingCard()]),
    getSweepStatus: () => sweepStatus,
    ...over,
  };
}

function section(name: string): HTMLElement {
  return screen.getByRole('region', { name });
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

describe('ChangesTab', () => {
  it('shows skeletons under the final section headings while loading', async () => {
    const d = deferred<ChangeCard[]>();
    mockBridge({ listChanges: () => d.promise, getSweepStatus: () => new Promise(() => undefined) });
    render(<ChangesTab />);
    expect(screen.getByRole('heading', { name: 'At risk' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Checked: wording only' })).toBeInTheDocument();
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Check now' })).toBeInTheDocument();
    d.resolve([]);
    await screen.findByText('Nothing is at risk');
    expectNoAccentOnStates();
  });

  it('shows plain empty states and a never-checked sweep line', async () => {
    mockBridge(handlers({ listChanges: () => [], getSweepStatus: () => ({ lastAt: null, pagesChecked: 0, ticketsChecked: 0 }) }));
    render(<ChangesTab />);
    expect(await screen.findByText('Nothing is at risk')).toBeInTheDocument();
    expect(screen.getByText('When a page or ticket your sent answers cite changes, it shows up here when you press Check now, and at least once an hour.')).toBeInTheDocument();
    expect(await screen.findByText('No wording-only changes')).toBeInTheDocument();
    expect(await screen.findByText('Not checked yet. The check runs hourly, or use Check now.')).toBeInTheDocument();
    expect(screen.getByText(STATED_LIMIT)).toBeInTheDocument();
    expectCopyRules();
  });

  it('puts the last check and Check now above the lists, so "the lists below" is true', async () => {
    mockBridge(handlers());
    render(<ChangesTab />);
    const check = await screen.findByRole('region', { name: 'Check for changes' });
    expect(within(check).getByRole('button', { name: 'Check now' })).toBeInTheDocument();
    expect(await within(check).findByText(/^Last checked .* \(hourly\): 12 pages and 30 tickets\.$/)).toBeInTheDocument();
    const before = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(check, section('At risk'))).toBe(true);
    expect(before(section('At risk'), section('Checked: wording only'))).toBe(true);
    expect(before(section('Checked: wording only'), screen.getByText(STATED_LIMIT))).toBe(true);
  });

  it('counts the changes and the sent answers they affect beside the At risk heading', async () => {
    const one = changeCard();
    expect(affectsLine([{ ...one, impacts: [impact()] }])).toBe('1 change affects 1 sent answer.');
    expect(affectsLine([{ ...one, impacts: [impact(), impact({ impactId: 'x2' })] }, { ...one, changeEventId: 'other', impacts: [impact({ impactId: 'x3' })] }]))
      .toBe('2 changes affect 3 sent answers.');
    mockBridge(handlers());
    render(<ChangesTab />);
    const atRisk = await screen.findByRole('region', { name: 'At risk' });
    expect(await within(atRisk).findByText(affectsLine([changeCard()]))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'At risk' })).toBeInTheDocument(); // the count sits beside the heading, not in its name
  });

  it('lists each change with the customers told, verdicts, reasons and task links', async () => {
    const nav = mockNavigator();
    mockBridge(handlers({
      listChanges: lists(
        () => [changeCard({ impacts: [impact(), impact({ impactId: 'i3', customer: 'Initech', verdict: 'no_longer_true', ruleUpgraded: true,
          suggested: 'Backups are encrypted, except legacy archives created before 2024.', taskKey: 'DEAL-12' })] })],
        () => [wordingCard()],
      ),
    }));
    render(<ChangesTab />);
    const atRisk = section('At risk');
    expect(await within(atRisk).findByText('Found by the hourly check, 2 minutes after the edit.')).toBeInTheDocument();
    expect(within(atRisk).getByText(/^Encryption Policy changed on /)).toBeInTheDocument();
    const globex = within(atRisk).getByRole('listitem', { name: 'Globex: Do you encrypt backups?' });
    expect(within(globex).getByText('Needs review')).toBeInTheDocument();
    expect(within(globex).getByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expect(within(globex).getByText('Sent: Yes, all backups use AES-256.')).toBeInTheDocument();
    const initech = within(atRisk).getByRole('listitem', { name: 'Initech: Do you encrypt backups?' });
    expect(within(initech).getByText('No longer true')).toBeInTheDocument();
    expect(within(initech).getByText('A number, date or limiting word changed, so this was set to Needs review.')).toBeInTheDocument();
    expect(within(initech).getByText('Suggested answer: Backups are encrypted, except legacy archives created before 2024.')).toBeInTheDocument();
    fireEvent.click(within(globex).getByRole('button', { name: 'Task DEAL-9' }));
    expect(nav.links).toEqual(['/browse/DEAL-9']);

    const wording = section('Checked: wording only');
    expect(await within(wording).findByText('Found by the hourly check, 40 minutes after the edit.')).toBeInTheDocument();
    expect(within(wording).getByText('Wording only')).toBeInTheDocument();
    expect(within(wording).getByRole('button', { name: 'Reopen Initech: Do you enforce MFA?' })).toBeInTheDocument();
    expect(await screen.findByText(/^Last checked .* \(hourly\): 12 pages and 30 tickets\.$/)).toBeInTheDocument();
    expectCopyRules();
    expectNoAccentOnStates();
  });

  it('shows one themed error for the page when neither list loads, never the raw error, and one Try again reloads it all', async () => {
    let fail = true;
    const bridge = mockBridge(handlers({
      listChanges: (p) => {
        if (fail) throw new Error('SQLSTATE 42S02 st_change_event');
        return lists(() => [changeCard()], () => [wordingCard()])(p);
      },
      getSweepStatus: () => {
        if (fail) throw new Error('boom');
        return sweepStatus;
      },
    }));
    render(<ChangesTab />);
    expect(await screen.findByText(CHANGES_LOAD_ERROR)).toBeInTheDocument();
    // One error, one retry: not a block per list, and no second primary button beside it.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(AT_RISK_LOAD_ERROR)).toBeNull();
    expect(screen.queryByText(WORDING_LOAD_ERROR)).toBeNull();
    expect(screen.queryByText(SWEEP_LOAD_ERROR)).toBeNull();
    expectNoRawError();
    expectNoAccentOnStates();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // The retry shows the page's skeleton in its final layout, then all three loads land.
    expect(screen.getByRole('heading', { name: 'At risk' })).toBeInTheDocument();
    expect(screen.getAllByRole('status', { name: 'Loading' })).toHaveLength(3);
    expect(await within(section('At risk')).findByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expect(await within(section('Checked: wording only')).findByRole('button', { name: 'Reopen Initech: Do you enforce MFA?' })).toBeInTheDocument();
    expect(await screen.findByText(/^Last checked .* \(hourly\): 12 pages and 30 tickets\.$/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(bridge.calls.filter((c) => c.key === 'listChanges')).toHaveLength(4);
    expect(bridge.calls.filter((c) => c.key === 'getSweepStatus')).toHaveLength(2);
  });

  it('keeps the list that loaded and shows a one-line error with Try again in the section that did not', async () => {
    let fail = true;
    const bridge = mockBridge(handlers({
      listChanges: (p) => {
        if (fail && (p as { list: string }).list === 'at_risk') throw new Error('SQLSTATE 42S02 st_change_event');
        return lists(() => [changeCard()], () => [wordingCard()])(p);
      },
    }));
    render(<ChangesTab />);
    const alert = await within(section('At risk')).findByRole('alert');
    expect(alert).toHaveTextContent(AT_RISK_LOAD_ERROR);
    expect(alert).not.toHaveAttribute('data-testid', 'kit-error-state'); // a strip in the section, not a centered block
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(CHANGES_LOAD_ERROR)).toBeNull();
    expect(within(section('Checked: wording only')).getByRole('button', { name: 'Reopen Initech: Do you enforce MFA?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeInTheDocument();
    expectNoRawError();
    expectNoAccentOnStates();
    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await within(section('At risk')).findByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    // Only the list that failed was asked for again.
    expect(bridge.calls.filter((c) => c.key === 'listChanges').map((c) => (c.payload as { list: string }).list).sort()).toEqual(['at_risk', 'at_risk', 'wording_only']);
  });

  it('does the same for the wording-only list, and the last-check line fails quietly without an alert', async () => {
    mockBridge(handlers({
      listChanges: (p) => {
        if ((p as { list: string }).list === 'wording_only') throw new Error('boom');
        return [changeCard()];
      },
      getSweepStatus: () => { throw new Error('boom'); },
    }));
    render(<ChangesTab />);
    const alert = await within(section('Checked: wording only')).findByRole('alert');
    expect(alert).toHaveTextContent(WORDING_LOAD_ERROR);
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(await screen.findByText(SWEEP_LOAD_ERROR)).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(within(section('At risk')).getByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expectNoRawError();
  });

  it('holds a failed list in its skeleton until the other list answers, so no section error flashes before the page error', async () => {
    const wording = deferred<ChangeCard[]>();
    mockBridge(handlers({
      listChanges: (p) => {
        if ((p as { list: string }).list === 'at_risk') throw new Error('boom');
        return wording.promise;
      },
    }));
    render(<ChangesTab />);
    await screen.findByText(/^Last checked /);
    await waitFor(() => expect(console.error).toHaveBeenCalled()); // the At risk load has failed by now
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(section('At risk')).getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    wording.reject(new Error('boom'));
    expect(await screen.findByText(CHANGES_LOAD_ERROR)).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('Reopen moves the answer to At risk at once and shows the new task key', async () => {
    const nav = mockNavigator();
    const bridge = mockBridge(handlers({
      listChanges: lists(() => [], () => [wordingCard()]),
      reopenImpact: () => ({ taskKey: 'SEC-77' }),
    }));
    render(<ChangesTab />);
    const wording = section('Checked: wording only');
    fireEvent.click(await within(wording).findByRole('button', { name: 'Reopen Initech: Do you enforce MFA?' }));
    expect(await within(wording).findByText("Reopened. Initech's answer moved to At risk.")).toBeInTheDocument();
    expect(bridge.calls).toContainEqual({ key: 'reopenImpact', payload: { impactId: 'i2' } });
    const moved = within(section('At risk')).getByRole('listitem', { name: 'Initech: Do you enforce MFA?' });
    expect(within(moved).getByText('Needs review')).toBeInTheDocument();
    expect(within(moved).getByRole('button', { name: 'Task SEC-77' })).toBeInTheDocument();
    expect(within(wording).queryByRole('listitem', { name: 'Initech: Do you enforce MFA?' })).toBeNull();
    expect(await within(wording).findByText('No wording-only changes')).toBeInTheDocument();
    fireEvent.click(within(wording).getByRole('button', { name: 'Follow-up task SEC-77' }));
    expect(nav.links).toEqual(['/browse/SEC-77']);
    // both lists were re-fetched in the background
    await waitFor(() => expect(bridge.calls.filter((c) => c.key === 'listChanges')).toHaveLength(4));
    expectNoAccentOnStates();
  });

  it('keeps the item and shows a one-liner when Reopen fails', async () => {
    mockBridge(handlers({ reopenImpact: () => { throw new Error('Jira 500 /rest/api/3/issue'); } }));
    render(<ChangesTab />);
    const wording = section('Checked: wording only');
    fireEvent.click(await within(wording).findByRole('button', { name: 'Reopen Initech: Do you enforce MFA?' }));
    expect(await within(wording).findByText(REOPEN_ERROR)).toBeInTheDocument();
    expect(within(wording).getByRole('listitem', { name: 'Initech: Do you enforce MFA?' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Jira 500|rest\/api/);
    expectNoAccentOnStates();
  });

  it('Mark resolved removes the change from At risk', async () => {
    let resolved = false;
    const bridge = mockBridge(handlers({
      listChanges: lists(() => (resolved ? [] : [changeCard()]), () => []),
      markResolved: () => { resolved = true; return { ok: true }; },
    }));
    render(<ChangesTab />);
    const atRisk = section('At risk');
    fireEvent.click(await within(atRisk).findByRole('button', { name: 'Mark resolved' }));
    expect(await within(atRisk).findByText('Nothing is at risk')).toBeInTheDocument();
    expect(bridge.calls).toContainEqual({ key: 'markResolved', payload: { changeEventId: 'ce1' } });
  });

  it('keeps the change and shows a one-liner when Mark resolved fails', async () => {
    mockBridge(handlers({ markResolved: () => { throw new Error('boom'); } }));
    render(<ChangesTab />);
    const atRisk = section('At risk');
    fireEvent.click(await within(atRisk).findByRole('button', { name: 'Mark resolved' }));
    expect(await within(atRisk).findByText(RESOLVE_ERROR)).toBeInTheDocument();
    expect(within(atRisk).getByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expectNoRawError();
  });

  it('Check now runs the job with progress, then refreshes the lists and the sweep line', async () => {
    let checked = false;
    const job = deferred<unknown>();
    const bridge = mockBridge(handlers({
      listChanges: lists(() => (checked ? [changeCard({ changeEventId: 'ce9', sourceTitle: 'Backup Runbook' })] : []), () => []),
      getSweepStatus: () => (checked ? { lastAt: '2026-12-10T15:05:00Z', pagesChecked: 13, ticketsChecked: 31 } : sweepStatus),
      checkNow: () => ({ jobId: 'job-1' }),
      'kit.getJob': () => job.promise,
    }));
    render(<ChangesTab />);
    await screen.findByText(/12 pages and 30 tickets/);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    // The progress stays with the check control, above the lists it is about to refresh.
    expect(within(screen.getByRole('region', { name: 'Check for changes' })).getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
    expectNoAccentOnStates();
    checked = true;
    job.resolve({ status: 'done', step: 3, total: 3, message: 'Checked 13 pages' });
    expect(await screen.findByText('Check finished. The lists below are up to date.')).toBeInTheDocument();
    expect(await screen.findByText(/13 pages and 31 tickets/)).toBeInTheDocument();
    expect(await within(section('At risk')).findByText(/^Backup Runbook changed on /)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Check now' })).not.toBeDisabled();
    expect(bridge.calls.filter((c) => c.key === 'kit.getJob')).toEqual([{ key: 'kit.getJob', payload: { jobId: 'job-1' } }]);
  });

  it('after a reload, picks a running check back up instead of offering Check now over it', async () => {
    const job = deferred<unknown>();
    const bridge = mockBridge(handlers({
      resumeJob: () => ({ jobId: 'job-7', startedBy: 'checkNow' }),
      checkNow: () => ({ jobId: 'job-new' }),
      'kit.getJob': () => job.promise,
    }));
    render(<ChangesTab />);
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
    expect(bridge.calls.filter((c) => c.key === 'resumeJob')).toEqual([{ key: 'resumeJob', payload: { page: 'changes' } }]);
    job.resolve({ status: 'done', step: 3, total: 3, message: 'Checked' });
    expect(await screen.findByText('Check finished. The lists below are up to date.')).toBeInTheDocument();
    expect(bridge.calls.filter((c) => c.key === 'kit.getJob')).toEqual([{ key: 'kit.getJob', payload: { jobId: 'job-7' } }]);
    expect(bridge.calls.some((c) => c.key === 'checkNow')).toBe(false);
  });

  it('says so in one line when the Check now job fails or cannot start', async () => {
    let start = 0;
    mockBridge(handlers({
      checkNow: () => { if (start++ === 0) throw new Error('kit enqueue failed'); return { jobId: 'job-2' }; },
      'kit.getJob': () => ({ status: 'failed', step: 1, total: 3, message: 'Error: timeout' }),
    }));
    render(<ChangesTab />);
    await clickWhenReady(() => screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText(CHECK_START_ERROR)).toBeInTheDocument();
    await clickWhenReady(() => screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText(CHECK_FAILED)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/kit enqueue|Error: timeout/);
  });

  it('See the change opens the diff and Back returns to the same lists without reloading', async () => {
    const bridge = mockBridge(handlers({ getDiff: () => diffData() }));
    render(<ChangesTab />);
    fireEvent.click(await within(section('At risk')).findByRole('button', { name: 'See the change' }));
    expect(await screen.findByText('What changed in Encryption Policy')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'At risk' })).toBeNull(); // hidden while the diff shows
    expect(bridge.calls).toContainEqual({ key: 'getDiff', payload: { changeEventId: 'ce1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(within(section('At risk')).getByText('Why: Legacy archives are now excluded.')).toBeInTheDocument();
    expect(bridge.calls.filter((c) => c.key === 'listChanges')).toHaveLength(2);
  });
});

describe('ChangesTab helpers', () => {
  it('sweepLine reads in words', () => {
    expect(sweepLine({ lastAt: null, pagesChecked: 0, ticketsChecked: 0 })).toBe('Not checked yet. The check runs hourly, or use Check now.');
    expect(sweepLine({ lastAt: '2026-12-10T14:00:00Z', pagesChecked: 1, ticketsChecked: 1 })).toMatch(/^Last checked .+ \(hourly\): 1 page and 1 ticket\.$/);
  });

  it('mergeMoved adds a reopened impact once, into its own card or a new one', () => {
    const moved = { card: wordingCard(), impact: impact({ impactId: 'i2', customer: 'Initech' }) };
    const fresh = mergeMoved([changeCard()], [moved]);
    expect(fresh.map((c) => c.changeEventId)).toEqual(['ce2', 'ce1']);
    const same = mergeMoved([changeCard({ changeEventId: 'ce2' })], [moved]);
    expect(same[0].impacts.map((i) => i.impactId)).toEqual(['i1', 'i2']);
    const already = mergeMoved([changeCard({ changeEventId: 'ce2', impacts: [impact({ impactId: 'i2' })] })], [moved]);
    expect(already[0].impacts).toHaveLength(1);
  });
});
