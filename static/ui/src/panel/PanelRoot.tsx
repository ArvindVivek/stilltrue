// The issue panel (design screen A): not set up, paste, drafting, drafted, sent, with the at-risk alert
// above the ledger. Every state has a skeleton or themed one-liner; errors go to the console only.
import { useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import type { PanelData } from '../../../../src/contracts';
import { call, isNotAvailable } from '../shared/api';
import { countsLine, plural } from '../shared/format';
import { EmptyState, ErrorState, JobProgress, PrimaryButton } from '../shared/kitUi';
import { openApp } from '../shared/nav';
import { useResource } from '../shared/useResource';
import { Banner, PanelSkeleton, SampleLozenge, SecondaryButton, mutedText } from '../shared/ui';
import { AtRiskAlert } from '../hero/AtRiskAlert';
import { DiffView } from '../hero/DiffView';
import { RecordSent } from '../record/RecordSent';
import { PasteBox } from './PasteBox';
import { SentLedger } from './SentLedger';

export const LOAD_ERROR = 'Something went wrong loading this review. Try again.';

/** "Ask Dana Lee (encryption) or Sam Park." (design screen A); null when nobody is known. */
export function askExpertsText(experts: NonNullable<PanelData['askExperts']>): string | null {
  const names = experts.map((e) => (e.topic ? `${e.name} (${e.topic})` : e.name));
  if (names.length === 0) return null;
  if (names.length <= 2) return `Ask ${names.join(' or ')}.`;
  return `Ask ${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}.`;
}

/** Screen readers still hear the app name; sighted users already see it in Jira's own panel title. */
export const visuallyHidden: CSSProperties = {
  position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
};

function Header(props: { customer: string | null; sample: boolean }): JSX.Element {
  const visible = props.customer !== null || props.sample;
  return (
    // Jira already titles the panel "StillTrue", so a second visible title would repeat it. The heading stays for
    // screen readers; the visible line only says which customer this is.
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: token('space.100'), marginBottom: visible ? token('space.150') : 0 }}>
      <h1 style={visuallyHidden}>StillTrue</h1>
      {props.customer ? <span style={{ font: token('font.heading.xsmall') }}>{props.customer}</span> : null}
      {props.sample ? <SampleLozenge /> : null}
    </header>
  );
}

/** The three counts as one thin bar, so the split shows at a glance. The words above it carry the meaning. */
function CountsBar(props: { counts: NonNullable<PanelData['counts']> }): JSX.Element {
  // The same three colors as the status icons: green, blue and gray.
  const parts: { n: number; color: string }[] = [
    { n: props.counts.supported, color: token('color.background.success.bold') },
    { n: props.counts.policy_only, color: token('color.background.information.bold') },
    { n: props.counts.no_evidence, color: token('color.background.accent.gray.subtle') },
  ];
  return (
    <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 8, borderRadius: token('radius.small'), overflow: 'hidden' }}>
      {parts.filter((p) => p.n > 0).map((p) => <div key={p.color} style={{ flexGrow: p.n, flexBasis: 0, background: p.color }} />)}
    </div>
  );
}

function Frame(props: { customer?: string | null; sample?: boolean; children: ReactNode }): JSX.Element {
  return (
    <div style={{ fontFamily: token('font.family.body'), color: token('color.text'), background: token('elevation.surface'), padding: token('space.200') }}>
      <Header customer={props.customer ?? null} sample={props.sample ?? false} />
      {props.children}
    </div>
  );
}

export default function PanelRoot(props: { issueKey: string }): JSX.Element {
  const { issueKey } = props;
  const res = useResource(() => call('getPanel', { issueKey }), [issueKey]);
  // A draft job started from this panel before the server knows about it, and jobs already finished.
  const [localJob, setLocalJob] = useState<{ reviewId: string; jobId: string; warnings: string[] } | null>(null);
  const [finishedJob, setFinishedJob] = useState<string | null>(null);
  const [draftFailed, setDraftFailed] = useState(false);
  const [limit, setLimit] = useState(false);
  const [overlay, setOverlay] = useState<{ kind: 'record' } | { kind: 'diff'; id: string } | null>(null);

  if (res.status === 'loading') {
    return (
      <Frame>
        <PanelSkeleton />
      </Frame>
    );
  }
  if (res.status === 'error') {
    return (
      <Frame>
        <ErrorState title={LOAD_ERROR} onRetry={res.reload} />
      </Frame>
    );
  }
  const data = res.data;
  if (isNotAvailable(data)) {
    return (
      <Frame>
        <EmptyState title="Not available" body="You cannot view this review. Ask a project admin for access." />
      </Frame>
    );
  }
  return <Loaded data={data} issueKey={issueKey} refresh={res.refresh} state={{ localJob, setLocalJob, finishedJob, setFinishedJob, draftFailed, setDraftFailed, limit, setLimit, overlay, setOverlay }} />;
}

interface LocalState {
  localJob: { reviewId: string; jobId: string; warnings: string[] } | null;
  setLocalJob: (j: LocalState['localJob']) => void;
  finishedJob: string | null;
  setFinishedJob: (id: string | null) => void;
  draftFailed: boolean;
  setDraftFailed: (b: boolean) => void;
  limit: boolean;
  setLimit: (b: boolean) => void;
  overlay: { kind: 'record' } | { kind: 'diff'; id: string } | null;
  setOverlay: (o: LocalState['overlay']) => void;
}

