// WP-01: the st_* DDL from design 2.3, one migration per table, registered with the kit (C11).
// Kit tables (kit_job, kit_ai_call, kit_eval_result, kit_seed_object) are not created here.

export interface Migration {
  name: string;
  ddl: string;
}

/** In order. Names are stable forever: the kit records which ones already ran. */
export const MIGRATIONS: Migration[] = [];
