// The kit's "today's AI limit is used" message with the time the limit resets, plus one line on what
// still works on this screen. The time comes from the kit's own `kit.limits` resolver, which the kit UI
// also reads straight from the bridge. A blank line holds the place until the time is known, so the
// sentence never changes after it shows; if the lookup fails the kit says "resets every day".
import { useEffect, useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import { SampleLimitReached } from './kitUi';
import { mutedText } from './ui';

export function AiLimitNote(props: { stillWorks?: string }): JSX.Element {
  const [limits, setLimits] = useState<{ resetsAt?: string } | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    import('@forge/bridge')
      .then(({ invoke }) => invoke('kit.limits'))
      .then((info: unknown) => {
        const resetsAt = (info as { resetsAt?: unknown } | null)?.resetsAt;
        if (!cancelled) setLimits({ resetsAt: typeof resetsAt === 'string' ? resetsAt : undefined });
      })
      .catch((e: unknown) => {
        console.error('StillTrue: kit.limits failed', e);
        if (!cancelled) setLimits({});
      });
    return () => { cancelled = true; };
  }, []);

  if (limits === undefined) return <div aria-hidden="true" style={{ minHeight: 44 }} />;
  return (
    <div style={{ display: 'grid', gap: token('space.075') }}>
      <SampleLimitReached resetsAt={limits.resetsAt} />
      {props.stillWorks ? <p style={{ ...mutedText, margin: 0 }}>{props.stillWorks}</p> : null}
    </div>
  );
}
