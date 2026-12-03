import { Page } from '@playwright/test';
import {
  DEMO_ADMIN_EMAIL,
  DEMO_PASSWORD,
  DEMO_USER_EMAIL,
  DemoTaskRow,
  demoUserId,
} from '../src/app/demo/demo-data';
import { FakeSupabase } from '../src/app/demo/fake-supabase';

export const USER_EMAIL = DEMO_USER_EMAIL;
const SOMEONE = demoUserId('someone@demo.bg');

/** Two tasks, enough for the list and detail tests. The second one is USER_EMAIL's. */
export const TASKS: DemoTaskRow[] = [
  {
    id: '11111111-2222-3333-4444-555555555551',
    title: '[demo] Почистване на апартамент 60 кв.м',
    description: 'Основно почистване на апартамент след ремонт, включително прозорци и баня.',
    category: 'pochistvane',
    city: 'София',
    neighborhood: 'Лозенец',
    budget: 80,
    created_at: '2026-11-10T10:00:00Z',
    bumped_at: '2026-11-10T10:00:00Z',
    status: 'active',
    user_id: SOMEONE,
  },
  {
    id: '11111111-2222-3333-4444-555555555552',
    title: '[demo] Смяна на гуми',
    description: 'Сезонна смяна на четири гуми с баланс.',
    category: 'avto',
    city: 'Шумен',
    neighborhood: null,
    budget: 40,
    created_at: '2026-11-09T10:00:00Z',
    bumped_at: '2026-11-09T10:00:00Z',
    status: 'active',
    user_id: demoUserId(DEMO_USER_EMAIL),
  },
];

/** n simple active tasks ("Задача 1" is the newest), for the page tests. */
export function manyTasks(n: number): DemoTaskRow[] {
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(2026, 10, 28, 12) - i * 3_600_000).toISOString();
    return {
      id: `22222222-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      title: `Задача ${i + 1}`,
      description: 'Описание на задачата.',
      category: 'remonti',
      city: 'София',
      neighborhood: null,
      budget: 10 + i,
      created_at: date,
      bumped_at: date,
      status: 'active',
      user_id: SOMEONE,
    };
  });
}

export const PASSWORD = DEMO_PASSWORD;
export const ADMIN_EMAIL = DEMO_ADMIN_EMAIL;

/**
 * Answers every Supabase call the app makes with the same in-memory API the public demo uses
 * (src/app/demo/fake-supabase.ts): filters, search, pages, sign-in (400 for a wrong password),
 * admin functions only for ADMIN_EMAIL. The app still makes real HTTP requests; they are caught
 * here at the network level, so headers and the interceptor are tested too.
 * Returns the list of requested task URLs so tests can check what the app asked for.
 */
export async function mockSupabase(page: Page, tasks: DemoTaskRow[] = TASKS): Promise<string[]> {
  const api = new FakeSupabase(structuredClone(tasks), 'https://any.supabase.co');
  const requests: string[] = [];

  await page.route(/\/(rest|auth)\/v1\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.endsWith('/rest/v1/tasks'))
      requests.push(url.pathname + decodeURIComponent(url.search));
    const headers = await req.allHeaders();
    const res = api.handle({
      method: req.method(),
      url: req.url(),
      body: req.postData() ? req.postDataJSON() : null,
      authorization: headers['authorization'] ?? null,
      prefer: headers['prefer'] ?? null,
    });
    await route.fulfill({
      status: res.status,
      json: res.body,
      headers: { ...res.headers, 'Access-Control-Expose-Headers': 'Content-Range' },
    });
  });

  return requests;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.getByLabel('Имейл').fill(email);
  await page.getByLabel('Парола').fill(password);
  await page.getByRole('button', { name: 'Влез' }).click();
}
