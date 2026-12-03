import { taskContentIssue } from '../tasks/task-rules';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_MONTHS,
  DEMO_PASSWORD,
  DEMO_STATS,
  DemoTaskRow,
  demoUserId,
} from './demo-data';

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
 *   page after the last one). Like Row Level Security: everyone sees active tasks, the author
 *   also sees their own.
 * - POST /rest/v1/tasks: only signed in and only as yourself; the database's content rules
 *   (task-rules.ts) give 400 "CONTENT_QUALITY:…" like the trigger.
 * - POST /rest/v1/rpc/update_own_task: author only, same rules, answers { ok, error | pending }.
 * - POST /auth/v1/token?grant_type=password: 400 for a wrong password.
 * - POST /rest/v1/rpc/admin_*: only for the admin account, everyone else gets FORBIDDEN.
 */
export class FakeSupabase {
  private created = 0;

  /**
   * @param onChange called after every write with all tasks (the demo keeps them in sessionStorage)
   */
  constructor(
    private readonly tasks: DemoTaskRow[],
    private readonly baseUrl: string,
    private readonly onChange: (tasks: DemoTaskRow[]) => void = () => undefined,
  ) {
    this.created = tasks.filter((t) => t.id.startsWith(CREATED_ID_PREFIX)).length;
  }

  handle(req: FakeRequest): FakeResponse {
    const url = new URL(req.url);
    const path = url.pathname;
    const base = new URL(this.baseUrl).pathname.replace(/\/$/, '');
    const route = path.startsWith(base) ? path.slice(base.length) : path;

    const me = userIdFrom(req.authorization);
    if (req.method === 'GET' && route === '/rest/v1/tasks') {
      return this.listTasks(url.searchParams, (req.prefer ?? '').includes('count=exact'), me);
    }
    if (req.method === 'POST' && route === '/rest/v1/tasks') {
      return this.insertTask(
        req.body,
        url.searchParams,
        (req.prefer ?? '').includes('return=representation'),
        me,
      );
    }
    if (req.method === 'POST' && route === '/rest/v1/rpc/update_own_task')
      return this.updateOwnTask(req.body, me);
    if (req.method === 'POST' && route === '/auth/v1/token') return this.signIn(req.body);
    if (req.method === 'POST' && route.startsWith('/rest/v1/rpc/admin_')) {
      return this.adminRpc(route.slice('/rest/v1/rpc/'.length), req.authorization);
    }
    return { status: 404, body: { message: `Not in the demo backend: ${req.method} ${route}` } };
  }

  private listTasks(params: URLSearchParams, withCount: boolean, me: string | null): FakeResponse {
    // Row Level Security: everyone sees active tasks, the author also their own.
    let rows = this.tasks.filter((t) => t.status === 'active' || (me !== null && t.user_id === me));

    for (const [key, value] of params) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') continue;
      const column = (t: DemoTaskRow) => String(t[key as keyof DemoTaskRow] ?? '');
      if (value.startsWith('eq.')) {
        const wanted = value.slice(3);
        rows = rows.filter((t) => column(t) === wanted);
      } else if (value.startsWith('neq.')) {
        const unwanted = value.slice(4);
        rows = rows.filter((t) => column(t) !== unwanted);
      } else if (value.startsWith('ilike.')) {
        const pattern = likeToRegExp(value.slice(6));
        rows = rows.filter((t) => pattern.test(column(t)));
      } else {
        return {
          status: 400,
          body: { message: `Filter not supported in the demo: ${key}=${value}` },
        };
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
      return {
        status: 416,
        body: { code: 'PGRST103', message: 'Requested range not satisfiable' },
        headers,
      };
    }
    rows = rows.slice(offset, offset + limit);
    if (withCount) {
      headers['Content-Range'] = rows.length
        ? `${offset}-${offset + rows.length - 1}/${total}`
        : `*/${total}`;
    }

    const select = params.get('select');
    const body = select ? rows.map((r) => pick(r, select.split(','))) : rows;
    return { status: 200, body, headers };
  }

