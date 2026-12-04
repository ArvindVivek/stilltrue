// The kit UI states (src/kit/ui, contract C14) for every screen, plus the app's own primary button.
// Screens import from here, so a kit re-sync or a local wrapper never touches them. Errors are themed
// one-liners; details go to the console from the caller.
import type { CSSProperties, ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import { AppShell as KitAppShell, type JobStatus } from '@kit/ui';
import { accent, accentText } from './theme';

export { EmptyState, ErrorState, JobProgress, LimitsLine, LoadingState, SampleLimitReached } from '@kit/ui';

/** The finished job JobProgress hands to `onDone`. */
export type FinishedJob = JobStatus;

/** One line under the app name that says what the app is for. It is the listing tagline, word for word. */
export const TAGLINE = 'Know when answers you already sent to customers go stale.';

/**
 * The kit shell with StillTrue's accent, which follows the Atlassian color mode (theme.ts). The tagline
 * sits beside the title in the kit's compact one-line header. `hideTitle` drops the title where Jira's own
 * page header already says "StillTrue" (the global page), so the name never shows twice, and the main region
 * keeps the name for screen readers. It drops the tagline too: alone, the kit right-aligns it over an empty
 * header row, so the page shows it itself (`Tagline`, left-aligned under the tabs).
 */
export function AppShell(props: { title: string; hideTitle?: boolean; children?: ReactNode }) {
  return (
    <KitAppShell
      accent={accent}
      compact
      hideTitle={props.hideTitle}
      title={props.title}
      actions={props.hideTitle ? undefined : <Tagline />}
    >
      {props.children}
    </KitAppShell>
  );
}

/** The tagline line itself, for the shell header or, on the global page, under the tabs. */
export function Tagline(props: { style?: CSSProperties }) {
  return <p style={{ margin: 0, color: token('color.text.subtle'), font: token('font.body.small'), ...props.style }}>{TAGLINE}</p>;
}

/** The accent-filled primary button: the accent's only filled use. Disabled, it is flat gray like every disabled button. */
export function PrimaryButton(props: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      className="st-primary"
      onClick={props.onClick}
      disabled={props.disabled}
      style={{
        background: props.disabled ? token('color.background.disabled') : accent,
        color: props.disabled ? token('color.text.disabled') : accentText,
        border: 'none', borderRadius: token('radius.small'), minHeight: 32, whiteSpace: 'nowrap',
        padding: `${token('space.075')} ${token('space.150')}`, font: token('font.body'), fontWeight: 600,
        cursor: props.disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {props.children}
    </button>
  );
}
