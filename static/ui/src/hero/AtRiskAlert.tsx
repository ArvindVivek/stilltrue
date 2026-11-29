// WP-16 (hero): the at-risk alert on the issue panel. Props frozen in build-plan 3.5.
// Customer-first (design section 1, the hero moment): which source changed, how many sent answers may no
// longer be true, which customers were told, when it was found, then the follow-up task and the change.
// The amber comes from the warning tokens plus the warning icon and a Needs review lozenge, never the accent.
import type { JSX } from 'react';
import { token } from '@atlaskit/tokens';
import StatusWarningIcon from '@atlaskit/icon/core/status-warning';
import type { AlertCard } from '../../../../src/contracts';
import { openLink } from '../shared/nav';
import { SecondaryButton, SentStateLozenge } from '../shared/ui';
import { alertCustomersLine, alertHeadline, foundText } from './heroText';
import { subtleText, taskHref } from './heroUi';

function AlertCardView(props: { alert: AlertCard; onOpenDiff: (changeEventId: string) => void }): JSX.Element {
  const { alert } = props;
  const headline = alertHeadline(alert);
  const withTask = alert.affected.filter((a) => a.taskKey);
  const withoutTask = alert.affected.filter((a) => !a.taskKey);
  return (
    <section
      aria-label={headline}
      data-testid="at-risk-alert"
      style={{
        display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: token('space.150'), alignItems: 'start',
        padding: token('space.200'), borderRadius: token('radius.medium'),
        background: token('color.background.warning'), border: `1px solid ${token('color.border.warning')}`, color: token('color.text'),
      }}
    >
      <StatusWarningIcon label="" color={token('color.icon.warning')} />
      <div style={{ display: 'grid', gap: token('space.100'), minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100') }}>
          <h2 style={{ font: token('font.heading.small'), margin: 0 }}>{headline}</h2>
          <SentStateLozenge state="at_risk" verdict={null} />
        </div>
        <p style={{ margin: 0 }}>{alertCustomersLine(alert)}</p>
        <p style={{ ...subtleText, margin: 0 }}>{foundText(alert.detectedBy, alert.delayMs)}</p>
        {withoutTask.length > 0 ? (
          <p style={{ ...subtleText, margin: 0 }}>
            {withoutTask.map((a) => `The follow-up task for ${a.customer} is not open yet.`).join(' ')}
          </p>
        ) : null}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: token('space.100') }}>
          {withTask.map((a) => (
            <SecondaryButton key={`${a.reviewIssueKey}|${a.taskKey}`} onClick={() => openLink(taskHref(a.taskKey as string))}>
              {`Open the task for ${a.customer}`}
            </SecondaryButton>
          ))}
          <SecondaryButton onClick={() => props.onOpenDiff(alert.changeEventId)}>See the change</SecondaryButton>
        </div>
      </div>
    </section>
  );
}

export function AtRiskAlert(props: { alerts: AlertCard[]; onOpenDiff: (changeEventId: string) => void }): JSX.Element | null {
  if (props.alerts.length === 0) return null;
  return (
    <div style={{ display: 'grid', gap: token('space.100') }}>
      {props.alerts.map((a) => <AlertCardView key={a.changeEventId} alert={a} onOpenDiff={props.onOpenDiff} />)}
    </div>
  );
}
