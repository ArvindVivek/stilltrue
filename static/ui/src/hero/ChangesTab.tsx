// WP-16 (hero): the Changes tab (At risk, Checked wording only with Reopen, Check now). Props frozen in build-plan 3.5.
// Design screen D, top to bottom: one line with the last sweep and Check now (so "the lists below" is
// true when a check finishes), At risk (one card per change event, one ledger line per affected sent
// answer), Checked: wording only (every cosmetic verdict stays visible with Reopen, so nothing is cleared
// silently), then the stated limit in small text.
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import type { ChangeCard, ImpactRow } from '../../../../src/contracts';
import { call } from '../shared/api';
import { EmptyState, ErrorState, JobProgress, PrimaryButton, type FinishedJob } from '../shared/kitUi';
import { Banner, Bar, SecondaryButton } from '../shared/ui';
import { useResumeJob } from '../shared/resume';
import { useResource } from '../shared/useResource';
import { DiffView } from './DiffView';
import { dateTimeText, foundText } from './heroText';
import { InlineError, SectionHeading, TaskLink, VerdictLozenge, cardStyle, subtleText } from './heroUi';

/** Neither list loaded: one error for the page, like every other tab. */
export const CHANGES_LOAD_ERROR = 'Could not load the changes. Please try again.';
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
    // The three columns live in styles.ts (.st-impact); on a phone they stack, so no column is squeezed to a word.
    <li
      aria-label={`${i.customer}: ${i.question}`}
      className="st-impact"
      style={{ padding: `${token('space.150')} 0`, borderTop: `1px solid ${token('color.border')}` }}
    >
      <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{i.customer}</div>
      <div style={{ display: 'grid', gap: token('space.050'), minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{i.question}</div>
        <div style={{ color: token('color.text.subtle') }}>{`Sent: ${i.answerSent}`}</div>
        <div>{`Why: ${i.reason}`}</div>
        {i.ruleUpgraded ? <div style={subtleText}>A number, date or limiting word changed, so this was set to Needs review.</div> : null}
        {i.suggested ? (
          <div style={{ marginTop: token('space.050'), padding: `${token('space.100')} ${token('space.150')}`, borderRadius: token('radius.small'), background: token('color.background.neutral') }}>
            {`Suggested answer: ${i.suggested}`}
          </div>
        ) : null}
        {props.error ? <InlineError>{props.error}</InlineError> : null}
      </div>
      <div className="st-impact-side">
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
      <div style={subtleText}>{foundText(c.detectedBy, c.delayMs)}</div>
    </div>
  );
}

/** One change card before it lands: a title, the found line, one affected answer in its three columns, and the buttons. */
function CardsLoading(): JSX.Element {
  return (
    <div role="status" aria-label="Loading" style={cardStyle}>
      <div style={{ display: 'grid', gap: token('space.075') }}><Bar w="46%" h={16} /><Bar w="34%" h={14} /></div>
      <div className="st-impact" style={{ padding: `${token('space.150')} 0`, borderTop: `1px solid ${token('color.border')}` }}>
        <Bar w={88} />
        <div style={{ display: 'grid', gap: token('space.075') }}><Bar w="60%" /><Bar w="90%" /><Bar w="75%" /></div>
        <div className="st-impact-side"><Bar w={112} h={20} /></div>
      </div>
      <div style={{ display: 'flex', gap: token('space.100') }}><Bar w={124} h={32} /><Bar w={120} h={32} /></div>
    </div>
  );
}

function ListBody(props: {
  status: 'loading' | 'error' | 'ready'; cards: ChangeCard[]; errorText: string; onRetry: () => void; empty: { title: string; body: string };
  /** A one-line empty state, for the list whose emptiness is not news. */
  quietEmpty?: boolean;
  renderCard: (c: ChangeCard) => JSX.Element;
}): JSX.Element {
  if (props.status === 'loading') return <CardsLoading />;
  // One list failed and the other loaded: a strip in this section, so the list that did load keeps the page.
  if (props.status === 'error') {
    return (
      <Banner tone="danger" role="alert" action={<SecondaryButton onClick={props.onRetry}>Try again</SecondaryButton>}>
        {props.errorText}
      </Banner>
    );
  }
  if (props.cards.length === 0) {
    if (!props.quietEmpty) return <EmptyState title={props.empty.title} body={props.empty.body} />;
    return (
      <div style={{ display: 'grid', gap: token('space.025'), padding: `${token('space.150')} ${token('space.200')}`, border: `1px dashed ${token('color.border')}`, borderRadius: token('radius.medium') }}>
        <span style={{ fontWeight: 600 }}>{props.empty.title}</span>
        <span style={subtleText}>{props.empty.body}</span>
      </div>
    );
  }
  return <div style={{ display: 'grid', gap: token('space.150') }}>{props.cards.map(props.renderCard)}</div>;
}

