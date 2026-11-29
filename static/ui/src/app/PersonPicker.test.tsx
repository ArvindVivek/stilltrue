// @vitest-environment happy-dom
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { deferred, mockBridge, resetBridge } from '../shared/testing';
import { NO_ONE_FOUND, PERSON_NOT_FOUND, PersonPicker, SEARCH_ERROR, SEARCH_PLACEHOLDER, badgeTone, initials, type Person } from './PersonPicker';

const DANA = { accountId: 'acc-dana', displayName: 'Dana Lee' };
const DANIEL = { accountId: 'acc-daniel', displayName: 'Daniel Ortiz' };
const DANIELLE = { accountId: 'acc-danielle', displayName: 'Danielle Moreau' };
/** The search waits a moment after the last key, so a result needs longer than the default second on a busy machine. */
const SLOW = { timeout: 3000 };

/** The picker is controlled, so the test holds the chosen person the way Setup does. */
function Harness(props: { start?: Person | null; onPick?: (p: Person) => void }): JSX.Element {
  const [value, setValue] = useState<Person | null>(props.start ?? null);
  return (
    <div>
      <PersonPicker
        label="Person 1"
        value={value}
        onChange={(p) => {
          props.onPick?.(p);
          setValue(p);
        }}
      />
      <button type="button">Elsewhere</button>
    </div>
  );
}

