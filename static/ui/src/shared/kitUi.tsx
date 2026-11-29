// Local stand-ins for the kit UI states (kit design section 8 props) until `@kit/ui` is synced on Dec 1.
// Same props as the kit, so the swap is an import change. Errors are themed one-liners; details go to
// the console from the caller.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import { call, type JobView } from './api';
import { accent, accentText } from './theme';

export function AppShell(props: { accent?: string; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ fontFamily: token('font.family.body'), color: token('color.text'), background: token('elevation.surface'), minHeight: '100%' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: token('space.200'), padding: `${token('space.150')} ${token('space.200')}` }}>
        <h1 style={{ font: token('font.heading.medium'), margin: 0 }}>{props.title}</h1>
        {props.actions ? <div>{props.actions}</div> : null}
      </header>
      <main style={{ padding: `0 ${token('space.200')} ${token('space.200')}` }}>{props.children}</main>
    </div>
  );
}

const shimmer = {
  background: token('color.skeleton'),
  borderRadius: token('radius.small'),
} as const;

/** A skeleton in the final layout of the view it stands in for. */
export function LoadingState(props: { layout: 'list' | 'table' | 'cards' | 'detail'; rows: number }) {
  const rows = Array.from({ length: props.rows }, (_, i) => i);
  return (
    <div role="status" aria-label="Loading" data-layout={props.layout} style={{ display: 'grid', gap: token('space.100') }}>
      {rows.map((i) => (
        <div key={i} style={{ ...shimmer, height: props.layout === 'cards' ? 96 : props.layout === 'detail' ? 20 : 36 }} />
      ))}
    </div>
  );
}

export function EmptyState(props: { title: string; body: string; action?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: token('space.400') }}>
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>{props.title}</h2>
      <p style={{ color: token('color.text.subtle') }}>{props.body}</p>
      {props.action ?? null}
    </div>
  );
}

export function ErrorState(props: { title?: string; onRetry: () => void }) {
  return (
    <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: token('space.100'), padding: token('space.200') }}>
      <span>{props.title ?? 'Something went wrong. Please try again.'}</span>
      <PrimaryButton onClick={props.onRetry}>Try again</PrimaryButton>
    </div>
  );
}

export function SampleLimitReached() {
  return (
    <div role="status" style={{ padding: token('space.200'), color: token('color.text.subtle') }}>
      Today&apos;s AI limit for this site is used up. It resets at midnight UTC.
    </div>
  );
}

/** Today's AI use for this site. Renders nothing until the numbers arrive or if they cannot be loaded. */
export function LimitsLine() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    call('getUsage', {}).then(
      (u) => {
        if (!stop) setText(`Today's AI use: ${u.tokensUsedToday.toLocaleString('en-US')} of ${u.tokensPerDay.toLocaleString('en-US')} tokens.`);
      },
      (e: unknown) => console.error('getUsage failed', e),
    );
    return () => {
      stop = true;
    };
  }, []);
  return text ? <div style={{ color: token('color.text.subtle'), font: token('font.body.small') }}>{text}</div> : null;
}

/** Polls getJob every 1.5 s until done or failed. */
export function JobProgress(props: { jobId: string; onDone: (job: JobView) => void }) {
  const [job, setJob] = useState<JobView | null>(null);
  const onDone = useRef(props.onDone);
  useEffect(() => {
    onDone.current = props.onDone;
  });
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const j = await call('getJob', { jobId: props.jobId });
        if (stop) return;
        setJob(j);
        if (j.status === 'done' || j.status === 'failed') onDone.current(j);
        else timer = setTimeout(tick, 1500); // 1.5 s: steps take seconds, and polling faster only adds calls
      } catch (e) {
        console.error('getJob failed', e);
        if (!stop) timer = setTimeout(tick, 3000);
      }
    };
    void tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [props.jobId]);
  const pct = job && job.total > 0 ? Math.round((job.step / job.total) * 100) : 0;
  return (
    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={job?.message || 'Working'}>
      <div style={{ height: 6, background: token('color.background.neutral'), borderRadius: 3 }}>
        <div style={{ width: `${pct}%`, height: 6, background: accent, borderRadius: 3, transition: 'width 300ms ease' }} />
      </div>
      <div style={{ marginTop: token('space.050'), color: token('color.text.subtle'), font: token('font.body.small') }}>{job?.message || 'Starting…'}</div>
    </div>
  );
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