/** "1 change affects 2 sent answers." */
export function affectsLine(cards: ChangeCard[]): string {
  const answers = cards.reduce((n, c) => n + c.impacts.length, 0);
  const changes = `${cards.length} ${cards.length === 1 ? 'change affects' : 'changes affect'}`;
  return `${changes} ${answers} ${answers === 1 ? 'sent answer' : 'sent answers'}.`;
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
  const resuming = useResumeJob('changes', (job) => setCheckJob((cur) => cur ?? job.jobId));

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

  const checkDone = (job: FinishedJob): void => {
    setCheckJob(null);
    if (job.status === 'failed') {
      console.error('Check now job failed', checkJob, job.message);
      setCheckMsg({ kind: 'error', text: CHECK_FAILED });
      return;
    }
    setCheckMsg({ kind: 'done', text: 'Check finished. The lists below are up to date.' });
    atRisk.refresh();
    wording.refresh();
    sweep.refresh();
  };

  // When neither list loads, the page shows one error with one Try again, not an error block per list.
  const bothFailed = atRisk.status === 'error' && wording.status === 'error';
  const reloadAll = (): void => {
    atRisk.reload();
    wording.reload();
    if (sweep.status === 'error') sweep.reload();
  };
  // A list that failed keeps its skeleton until the other list answers, so a section error never shows for a
  // moment and then jumps to the page error.
  const listsSettled = atRisk.status !== 'loading' && wording.status !== 'loading';
  const shown = (status: 'loading' | 'error' | 'ready'): 'loading' | 'error' | 'ready' => (status === 'error' && !listsSettled ? 'loading' : status);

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

  if (bothFailed) return <ErrorState title={CHANGES_LOAD_ERROR} onRetry={reloadAll} />;

  return (
    <div style={{ display: 'grid', gap: token('space.300') }}>
      {diffId ? <DiffView changeEventId={diffId} onClose={() => setDiffId(null)} /> : null}
      <div hidden={diffId !== null} style={{ display: diffId ? 'none' : 'grid', gap: token('space.300') }}>
        <section aria-label="Check for changes" style={{ display: 'grid', gap: token('space.100') }}>
          <div style={{ display: 'grid', gap: token('space.100'), padding: `${token('space.150')} ${token('space.200')}`, border: `1px solid ${token('color.border')}`, borderRadius: token('radius.medium') }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `${token('space.100')} ${token('space.200')}` }}>
              <div style={{ display: 'grid', gap: token('space.025'), flex: '1 1 300px', minWidth: 0 }}>
                {sweep.status === 'loading' ? (
                  <div role="status" aria-label="Loading" style={{ height: 16, margin: '2px 0', width: 320, maxWidth: '100%', background: token('color.skeleton'), borderRadius: token('radius.small') }} />
                ) : null}
                {sweep.status === 'error' ? <span style={{ color: token('color.text.subtle') }}>{SWEEP_LOAD_ERROR}</span> : null}
                {sweep.status === 'ready' ? <span>{sweepLine(sweep.data)}</span> : null}
                {checkMsg?.kind === 'done' ? <div role="status" style={subtleText}>{checkMsg.text}</div> : null}
              </div>
              <PrimaryButton onClick={() => void startCheck()} disabled={checkJob !== null || resuming}>Check now</PrimaryButton>
            </div>
            {checkMsg?.kind === 'error' ? <InlineError>{checkMsg.text}</InlineError> : null}
          </div>
          {/* Under the strip, not inside it: the kit's progress card has its own border, and a box in a box reads as clutter. */}
          {checkJob ? <JobProgress jobId={checkJob} onDone={checkDone} /> : null}
        </section>

        <section aria-labelledby="st-at-risk" style={{ display: 'grid', gap: token('space.150') }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: `${token('space.050')} ${token('space.150')}` }}>
            <SectionHeading id="st-at-risk">At risk</SectionHeading>
            {atRiskCards.length > 0 ? <span style={subtleText}>{affectsLine(atRiskCards)}</span> : null}
          </div>
          <ListBody
            status={shown(atRisk.status)}
            cards={atRiskCards}
            errorText={AT_RISK_LOAD_ERROR}
            onRetry={atRisk.reload}
            empty={{ title: 'Nothing is at risk', body: 'When a page or ticket your sent answers cite changes, it shows up here when you press Check now, and at least once an hour.' }}
            renderCard={atRiskCard}
          />
        </section>

        <section aria-labelledby="st-wording" style={{ display: 'grid', gap: token('space.150') }}>
          <SectionHeading id="st-wording">Checked: wording only</SectionHeading>
          {wording.status !== 'ready' || wordingCards.length > 0 ? (
            <p style={{ ...subtleText, margin: 0 }}>
              Edits that changed the wording but not the meaning. Each one stays here so you can reopen it.
            </p>
          ) : null}
          {reopened ? (
            <div role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100') }}>
              <VerdictLozenge verdict="needs_review" />
              <span>{`Reopened. ${reopened.customer}'s answer moved to At risk.`}</span>
              <TaskLink taskKey={reopened.taskKey}>{`Follow-up task ${reopened.taskKey}`}</TaskLink>
            </div>
          ) : null}
          <ListBody
            status={shown(wording.status)}
            cards={wordingCards}
            errorText={WORDING_LOAD_ERROR}
            onRetry={wording.reload}
            empty={{ title: 'No wording-only changes', body: 'When an edit changes the wording but not the meaning, it is listed here with a Reopen button.' }}
            quietEmpty
            renderCard={wordingCard}
          />
        </section>

        <p style={{ ...subtleText, margin: 0, maxWidth: 720 }}>{STATED_LIMIT}</p>
      </div>
    </div>
  );
}
