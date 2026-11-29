// WP-16 (hero): the old and new source text for one change event. Props frozen in build-plan 3.5.
import type { JSX } from 'react';

export function DiffView(props: { changeEventId: string; onClose: () => void }): JSX.Element {
  return <div data-stub="DiffView" data-id={props.changeEventId} onClick={props.onClose} />;
}
