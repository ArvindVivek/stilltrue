// WP-16 (hero): the Changes tab (At risk, Checked wording only with Reopen, Check now). Props frozen in build-plan 3.5.
// Design screen D, top to bottom: At risk (one card per change event, one ledger line per affected sent
// answer), Checked: wording only (every cosmetic verdict stays visible with Reopen, so nothing is cleared
// silently), then Check now with the last sweep line and the stated limit.
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import type { ChangeCard, ImpactRow } from '../../../../src/contracts';
import { call } from '../shared/api';
import { EmptyState, ErrorState, JobProgress, LoadingState, PrimaryButton } from '../shared/kitUi';
import { SecondaryButton } from '../shared/ui';
import { useResource } from '../shared/useResource';
import { DiffView } from './DiffView';
import { dateTimeText, foundText } from './heroText';
import { InlineError, SectionHeading, TaskLink, VerdictLozenge, cardStyle, subtleText } from './heroUi';

export const AT_RISK_LOAD_ERROR = 'Could not load the changes at risk. Please try again.';
export const WORDING_LOAD_ERROR = 'Could not load the wording-only changes. Please try again.';
export const RESOLVE_ERROR = 'Could not mark this change resolved. Please try again.';
export const REOPEN_ERROR = 'Could not reopen this answer. Please try again.';
export const CHECK_START_ERROR = 'Could not start the check. Please try again.';
export const CHECK_FAILED = 'The check did not finish. Please try again.';
export const SWEEP_LOAD_ERROR = 'Could not load when the last check ran.';
export const STATED_LIMIT = 'StillTrue checks the pages and tickets your answers cite. A contradiction on a page no answer cites is not caught.';

interface Moved { card: ChangeCard; impact: ImpactRow; }

/** "Last checked Dec 10, 2026, 3:00 PM (hourly): 12 pages and 30 tickets." */
export function sweepLine(s: { lastAt: string | null; pagesChecked: number; ticketsChecked: number }): string {
  if (!s.lastAt) return 'Not checked yet. The check runs hourly, or use Check now.';
  const pages = `${s.pagesChecked} ${s.pagesChecked === 1 ? 'page' : 'pages'}`;
  const tickets = `${s.ticketsChecked} ${s.ticketsChecked === 1 ? 'ticket' : 'tickets'}`;
  return `Last checked ${dateTimeText(s.lastAt)} (hourly): ${pages} and ${tickets}.`;
}

/** Adds reopened impacts to the At risk cards until the server list includes them, so the move shows at once. */
export function mergeMoved(cards: ChangeCard[], moved: Moved[]): ChangeCard[] {
  const out = cards.map((c) => ({ ...c, impacts: [...c.impacts] }));
  for (const m of moved) {
    if (out.some((c) => c.impacts.some((i) => i.impactId === m.impact.impactId))) continue;
    const existing = out.find((c) => c.changeEventId === m.card.changeEventId);
    if (existing) existing.impacts.push(m.impact);
    else out.unshift({ ...m.card, impacts: [m.impact] });
  }
  return out;
}

