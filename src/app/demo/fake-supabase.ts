import { DEMO_ADMIN_EMAIL, DEMO_MONTHS, DEMO_PASSWORD, DEMO_STATS, DemoTaskRow } from './demo-data';

/** The parts of an HTTP request the fake backend looks at. */
export interface FakeRequest {
  method: string;
  /** Full URL including the query string. */
  url: string;
  body: unknown;
  /** Value of the Authorization header, if any. */
  authorization: string | null;
}

export interface FakeResponse {
  status: number;
  body: unknown;
}

/**
 * A tiny in-memory stand-in for the parts of the Supabase API this app uses, so the public demo
 * works without a server. It answers like the real one:
 * - GET /rest/v1/tasks: PostgREST filters `col=eq.value`, `order=col.desc`, `limit`, `select`;
 *   only active tasks are visible (like Row Level Security on the real database).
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

    if (req.method === 'GET' && route === '/rest/v1/tasks') return this.listTasks(url.searchParams);
    if (req.method === 'POST' && route === '/auth/v1/token') return this.signIn(req.body);
    if (req.method === 'POST' && route.startsWith('/rest/v1/rpc/admin_')) {
      return this.adminRpc(route.slice('/rest/v1/rpc/'.length), req.authorization);
    }
    return { status: 404, body: { message: `Not in the demo backend: ${req.method} ${route}` } };
  }

  private listTasks(params: URLSearchParams): FakeResponse {
    // Row Level Security: the public only sees active tasks.
    let rows = this.tasks.filter((t) => t.status === 'active');

    for (const [key, value] of params) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') continue;
      if (!value.startsWith('eq.')) {
        return { status: 400, body: { message: `Filter not supported in the demo: ${key}=${value}` } };
      }
      const wanted = value.slice(3);
      rows = rows.filter((t) => String(t[key as keyof DemoTaskRow]) === wanted);
    }

    const order = params.get('order');
    if (order) {
      const [col, dir] = order.split('.') as [keyof DemoTaskRow, string];
      rows = [...rows].sort((a, b) => {
        const cmp = String(a[col]).localeCompare(String(b[col]));
        return dir === 'desc' ? -cmp : cmp;
      });
    }

    const offset = Number(params.get('offset') ?? 0);
    const limit = params.has('limit') ? Number(params.get('limit')) : rows.length;
    rows = rows.slice(offset, offset + limit);

    const select = params.get('select');
    const body = select ? rows.map((r) => pick(r, select.split(','))) : rows;
    return { status: 200, body };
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

function pick<T extends object>(row: T, columns: string[]): Partial<T> {
  const out: Partial<T> = {};
  for (const c of columns) {
    const key = c.trim() as keyof T;
    if (key in row) out[key] = row[key];
  }
  return out;
}
