// Panel state "Sent": the ledger (design section 1, layout signature). Date on the left, question and
// answer with source chips in the middle, state on the right.
import type { JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Lozenge from '@atlaskit/lozenge';
import type { Chip, SentRow } from '../../../../src/contracts';
import { formatDate, plural } from '../shared/format';
import { ChipLink, SentStateLozenge, mutedText } from '../shared/ui';

const clamp = {
  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
} as const;

function chipKey(c: Chip): string {
  return `${c.kind}|${c.href}`;
}

export function LedgerRow(props: { row: SentRow }): JSX.Element {
  const { row } = props;
  return (
    <li
      style={{
        display: 'grid', gridTemplateColumns: '88px minmax(0,1fr) auto', gap: token('space.150'), alignItems: 'start',
        padding: `${token('space.100')} 0`, borderTop: `1px solid ${token('color.border')}`,
      }}
    >
      <div style={mutedText}>{formatDate(row.sentOn)}</div>
      <div style={{ minWidth: 0, display: 'grid', gap: token('space.050') }}>
        <div style={{ ...clamp, fontWeight: 600 }} title={row.question}>{row.question}</div>
        <div style={{ ...clamp, color: token('color.text.subtle') }} title={row.answer}>{row.answer}</div>
        {row.chips.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: token('space.050') }}>
            {row.chips.map((c) => <ChipLink key={chipKey(c)} chip={c} />)}
          </div>
        ) : null}
        {row.state === 'at_risk' && row.reason ? <div style={{ color: token('color.text') }}>{row.reason}</div> : null}
        {row.state === 'resolved' ? (
          <div style={mutedText}>{row.resolvedOn ? `Updated ${formatDate(row.resolvedOn)}, re-sent` : 'Updated and re-sent'}</div>
        ) : null}
        {row.state === 'resolved' && row.oldAnswer ? (
          <details style={mutedText}>
            <summary style={{ cursor: 'pointer' }}>Old answer</summary>
            <div style={{ paddingTop: token('space.050'), whiteSpace: 'pre-wrap' }}>{row.oldAnswer}</div>
          </details>
        ) : null}
      </div>
      <div style={{ display: 'grid', gap: token('space.050'), justifyItems: 'end' }}>
        <SentStateLozenge state={row.state} verdict={row.verdict} />
        {row.origin === 'recorded' ? <Lozenge appearance="default">Recorded</Lozenge> : null}
      </div>
    </li>
  );
}

export function SentLedger(props: { customer: string; exportedAt: string; count: number; rows: SentRow[] }): JSX.Element {
  return (
    <section aria-label="Sent answers" style={{ display: 'grid', gap: token('space.100') }}>
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>
        Sent to {props.customer} on {formatDate(props.exportedAt)}: {plural(props.count, 'answer', 'answers')}.
      </h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {props.rows.map((r) => <LedgerRow key={r.sentAnswerId} row={r} />)}
      </ul>
    </section>
  );
}
