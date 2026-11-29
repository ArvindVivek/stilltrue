// WP-10: the issue panel (design screen A: not set up, paste, drafting, drafted, sent).
import type { JSX } from 'react';

export default function PanelRoot(props: { issueKey: string }): JSX.Element {
  return <div data-stub="PanelRoot" data-issue={props.issueKey} />;
}