const box = (): HTMLInputElement => screen.getByRole('combobox', { name: 'Person 1' });
const type = (text: string): void => {
  fireEvent.change(box(), { target: { value: text } });
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('initials and badge color', () => {
  it('takes the first letters of the first and last word', () => {
    expect(initials('Dana Lee')).toBe('DL');
    expect(initials('  mary jane   watson ')).toBe('MW');
    expect(initials('Cher')).toBe('C');
    expect(initials('')).toBe('');
  });

  it('gives one account the same color every time', () => {
    expect(badgeTone('acc-dana')).toBe(badgeTone('acc-dana'));
    for (const id of ['acc-dana', 'acc-daniel', '712020:6c0c2a1e-93d1-4a7e', '']) {
      expect(badgeTone(id)).toBeGreaterThanOrEqual(0);
      expect(badgeTone(id)).toBeLessThan(4);
    }
  });
});

describe('PersonPicker', () => {
  it('starts as an empty search box that asks Jira nothing', () => {
    const { calls } = mockBridge({ searchUsers: () => [DANA] });
    render(<Harness />);
    expect(box()).toHaveAttribute('placeholder', SEARCH_PLACEHOLDER);
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
    type('   ');
    expect(screen.queryByRole('status')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('shows skeleton rows while it searches, then the people, with one search for a typed name', async () => {
    const d = deferred<unknown>();
    const { calls } = mockBridge({ searchUsers: () => d.promise });
    render(<Harness />);
    type('d');
    type('da');
    type(' dan ');
    expect(screen.getByRole('status', { name: 'Searching' })).toBeInTheDocument();
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(calls).toHaveLength(1), SLOW);
    expect(calls[0]).toEqual({ key: 'searchUsers', payload: { query: 'dan' } });
    d.resolve([DANA, DANIEL]);
    expect(await screen.findByRole('option', { name: 'Dana Lee' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Daniel Ortiz' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('status', { name: 'Searching' })).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('picks a person with a click: hands back the account id and shows the name, never the id', async () => {
    mockBridge({ searchUsers: () => [DANA, DANIEL] });
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    type('dan');
    fireEvent.click(await screen.findByRole('option', { name: 'Daniel Ortiz' }, SLOW));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith({ accountId: 'acc-daniel', displayName: 'Daniel Ortiz' });
    const field = screen.getByRole('button', { name: 'Person 1: Daniel Ortiz. Change' });
    expect(field).toHaveTextContent('DODaniel Ortiz'); // the initials badge, then the name
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.body.innerHTML).not.toContain('acc-daniel');
    await waitFor(() => expect(document.activeElement).toBe(field)); // the keyboard stays on the row
  });

  it('works from the keyboard: arrows move, Enter picks, Escape closes', async () => {
    mockBridge({ searchUsers: () => [DANA, DANIEL, DANIELLE] });
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    type('dan');
    await screen.findByRole('option', { name: 'Dana Lee' }, SLOW);
    const selected = (): string | null => screen.getAllByRole('option').find((o) => o.getAttribute('aria-selected') === 'true')?.textContent ?? null;
    expect(selected()).toBe('DLDana Lee');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(selected()).toBe('DODaniel Ortiz');
    expect(box().getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Daniel Ortiz' }).id);
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'ArrowUp' }); // wraps to the last person
    expect(selected()).toBe('DMDanielle Moreau');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box().value).toBe('');
    expect(onPick).not.toHaveBeenCalled();

    type('dan');
    await screen.findByRole('option', { name: 'Dana Lee' }, SLOW);
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith({ accountId: 'acc-daniel', displayName: 'Daniel Ortiz' });
  });

  it('says so in plain words when no one matches', async () => {
    mockBridge({ searchUsers: () => [] });
    render(<Harness />);
    type('zzz');
    expect(await screen.findByText(NO_ONE_FOUND, undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.keyDown(box(), { key: 'Enter' }); // nothing to pick
    expect(screen.getByText(NO_ONE_FOUND)).toBeInTheDocument();
  });

  it('shows one themed line when the search fails, never the raw error, and Try again searches again at once', async () => {
    let fail = true;
    const { calls } = mockBridge({
      searchUsers: () => {
        if (fail) throw new Error('403 Forbidden /rest/api/3/user/search');
        return [DANA];
      },
    });
    render(<Harness />);
    type('dana');
    const alert = await screen.findByRole('alert', undefined, SLOW);
    expect(alert).toHaveTextContent(SEARCH_ERROR);
    expect(document.body.textContent).not.toMatch(/403|rest\/api/);
    expect(console.error).toHaveBeenCalled();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('option', { name: 'Dana Lee' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(calls.map((c) => c.payload)).toEqual([{ query: 'dana' }, { query: 'dana' }]);
  });

  it('drops an answer to an older search that lands late', async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    const { calls } = mockBridge({ searchUsers: (p) => ((p as { query: string }).query === 'da' ? first.promise : second.promise) });
    render(<Harness />);
    type('da');
    await waitFor(() => expect(calls).toHaveLength(1), SLOW);
    type('dani');
    await waitFor(() => expect(calls).toHaveLength(2), SLOW);
    second.resolve([DANIEL]);
    expect(await screen.findByRole('option', { name: 'Daniel Ortiz' })).toBeInTheDocument();
    first.resolve([DANA]);
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole('option', { name: 'Dana Lee' })).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('shows a chosen person as a field; pressing it opens the search, and Escape puts the person back', async () => {
    mockBridge({ searchUsers: () => [DANIEL] });
    const onPick = vi.fn();
    render(<Harness start={DANA} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Person 1: Dana Lee. Change' }));
    await waitFor(() => expect(document.activeElement).toBe(box())); // ready to type
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Person 1: Dana Lee. Change' })).toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Person 1: Dana Lee. Change' }));
    type('dani');
    fireEvent.click(await screen.findByRole('option', { name: 'Daniel Ortiz' }, SLOW));
    expect(screen.getByRole('button', { name: 'Person 1: Daniel Ortiz. Change' })).toBeInTheDocument();
  });

  it('puts the chosen person back, and clears a half-typed name, when the focus leaves', async () => {
    const { calls } = mockBridge({ searchUsers: () => [DANIEL] });
    render(<Harness start={DANA} />);
    fireEvent.click(screen.getByRole('button', { name: 'Person 1: Dana Lee. Change' }));
    type('dani');
    fireEvent.blur(box(), { relatedTarget: screen.getByRole('button', { name: 'Elsewhere' }) });
    expect(screen.getByRole('button', { name: 'Person 1: Dana Lee. Change' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Searching' })).toBeNull();
    await new Promise((r) => setTimeout(r, 400)); // longer than the wait before a search
    expect(calls).toHaveLength(0); // the search that was waiting never ran
  });

  it('names a person Jira no longer knows in plain words, never by account id', () => {
    mockBridge({});
    render(<Harness start={{ accountId: '712020:6c0c2a1e-93d1-4a7e', displayName: null }} />);
    expect(screen.getByRole('button', { name: `Person 1: ${PERSON_NOT_FOUND}. Change` })).toHaveTextContent(PERSON_NOT_FOUND);
    expect(document.body.innerHTML).not.toContain('712020');
  });
});
