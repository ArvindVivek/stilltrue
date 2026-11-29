// Small shared building blocks: status and state lozenges (always icon plus word, never color alone),
// source chips, the accent link, a secondary button and a grid skeleton. Colors come from tokens only;
// the accent appears only on links (and on the primary button and selected tab elsewhere).
import type { CSSProperties, JSX, ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import { token } from '@atlaskit/tokens';
import CheckCircleIcon from '@atlaskit/icon/core/check-circle';
import StatusErrorIcon from '@atlaskit/icon/core/status-error';
import StatusInformationIcon from '@atlaskit/icon/core/status-information';
import StatusSuccessIcon from '@atlaskit/icon/core/status-success';
import StatusWarningIcon from '@atlaskit/icon/core/status-warning';
import type { AnswerStatus, Chip, SentState, Verdict } from '../../../../src/contracts';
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
  return <Lozenge appearance="new">Sample data</Lozenge>;
}

const linkStyle: CSSProperties = {
  color: accent, background: 'none', border: 'none', padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline',
};

/** A link-styled button (accent). */
export function LinkButton(props: { onClick: () => void; children: ReactNode }): JSX.Element {
  return <button type="button" onClick={props.onClick} style={linkStyle}>{props.children}</button>;
}

/** A source chip. The word Policy or Done work comes from the chip kind (set in code), never from the model. */
export function chipText(chip: Chip): string {
  const prefix = chip.kind === 'policy' ? 'Policy' : 'Done work';
  return chip.label.startsWith(`${prefix}:`) ? chip.label : `${prefix}: ${chip.label}`;
}

export function ChipLink(props: { chip: Chip }): JSX.Element {
  const { chip } = props;
  return (
    <a
      href={chip.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.preventDefault();
        openLink(chip.href);
      }}
      style={{
        color: accent, textDecoration: 'underline', border: `1px solid ${token('color.border')}`, borderRadius: token('radius.small'),
        padding: `0 ${token('space.075')}`, font: token('font.body.small'), background: token('color.background.neutral.subtle'),
      }}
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

/** A skeleton with the same column template as the real grid, so the layout does not jump when data arrives. */
export function GridSkeleton(props: { template: string; rows: number; label?: string }): JSX.Element {
  return (
    <div role="status" aria-label={props.label ?? 'Loading'} style={{ display: 'grid', gap: token('space.100') }}>
      {Array.from({ length: props.rows }, (_, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: props.template, gap: token('space.150'), alignItems: 'center' }}>
          {props.template.split(' ').map((_c, j) => (
            <div key={j} style={{ height: 28, background: token('color.skeleton'), borderRadius: token('radius.small') }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export const mutedText: CSSProperties = { color: token('color.text.subtle'), font: token('font.body.small') };
