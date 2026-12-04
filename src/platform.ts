// Thin adapter over the Forge platform: product REST calls, KVS, SQL and the clock.
// Production code calls `platform()`; tests call `setPlatform(fake)` (see test/fakes/platform.ts).
// The real implementation loads the Forge packages lazily, so importing this file in a test never
// touches the Forge runtime.

export interface HttpResponse {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown; // serialized as JSON when present
  /** Run as the calling user (permission checks) instead of the app. */
  asUser?: boolean;
}

/** One SQL statement with `?` placeholders. */
export interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** For INSERT, UPDATE and DELETE. A unique-key violation throws a `DuplicateKeyError`. */
  execute(sql: string, params?: unknown[]): Promise<{ affectedRows: number }>;
}

export class DuplicateKeyError extends Error {
  constructor(message = 'Duplicate key') {
    super(message);
    this.name = 'DuplicateKeyError';
  }
}

/**
 * True when a Forge SQL error is a unique-key violation (MySQL 1062). On a real site the error's message is only
 * "Unknown SQL execution error"; the "Duplicate entry" text and `ER_DUP_ENTRY` are in `context.debug`.
 */
export function isDuplicateEntry(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { message?: unknown; context?: { debug?: { code?: unknown; message?: unknown } } };
  const debug = e.context?.debug;
  if (debug?.code === 'ER_DUP_ENTRY') return true;
  return /Duplicate entry/i.test(`${String(e.message ?? '')} ${String(debug?.message ?? '')}`);
}

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Platform {
  confluence(path: string, opts?: RequestOptions): Promise<HttpResponse>;
  jira(path: string, opts?: RequestOptions): Promise<HttpResponse>;
  kvs: KeyValueStore;
  sql: SqlExecutor;
  /** The current time. Always use this, never `new Date()`, so tests can fix the clock. */
  now(): Date;
}

let current: Platform | null = null;

export function setPlatform(p: Platform | null): void {
  current = p;
}

export function platform(): Platform {
  if (!current) current = forgePlatform();
  return current;
}

/** Today's date as YYYY-MM-DD in UTC, from the platform clock. */
export function todayIso(): string {
  return platform().now().toISOString().slice(0, 10);
}

function forgePlatform(): Platform {
  type ForgeApi = typeof import('@forge/api');
  let api: ForgeApi | null = null;
  const load = async (): Promise<ForgeApi> => (api ??= await import('@forge/api'));

  const call = async (product: 'confluence' | 'jira', path: string, opts: RequestOptions = {}): Promise<HttpResponse> => {
    const m = await load();
    const actor = opts.asUser ? m.asUser() : m.asApp();
    const init = {
      method: opts.method ?? 'GET',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    };
    const route = m.assumeTrustedRoute(path);
    return product === 'confluence' ? actor.requestConfluence(route, init) : actor.requestJira(route, init);
  };

  const sqlExecutor: SqlExecutor = {
    async query<T>(statement: string, params: unknown[] = []): Promise<T[]> {
      const { sql } = await import('@forge/sql');
      const res = await sql.prepare<T>(statement).bindParams(...(params as never[])).execute();
      return res.rows as T[];
    },
    async execute(statement: string, params: unknown[] = []): Promise<{ affectedRows: number }> {
      const { sql } = await import('@forge/sql');
      try {
        const res = await sql.prepare(statement).bindParams(...(params as never[])).execute();
        const rows = res.rows as unknown as { affectedRows?: number };
        return { affectedRows: rows.affectedRows ?? 0 };
      } catch (e) {
        if (isDuplicateEntry(e)) throw new DuplicateKeyError();
        throw e;
      }
    },
  };

  const kvsStore: KeyValueStore = {
    async get<T>(key: string) {
      const { kvs } = await import('@forge/kvs');
      return (await kvs.get(key)) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      const { kvs } = await import('@forge/kvs');
      await kvs.set(key, value as never);
    },
    async delete(key: string) {
      const { kvs } = await import('@forge/kvs');
      await kvs.delete(key);
    },
  };

  return {
    confluence: (path, opts) => call('confluence', path, opts),
    jira: (path, opts) => call('jira', path, opts),
    kvs: kvsStore,
    sql: sqlExecutor,
    now: () => new Date(),
  };
}
