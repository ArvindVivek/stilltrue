// The kit UI states (src/kit/ui, contract C14) for every screen, plus the app's own primary button.
// Screens import from here, so a kit re-sync or a local wrapper never touches them. Errors are themed
// one-liners; details go to the console from the caller.
import type { ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import { AppShell as KitAppShell, type JobProgressProps } from '@kit/ui';
import { accent, accentText } from './theme';

export { EmptyState, ErrorState, JobProgress, LimitsLine, LoadingState, SampleLimitReached } from '@kit/ui';

/** The finished job JobProgress hands to `onDone` (the kit UI barrel exports no name for it). */
export type FinishedJob = Parameters<JobProgressProps['onDone']>[0];

/** The kit shell with StillTrue's accent, which follows the Atlassian color mode (theme.ts). */
export function AppShell(props: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return <KitAppShell accent={accent} title={props.title} actions={props.actions}>{props.children}</KitAppShell>;
}

/** The accent-filled primary button: the accent's only filled use. */
export function PrimaryButton(props: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      style={{
        background: accent, color: accentText, border: 'none', borderRadius: token('radius.small'),
        padding: `${token('space.075')} ${token('space.150')}`, font: token('font.body'), fontWeight: 600,
        cursor: props.disabled ? 'not-allowed' : 'pointer', opacity: props.disabled ? 0.5 : 1,
      }}
    >
      {props.children}
    </button>
  );
}
