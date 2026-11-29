// Building blocks shared by the hero screens: state lozenges (icon plus word, never color alone, never
// the accent), the card frame, section headings and the task link. Colors come from tokens only.
import type { CSSProperties, JSX, ReactNode } from 'react';
import Lozenge from '@atlaskit/lozenge';
import { token } from '@atlaskit/tokens';
import AddIcon from '@atlaskit/icon/core/add';
import ArrowRightIcon from '@atlaskit/icon/core/arrow-right';
import DeleteIcon from '@atlaskit/icon/core/delete';
import EditIcon from '@atlaskit/icon/core/edit';
import StatusErrorIcon from '@atlaskit/icon/core/status-error';
import StatusSuccessIcon from '@atlaskit/icon/core/status-success';
import type { SectionChangeKind, Verdict } from '../../../../src/contracts';
import { openLink } from '../shared/nav';
import { LinkButton, SentStateLozenge } from '../shared/ui';

/** A verdict as the fixed word with its icon: Wording only, Needs review, No longer true. */
export function VerdictLozenge(props: { verdict: Verdict }): JSX.Element {
  return props.verdict === 'wording_only'
    ? <SentStateLozenge state="ok" verdict="wording_only" />
    : <SentStateLozenge state="at_risk" verdict={props.verdict} />;
}

type IconComponent = typeof StatusSuccessIcon;
type IconColor = Parameters<IconComponent>[0]['color'];

function IconLozenge(props: { icon: IconComponent; iconColor: IconColor; appearance: 'default' | 'success' | 'removed'; children: string }): JSX.Element {
  const Icon = props.icon;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: token('space.050'), whiteSpace: 'nowrap' }}>
      <Icon label="" color={props.iconColor} />
      <Lozenge appearance={props.appearance}>{props.children}</Lozenge>
    </span>
  );
}

/** One proof-run case result. */
export function PassLozenge(props: { pass: boolean }): JSX.Element {
  return props.pass
    ? <IconLozenge icon={StatusSuccessIcon} iconColor={token('color.icon.success')} appearance="success">Pass</IconLozenge>
    : <IconLozenge icon={StatusErrorIcon} iconColor={token('color.icon.danger')} appearance="removed">Fail</IconLozenge>;
}

export const KIND_WORDS: Record<SectionChangeKind, string> = {
  edited: 'Edited', added: 'New section', removed: 'Removed section', moved: 'Moved',
};
const KIND_ICON: Record<SectionChangeKind, IconComponent> = { edited: EditIcon, added: AddIcon, removed: DeleteIcon, moved: ArrowRightIcon };

/** What happened to one section. Neutral on purpose: the verdict, not the edit, carries the risk. */
export function KindLozenge(props: { kind: SectionChangeKind }): JSX.Element {
  return <IconLozenge icon={KIND_ICON[props.kind]} iconColor={token('color.icon.subtle')} appearance="default">{KIND_WORDS[props.kind]}</IconLozenge>;
}

export const cardStyle: CSSProperties = {
  border: `1px solid ${token('color.border')}`, borderRadius: token('radius.medium'), background: token('elevation.surface.raised'),
  boxShadow: token('elevation.shadow.raised'), padding: token('space.200'), display: 'grid', gap: token('space.150'),
};

export const subtleText: CSSProperties = { color: token('color.text.subtle'), font: token('font.body.small') };

export function SectionHeading(props: { children: ReactNode; id?: string }): JSX.Element {
  return <h2 id={props.id} style={{ font: token('font.heading.small'), margin: 0 }}>{props.children}</h2>;
}

/** Jira task links are site-relative so they work on any site; the bridge router resolves them. */
export function taskHref(taskKey: string): string {
  return `/browse/${encodeURIComponent(taskKey)}`;
}

export function TaskLink(props: { taskKey: string; children?: ReactNode }): JSX.Element {
  return <LinkButton onClick={() => openLink(taskHref(props.taskKey))}>{props.children ?? `Task ${props.taskKey}`}</LinkButton>;
}

/** A themed one-line failure for an action (the details already went to the console). */
export function InlineError(props: { children: string }): JSX.Element {
  return (
    <div role="alert" style={{ display: 'inline-flex', alignItems: 'center', gap: token('space.050'), color: token('color.text.danger'), font: token('font.body.small') }}>
      <StatusErrorIcon label="" color={token('color.icon.danger')} />
      <span>{props.children}</span>
    </div>
  );
}
