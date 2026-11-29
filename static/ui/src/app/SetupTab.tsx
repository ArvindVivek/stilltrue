// Setup tab (design screen F): where policies and finished work live, who to ask, index status,
// sample data, the AI provider in plain words and what is sent to Anthropic.
import { useState, type JSX, type ReactNode } from 'react';
import { token } from '@atlaskit/tokens';
import Textfield from '@atlaskit/textfield';
import type { SetupData } from '../../../../src/contracts';
import { call, type SetupInput } from '../shared/api';
import { timeAgo } from '../shared/format';
import { ErrorState, JobProgress, LimitsLine, LoadingState, PrimaryButton } from '../shared/kitUi';
import { useResource } from '../shared/useResource';
import { LinkButton, SampleLozenge, SecondaryButton, mutedText } from '../shared/ui';

export const SETUP_LOAD_ERROR = 'Something went wrong loading Setup. Try again.';
export const SETUP_SAVE_ERROR = 'Something went wrong saving Setup. Try again.';
export const DONE_NOTE = 'We count a ticket as finished work when Jira marks it Done.';
export const SENT_TO_ANTHROPIC =
  "When you press Draft, StillTrue sends each question and the text of up to 6 matching policy sections and Jira tickets to Anthropic's Claude API to write and check the draft. When a cited page changes, it sends the answer you sent, its claims, and the old and new text of the changed sections, to judge whether the answer may be affected. It does not send customer names, user names, email addresses or attachments. Anthropic's commercial terms apply. An admin can switch drafting to Atlassian's built-in AI on Setup.";

const PROVIDER_TEXT: Record<SetupData['provider'], string> = {
  claude: "Drafts are written by Anthropic's Claude.",
  'forge-llm': "Drafts are written by Atlassian's built-in AI.",
  off: 'AI drafting is switched off. You can still record answers you already sent.',
};

export default function SetupTab(): JSX.Element {
  const res = useResource(() => call('getSetup', {}), []);
  if (res.status === 'loading') return <LoadingState layout="detail" rows={10} />;
  if (res.status === 'error') return <ErrorState title={SETUP_LOAD_ERROR} onRetry={res.reload} />;
  return <SetupForm data={res.data} refresh={res.refresh} />;
}

