// WP-01: the st_* DDL from design 2.3, one migration per table, registered with the kit (C11).
// Kit tables (kit_job, kit_ai_call, kit_eval_result, kit_seed_object) are not created here.
// The SQL is design 2.3 as written (MySQL/TiDB dialect). Only the inline `--` column notes are left out:
// each migration is run as one statement, and some of those notes contain semicolons.

export interface Migration {
  name: string;
  ddl: string;
}

/** In order. Names are stable forever: the kit records which ones already ran. */
export const MIGRATIONS: Migration[] = [
  {
    name: '001_st_section',
    ddl: `CREATE TABLE IF NOT EXISTS st_section (
  id VARCHAR(64) PRIMARY KEY,
  page_id VARCHAR(32) NOT NULL,
  page_title VARCHAR(255) NOT NULL,
  space_key VARCHAR(64) NOT NULL,
  page_version INT NOT NULL,
  anchor VARCHAR(160) NOT NULL,
  heading VARCHAR(255) NOT NULL,
  text TEXT NOT NULL,
  hash CHAR(64) NOT NULL,
  indexed_at DATETIME NOT NULL,
  INDEX idx_section_page (page_id)
)`,
  },
  {
    name: '002_st_ticket',
    ddl: `CREATE TABLE IF NOT EXISTS st_ticket (
  issue_key VARCHAR(32) PRIMARY KEY,
  summary VARCHAR(255) NOT NULL,
  text TEXT NOT NULL,
  status VARCHAR(64) NOT NULL,
  status_category VARCHAR(16) NOT NULL,
  resolved_at DATETIME NULL,
  indexed_at DATETIME NOT NULL
)`,
  },
  {
    name: '003_st_review',
    ddl: `CREATE TABLE IF NOT EXISTS st_review (
  id VARCHAR(36) PRIMARY KEY,
  jira_issue_key VARCHAR(32) NOT NULL UNIQUE,
  customer VARCHAR(120) NOT NULL,
  created_at DATETIME NOT NULL
)`,
  },
  {
    name: '004_st_question',
    ddl: `CREATE TABLE IF NOT EXISTS st_question (
  id VARCHAR(36) PRIMARY KEY,
  review_id VARCHAR(36) NOT NULL,
  ordinal INT NOT NULL,
  text TEXT NOT NULL,
  raw_row JSON NULL,
  INDEX idx_question_review (review_id)
)`,
  },
  {
    name: '005_st_answer',
    ddl: `CREATE TABLE IF NOT EXISTS st_answer (
  id VARCHAR(36) PRIMARY KEY,
  question_id VARCHAR(36) NOT NULL UNIQUE,
  draft_text TEXT NULL,
  final_text TEXT NULL,
  status VARCHAR(16) NOT NULL,
  approved_by VARCHAR(128) NULL,
  approved_at DATETIME NULL,
  origin VARCHAR(8) NOT NULL DEFAULT 'draft',
  expert_task_key VARCHAR(32) NULL
)`,
  },
  {
    name: '006_st_claim',
    ddl: `CREATE TABLE IF NOT EXISTS st_claim (
  id VARCHAR(36) PRIMARY KEY,
  answer_id VARCHAR(36) NOT NULL,
  text TEXT NOT NULL,
  kept BOOLEAN NOT NULL,
  drop_reason VARCHAR(255) NULL,
  INDEX idx_claim_answer (answer_id)
)`,
  },
  {
    name: '007_st_citation',
    ddl: `CREATE TABLE IF NOT EXISTS st_citation (
  id VARCHAR(36) PRIMARY KEY,
  claim_id VARCHAR(36) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  section_id VARCHAR(64) NULL,
  issue_key VARCHAR(32) NULL,
  quote TEXT NOT NULL,
  hash_at_cite CHAR(64) NULL,
  page_version_at_cite INT NULL,
  status_at_cite VARCHAR(16) NULL,
  INDEX idx_citation_claim (claim_id),
  INDEX idx_citation_section (section_id),
  INDEX idx_citation_issue (issue_key)
)`,
  },
  {
    name: '008_st_sent_answer',
    ddl: `CREATE TABLE IF NOT EXISTS st_sent_answer (
  id VARCHAR(36) PRIMARY KEY,
  answer_id VARCHAR(36) NOT NULL,
  review_id VARCHAR(36) NOT NULL,
  customer VARCHAR(120) NOT NULL,
  exported_at DATETIME NOT NULL,
  export_id VARCHAR(36) NOT NULL,
  answer_text_sent TEXT NOT NULL,
  origin VARCHAR(8) NOT NULL DEFAULT 'export',
  sent_on DATE NOT NULL,
  state VARCHAR(16) NOT NULL,
  INDEX idx_sent_customer (customer),
  INDEX idx_sent_answer (answer_id)
)`,
  },
  {
    name: '009_st_change_event',
    ddl: `CREATE TABLE IF NOT EXISTS st_change_event (
  id VARCHAR(36) PRIMARY KEY,
  source_kind VARCHAR(8) NOT NULL,
  source_ref VARCHAR(64) NOT NULL,
  source_version VARCHAR(32) NOT NULL,
  detected_by VARCHAR(16) NOT NULL,
  changed_sections JSON NOT NULL,
  source_changed_at DATETIME NOT NULL,
  detected_at DATETIME NOT NULL,
  delay_ms BIGINT NOT NULL,
  UNIQUE KEY uq_change (source_ref, source_version)
)`,
  },
  {
    name: '010_st_impact',
    ddl: `CREATE TABLE IF NOT EXISTS st_impact (
  id VARCHAR(36) PRIMARY KEY,
  change_event_id VARCHAR(36) NOT NULL,
  sent_answer_id VARCHAR(36) NOT NULL,
  verdict VARCHAR(16) NOT NULL,
  reason VARCHAR(400) NOT NULL,
  rule_upgraded BOOLEAN NOT NULL DEFAULT FALSE,
  suggested_answer TEXT NULL,
  jira_task_key VARCHAR(32) NULL,
  reopened_by VARCHAR(128) NULL,
  reopened_at DATETIME NULL,
  UNIQUE KEY uq_impact (change_event_id, sent_answer_id)
)`,
  },
  {
    name: '011_st_review_task',
    ddl: `CREATE TABLE IF NOT EXISTS st_review_task (
  change_event_id VARCHAR(36) NOT NULL,
  review_id VARCHAR(36) NOT NULL,
  jira_task_key VARCHAR(32) NOT NULL,
  PRIMARY KEY (change_event_id, review_id)
)`,
  },
  {
    name: '012_st_proof_run',
    ddl: `CREATE TABLE IF NOT EXISTS st_proof_run (
  id VARCHAR(36) PRIMARY KEY,
  started_at DATETIME NOT NULL,
  finished_at DATETIME NULL,
  results JSON NULL,
  counts JSON NULL,
  cost_cents INT NULL
)`,
  },
];
