// Setup "Who to ask": pick a person by name. The picker searches Jira through the `searchUsers` resolver (which runs
// as the viewer), shows each person as an initials badge and a name, and hands back the account id. The screen never
// shows an account id. It is a combobox with a list box: arrow keys move, Enter picks, Escape closes.
// Avatar pictures are left out on purpose: loading them would need an image permission in the manifest.
import { useEffect, useId, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent } from 'react';
import Textfield from '@atlaskit/textfield';
import { token } from '@atlaskit/tokens';
import type { UserOption } from '../../../../src/contracts';
import { call } from '../shared/api';
import { ChevronDownIcon, PersonIcon, SearchIcon, StatusErrorIcon } from '../shared/icons';
import { Bar, LinkButton } from '../shared/ui';

export const SEARCH_PLACEHOLDER = 'Search by name';
export const SEARCH_ERROR = 'Could not search for people.'; // the Try again link sits right beside it
export const NO_ONE_FOUND = 'No one found with that name.';
export const PERSON_NOT_FOUND = 'Person not found';

/** Wait this long after the last key before asking Jira, so a typed name is one search and not one per letter. */
export const SEARCH_DELAY_MS = 250;
/** Skeleton rows while a search runs: a short list, like most results. */
const SKELETON_ROWS = 3;
/** The list's least width: room for a badge and a first and last name on a 390 px phone, where the field is about 160 px. */
const LIST_MIN_WIDTH = 240;

/** The chosen person. `displayName` is null when Jira no longer knows the account. */
export interface Person { accountId: string; displayName: string | null; }

type Found = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; people: UserOption[] };

/** "Dana Lee" gives "DL"; one word gives one letter. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letter = (w: string | undefined): string => (w ? [...w][0] ?? '' : '');
  return (letter(words[0]) + (words.length > 1 ? letter(words[words.length - 1]) : '')).toUpperCase();
}

// Calm badge colors, each a token pair made to sit together. No red, orange, yellow or green: a badge is not a state.
// No gray either: gray is the badge of a person Jira no longer knows.
const BADGE_TONES: { background: string; color: string }[] = [
  { background: token('color.background.accent.blue.subtler'), color: token('color.text.accent.blue.bolder') },
  { background: token('color.background.accent.teal.subtler'), color: token('color.text.accent.teal.bolder') },
  { background: token('color.background.accent.purple.subtler'), color: token('color.text.accent.purple.bolder') },
  { background: token('color.background.accent.magenta.subtler'), color: token('color.text.accent.magenta.bolder') },
];

/** The same account always gets the same badge color, in the list and in the field. */
export function badgeTone(accountId: string): number {
  let sum = 0;
  for (const ch of accountId) sum = (sum + (ch.codePointAt(0) ?? 0)) % 9973;
  return sum % BADGE_TONES.length;
}

const BADGE_SIZE = 24;
const badgeBase: CSSProperties = {
  width: BADGE_SIZE, height: BADGE_SIZE, borderRadius: '50%', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  font: token('font.body.small'), fontWeight: 600,
};

/** Decoration beside the name, so it is hidden from screen readers. */
function Badge(props: { person: Person }): JSX.Element {
  const name = props.person.displayName;
  if (!name) {
    return (
      <span aria-hidden="true" style={{ ...badgeBase, background: token('color.background.neutral') }}>
        <PersonIcon label="" color={token('color.icon.subtle')} size="small" />
      </span>
    );
  }
  return <span aria-hidden="true" style={{ ...badgeBase, ...BADGE_TONES[badgeTone(props.person.accountId)] }}>{initials(name)}</span>;
}

const nameStyle: CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: token('space.100'), padding: `${token('space.075')} ${token('space.150')}` };
const noteStyle: CSSProperties = { padding: `${token('space.100')} ${token('space.150')}`, color: token('color.text.subtle') };