function ImpactLine(props: { impact: ImpactRow; action?: JSX.Element | null; error?: string | null }): JSX.Element {
  const i = props.impact;
  return (
    <li
      aria-label={`${i.customer}: ${i.question}`}
      style={{
        display: 'grid', gridTemplateColumns: 'minmax(80px,140px) minmax(0,1fr) auto', gap: token('space.150'), alignItems: 'start',
        padding: `${token('space.100')} 0`, borderTop: `1px solid ${token('color.border')}`,
      }}
    >
      <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{i.customer}</div>
      <div style={{ display: 'grid', gap: token('space.050'), minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{i.question}</div>
        <div style={{ color: token('color.text.subtle') }}>{`Sent: ${i.answerSent}`}</div>
        <div>{`Why: ${i.reason}`}</div>
        {i.ruleUpgraded ? <div style={subtleText}>A number, date or limiting word changed, so this was set to Needs review.</div> : null}
        {i.suggested ? <div>{`Suggested answer: ${i.suggested}`}</div> : null}
        {props.error ? <InlineError>{props.error}</InlineError> : null}
      </div>
      <div style={{ display: 'grid', gap: token('space.050'), justifyItems: 'end' }}>
        <VerdictLozenge verdict={i.verdict} />
        {i.taskKey ? <TaskLink taskKey={i.taskKey} /> : null}
        {props.action ?? null}
      </div>
    </li>
  );
}

function CardHeader(props: { card: ChangeCard }): JSX.Element {
  const c = props.card;
  return (
    <div style={{ display: 'grid', gap: token('space.050') }}>
      <h3 style={{ font: token('font.heading.xsmall'), margin: 0 }}>{`${c.sourceTitle} changed on ${dateTimeText(c.detectedAt)}.`}</h3>
      <div style={subtleText}>{foundText(c.detectedBy, c.delayMs, c.sourceKind)}</div>
    </div>
  );
}

function ListBody(props: {
  status: 'loading' | 'error' | 'ready'; cards: ChangeCard[]; errorText: string; onRetry: () => void; empty: { title: string; body: string };
  renderCard: (c: ChangeCard) => JSX.Element;
}): JSX.Element {
  if (props.status === 'loading') return <LoadingState layout="cards" rows={2} />;
  if (props.status === 'error') return <ErrorState title={props.errorText} onRetry={props.onRetry} />;
  if (props.cards.length === 0) return <EmptyState title={props.empty.title} body={props.empty.body} />;
  return <div style={{ display: 'grid', gap: token('space.150') }}>{props.cards.map(props.renderCard)}</div>;
}

export function ChangesTab(): JSX.Element {
  const atRisk = useResource(() => call('listChanges', { list: 'at_risk' }), []);
  const wording = useResource(() => call('listChanges', { list: 'wording_only' }), []);
  const sweep = useResource(() => call('getSweepStatus', {}), []);

  const [diffId, setDiffId] = useState<string | null>(null);
  const [resolved, setResolved] = useState<string[]>([]);
  const [moved, setMoved] = useState<Moved[]>([]);
  const [reopened, setReopened] = useState<{ customer: string; taskKey: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [checkJob, setCheckJob] = useState<string | null>(null);
  const [checkMsg, setCheckMsg] = useState<{ kind: 'error' | 'done'; text: string } | null>(null);

  const setError = (key: string, text: string | null): void =>
    setErrors((prev) => {
      const next = { ...prev };
      if (text) next[key] = text;
      else delete next[key];
      return next;
    });

  const markResolved = async (card: ChangeCard): Promise<void> => {
    const key = `resolve:${card.changeEventId}`;
    setBusy(key);
    setError(key, null);
    try {
      await call('markResolved', { changeEventId: card.changeEventId });
      setResolved((r) => [...r, card.changeEventId]);
      atRisk.refresh();
    } catch (e) {
      console.error('markResolved failed', e);
      setError(key, RESOLVE_ERROR);
    } finally {
      setBusy(null);
    }
  };

  const reopen = async (card: ChangeCard, impact: ImpactRow): Promise<void> => {
    const key = `reopen:${impact.impactId}`;
    setBusy(key);
    setError(key, null);
    try {
      const { taskKey } = await call('reopenImpact', { impactId: impact.impactId });
      setMoved((m) => [...m, { card, impact: { ...impact, verdict: 'needs_review', taskKey } }]);
      setReopened({ customer: impact.customer, taskKey });
      atRisk.refresh();
      wording.refresh();
    } catch (e) {
      console.error('reopenImpact failed', e);
      setError(key, REOPEN_ERROR);
    } finally {
      setBusy(null);
    }
  };

  const startCheck = async (): Promise<void> => {
    setCheckMsg(null);
    try {
      const { jobId } = await call('checkNow', {});
      setCheckJob(jobId);
    } catch (e) {
      console.error('checkNow failed', e);
      setCheckMsg({ kind: 'error', text: CHECK_START_ERROR });
    }
  };

  const checkDone = (outcome: 'done' | 'failed'): void => {
    setCheckJob(null);
    if (outcome === 'failed') {
      console.error('Check now job failed', checkJob); // the kit's JobProgress hands back the outcome only
      setCheckMsg({ kind: 'error', text: CHECK_FAILED });
      return;
    }
    setCheckMsg({ kind: 'done', text: 'Check finished. The lists below are up to date.' });
    atRisk.refresh();
    wording.refresh();
    sweep.refresh();
  };

  const movedIds = new Set(moved.map((m) => m.impact.impactId));
  const atRiskCards = atRisk.status === 'ready' ? mergeMoved(atRisk.data, moved).filter((c) => !resolved.includes(c.changeEventId)) : [];
  const wordingCards = wording.status === 'ready'
    ? wording.data.map((c) => ({ ...c, impacts: c.impacts.filter((i) => !movedIds.has(i.impactId)) })).filter((c) => c.impacts.length > 0)
    : [];

  const atRiskCard = (c: ChangeCard): JSX.Element => {
    const key = `resolve:${c.changeEventId}`;
    return (
      <article key={c.changeEventId} aria-label={`${c.sourceTitle} changed`} style={cardStyle}>
        <CardHeader card={c} />
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {c.impacts.map((i) => <ImpactLine key={i.impactId} impact={i} />)}
        </ul>
        {errors[key] ? <InlineError>{errors[key]}</InlineError> : null}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: token('space.100') }}>
          <SecondaryButton onClick={() => setDiffId(c.changeEventId)}>See the change</SecondaryButton>
          <SecondaryButton onClick={() => void markResolved(c)} isDisabled={busy === key}>
            {busy === key ? 'Saving…' : 'Mark resolved'}
          </SecondaryButton>
        </div>
      </article>
    );
  };

  const wordingCard = (c: ChangeCard): JSX.Element => (
    <article key={c.changeEventId} aria-label={`${c.sourceTitle} changed`} style={cardStyle}>
      <CardHeader card={c} />
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {c.impacts.map((i) => {
          const key = `reopen:${i.impactId}`;
          return (
            <ImpactLine
              key={i.impactId}
              impact={i}
              error={errors[key] ?? null}
              action={
                <SecondaryButton onClick={() => void reopen(c, i)} isDisabled={busy === key} label={`Reopen ${i.customer}: ${i.question}`}>
                  {busy === key ? 'Reopening…' : 'Reopen'}
                </SecondaryButton>
              }
            />
          );
        })}
      </ul>
      <div>
        <SecondaryButton onClick={() => setDiffId(c.changeEventId)}>See the change</SecondaryButton>
      </div>
    </article>
  );

  return (
    <div style={{ display: 'grid', gap: token('space.300') }}>
      {diffId ? <DiffView changeEventId={diffId} onClose={() => setDiffId(null)} /> : null}
      <div hidden={diffId !== null} style={{ display: diffId ? 'none' : 'grid', gap: token('space.300') }}>
        <section aria-labelledby="st-at-risk" style={{ display: 'grid', gap: token('space.150') }}>
          <SectionHeading id="st-at-risk">At risk</SectionHeading>
          <ListBody
            status={atRisk.status}
            cards={atRiskCards}
            errorText={AT_RISK_LOAD_ERROR}
            onRetry={atRisk.reload}
            empty={{ title: 'Nothing is at risk', body: 'When a page or ticket your sent answers cite changes, it shows up here within minutes.' }}
            renderCard={atRiskCard}
          />
        </section>

        <section aria-labelledby="st-wording" style={{ display: 'grid', gap: token('space.150') }}>
          <SectionHeading id="st-wording">Checked: wording only</SectionHeading>
          <p style={{ ...subtleText, margin: 0 }}>
            Changes the meaning check judged cosmetic. Each one stays here so you can reopen it.
          </p>
          {reopened ? (
            <div role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100') }}>
              <VerdictLozenge verdict="needs_review" />
              <span>{`Reopened. ${reopened.customer}'s answer moved to At risk.`}</span>
              <TaskLink taskKey={reopened.taskKey}>{`Follow-up task ${reopened.taskKey}`}</TaskLink>
            </div>
          ) : null}
          <ListBody
            status={wording.status}
            cards={wordingCards}
            errorText={WORDING_LOAD_ERROR}
            onRetry={wording.reload}
            empty={{ title: 'No wording-only changes', body: 'Edits judged cosmetic show up here, each with a Reopen button.' }}
            renderCard={wordingCard}
          />
        </section>

        <section aria-labelledby="st-check" style={{ display: 'grid', gap: token('space.100') }}>
          <SectionHeading id="st-check">Check now</SectionHeading>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.150') }}>
            <PrimaryButton onClick={() => void startCheck()} disabled={checkJob !== null}>Check now</PrimaryButton>
            {sweep.status === 'loading' ? (
              <div role="status" aria-label="Loading" style={{ height: 16, width: 280, background: token('color.skeleton'), borderRadius: token('radius.small') }} />
            ) : null}
            {sweep.status === 'error' ? <span style={subtleText}>{SWEEP_LOAD_ERROR}</span> : null}
            {sweep.status === 'ready' ? <span style={subtleText}>{sweepLine(sweep.data)}</span> : null}
          </div>
          {checkJob ? <JobProgress jobId={checkJob} onDone={checkDone} /> : null}
          {checkMsg?.kind === 'error' ? <InlineError>{checkMsg.text}</InlineError> : null}
          {checkMsg?.kind === 'done' ? <div role="status" style={subtleText}>{checkMsg.text}</div> : null}
          <p style={{ ...subtleText, margin: 0 }}>{STATED_LIMIT}</p>
        </section>
      </div>
    </div>
  );
}
