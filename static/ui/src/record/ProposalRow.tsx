// WP-23: one proposed row on screen G: the question, the answer as sent, and source chips a person confirms.
import type { JSX } from 'react';
import type { Chip, RecordProposal } from '../../../../src/contracts';

export interface ProposalRowProps {
  proposal: RecordProposal;
  confirmed: Chip[];
  /** "Do not watch this answer": the row is saved unwatched. */
  unwatched: boolean;
  onChange: (confirmed: Chip[], unwatched: boolean) => void;
}

export function ProposalRow(props: ProposalRowProps): JSX.Element {
  return <div data-stub="ProposalRow" data-ordinal={props.proposal.ordinal} onClick={() => props.onChange(props.confirmed, props.unwatched)} />;
}