export function PersonPicker(props: { label: string; value: Person | null; onChange: (person: Person) => void }): JSX.Element {
  const { value } = props;
  const listId = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found>({ status: 'idle' });
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  const fieldRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => () => {
    clearTimeout(timer.current);
    seq.current += 1; // drop a search that lands after the row is removed
  }, []);

  // After a pick or Escape the search box is gone, so the keyboard goes back to the field that replaced it.
  useEffect(() => {
    if (!returnFocus.current) return;
    returnFocus.current = false;
    fieldRef.current?.focus();
  });

  function search(query: string, delayMs: number): void {
    clearTimeout(timer.current);
    const my = ++seq.current;
    const q = query.trim();
    if (!q) {
      setFound({ status: 'idle' });
      return;
    }
    setFound({ status: 'loading' });
    timer.current = setTimeout(() => {
      call('searchUsers', { query: q }).then(
        (people) => {
          if (my !== seq.current) return;
          setFound({ status: 'ready', people });
          setActive(0);
        },
        (e: unknown) => {
          console.error('StillTrue: searchUsers failed', e);
          if (my === seq.current) setFound({ status: 'error' });
        },
      );
    }, delayMs);
  }

  function close(): void {
    clearTimeout(timer.current);
    seq.current += 1;
    setEditing(false);
    setText('');
    setFound({ status: 'idle' });
  }

  function choose(person: UserOption): void {
    props.onChange({ accountId: person.accountId, displayName: person.displayName });
    returnFocus.current = true;
    close();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    const people = found.status === 'ready' ? found.people : [];
    if (e.key === 'ArrowDown' && people.length > 0) {
      e.preventDefault();
      setActive((a) => (a + 1) % people.length);
    } else if (e.key === 'ArrowUp' && people.length > 0) {
      e.preventDefault();
      setActive((a) => (a - 1 + people.length) % people.length);
    } else if (e.key === 'Enter' && people[active]) {
      e.preventDefault();
      choose(people[active]);
    } else if (e.key === 'Escape' && (found.status !== 'idle' || (editing && value))) {
      e.preventDefault();
      returnFocus.current = value !== null;
      close();
    }
  }

  // A chosen person reads as a field: badge, name and a chevron. Pressing it opens the search.
  if (value && !editing) {
    const name = value.displayName ?? PERSON_NOT_FOUND;
    return (
      <button
        ref={fieldRef}
        type="button"
        className="st-person-field"
        aria-label={`${props.label}: ${name}. Change`}
        title={name}
        onClick={() => setEditing(true)}
        style={{
          display: 'flex', alignItems: 'center', gap: token('space.100'), width: '100%', minWidth: 0, minHeight: 40, boxSizing: 'border-box',
          padding: `0 ${token('space.100')}`, border: `1px solid ${token('color.border.input')}`, borderRadius: token('radius.medium'),
          background: token('color.background.input'), color: value.displayName ? token('color.text') : token('color.text.subtle'),
          font: token('font.body'), textAlign: 'left', cursor: 'pointer',
        }}
      >
        <Badge person={value} />
        <span style={{ ...nameStyle, flex: '1 1 auto' }}>{name}</span>
        <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><ChevronDownIcon label="" color={token('color.icon.subtle')} size="small" /></span>
      </button>
    );
  }

  const open = found.status !== 'idle';
  const people = found.status === 'ready' ? found.people : [];
  return (
    <div
      style={{ position: 'relative', minWidth: 0 }}
      onBlur={(e) => {
        // Focus left the picker (not just moved inside it): put the chosen person back, or clear the half-typed name.
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <Textfield
        role="combobox"
        aria-label={props.label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={people[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={editing}
        value={text}
        placeholder={SEARCH_PLACEHOLDER}
        elemBeforeInput={<span aria-hidden="true" style={{ display: 'inline-flex', paddingLeft: token('space.100') }}><SearchIcon label="" color={token('color.icon.subtle')} size="small" /></span>}
        onChange={(e) => {
          const v = e.currentTarget.value;
          setText(v);
          search(v, SEARCH_DELAY_MS);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <div
          id={listId}
          className="st-person-list"
          style={{
            // As wide as the field, and never narrower than a full name: on a phone the list grows to the left.
            position: 'absolute', top: '100%', right: 0, width: `max(100%, ${LIST_MIN_WIDTH}px)`, boxSizing: 'border-box', zIndex: 10,
            marginTop: token('space.050'), padding: `${token('space.050')} 0`,
            background: token('elevation.surface.overlay'), boxShadow: token('elevation.shadow.overlay'), borderRadius: token('radius.medium'),
            maxHeight: 280, overflowY: 'auto',
          }}
        >
          {found.status === 'loading' ? (
            // The rows a result takes: a round badge and a name.
            <div role="status" aria-label="Searching">
              {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <div key={i} style={rowStyle}>
                  <div style={{ width: BADGE_SIZE, height: BADGE_SIZE, borderRadius: '50%', flexShrink: 0, background: token('color.skeleton') }} />
                  <Bar w={`${60 - i * 12}%`} h={14} />
                </div>
              ))}
            </div>
          ) : null}
          {found.status === 'error' ? (
            <div role="alert" style={{ ...rowStyle, flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', flexShrink: 0 }}><StatusErrorIcon label="" color={token('color.icon.danger')} /></span>
              <span style={{ flex: '1 1 160px', minWidth: 0 }}>{SEARCH_ERROR}</span>
              <LinkButton onClick={() => search(text, 0)}>Try again</LinkButton>
            </div>
          ) : null}
          {found.status === 'ready' && people.length === 0 ? <div role="status" style={noteStyle}>{NO_ONE_FOUND}</div> : null}
          {people.length > 0 ? (
            <ul role="listbox" aria-label={`${props.label}: people found`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {people.map((p, i) => (
                <li
                  key={p.accountId}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className="st-person-option"
                  // Keep the focus in the search box, so the click lands before the blur closes the list.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(p)}
                  style={{ ...rowStyle, cursor: 'pointer', background: i === active ? token('color.background.neutral.subtle.hovered') : 'transparent' }}
                >
                  <Badge person={p} />
                  <span style={nameStyle}>{p.displayName}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
