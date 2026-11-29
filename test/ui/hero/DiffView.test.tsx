// @vitest-environment happy-dom
import { deferred, mockBridge, mockNavigator, resetBridge } from '../../../static/ui/src/shared/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { DiffData } from '../../../src/contracts';
import { DIFF_LEGEND, DIFF_LOAD_ERROR, DiffView } from '../../../static/ui/src/hero/DiffView';
import { diffData, expectCopyRules, expectNoAccentOnStates, expectNoRawError } from './helpers';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  resetBridge();
});

describe('DiffView', () => {
  it('shows a skeleton in its final layout until the diff loads, with Back already in place', async () => {
    const d = deferred<DiffData>();
    const bridge = mockBridge({ getDiff: () => d.promise });
    render(<DiffView changeEventId="ce1" onClose={() => undefined} />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(bridge.calls).toEqual([{ key: 'getDiff', payload: { changeEventId: 'ce1' } }]);
    d.resolve(diffData());
    await screen.findByText('What changed in Encryption Policy');
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('marks removed words struck through and added words underlined, not by color alone', async () => {
    mockBridge({ getDiff: () => diffData() });
    render(<DiffView changeEventId="ce1" onClose={() => undefined} />);
    const section = await screen.findByRole('article', { name: 'Section Backups' });
    expect(within(section).getByText('Edited')).toBeInTheDocument();
    expect(screen.getByText(DIFF_LEGEND)).toBeInTheDocument();
    const removed = Array.from(section.querySelectorAll('del')).map((e) => e.textContent);
    const added = Array.from(section.querySelectorAll('ins')).map((e) => e.textContent);
    expect(removed.join('|')).toContain('All');
    expect(removed.join('|')).toContain('backups');
    expect(added.join('|')).toContain('Backups');
    expect(added.join('|')).toContain('except legacy archives created before 2024.');
    for (const el of section.querySelectorAll('del')) expect(el.getAttribute('style')).toContain('line-through');
    for (const el of section.querySelectorAll('ins')) expect(el.getAttribute('style')).toContain('underline');
    expect(within(section).getByText('Before')).toBeInTheDocument();
    expect(within(section).getByText('After')).toBeInTheDocument();
    expectCopyRules();
    expectNoAccentOnStates();
  });

  it('links to the page and goes back', async () => {
    const nav = mockNavigator();
    const onClose = vi.fn();
    mockBridge({ getDiff: () => diffData() });
    render(<DiffView changeEventId="ce1" onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Encryption Policy' }));
    expect(nav.links).toEqual(['https://example.atlassian.net/wiki/p/1']);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows new, removed and moved sections in words', async () => {
    mockBridge({
      getDiff: () => diffData({
        changes: [
          { anchor: 'exceptions', heading: 'Exceptions', kind: 'added', oldText: null, newText: 'Legacy archives are excluded.' },
          { anchor: 'tapes', heading: 'Tapes', kind: 'removed', oldText: 'Tapes are encrypted.', newText: null },
          { anchor: 'scope', heading: 'Scope', kind: 'moved', oldText: 'All systems.', newText: 'All systems.' },
        ],
      }),
    });
    render(<DiffView changeEventId="ce1" onClose={() => undefined} />);
    const added = await screen.findByRole('article', { name: 'Section Exceptions' });
    expect(within(added).getByText('New section')).toBeInTheDocument();
    expect(within(added).getByText('This section is new.')).toBeInTheDocument();
    expect(within(added).getByText('Legacy archives are excluded.').tagName).toBe('INS');
    const removed = screen.getByRole('article', { name: 'Section Tapes' });
    expect(within(removed).getByText('Removed section')).toBeInTheDocument();
    expect(within(removed).getByText('This section was removed.')).toBeInTheDocument();
    const moved = screen.getByRole('article', { name: 'Section Scope' });
    expect(within(moved).getByText('The section moved on the page. Its text did not change.')).toBeInTheDocument();
    expect(moved.querySelectorAll('del, ins')).toHaveLength(0);
  });

  it('says so when no cited text changed', async () => {
    mockBridge({ getDiff: () => diffData({ changes: [] }) });
    render(<DiffView changeEventId="ce1" onClose={() => undefined} />);
    expect(await screen.findByText('No text changed in the sections your sent answers cite.')).toBeInTheDocument();
  });

  it('shows a themed one-liner on error, never the raw error, and retries', async () => {
    let n = 0;
    mockBridge({ getDiff: () => { if (n++ === 0) throw new Error('SQLSTATE 42S02 st_change_event'); return diffData(); } });
    render(<DiffView changeEventId="ce1" onClose={() => undefined} />);
    expect(await screen.findByText(DIFF_LOAD_ERROR)).toBeInTheDocument();
    expectNoRawError();
    expect(console.error).toHaveBeenCalled();
    expectNoAccentOnStates();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('What changed in Encryption Policy')).toBeInTheDocument();
  });
});
