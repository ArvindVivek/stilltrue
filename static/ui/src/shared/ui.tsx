// Small shared building blocks: status and state lozenges (always icon plus word, never color alone),
// source chips, the accent link, a secondary button and a grid skeleton. Colors come from tokens only;
// the accent appears only on links (and on the primary button and selected tab elsewhere).
import type { CSSProperties, JSX, ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import { token } from '@atlaskit/tokens';
import type { AnswerStatus, Chip, SentState, Verdict } from '../../../../src/contracts';
import { ArrowLeftIcon, CheckCircleIcon, StatusErrorIcon, StatusInformationIcon, StatusSuccessIcon, StatusWarningIcon } from './icons';
import { openLink } from './nav';
import { accent } from './theme';

type LozengeAppearance = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success';
type IconComponent = typeof StatusSuccessIcon;
type IconColor = Parameters<IconComponent>[0]['color'];

/** An icon followed by a lozenge with the same meaning in words. The icon is decoration; the word carries the state. */
function IconLozenge(props: { icon: IconComponent; iconColor: IconColor; appearance: LozengeAppearance; children: string; testId?: string }): JSX.Element {
  const Icon = props.icon;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: token('space.050'), whiteSpace: 'nowrap' }}>
      <Icon label="" color={props.iconColor} />
      <Lozenge appearance={props.appearance} testId={props.testId}>{props.children}</Lozenge>
    </span>
  );
}

export const STATUS_WORDS: Record<AnswerStatus, string> = { supported: 'Supported', policy_only: 'Policy only', no_evidence: 'No evidence' };

export function StatusLozenge(props: { status: AnswerStatus }): JSX.Element {
  switch (props.status) {
    case 'supported':
      return <IconLozenge icon={StatusSuccessIcon} iconColor={token('color.icon.success')} appearance="success">{STATUS_WORDS.supported}</IconLozenge>;
    case 'policy_only':
      return <IconLozenge icon={StatusInformationIcon} iconColor={token('color.icon.information')} appearance="inprogress">{STATUS_WORDS.policy_only}</IconLozenge>;
    case 'no_evidence':
      return <IconLozenge icon={StatusWarningIcon} iconColor={token('color.icon.subtle')} appearance="default">{STATUS_WORDS.no_evidence}</IconLozenge>;
  }
}

export const VERDICT_WORDS: Record<Verdict, string> = { wording_only: 'Wording only', needs_review: 'Needs review', no_longer_true: 'No longer true' };

/** The state of one sent answer: watched, needs review, no longer true, wording only, or resolved. */
export function SentStateLozenge(props: { state: SentState; verdict: Verdict | null }): JSX.Element {
  if (props.state === 'resolved') {
    return <IconLozenge icon={CheckCircleIcon} iconColor={token('color.icon.success')} appearance="success">Resolved</IconLozenge>;
  }
  if (props.state === 'at_risk') {
    if (props.verdict === 'no_longer_true') {
      return <IconLozenge icon={StatusErrorIcon} iconColor={token('color.icon.danger')} appearance="removed">{VERDICT_WORDS.no_longer_true}</IconLozenge>;
    }
    return <IconLozenge icon={StatusWarningIcon} iconColor={token('color.icon.warning')} appearance="moved">{VERDICT_WORDS.needs_review}</IconLozenge>;
  }
  if (props.verdict === 'wording_only') {
    return <IconLozenge icon={StatusInformationIcon} iconColor={token('color.icon.subtle')} appearance="default">{VERDICT_WORDS.wording_only}</IconLozenge>;
  }
  return <IconLozenge icon={StatusInformationIcon} iconColor={token('color.icon.subtle')} appearance="default">Watched</IconLozenge>;
}

export function ApprovedLozenge(): JSX.Element {
  return <IconLozenge icon={CheckCircleIcon} iconColor={token('color.icon.success')} appearance="success">Approved</IconLozenge>;
}

/** "Sample data" in a lozenge wherever sample content appears (design copy rules). */
export function SampleLozenge(): JSX.Element {
  // flexShrink 0: in a flex row next to long text the lozenge shrank to "Sampl..." (Setup, Sample data section).
  return <span style={{ flexShrink: 0 }}><Lozenge appearance="new">Sample data</Lozenge></span>;
}

const linkStyle: CSSProperties = {
  color: accent, background: 'none', border: 'none', padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline',
  textUnderlineOffset: 2, textAlign: 'left',
};

/** A link-styled button (accent). */
export function LinkButton(props: { onClick: () => void; children: ReactNode }): JSX.Element {
  return <button type="button" className="st-link" onClick={props.onClick} style={linkStyle}>{props.children}</button>;
}