  private insertTask(
    body: unknown,
    params: URLSearchParams,
    returnRow: boolean,
    me: string | null,
  ): FakeResponse {
    if (!me)
      return { status: 401, body: { code: '42501', message: 'permission denied for table tasks' } };
    const b = (body ?? {}) as Partial<DemoTaskRow>;
    if (b.user_id !== me) {
      return {
        status: 403,
        body: {
          code: '42501',
          message: 'new row violates row-level security policy for table "tasks"',
        },
      };
    }
    const issue = taskContentIssue(
      String(b.title ?? ''),
      String(b.description ?? ''),
      toNumber(b.budget),
    );
    if (issue) return raised(`CONTENT_QUALITY:${issue}`);
    if (!b.category || !b.city) return raised('INVALID_INPUT');

    const now = new Date().toISOString();
    const row: DemoTaskRow = {
      id: `${CREATED_ID_PREFIX}${String(++this.created).padStart(12, '0')}`,
      title: String(b.title).trim(),
      description: String(b.description).trim(),
      category: b.category,
      city: b.city,
      neighborhood: b.neighborhood ?? null,
      budget: Number(b.budget),
      created_at: now,
      bumped_at: now,
      status: 'active',
      user_id: me,
    };
    this.tasks.push(row);
    this.onChange(this.tasks);
    if (!returnRow) return { status: 201, body: null };
    const select = params.get('select');
    return { status: 201, body: [select ? pick(row, select.split(',')) : row] };
  }

  private updateOwnTask(body: unknown, me: string | null): FakeResponse {
    const b = (body ?? {}) as Record<string, unknown>;
    if (!me) return { status: 200, body: { ok: false, error: 'UNAUTHENTICATED' } };
    const task = this.tasks.find((t) => t.id === b['_task_id']);
    if (!task) return { status: 200, body: { ok: false, error: 'NOT_FOUND' } };
    if (task.user_id !== me) return { status: 200, body: { ok: false, error: 'FORBIDDEN' } };
    const title = String(b['_title'] ?? '');
    const description = String(b['_description'] ?? '');
    const budget = toNumber(b['_budget']);
    const issue = taskContentIssue(title, description, budget);
    if (issue) return raised(`CONTENT_QUALITY:${issue}`); // the trigger also runs on UPDATE

    Object.assign(task, {
      title: title.trim(),
      description: description.trim(),
      category: String(b['_category']),
      budget,
      city: (b['_city'] as string | null) ?? null,
      neighborhood: (b['_neighborhood'] as string | null) ?? null,
    });
    this.onChange(this.tasks);
    return { status: 200, body: { ok: true, pending: false } };
  }

  private signIn(body: unknown): FakeResponse {
    const { email, password } = (body ?? {}) as { email?: string; password?: string };
    if (!email || password !== DEMO_PASSWORD) {
      return {
        status: 400,
        body: { error: 'invalid_grant', error_description: 'Invalid login credentials' },
      };
    }
    // The token carries the email, so it still works after a page reload (the app keeps the
    // session in sessionStorage, while this backend starts fresh on every load).
    const token = TOKEN_PREFIX + encodeURIComponent(email);
    return {
      status: 200,
      body: { access_token: token, expires_in: 3600, user: { id: demoUserId(email), email } },
    };
  }

  private adminRpc(name: string, authorization: string | null): FakeResponse {
    if (userIdFrom(authorization) !== demoUserId(DEMO_ADMIN_EMAIL))
      return { status: 400, body: { code: 'P0001', message: 'FORBIDDEN' } };
    if (name === 'admin_dashboard_stats') return { status: 200, body: DEMO_STATS };
    if (name === 'admin_revenue_months') return { status: 200, body: DEMO_MONTHS };
    return { status: 404, body: { message: `Unknown function ${name}` } };
  }
}

const TOKEN_PREFIX = 'demo-token.';

/** Ids of tasks created in the demo. */
const CREATED_ID_PREFIX = '00000000-0000-4000-a000-';

/** The signed-in user's id from "Bearer demo-token.<email>", or null. */
function userIdFrom(authorization: string | null): string | null {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  return token.startsWith(TOKEN_PREFIX)
    ? demoUserId(decodeURIComponent(token.slice(TOKEN_PREFIX.length)))
    : null;
}

/** A trigger's RAISE EXCEPTION as PostgREST returns it. */
function raised(message: string): FakeResponse {
  return { status: 400, body: { code: 'P0001', message } };
}

function toNumber(value: unknown): number | null {
  const n = Number(value);
  return value === null || value === undefined || value === '' || Number.isNaN(n) ? null : n;
}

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
