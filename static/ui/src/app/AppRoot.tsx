// The global page: tabs Reviews, Changes (hero), Proof run (hero) and Setup. The selected tab is the
// only place the accent shows besides the primary button and links.
import { useState, type JSX } from 'react';
import { token } from '@atlaskit/tokens';
import { AppShell, Tagline } from '../shared/kitUi';
import type { AppRoute } from '../shared/nav';
import { accent } from '../shared/theme';
import { ChangesTab } from '../hero/ChangesTab';
import { ProofRunTab } from '../hero/ProofRunTab';
import ReviewsTab from './ReviewsTab';
import SetupTab from './SetupTab';

type TabId = 'reviews' | 'changes' | 'proof' | 'setup';
const TABS: { id: TabId; label: string }[] = [
  { id: 'reviews', label: 'Reviews' },
  { id: 'changes', label: 'Changes' },
  { id: 'proof', label: 'Proof run' },
  { id: 'setup', label: 'Setup' },
];

export default function AppRoot(props: { initialRoute?: AppRoute }): JSX.Element {
  const [tab, setTab] = useState<TabId>(props.initialRoute?.tab ?? 'reviews');
  return (
    <AppShell title="StillTrue" hideTitle>
      <div role="tablist" aria-label="StillTrue" style={{ display: 'flex', gap: token('space.300'), borderBottom: `1px solid ${token('color.border')}`, marginBottom: token('space.150'), overflowX: 'auto' }}>
        {TABS.map((t) => {
          const selected = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`st-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`st-panel-${t.id}`}
              className="st-tab"
              onClick={() => setTab(t.id)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer', font: token('font.body'), fontWeight: selected ? 600 : 500, whiteSpace: 'nowrap',
                padding: `${token('space.100')} 0`, color: selected ? accent : token('color.text.subtle'),
                borderBottom: `2px solid ${selected ? accent : 'transparent'}`, marginBottom: -1,
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {/* Jira's page header holds the title, so the tagline sits left under the tabs, not alone on the right. */}
      <Tagline style={{ marginBottom: token('space.250') }} />
      <div role="tabpanel" id={`st-panel-${tab}`} aria-labelledby={`st-tab-${tab}`}>
        {tab === 'reviews' ? <ReviewsTab initialReviewId={props.initialRoute?.reviewId ?? null} onOpenTab={setTab} /> : null}
        {tab === 'changes' ? <ChangesTab /> : null}
        {tab === 'proof' ? <ProofRunTab /> : null}
        {tab === 'setup' ? <SetupTab /> : null}
      </div>
    </AppShell>
  );
}
