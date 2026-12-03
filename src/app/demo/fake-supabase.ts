import { DEMO_ADMIN_EMAIL, DEMO_MONTHS, DEMO_PASSWORD, DEMO_STATS, DemoTaskRow } from './demo-data';

/** The parts of an HTTP request the fake backend looks at. */
export interface FakeRequest {
  method: string;
  /** Full URL including the query string. */
  url: string;
  body: unknown;
  /** Value of the Authorization header, if any. */
  authorization: string | null;
  /** Value of the Prefer header, if any ("count=exact" asks for the total). */
  prefer?: string | null;
}

export interface FakeResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

/**
 * A tiny in-memory stand-in for the parts of the Supabase API this app uses, so the public demo
 * works without a server. It answers like the real one:
 * - GET /rest/v1/tasks: PostgREST filters `col=eq.value` and `col=ilike.*text*`, `order=a.desc,b.desc`,
 *   `limit`, `offset`, `select`, and the total in Content-Range with "Prefer: count=exact" (416 for a
 *   page after the last one); only active tasks are visible (like Row Level Security).
 * - POST /auth/v1/token?grant_type=password: 400 for a wrong password.
 * - POST /rest/v1/rpc/admin_*: only for the admin account, everyone else gets FORBIDDEN.
 */
export class FakeSupabase {
  constructor(
    private readonly tasks: DemoTaskRow[],
    private readonly baseUrl: string,
  ) {}

  handle(req: FakeRequest): FakeResponse {
    const url = new URL(req.url);
    const path = url.pathname;
    const base = new URL(this.baseUrl).pathname.replace(/\/$/, '');
    const route = path.startsWith(base) ? path.slice(base.length) : path;

    if (req.method === 'GET' && route === '/rest/v1/tasks') {
      return this.listTasks(url.searchParams, (req.prefer ?? '').includes('count=exact'));
    }
    if (req.method === 'POST' && route === '/auth/v1/token') return this.signIn(req.body);
    if (req.method === 'POST' && route.startsWith('/rest/v1/rpc/admin_')) {
      return this.adminRpc(route.slice('/rest/v1/rpc/'.length), req.authorization);
    }
    return { status: 404, body: { message: `Not in the demo backend: ${req.method} ${route}` } };
  }

  private listTasks(params: URLSearchParams, withCount: boolean): FakeResponse {
    // Row Level Security: the public only sees active tasks.
    let rows = this.tasks.filter((t) => t.status === 'active');

    for (const [key, value] of params) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') continue;
      const column = (t: DemoTaskRow) => String(t[key as keyof DemoTaskRow] ?? '');
      if (value.startsWith('eq.')) {
        const wanted = value.slice(3);
        rows = rows.filter((t) => column(t) === wanted);
      } else if (value.startsWith('ilike.')) {
        const pattern = likeToRegExp(value.slice(6));
        rows = rows.filter((t) => pattern.test(column(t)));
      } else {
        return { status: 400, body: { message: `Filter not supported in the demo: ${key}=${value}` } };
      }
    }

    const order = params.get('order');
    if (order) {
      const keys = order.split(',').map((part) => part.split('.') as [keyof DemoTaskRow, string]);
      rows = [...rows].sort((a, b) => {
        for (const [col, dir] of keys) {
          const cmp = String(a[col]).localeCompare(String(b[col]));
          if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
        }
        return 0;
      });
    }

    const total = rows.length;
    const offset = Number(params.get('offset') ?? 0);
    const limit = params.has('limit') ? Number(params.get('limit')) : total;
    const headers: Record<string, string> = {};
    if (offset > 0 && offset >= total) {
      // Like PostgREST: a range after the last row is "416 Range Not Satisfiable".
      if (withCount) headers['Content-Range'] = `*/${total}`;
      return { status: 416, body: { code: 'PGRST103', message: 'Requested range not satisfiable' }, headers };
    }
    rows = rows.slice(offset, offset + limit);
    if (withCount) {
      headers['Content-Range'] = rows.length ? `${offset}-${offset + rows.length - 1}/${total}` : `*/${total}`;
    }

    const select = params.get('select');
    const body = select ? rows.map((r) => pick(r, select.split(','))) : rows;
    return { status: 200, body, headers };
  }

  private signIn(body: unknown): FakeResponse {
    const { email, password } = (body ?? {}) as { email?: string; password?: string };
    if (!email || password !== DEMO_PASSWORD) {
      return { status: 400, body: { error: 'invalid_grant', error_description: 'Invalid login credentials' } };
    }
    // The token carries the email, so it still works after a page reload (the app keeps the
    // session in sessionStorage, while this backend starts fresh on every load).
    const token = TOKEN_PREFIX + encodeURIComponent(email);
    return {
      status: 200,
      body: { access_token: token, expires_in: 3600, user: { id: `demo-user-${email}`, email } },
    };
  }

  private adminRpc(name: string, authorization: string | null): FakeResponse {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    const email = token.startsWith(TOKEN_PREFIX) ? decodeURIComponent(token.slice(TOKEN_PREFIX.length)) : '';
    if (email !== DEMO_ADMIN_EMAIL) return { status: 400, body: { code: 'P0001', message: 'FORBIDDEN' } };
    if (name === 'admin_dashboard_stats') return { status: 200, body: DEMO_STATS };
    if (name === 'admin_revenue_months') return { status: 200, body: DEMO_MONTHS };
    return { status: 404, body: { message: `Unknown function ${name}` } };
  }
}

const TOKEN_PREFIX = 'demo-token.';

/** PostgREST "ilike" pattern (* or % = anything, case-insensitive) as a regular expression. */
function likeToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*');
  return new RegExp(`^${escaped}$`, 'iu');
}

function pick<T extends object>(row: T, columns: string[]): Partial<T> {
  const out: Partial<T> = {};
  for (const c of columns) {
    const key = c.trim() as keyof T;
    if (key in row) out[key] = row[key];
  }
  return out;
}