/** The way back out of a detail view: an arrow and the name of the place it returns to. */
export function BackLink(props: { onClick: () => void; children: string }): JSX.Element {
  return (
    <button type="button" className="st-link" onClick={props.onClick} style={{ ...linkStyle, display: 'inline-flex', alignItems: 'center', gap: token('space.050') }}>
      <ArrowLeftIcon label="" color="currentColor" size="small" />
      {props.children}
    </button>
  );
}

type Tone = 'info' | 'success' | 'warning' | 'danger';
const TONES: Record<Tone, { icon: IconComponent; iconColor: IconColor; background: string }> = {
  info: { icon: StatusInformationIcon, iconColor: token('color.icon.information'), background: token('color.background.information') },
  success: { icon: StatusSuccessIcon, iconColor: token('color.icon.success'), background: token('color.background.success') },
  warning: { icon: StatusWarningIcon, iconColor: token('color.icon.warning'), background: token('color.background.warning') },
  danger: { icon: StatusErrorIcon, iconColor: token('color.icon.danger'), background: token('color.background.danger') },
};

/**
 * One message in a soft tinted strip: an icon, a sentence and an optional action on the right. It keeps a
 * message next to the thing it is about, where a full-height centered state would push the page down.
 * The tone is carried by the icon and the words; the text itself stays the normal text color.
 */
export function Banner(props: { tone: Tone; children: ReactNode; action?: ReactNode; role?: 'status' | 'alert' }): JSX.Element {
  const tone = TONES[props.tone];
  const Icon = tone.icon;
  return (
    <div
      role={props.role}
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${token('space.100')} ${token('space.150')}`,
        padding: `${token('space.100')} ${token('space.150')}`, borderRadius: token('radius.medium'), background: tone.background, color: token('color.text'),
      }}
    >
      <span style={{ display: 'flex', alignItems: 'flex-start', gap: token('space.100'), flex: '1 1 240px', minWidth: 0 }}>
        <span style={{ display: 'inline-flex', flexShrink: 0, paddingTop: 2 }}><Icon label="" color={tone.iconColor} /></span>
        <span style={{ minWidth: 0 }}>{props.children}</span>
      </span>
      {props.action ?? null}
    </div>
  );
}

/** One gray bar of a loading skeleton. Each screen lays these out in its final shape, so nothing jumps when data lands. */
export function Bar(props: { w?: number | string; h?: number }): JSX.Element {
  return <div style={{ height: props.h ?? 16, width: props.w ?? '100%', maxWidth: '100%', background: token('color.skeleton'), borderRadius: token('radius.small') }} />;
}

/** A source chip. The word Policy or Done work comes from the chip kind (set in code), never from the model. */
export function chipText(chip: Chip): string {
  const prefix = chip.kind === 'policy' ? 'Policy' : 'Done work';
  return chip.label.startsWith(`${prefix}:`) ? chip.label : `${prefix}: ${chip.label}`;
}

export function ChipLink(props: { chip: Chip }): JSX.Element {
  const { chip } = props;
  const pill = {
    borderRadius: token('radius.small'), display: 'inline-block', maxWidth: '100%', overflowWrap: 'anywhere',
    padding: `${token('space.025')} ${token('space.075')}`, font: token('font.body.small'), background: token('color.background.neutral'),
  } as const;
  // No href: a source the viewer can't open. It keeps the pill shape in plain text, not the link color.
  if (!chip.href) return <span className="st-chip" style={{ ...pill, color: token('color.text.subtle') }}>{chipText(chip)}</span>;
  return (
    <a
      href={chip.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.preventDefault();
        openLink(chip.href);
      }}
      className="st-chip"
      // A quiet pill: the shape says "link", so it needs no underline or border, and a row of three stays calm.
      style={{ ...pill, color: accent, textDecoration: 'none' }}
    >
      {chipText(chip)}
    </a>
  );
}

export function SecondaryButton(props: { onClick: () => void; children: ReactNode; isDisabled?: boolean; subtle?: boolean; label?: string }): JSX.Element {
  return (
    <Button appearance={props.subtle ? 'subtle' : 'default'} onClick={props.onClick} isDisabled={props.isDisabled} aria-label={props.label}>
      {props.children}
    </Button>
  );
}

/**
 * The panel before its data lands, and while a draft runs: the lines of the summary it turns into.
 * main.tsx shows the same lines before the page knows which module it is, so the first paint does not change shape.
 */
export function PanelSkeleton(): JSX.Element {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: token('space.150') }}>
      <Bar w="46%" h={14} />
      <Bar w="78%" h={18} />
      <Bar h={8} />
      <Bar w="88%" />
      <Bar w={132} h={32} />
    </div>
  );
}

/** The small gray column header text of a table. */
export const headText: CSSProperties = { font: token('font.body.small'), fontWeight: 600, color: token('color.text.subtle') };

export const mutedText: CSSProperties = { color: token('color.text.subtle'), font: token('font.body.small') };
