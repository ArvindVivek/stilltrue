// WP-16 (hero): the old and new source text for one change event. Props frozen in build-plan 3.5.
// One block per changed section, before and after side by side (stacked when narrow). Changed words are
// struck through (removed) or underlined (added) as well as tinted, so the marks never rely on color alone.
import type { CSSProperties, JSX } from 'react';
import { token } from '@atlaskit/tokens';
import ArrowLeftIcon from '@atlaskit/icon/core/arrow-left';
import type { DiffData, SectionChange } from '../../../../src/contracts';
import { call } from '../shared/api';
import { ErrorState } from '../shared/kitUi';
import { openLink } from '../shared/nav';
import { LinkButton, SecondaryButton } from '../shared/ui';
import { useResource } from '../shared/useResource';
import { KindLozenge, SectionHeading, cardStyle, subtleText } from './heroUi';
import { wordDiff, type DiffSegment } from './wordDiff';

export const DIFF_LOAD_ERROR = 'Could not load this change. Please try again.';
export const DIFF_LEGEND = 'Struck-through words were removed. Underlined words were added.';

const columns: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: token('space.150') };
const textBox: CSSProperties = {
  margin: 0, padding: token('space.100'), borderRadius: token('radius.small'), background: token('color.background.neutral.subtle'),
  border: `1px solid ${token('color.border')}`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.6,
};
const delStyle: CSSProperties = { textDecoration: 'line-through', background: token('color.background.danger'), color: token('color.text') };
const insStyle: CSSProperties = { textDecoration: 'underline', background: token('color.background.success'), color: token('color.text') };

function Segments(props: { segments: DiffSegment[] }): JSX.Element {
  return (
    <>
      {props.segments.map((s, i) => {
        if (s.op === 'del') return <del key={i} style={delStyle}>{s.text}</del>;
        if (s.op === 'ins') return <ins key={i} style={insStyle}>{s.text}</ins>;
        return <span key={i}>{s.text}</span>;
      })}
    </>
  );
}

function Side(props: { label: string; children: JSX.Element | string }): JSX.Element {
  return (
    <div style={{ display: 'grid', gap: token('space.050'), alignContent: 'start', minWidth: 0 }}>
      <div style={{ ...subtleText, fontWeight: 600 }}>{props.label}</div>
      <p style={textBox}>{props.children}</p>
    </div>
  );
}

function SectionDiff(props: { change: SectionChange }): JSX.Element {
  const c = props.change;
  const oldText = c.oldText ?? '';
  const newText = c.newText ?? '';
  const d = wordDiff(oldText, newText);
  const unchanged = c.oldText !== null && c.newText !== null && oldText === newText;
  return (
    <article aria-label={`Section ${c.heading}`} style={cardStyle}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100') }}>
        <h3 style={{ font: token('font.heading.xsmall'), margin: 0 }}>{c.heading}</h3>
        <KindLozenge kind={c.kind} />
      </div>
      {unchanged ? <div style={subtleText}>The section moved on the page. Its text did not change.</div> : null}
      <div style={columns}>
        <Side label="Before">{c.oldText === null ? <span style={subtleText}>This section is new.</span> : <Segments segments={d.before} />}</Side>
        <Side label="After">{c.newText === null ? <span style={subtleText}>This section was removed.</span> : <Segments segments={d.after} />}</Side>
      </div>
    </article>
  );
}

/** The skeleton has the final layout: header, legend and one two-column section block. */
function DiffSkeleton(): JSX.Element {
  const bar = (h: number, w = '100%'): JSX.Element => <div style={{ height: h, width: w, background: token('color.skeleton'), borderRadius: token('radius.small') }} />;
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: token('space.150') }}>
      {bar(20, '60%')}
      <div style={cardStyle}>
        {bar(16, '40%')}
        <div style={columns}>
          {bar(96)}
          {bar(96)}
        </div>
      </div>
    </div>
  );
}

function DiffBody(props: { data: DiffData }): JSX.Element {
  const { data } = props;
  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: token('space.100') }}>
        <SectionHeading>{`What changed in ${data.sourceTitle}`}</SectionHeading>
        <LinkButton onClick={() => openLink(data.href)}>{`Open ${data.sourceTitle}`}</LinkButton>
      </div>
      {data.changes.length === 0 ? (
        <p style={{ ...subtleText, margin: 0 }}>No text changed in the sections your sent answers cite.</p>
      ) : (
        <>
          <p style={{ ...subtleText, margin: 0 }}>{DIFF_LEGEND}</p>
          {data.changes.map((c) => <SectionDiff key={`${c.anchor}|${c.kind}`} change={c} />)}
        </>
      )}
    </div>
  );
}

export function DiffView(props: { changeEventId: string; onClose: () => void }): JSX.Element {
  const res = useResource(() => call('getDiff', { changeEventId: props.changeEventId }), [props.changeEventId]);
  return (
    <div style={{ display: 'grid', gap: token('space.150') }}>
      <div>
        <SecondaryButton subtle onClick={props.onClose}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: token('space.050') }}>
            <ArrowLeftIcon label="" />
            Back
          </span>
        </SecondaryButton>
      </div>
      {res.status === 'loading' ? <DiffSkeleton /> : null}
      {res.status === 'error' ? <ErrorState title={DIFF_LOAD_ERROR} onRetry={res.reload} /> : null}
      {res.status === 'ready' ? <DiffBody data={res.data} /> : null}
    </div>
  );
}
