import {
  DEMO_ADMIN_EMAIL,
  DEMO_PASSWORD,
  DEMO_TASKS,
  DEMO_USER_EMAIL,
  demoUserId,
} from './demo-data';
import { FakeRequest, FakeSupabase } from './fake-supabase';

const BASE = 'https://demo.tursya.invalid';

describe('FakeSupabase (demo backend)', () => {
  let api: FakeSupabase;
  const get = (query: string, prefer: string | null = null) =>
    api.handle({
      method: 'GET',
      url: `${BASE}/rest/v1/tasks?${query}`,
      body: null,
      authorization: null,
      prefer,
    });
  const active = DEMO_TASKS.filter((t) => t.status === 'active');
  const post = (path: string, body: unknown, authorization: string | null = null) =>
    api.handle({
      method: 'POST',
      url: `${BASE}${path}`,
      body,
      authorization,
    } satisfies FakeRequest);
  const tokenFor = (email: string) =>
    (
      post('/auth/v1/token?grant_type=password', { email, password: DEMO_PASSWORD }).body as {
        access_token: string;
      }
    ).access_token;

  beforeEach(() => (api = new FakeSupabase(structuredClone(DEMO_TASKS), BASE)));

  it('lists only active tasks, newest first, with the selected columns', () => {
    const res = get('select=id,title&status=eq.active&order=bumped_at.desc&limit=30');
    const rows = res.body as { id: string; title: string }[];
    expect(res.status).toBe(200);
    expect(rows.length).toBe(active.length);
    expect(Object.keys(rows[0])).toEqual(['id', 'title']);
    expect(rows[0].title).toBe(DEMO_TASKS[0].title);
  });

  it('never shows a task that is not active, not even by id (like Row Level Security)', () => {
    const hidden = DEMO_TASKS.find((t) => t.status !== 'active')!;
    expect(get(`id=eq.${hidden.id}`).body).toEqual([]);
  });

  it('filters by category and applies the limit', () => {
    const rows = get('category=eq.remonti').body as { category: string }[];
    expect(rows.every((r) => r.category === 'remonti')).toBe(true);
    expect((get('limit=2').body as unknown[]).length).toBe(2);
  });

  it('searches titles case-insensitively, also in Cyrillic', () => {
    const rows = get(`title=${encodeURIComponent('ilike.*СМЯНА*')}`).body as { title: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.title.toLowerCase().includes('смяна'))).toBe(true);
  });

  it('pages with offset and reports the total in Content-Range, 416 after the last page', () => {
    const first = get('order=bumped_at.desc,id.desc&limit=5&offset=0', 'count=exact');
    expect(first.headers?.['Content-Range']).toBe(`0-4/${active.length}`);
    const second = get('order=bumped_at.desc,id.desc&limit=5&offset=5', 'count=exact');
    expect((second.body as { id: string }[])[0].id).not.toBe(
      (first.body as { id: string }[])[0].id,
    );
    const after = get('limit=5&offset=100', 'count=exact');
    expect(after.status).toBe(416);
    expect(after.headers?.['Content-Range']).toBe(`*/${active.length}`);
    expect(get('limit=5').headers?.['Content-Range']).toBeUndefined(); // only when asked
  });

  it('refuses a wrong password with 400, like Supabase Auth', () => {
    expect(
      post('/auth/v1/token?grant_type=password', { email: DEMO_USER_EMAIL, password: 'nope' })
        .status,
    ).toBe(400);
  });

  it('admin functions: FORBIDDEN without a token and for a normal user, numbers for the admin', () => {
    expect(post('/rest/v1/rpc/admin_dashboard_stats', {}).body).toMatchObject({
      message: 'FORBIDDEN',
    });
    const user = `Bearer ${tokenFor(DEMO_USER_EMAIL)}`;
    expect(post('/rest/v1/rpc/admin_dashboard_stats', {}, user).status).toBe(400);
    const admin = `Bearer ${tokenFor(DEMO_ADMIN_EMAIL)}`;
    expect(post('/rest/v1/rpc/admin_dashboard_stats', {}, admin).body).toMatchObject({
      total_users: 128,
    });
    expect(post('/rest/v1/rpc/admin_revenue_months', { _months: 6 }, admin).status).toBe(200);
  });

  describe('writing', () => {
    const good = {
      title: 'Боядисване на две стаи',
      description: 'Две стаи по 12 кв.м, стените са шпакловани, боята е осигурена.',
      category: 'remonti',
      city: 'Пловдив',
      neighborhood: null,
      budget: 250,
    };
    const me = demoUserId(DEMO_USER_EMAIL);
    const insert = (body: unknown, auth: string | null) =>
      api.handle({
        method: 'POST',
        url: `${BASE}/rest/v1/tasks?select=id,status`,
        body,
        authorization: auth,
        prefer: 'return=representation',
      });
    const update = (body: unknown, auth: string | null) =>
      post('/rest/v1/rpc/update_own_task', body, auth);

    it('new task: only signed in, only as yourself, only with valid content', () => {
      const auth = `Bearer ${tokenFor(DEMO_USER_EMAIL)}`;
      expect(insert({ ...good, user_id: me }, null).status).toBe(401);
      expect(insert({ ...good, user_id: 'someone-else' }, auth).status).toBe(403);
      expect(insert({ ...good, user_id: me, title: 'Кратко' }, auth).body).toEqual({
        code: 'P0001',
        message: 'CONTENT_QUALITY:TITLE_TOO_SHORT',
      });

      const res = insert({ ...good, user_id: me }, auth);
      expect(res.status).toBe(201);
      const [row] = res.body as { id: string; status: string }[];
      expect(row.status).toBe('active');
      // The newest task is first in the list.
      expect((get('order=bumped_at.desc,id.desc&limit=1').body as { id: string }[])[0].id).toBe(
        row.id,
      );
    });

    it('edit: only the author; the same rules as for a new task', () => {
      const mine = DEMO_TASKS.find((t) => t.user_id === me)!;
      const theirs = DEMO_TASKS.find((t) => t.user_id !== me && t.status === 'active')!;
      const auth = `Bearer ${tokenFor(DEMO_USER_EMAIL)}`;
      const args = (id: string, budget = 99) => ({
        _task_id: id,
        _title: good.title,
        _description: good.description,
        _category: 'remonti',
        _budget: budget,
        _city: 'Русе',
        _neighborhood: null,
      });

      expect(update(args(mine.id), null).body).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
      expect(update(args(theirs.id), auth).body).toEqual({ ok: false, error: 'FORBIDDEN' });
      expect(update(args(mine.id, 2), auth).body).toMatchObject({
        message: 'CONTENT_QUALITY:BUDGET_TOO_LOW',
      });
      expect(update(args(mine.id), auth).body).toEqual({ ok: true, pending: false });
      const [after] = get(`id=eq.${mine.id}`).body as { budget: number; city: string }[];
      expect(after).toMatchObject({ budget: 99, city: 'Русе' });
    });

    it('reports every write (the demo saves the tasks), and continues the ids after a reload', () => {
      const saved: number[] = [];
      api = new FakeSupabase(structuredClone(DEMO_TASKS), BASE, (tasks) =>
        saved.push(tasks.length),
      );
      const auth = `Bearer ${tokenFor(DEMO_USER_EMAIL)}`;
      const [first] = insert({ ...good, user_id: me }, auth).body as { id: string }[];
      expect(saved).toEqual([DEMO_TASKS.length + 1]);

      const reloaded = new FakeSupabase(structuredClone(api['tasks']), BASE);
      const res = reloaded.handle({
        method: 'POST',
        url: `${BASE}/rest/v1/tasks?select=id`,
        body: { ...good, title: 'Друго заглавие за задача', user_id: me },
        authorization: auth,
        prefer: 'return=representation',
      });
      expect((res.body as { id: string }[])[0].id).not.toBe(first.id);
    });

    it('the author also sees their own task that is not public', () => {
      const auth = `Bearer ${tokenFor(DEMO_USER_EMAIL)}`;
      const [row] = insert({ ...good, user_id: me }, auth).body as { id: string }[];
      api['tasks'].find((t) => t.id === row.id)!.status = 'pending';
      expect(get(`id=eq.${row.id}`).body).toEqual([]);
      const own = api.handle({
        method: 'GET',
        url: `${BASE}/rest/v1/tasks?id=eq.${row.id}`,
        body: null,
        authorization: auth,
      });
      expect((own.body as unknown[]).length).toBe(1);
    });
  });
});
