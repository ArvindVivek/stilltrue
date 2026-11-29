// In-memory Platform for tests: scripted REST routes, a Map-backed KVS, a statement-logging SQL
// executor and a fixed clock. Install with `installFakePlatform()`; it is reset by `setPlatform(null)`.
import { setPlatform, type HttpResponse, type Platform, type RequestOptions, type SqlExecutor } from '../../src/platform';

export type RouteHandler = (path: string, opts: RequestOptions) => unknown | Promise<unknown>;
export interface Route { method?: string; match: string | RegExp; reply: RouteHandler | unknown; status?: number; }
export interface RestCall { product: 'confluence' | 'jira'; path: string; opts: RequestOptions; }
export interface SqlCall { sql: string; params: unknown[]; kind: 'query' | 'execute'; }

export function jsonResponse(body: unknown, status = 200): HttpResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

export class FakePlatform implements Platform {
  readonly calls: RestCall[] = [];
  readonly sqlCalls: SqlCall[] = [];
  readonly store = new Map<string, unknown>();
  private routes: Record<'confluence' | 'jira', Route[]> = { confluence: [], jira: [] };
  /** Scripted SQL: the first handler whose pattern matches answers the statement. */
  private sqlHandlers: { match: RegExp; rows: (params: unknown[]) => unknown[] | { affectedRows: number } }[] = [];
  clock = new Date('2026-12-10T15:00:00Z');

  route(product: 'confluence' | 'jira', r: Route): this {
    this.routes[product].push(r);
    return this;
  }

  onSql(match: RegExp, rows: (params: unknown[]) => unknown[] | { affectedRows: number }): this {
    this.sqlHandlers.push({ match, rows });
    return this;
  }

  confluence(path: string, opts: RequestOptions = {}): Promise<HttpResponse> {
    return this.dispatch('confluence', path, opts);
  }

  jira(path: string, opts: RequestOptions = {}): Promise<HttpResponse> {
    return this.dispatch('jira', path, opts);
  }

  now(): Date {
    return new Date(this.clock.getTime());
  }

  kvs = {
    get: async <T>(key: string): Promise<T | undefined> => this.store.get(key) as T | undefined,
    set: async <T>(key: string, value: T): Promise<void> => {
      this.store.set(key, structuredClone(value));
    },
    delete: async (key: string): Promise<void> => {
      this.store.delete(key);
    },
  };

  sql: SqlExecutor = {
    query: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
      this.sqlCalls.push({ sql, params, kind: 'query' });
      const h = this.sqlHandlers.find((x) => x.match.test(sql));
      const out = h ? h.rows(params) : [];
      return (Array.isArray(out) ? out : []) as T[];
    },
    execute: async (sql: string, params: unknown[] = []): Promise<{ affectedRows: number }> => {
      this.sqlCalls.push({ sql, params, kind: 'execute' });
      const h = this.sqlHandlers.find((x) => x.match.test(sql));
      const out = h ? h.rows(params) : { affectedRows: 1 };
      return Array.isArray(out) ? { affectedRows: out.length } : out;
    },
  };

  private async dispatch(product: 'confluence' | 'jira', path: string, opts: RequestOptions): Promise<HttpResponse> {
    this.calls.push({ product, path, opts });
    const method = opts.method ?? 'GET';
    const r = this.routes[product].find(
      (x) => (x.method ?? 'GET') === method && (typeof x.match === 'string' ? path === x.match || path.startsWith(`${x.match}?`) : x.match.test(path)),
    );
    if (!r) return jsonResponse({ message: `No fake route for ${method} ${path}` }, 404);
    const body = typeof r.reply === 'function' ? await (r.reply as RouteHandler)(path, opts) : r.reply;
    return jsonResponse(body, r.status ?? 200);
  }
}

export function installFakePlatform(p: FakePlatform = new FakePlatform()): FakePlatform {
  setPlatform(p);
  return p;
}
