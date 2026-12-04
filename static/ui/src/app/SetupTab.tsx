// Setup tab (design screen F): where policies and finished work live, who to ask, index status,
// sample data, the AI provider in plain words and what is sent to Anthropic.
// One column of sections under hairlines. A job's progress and its failure show inside the section that
// started it, and the loading state has the same sections with bars where the fields go.
import { useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import Textfield from '@atlaskit/textfield';
import type { SetupData } from '../../../../src/contracts';
import { call, type SetupInput } from '../shared/api';
import { timeAgo } from '../shared/format';
import { StatusSuccessIcon } from '../shared/icons';
import { ErrorState, JobProgress, LimitsLine, PrimaryButton } from '../shared/kitUi';
import { useResumeJob } from '../shared/resume';
import { useResource } from '../shared/useResource';
import { Banner, Bar, LinkButton, SampleLozenge, SecondaryButton, headText, mutedText } from '../shared/ui';
import { PersonPicker } from './PersonPicker';

export const SETUP_LOAD_ERROR = 'Something went wrong loading Setup. Try again.';
export const SETUP_SAVE_ERROR = 'Something went wrong saving Setup. Try again.';
export const DONE_NOTE = 'We count a ticket as finished work when Jira marks it Done.';
export const JOB_FAILED = 'That did not finish. Try again.';
export const SENT_TO_ANTHROPIC =
  "When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API to write and check the draft. When a cited page changes, it sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected. It does not send customer names, user names, email addresses or attachments. Anthropic's commercial terms apply.";

const PROVIDER_TEXT: Record<SetupData['provider'], string> = {
  claude: "Drafts are written by Anthropic's Claude.",
  'forge-llm': "Drafts are written by Atlassian's built-in AI.",
  off: 'AI drafting is switched off. You can still record answers you already sent.',
};

type JobKey = 'reindex' | 'loadSample' | 'removeSample';

/** A form reads best as a narrow column; wider than this and the labels drift away from their fields. */
const FORM_WIDTH = 720;
const page: CSSProperties = { display: 'grid', gap: token('space.300'), maxWidth: FORM_WIDTH };
const labelStyle: CSSProperties = { font: token('font.body.small'), fontWeight: 600, color: token('color.text.subtle') };
const hintStyle: CSSProperties = { fontWeight: 400 };
const field: CSSProperties = { display: 'grid', gap: token('space.050') };

export default function SetupTab(): JSX.Element {
  const res = useResource(() => call('getSetup', {}), []);
  if (res.status === 'loading') return <SetupLoading />;
  if (res.status === 'error') return <ErrorState title={SETUP_LOAD_ERROR} onRetry={res.reload} />;
  return <SetupForm data={res.data} refresh={res.refresh} />;
}

function Section(props: { title: string; first?: boolean; children: ReactNode }): JSX.Element {
  return (
    <section
      style={{
        display: 'grid', gap: token('space.150'),
        ...(props.first ? {} : { borderTop: `1px solid ${token('color.border')}`, paddingTop: token('space.300') }),
      }}
    >
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>{props.title}</h2>
      {props.children}
    </section>
  );
}

/** Setup before it lands: the same sections, with bars where the fields, lines and buttons go. */
function SetupLoading(): JSX.Element {
  const fieldBars = (w: number): JSX.Element => <div style={field}><Bar w={w} h={14} /><Bar h={36} /></div>;
  const part = (first: boolean, children: ReactNode): JSX.Element => (
    <div style={{ display: 'grid', gap: token('space.150'), ...(first ? {} : { borderTop: `1px solid ${token('color.border')}`, paddingTop: token('space.300') }) }}>
      {children}
    </div>
  );
  return (
    <div role="status" aria-label="Loading" style={page}>
      {part(true, <><Bar w={240} h={20} />{fieldBars(300)}{fieldBars(220)}{fieldBars(260)}</>)}
      {part(false, <><Bar w={110} h={20} /><Bar w="90%" h={14} /><Bar h={36} /><Bar w={104} h={32} /></>)}
      <Bar w={104} h={32} />
      {part(false, <><Bar w={70} h={20} /><Bar w="70%" /><Bar w={88} h={32} /></>)}
      {part(false, <><Bar w={120} h={20} /><Bar w="95%" h={14} /><Bar w={148} h={32} /></>)}
      {part(false, <><Bar w={40} h={20} /><Bar w="50%" /><Bar w="60%" h={14} /><Bar h={72} /></>)}
    </div>
  );
}

function SetupForm(props: { data: SetupData; refresh: () => void }): JSX.Element {
  const { data } = props;
  const [spaces, setSpaces] = useState(data.spaces.join(', '));
  const [projectKey, setProjectKey] = useState(data.projectKey ?? '');
  const [dealProjectKey, setDealProjectKey] = useState(data.dealProjectKey ?? '');
  const [expertMap, setExpertMap] = useState(data.expertMap);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  /** The job last started, so its progress and its failure show in the section that started it. */
  const [jobKey, setJobKey] = useState<JobKey | null>(null);
  const [jobFailed, setJobFailed] = useState(false);
  const resuming = useResumeJob('setup', (job) => {
    const key = job.startedBy;
    if (key !== 'reindex' && key !== 'loadSample' && key !== 'removeSample') return;
    setJobKey((cur) => cur ?? key);
    setJobId((cur) => cur ?? job.jobId);
  });

  async function save(): Promise<void> {
    const input: SetupInput = {
      spaces: spaces.split(',').map((s) => s.trim()).filter((s) => s !== ''),
      projectKey: projectKey.trim() || null,
      dealProjectKey: dealProjectKey.trim() || null,
      // Setup stores the account id. The name is Jira's to keep, so it is not sent back.
      expertMap: expertMap
        .filter((e) => e.keyword.trim() !== '' && e.accountId.trim() !== '')
        .map((e) => ({ keyword: e.keyword, accountId: e.accountId })),
    };
    setSaving(true);
    setSaved(false);
    setSaveFailed(false);
    try {
      await call('saveSetup', input);
      setSaved(true);
    } catch (e) {
      console.error('StillTrue: saveSetup failed', e);
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function startJob(key: JobKey): Promise<void> {
    setJobFailed(false);
    setJobKey(key);
    try {
      const r = await call(key, {});
      setJobId(r.jobId);
    } catch (e) {
      console.error(`StillTrue: ${key} failed`, e);
      setJobFailed(true);
    }
  }

  /** The running job's progress, or its failure with a real retry, for the section that owns `keys`. */
  function jobState(keys: JobKey[]): JSX.Element | null {
    if (jobKey === null || !keys.includes(jobKey)) return null;
    if (jobId) {
      return (
        <JobProgress
          key={jobId}
          jobId={jobId}
          onDone={(job) => {
            setJobId(null);
            if (job.status === 'failed') setJobFailed(true);
            props.refresh();
          }}
        />
      );
    }
    if (!jobFailed) return null;
    return (
      <Banner tone="danger" role="alert" action={<SecondaryButton onClick={() => void startJob(jobKey)}>Try again</SecondaryButton>}>
        {JOB_FAILED}
      </Banner>
    );
  }

  const idx = data.index;
  return (
    <div style={page}>
      <Section title="Where your answers come from" first>
        <div style={field}>
          <label htmlFor="st-spaces" style={labelStyle}>Policy spaces <span style={hintStyle}>(Confluence space keys, separated by commas)</span></label>
          <Textfield id="st-spaces" value={spaces} placeholder="NWSEC" onChange={(e) => setSpaces(e.currentTarget.value)} />
        </div>
        <div style={field}>
          <label htmlFor="st-project" style={labelStyle}>Security project <span style={hintStyle}>(Jira project key)</span></label>
          <Textfield id="st-project" value={projectKey} placeholder="SEC" onChange={(e) => setProjectKey(e.currentTarget.value)} />
          <div style={mutedText}>{DONE_NOTE}</div>
        </div>
        <div style={field}>
          <label htmlFor="st-deals" style={labelStyle}>Deals project <span style={hintStyle}>(where your review issues live)</span></label>
          <Textfield id="st-deals" value={dealProjectKey} placeholder="DEAL" onChange={(e) => setDealProjectKey(e.currentTarget.value)} />
        </div>
      </Section>

      <Section title="Who to ask">
        <div style={mutedText}>When there is no evidence for a question, the grid says who to ask. Match a topic word to a person in Jira. The default is the security project&apos;s lead.</div>
        {expertMap.length > 0 ? (
          <div style={{ display: 'grid', gap: token('space.100') }}>
            <div className="st-expert" aria-hidden="true" style={headText}>
              <span>Topic word</span>
              <span>Person</span>
              <span />
            </div>
            {expertMap.map((e, i) => (
              <div key={i} className="st-expert">
                <Textfield
                  aria-label={`Topic word ${i + 1}`}
                  value={e.keyword}
                  placeholder="encryption"
                  onChange={(ev) => {
                    const v = ev.currentTarget.value; // read before the updater runs: React clears currentTarget after the handler
                    setExpertMap((m) => m.map((x, j) => (j === i ? { ...x, keyword: v } : x)));
                  }}
                />
                <PersonPicker
                  label={`Person ${i + 1}`}
                  value={e.accountId ? { accountId: e.accountId, displayName: e.displayName ?? null } : null}
                  onChange={(person) => setExpertMap((m) => m.map((x, j) => (j === i ? { ...x, ...person } : x)))}
                />
                <LinkButton onClick={() => setExpertMap((m) => m.filter((_, j) => j !== i))}>Remove</LinkButton>
              </div>
            ))}
          </div>
        ) : null}
        <div><SecondaryButton onClick={() => setExpertMap((m) => [...m, { keyword: '', accountId: '' }])}>Add a topic</SecondaryButton></div>
      </Section>

      <div style={{ display: 'flex', gap: token('space.150'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void save()} disabled={saving}>Save setup</PrimaryButton>
        {saved ? (
          <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: token('space.050'), color: token('color.text.subtle') }}>
            <StatusSuccessIcon label="" color={token('color.icon.success')} />
            <span>Setup saved.</span>
          </span>
        ) : null}
      </div>
      {saveFailed ? (
        <Banner tone="danger" role="alert" action={<SecondaryButton onClick={() => void save()}>Try again</SecondaryButton>}>{SETUP_SAVE_ERROR}</Banner>
      ) : null}

      <Section title="Index">
        <div style={mutedText}>The index is StillTrue&apos;s copy of your policy pages and finished tickets. Re-index after you change the spaces or the project above.</div>
        <div>
          {idx.at
            ? `Indexed ${idx.pages} pages (${idx.sections} sections) and ${idx.tickets} tickets, ${timeAgo(idx.at)}.`
            : 'Nothing is indexed yet.'}
        </div>
        <div><SecondaryButton onClick={() => void startJob('reindex')} isDisabled={jobId !== null || resuming}>Re-index</SecondaryButton></div>
        {jobState(['reindex'])}
      </Section>

      <Section title="Sample data">
        <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'flex-start' }}>
          {data.sampleLoaded ? <SampleLozenge /> : null}
          <span style={mutedText}>
            Creates a sample policy space of 12 pages, a security project of 30 tickets, and a deals project with two reviews (Globex and Initech) that already have sent answers.
          </span>
        </div>
        <div>
          {data.sampleLoaded ? (
            <SecondaryButton onClick={() => void startJob('removeSample')} isDisabled={jobId !== null || resuming}>Remove sample data</SecondaryButton>
          ) : (
            <SecondaryButton onClick={() => void startJob('loadSample')} isDisabled={jobId !== null || resuming}>Load sample data</SecondaryButton>
          )}
        </div>
        {jobState(['loadSample', 'removeSample'])}
      </Section>

      <Section title="AI">
        <div>{PROVIDER_TEXT[data.provider]}</div>
        <LimitsLine />
        <div style={mutedText}>{SENT_TO_ANTHROPIC}</div>
      </Section>
    </div>
  );
}
