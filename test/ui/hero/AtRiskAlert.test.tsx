// @vitest-environment happy-dom
import { mockNavigator, resetBridge } from '../../../static/ui/src/shared/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AtRiskAlert } from '../../../static/ui/src/hero/AtRiskAlert';
import { alertCard, expectCopyRules, expectNoAccentOnStates } from './helpers';

afterEach(() => {
  resetBridge();
});

describe('AtRiskAlert', () => {
  it('renders nothing when there are no alerts', () => {
    const { container } = render(<AtRiskAlert alerts={[]} onOpenDiff={() => undefined} />);
    expect(container.innerHTML).toBe('');
  });

  it('leads with the customers told, in the hero copy', () => {
    render(<AtRiskAlert alerts={[alertCard()]} onOpenDiff={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Encryption Policy changed. 2 sent answers may no longer be true.' })).toBeInTheDocument();
    expect(screen.getByText('Sent to Globex (review open) and Initech (review done).')).toBeInTheDocument();
    expect(screen.getByText('Found by the hourly check, 8 minutes after the edit.')).toBeInTheDocument();
    expect(screen.getByText('Needs review')).toBeInTheDocument(); // the state carries a word, not just amber
    expectCopyRules();
  });

  it('says counts as sentences when one customer has several answers', () => {
    const a = alertCard({
      delayMs: 30000,
      affected: [{ customer: 'Globex', reviewIssueKey: 'DEAL-1', reviewDone: false, count: 3, taskKey: 'DEAL-9' }],
    });
    render(<AtRiskAlert alerts={[a]} onOpenDiff={() => undefined} />);
    expect(screen.getByText('Encryption Policy changed. 3 sent answers may no longer be true.')).toBeInTheDocument();
    expect(screen.getByText('Sent to Globex (3 answers, review open).')).toBeInTheDocument();
    expect(screen.getByText('Found by the hourly check, less than a minute after the edit.')).toBeInTheDocument();
  });

  it('says 1 sent answer in the singular and notes a task not opened yet', () => {
    const a = alertCard({
      detectedBy: 'check_now',
      affected: [{ customer: 'Globex', reviewIssueKey: 'DEAL-1', reviewDone: false, count: 1, taskKey: null }],
    });
    render(<AtRiskAlert alerts={[a]} onOpenDiff={() => undefined} />);
    expect(screen.getByText('Encryption Policy changed. 1 sent answer may no longer be true.')).toBeInTheDocument();
    expect(screen.getByText('Found by Check now, 8 minutes after the edit.')).toBeInTheDocument();
    expect(screen.getByText('The follow-up task for Globex is not open yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open the task/ })).toBeNull();
  });

  it('opens the follow-up task for each customer and the diff', () => {
    const nav = mockNavigator();
    const onOpenDiff = vi.fn();
    render(<AtRiskAlert alerts={[alertCard()]} onOpenDiff={onOpenDiff} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open the task for Globex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open the task for Initech' }));
    expect(nav.links).toEqual(['/browse/DEAL-9', '/browse/DEAL-12']);
    fireEvent.click(screen.getByRole('button', { name: 'See the change' }));
    expect(onOpenDiff).toHaveBeenCalledWith('ce1');
  });

  it('renders one card per change event', () => {
    render(<AtRiskAlert alerts={[alertCard(), alertCard({ changeEventId: 'ce2', sourceTitle: 'Backup Runbook' })]} onOpenDiff={() => undefined} />);
    const cards = screen.getAllByTestId('at-risk-alert');
    expect(cards).toHaveLength(2);
    expect(within(cards[1]).getByText(/Backup Runbook changed/)).toBeInTheDocument();
  });

  it('never uses the accent on the alert state', () => {
    render(<AtRiskAlert alerts={[alertCard()]} onOpenDiff={() => undefined} />);
    const card = screen.getByTestId('at-risk-alert');
    expect(card.getAttribute('style') ?? '').not.toContain('--st-accent');
    expect(card.getAttribute('style') ?? '').toContain('--ds-background-warning');
    expectNoAccentOnStates();
  });
});
