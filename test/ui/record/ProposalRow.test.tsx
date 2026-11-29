// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { mockNavigator, resetBridge } from '../../../static/ui/src/shared/testing';
import type { Chip, RecordProposal } from '../../../src/contracts';
import { DO_NOT_WATCH, NO_SOURCES_NOTE, ProposalRow, TEXT_MATCH_NOTE } from '../../../static/ui/src/record/ProposalRow';

const POLICY: Chip = { kind: 'policy', label: 'Encryption Policy › Backups', href: '/wiki/p/1#backups' };
const WORK: Chip = { kind: 'done_work', label: 'SEC-118 Rotate backup keys', href: '/browse/SEC-118' };

const proposal = (o: Partial<RecordProposal> = {}): RecordProposal => ({
  ordinal: 4, question: 'Do you encrypt backups?', answer: 'Yes, all backups use AES-256.', customer: 'Globex', sentOn: '2026-11-20',
  suggestions: [POLICY, WORK], suggestedBy: 'model', error: null, ...o,
});

afterEach(() => resetBridge());

function renderRow(p: RecordProposal, confirmed: Chip[] = [], unwatched = false) {
  const onChange = vi.fn();
  render(<ul><ProposalRow proposal={p} confirmed={confirmed} unwatched={unwatched} onChange={onChange} /></ul>);
  return onChange;
}

describe('ProposalRow', () => {
  it('shows the question, the answer as sent, the customer and the parsed date', () => {
    renderRow(proposal());
    expect(screen.getByText('4. Do you encrypt backups?')).toBeInTheDocument();
    expect(screen.getByText('Yes, all backups use AES-256.')).toBeInTheDocument();
    expect(screen.getByText('Sent to Globex on Nov 20, 2026')).toBeInTheDocument();
  });

  it('starts with nothing ticked: the model only suggests', () => {
    renderRow(proposal());
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Policy: Encryption Policy › Backups' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Done work: SEC-118 Rotate backup keys' })).toBeInTheDocument();
    expect(screen.queryByText(TEXT_MATCH_NOTE, { exact: false })).toBeNull();
  });

  it('ticking a chip confirms it, and keeps the order we suggested', () => {
    const onChange = renderRow(proposal(), [WORK]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Policy: Encryption Policy › Backups' }));
    expect(onChange).toHaveBeenCalledWith([POLICY, WORK], false);
  });

  it('unticking removes a confirmed chip', () => {
    const onChange = renderRow(proposal(), [POLICY, WORK]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Policy: Encryption Policy › Backups' }));
    expect(onChange).toHaveBeenCalledWith([WORK], false);
  });

  it('"No source, do not watch" clears the chips', () => {
    const onChange = renderRow(proposal(), [POLICY]);
    fireEvent.click(screen.getByRole('checkbox', { name: DO_NOT_WATCH }));
    expect(onChange).toHaveBeenCalledWith([], true);
  });

  it('ticking a chip takes the row out of "do not watch"', () => {
    const onChange = renderRow(proposal(), [], true);
    expect(screen.getByRole('checkbox', { name: DO_NOT_WATCH })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done work: SEC-118 Rotate backup keys' }));
    expect(onChange).toHaveBeenCalledWith([WORK], false);
  });

  it('says plainly when the suggestions come from text match', () => {
    renderRow(proposal({ suggestedBy: 'text_match' }));
    expect(screen.getByText(TEXT_MATCH_NOTE, { exact: false })).toBeInTheDocument();
  });

  it('shows "Row N has no answer" and no controls for a row with a problem', () => {
    renderRow(proposal({ answer: '', suggestions: [], error: 'Row 4 has no answer' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Row 4 has no answer');
    // The error shows an icon as well as red text, so it never relies on color alone.
    expect(screen.getByRole('alert').querySelector('svg')).not.toBeNull();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('offers only "do not watch" when no source was found', () => {
    renderRow(proposal({ suggestions: [] }));
    expect(screen.getByText(NO_SOURCES_NOTE)).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('opens a source through the navigator', () => {
    const nav = mockNavigator();
    renderRow(proposal());
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[1]!);
    expect(nav.links).toEqual(['/browse/SEC-118']);
  });
});
