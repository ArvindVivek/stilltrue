// WP-23: "Record answers you already sent" (design screen G). Opened from the two links in WP-10's panel.
import type { JSX } from 'react';

export interface RecordSentProps {
  issueKey: string;
  /** The review's customer, prefilled as the default customer. */
  customer: string | null;
  onClose: (saved: number) => void;
}

export function RecordSent(props: RecordSentProps): JSX.Element {
  return <div data-stub="RecordSent" data-issue={props.issueKey} data-customer={props.customer ?? ''} onClick={() => props.onClose(0)} />;
}