function Loaded(props: { data: PanelData; issueKey: string; refresh: () => void; state: LocalState }): JSX.Element {
  const { data, issueKey, refresh, state } = props;
  const customer = data.review?.customer ?? null;
  const frame = (children: ReactNode) => <Frame customer={customer} sample={data.sample}>{children}</Frame>;

  if (!data.setupDone) {
    return frame(
      <EmptyState
        title="To start, choose your policy space and security project."
        body="StillTrue needs to know where your policies and finished work live."
        action={<PrimaryButton onClick={() => openApp('/setup')}>Open setup</PrimaryButton>}
      />,
    );
  }

  if (state.overlay?.kind === 'record') {
    return frame(
      <RecordSent
        issueKey={issueKey}
        customer={customer}
        onClose={(saved) => {
          state.setOverlay(null);
          if (saved > 0) refresh();
        }}
      />,
    );
  }
  if (state.overlay?.kind === 'diff') {
    return frame(<DiffView changeEventId={state.overlay.id} onClose={() => state.setOverlay(null)} />);
  }

  const alert = <AtRiskAlert alerts={data.alerts} onOpenDiff={(id) => state.setOverlay({ kind: 'diff', id })} />;

  if (data.sent) {
    return frame(
      <div style={{ display: 'grid', gap: token('space.150') }}>
        {alert}
        <SentLedger customer={customer ?? 'the customer'} exportedAt={data.sent.exportedAt} count={data.sent.count} rows={data.sent.rows} />
        {data.review ? (
          <div>
            <SecondaryButton onClick={() => openApp(`/review/${data.review?.id ?? ''}`)}>Open full grid</SecondaryButton>
          </div>
        ) : null}
      </div>,
    );
  }

  const activeJobId = state.localJob?.jobId ?? (data.counts === null ? data.jobId : null);
  if (activeJobId && activeJobId !== state.finishedJob) {
    const reviewId = state.localJob?.reviewId ?? data.review?.id ?? null;
    return frame(
      <div style={{ display: 'grid', gap: token('space.150') }}>
        {alert}
        {state.localJob?.warnings.map((w) => <div key={w} style={mutedText}>{w}</div>)}
        {state.draftFailed ? (
          <Banner
            tone="danger"
            role="alert"
            action={
              <SecondaryButton
                onClick={() => {
                  if (!reviewId) return;
                  state.setDraftFailed(false);
                  call('startDraft', { reviewId }).then(
                    (r) => {
                      if ('limit' in r) state.setLimit(true);
                      else state.setLocalJob({ reviewId, jobId: r.jobId, warnings: [] });
                    },
                    (e: unknown) => {
                      console.error('StillTrue: restart draft failed', e);
                      state.setDraftFailed(true);
                    },
                  );
                }}
              >
                Try again
              </SecondaryButton>
            }
          >
            Drafting stopped before it finished. Try again.
          </Banner>
        ) : (
          <JobProgress
            key={activeJobId}
            jobId={activeJobId}
            hideSteps // the draft job pads its step list to the import cap; the bar and message count questions
            onDone={(job) => {
              if (job.status === 'failed') {
                state.setDraftFailed(true);
                return;
              }
              state.setFinishedJob(activeJobId);
              state.setLocalJob(null);
              refresh();
            }}
          />
        )}
        {state.draftFailed ? null : <PanelSkeleton />}
      </div>,
    );
  }

  if (data.counts) {
    const needExpert = data.counts.no_evidence;
    const total = data.counts.supported + data.counts.policy_only + data.counts.no_evidence;
    return frame(
      <div style={{ display: 'grid', gap: token('space.150') }}>
        {alert}
        <div style={{ display: 'grid', gap: token('space.075') }}>
          <div style={mutedText}>{`${plural(total, 'answer', 'answers')} drafted. Check and approve them in the full grid, then export.`}</div>
          <div style={{ font: token('font.heading.small') }}>{countsLine(data.counts)}</div>
          <CountsBar counts={data.counts} />
        </div>
        {needExpert > 0 ? (
          <div style={{ color: token('color.text.subtle') }}>
            {needExpert === 1 ? '1 question needs an expert.' : `${needExpert} questions need an expert.`}{' '}
            {askExpertsText(data.askExperts ?? []) ?? 'The full grid shows who to ask.'}
          </div>
        ) : null}
        <div>
          <PrimaryButton onClick={() => openApp(`/review/${data.review?.id ?? ''}`)}>Open full grid</PrimaryButton>
        </div>
      </div>,
    );
  }

  return frame(
    <div style={{ display: 'grid', gap: token('space.150') }}>
      {alert}
      {/* At the AI limit the paste box keeps its place and its text; it turns Draft off and says what still works. */}
      <PasteBox
        issueKey={issueKey}
        limited={state.limit}
        onLimit={() => state.setLimit(true)}
        onDrafting={(reviewId, jobId, warnings) => {
          state.setFinishedJob(null);
          state.setDraftFailed(false);
          state.setLocalJob({ reviewId, jobId, warnings });
        }}
        onRecordSent={() => state.setOverlay({ kind: 'record' })}
      />
    </div>,
  );
}