function Section(props: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section style={{ display: 'grid', gap: token('space.100') }}>
      <h2 style={{ font: token('font.heading.small'), margin: 0 }}>{props.title}</h2>
      {props.children}
    </section>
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
  const [jobFailed, setJobFailed] = useState(false);

  async function save(): Promise<void> {
    const input: SetupInput = {
      spaces: spaces.split(',').map((s) => s.trim()).filter((s) => s !== ''),
      projectKey: projectKey.trim() || null,
      dealProjectKey: dealProjectKey.trim() || null,
      expertMap: expertMap.filter((e) => e.keyword.trim() !== '' && e.accountId.trim() !== ''),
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

  async function startJob(key: 'reindex' | 'loadSample' | 'removeSample'): Promise<void> {
    setJobFailed(false);
    try {
      const r = await call(key, {});
      setJobId(r.jobId);
    } catch (e) {
      console.error(`StillTrue: ${key} failed`, e);
      setJobFailed(true);
    }
  }

  const idx = data.index;
  return (
    <div style={{ display: 'grid', gap: token('space.300'), maxWidth: 720 }}>
      <Section title="Where your answers come from">
        <label htmlFor="st-spaces" style={mutedText}>Policy spaces (Confluence space keys, separated by commas)</label>
        <Textfield id="st-spaces" value={spaces} placeholder="NWSEC" onChange={(e) => setSpaces(e.currentTarget.value)} />
        <label htmlFor="st-project" style={mutedText}>Security project (Jira project key)</label>
        <Textfield id="st-project" value={projectKey} placeholder="SEC" onChange={(e) => setProjectKey(e.currentTarget.value)} />
        <div style={mutedText}>{DONE_NOTE}</div>
        <label htmlFor="st-deals" style={mutedText}>Deals project (where your review issues live)</label>
        <Textfield id="st-deals" value={dealProjectKey} placeholder="DEAL" onChange={(e) => setDealProjectKey(e.currentTarget.value)} />
      </Section>

      <Section title="Who to ask">
        <div style={mutedText}>When there is no evidence for a question, the grid says who to ask. Match a topic word to a Jira user. The default is the security project&apos;s lead.</div>
        {expertMap.map((e, i) => (
          <div key={i} style={{ display: 'flex', gap: token('space.100'), alignItems: 'center' }}>
            <Textfield
              aria-label={`Topic word ${i + 1}`}
              value={e.keyword}
              placeholder="encryption"
              onChange={(ev) => {
                const v = ev.currentTarget.value; // read before the updater runs: React clears currentTarget after the handler
                setExpertMap((m) => m.map((x, j) => (j === i ? { ...x, keyword: v } : x)));
              }}
            />
            <Textfield
              aria-label={`Jira user ID ${i + 1}`}
              value={e.accountId}
              placeholder="Jira user ID"
              onChange={(ev) => {
                const v = ev.currentTarget.value;
                setExpertMap((m) => m.map((x, j) => (j === i ? { ...x, accountId: v } : x)));
              }}
            />
            <LinkButton onClick={() => setExpertMap((m) => m.filter((_, j) => j !== i))}>Remove</LinkButton>
          </div>
        ))}
        <div><SecondaryButton onClick={() => setExpertMap((m) => [...m, { keyword: '', accountId: '' }])}>Add a topic</SecondaryButton></div>
      </Section>

      <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center', flexWrap: 'wrap' }}>
        <PrimaryButton onClick={() => void save()} disabled={saving}>Save setup</PrimaryButton>
        {saved ? <span role="status" style={mutedText}>Setup saved.</span> : null}
      </div>
      {saveFailed ? <ErrorState title={SETUP_SAVE_ERROR} onRetry={() => void save()} /> : null}

      <Section title="Index">
        <div>
          {idx.at
            ? `Indexed ${idx.pages} pages (${idx.sections} sections) and ${idx.tickets} tickets, ${timeAgo(idx.at)}.`
            : 'Nothing is indexed yet.'}
        </div>
        <div><SecondaryButton onClick={() => void startJob('reindex')} isDisabled={jobId !== null}>Re-index</SecondaryButton></div>
      </Section>

      <Section title="Sample data">
        <div style={{ display: 'flex', gap: token('space.100'), alignItems: 'center' }}>
          {data.sampleLoaded ? <SampleLozenge /> : null}
          <span style={mutedText}>
            Creates a sample policy space of 12 pages, a security project of 30 tickets, and a deals project with two reviews (Globex and Initech) that already have sent answers.
          </span>
        </div>
        <div>
          {data.sampleLoaded ? (
            <SecondaryButton onClick={() => void startJob('removeSample')} isDisabled={jobId !== null}>Remove sample data</SecondaryButton>
          ) : (
            <SecondaryButton onClick={() => void startJob('loadSample')} isDisabled={jobId !== null}>Load sample data</SecondaryButton>
          )}
        </div>
      </Section>

      {jobId ? (
        <JobProgress
          key={jobId}
          jobId={jobId}
          onDone={(outcome) => {
            setJobId(null);
            if (outcome === 'failed') setJobFailed(true);
            props.refresh();
          }}
        />
      ) : null}
      {jobFailed ? <ErrorState title="That did not finish. Try again." onRetry={() => setJobFailed(false)} /> : null}

      <Section title="AI">
        <div>{PROVIDER_TEXT[data.provider]}</div>
        <LimitsLine />
        <div style={mutedText}>{SENT_TO_ANTHROPIC}</div>
      </Section>
    </div>
  );
}
