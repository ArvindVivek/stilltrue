// WP-16 (hero): the at-risk alert on the issue panel. Props frozen in build-plan 3.5.
import type { JSX } from 'react';
import type { AlertCard } from '../../../../src/contracts';

export function AtRiskAlert(props: { alerts: AlertCard[]; onOpenDiff: (changeEventId: string) => void }): JSX.Element | null {
  return props.alerts.length === 0 ? null : <div data-stub="AtRiskAlert" onClick={() => props.onOpenDiff(props.alerts[0].changeEventId)} />;
}
