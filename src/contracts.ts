// Frozen shared types (build-plan 3.2). Main owns this file. Nobody changes it without Main.
export type AnswerStatus = 'supported' | 'policy_only' | 'no_evidence';
export type CitationKind = 'policy' | 'done_work';
export type Verdict = 'wording_only' | 'needs_review' | 'no_longer_true';
export type SentState = 'ok' | 'at_risk' | 'resolved';
export type DetectedBy = 'event' | 'sweep' | 'check_now' | 'proof';
export type SectionChangeKind = 'edited' | 'added' | 'removed' | 'moved';

export interface Section { id: string; pageId: string; pageTitle: string; spaceKey: string; pageVersion: number;
  anchor: string; heading: string; text: string; hash: string; }
export interface Ticket { issueKey: string; summary: string; text: string; status: string;
  statusCategory: 'new' | 'indeterminate' | 'done'; resolvedAt: string | null; }
export interface SourceRef { id: string; kind: CitationKind; title: string; text: string; } // id: "P:<sectionId>" or "T:<issueKey>"
export interface DraftClaim { text: string; citeIds: string[]; }
export interface DraftOut { abstain: boolean; answer: string; claims: DraftClaim[]; }
export interface CheckOut { results: { claimId: string; kept: boolean; reason: string }[]; }
export interface PickOut { sourceIds: string[]; terms: string[]; }
export interface JudgeOut { verdict: Verdict; reason: string; }
export interface FixOut { answer: string; }

export interface SectionChange { anchor: string; heading: string; kind: SectionChangeKind; oldText: string | null; newText: string | null; }
export interface MatchResult { changes: SectionChange[]; reFound: Record<string, string | null>; } // old anchor -> new anchor or null

export interface ParsedQuestions { questions: { ordinal: number; text: string; raw: string[] }[]; warnings: string[]; }

// UI <-> resolver payloads
export interface PanelData { setupDone: boolean; review: { id: string; customer: string; issueKey: string } | null;
  counts: Record<AnswerStatus, number> | null; jobId: string | null;
  sent: { exportedAt: string; count: number; rows: SentRow[] } | null; alerts: AlertCard[]; sample: boolean; }
export interface SentRow { sentAnswerId: string; question: string; answer: string; chips: Chip[]; state: SentState; verdict: Verdict | null;
  origin: 'export' | 'recorded'; sentOn: string; } // sentOn is an ISO date; 'recorded' rows come from screen G
export interface RecordRowInput { ordinal: number; question: string; answer: string; customer: string | null; sentOn: string | null; }
export interface RecordProposal { ordinal: number; question: string; answer: string; customer: string; sentOn: string;
  suggestions: Chip[]; suggestedBy: 'model' | 'text_match'; error: string | null; } // error e.g. "Row 4 has no answer"
export interface Chip { kind: CitationKind; label: string; href: string; }
export interface AlertCard { changeEventId: string; sourceTitle: string; detectedAt: string; detectedBy: DetectedBy; delayMs: number;
  affected: { customer: string; reviewIssueKey: string; reviewDone: boolean; count: number; taskKey: string | null }[]; }
export interface GridRow { answerId: string; ordinal: number; question: string; draft: string; final: string; status: AnswerStatus;
  dropped: { text: string; reason: string }[]; chips: Chip[]; approved: boolean; askExpert: string | null; } // display name from the Setup mapping
export interface ImpactRow { impactId: string; customer: string; question: string; answerSent: string; verdict: Verdict; reason: string;
  ruleUpgraded: boolean; suggested: string | null; taskKey: string | null; }
export interface ChangeCard { changeEventId: string; sourceTitle: string; sourceKind: 'page' | 'ticket'; detectedAt: string;
  detectedBy: DetectedBy; delayMs: number; impacts: ImpactRow[]; }
export interface DiffData { sourceTitle: string; href: string; changes: SectionChange[]; }
export interface ProofView { ranAt: string; counts: { claimsSupported: [number, number]; abstains: [number, number];
  cosmeticCleared: [number, number]; realFlagged: [number, number]; outOfSection: [number, number]; reopens: [number, number] };
  baselines: { flagAny: { real: [number, number]; cosmetic: [number, number] }; citedOnly: { real: [number, number]; outOfSection: [number, number] } };
  delay: { by: DetectedBy; medianMs: number; worstMs: number; n: number }[]; draftMsPerQuestion: number; costCents: number;
  rows: { caseId: string; label: string; expected: string; got: string; pass: boolean }[]; }
export interface SetupData { spaces: string[]; projectKey: string | null; dealProjectKey: string | null;
  expertMap: { keyword: string; accountId: string }[]; index: { pages: number; sections: number; tickets: number; at: string | null };
  provider: 'claude' | 'forge-llm' | 'off'; sampleLoaded: boolean; }
