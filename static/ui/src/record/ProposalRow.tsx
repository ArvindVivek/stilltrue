// WP-23: one proposed row on screen G: the question, the answer as sent, and source chips a person confirms.
// Nothing is ticked at first: a source counts only after a person ticks it (the model only suggests).
import type { JSX } from 'react';
import { token } from '@atlaskit/tokens';
import Checkbox from '@atlaskit/checkbox';
import type { Chip, RecordProposal } from '../../../../src/contracts';
import { formatDate } from '../shared/format';
import { StatusErrorIcon } from '../shared/icons';
import { openLink } from '../shared/nav';
import { LinkButton, chipText, mutedText } from '../shared/ui';

export interface ProposalRowProps {
  proposal: RecordProposal;
  confirmed: Chip[];
  /** "Do not watch this answer": the row is saved unwatched. */
  unwatched: boolean;
  onChange: (confirmed: Chip[], unwatched: boolean) => void;
}

export const TEXT_MATCH_NOTE = 'Suggested by text match';
export const NO_SOURCES_NOTE = 'We found no matching sources for this answer.';
export const DO_NOT_WATCH = 'No source, do not watch';

export const chipKey = (c: Chip): string => `${c.kind}|${c.href}`;

export function ProposalRow(props: ProposalRowProps): JSX.Element {
  const { proposal, confirmed, unwatched, onChange } = props;
  const picked = new Set(confirmed.map(chipKey));

  function toggle(chip: Chip, on: boolean): void {
    const rest = confirmed.filter((c) => chipKey(c) !== chipKey(chip));
    // Ticking a source takes the row out of "do not watch"; the order stays the order we suggested.
    const next = on ? proposal.suggestions.filter((s) => chipKey(s) === chipKey(chip) || rest.some((c) => chipKey(c) === chipKey(s))) : rest;
    onChange(next, false);
  }

  return (
    <li
      aria-label={`Row ${proposal.ordinal}`}
      style={{
        listStyle: 'none', display: 'grid', gap: token('space.100'), padding: token('space.150'),
        border: `1px solid ${token('color.border')}`, borderRadius: token('radius.small'), background: token('elevation.surface'),
      }}
    >
      <div style={{ display: 'grid', gap: token('space.050') }}>
        <div style={{ font: token('font.body'), fontWeight: 600 }}>{proposal.ordinal}. {proposal.question}</div>
        <div style={{ color: token('color.text'), whiteSpace: 'pre-wrap' }}>{proposal.answer}</div>
        {proposal.sentOn ? (
          <div style={mutedText}>
            Sent {proposal.customer ? `to ${proposal.customer} ` : ''}on {formatDate(proposal.sentOn)}
          </div>
        ) : null}
      </div>

      {proposal.error ? (
        // The icon carries the state with the color, so the error never relies on red alone.
        <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: token('space.050'), color: token('color.text.danger'), font: token('font.body.small') }}>
          <span style={{ display: 'inline-flex', flexShrink: 0 }}><StatusErrorIcon label="" color={token('color.icon.danger')} /></span>
          <span>{proposal.error}. Fix it in your paste and try again, or leave this row out.</span>
        </div>
      ) : (
        <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: token('space.050') }}>
          <legend style={{ ...mutedText, padding: 0 }}>
            {proposal.suggestions.length > 0 ? 'Which sources back this answer?' : NO_SOURCES_NOTE}
            {proposal.suggestions.length > 0 && proposal.suggestedBy === 'text_match' ? ` ${TEXT_MATCH_NOTE}.` : ''}
          </legend>
          {proposal.suggestions.map((chip) => (
            <div key={chipKey(chip)} style={{ display: 'flex', alignItems: 'center', gap: token('space.100'), flexWrap: 'wrap' }}>
              <Checkbox
                label={chipText(chip)}
                isChecked={picked.has(chipKey(chip))}
                onChange={(e) => toggle(chip, e.currentTarget.checked)}
              />
              <span style={{ font: token('font.body.small') }}>
                <LinkButton onClick={() => openLink(chip.href)}>Open</LinkButton>
              </span>
            </div>
          ))}
          <Checkbox
            label={DO_NOT_WATCH}
            isChecked={unwatched}
            onChange={(e) => onChange([], e.currentTarget.checked)}
          />
        </fieldset>
      )}
    </li>
  );
}
