import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { delay, dematerialize, materialize, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { DEMO_TASKS, DemoTaskRow } from './demo-data';
import { FakeSupabase } from './fake-supabase';

/** One fake backend per page load, created on the first request. */
let backend: FakeSupabase | undefined;

/**
 * New and edited tasks are kept in this browser tab (sessionStorage), like the sign-in, so a
 * reload does not lose them. A new tab starts again from the sample data.
 */
const STORAGE_KEY = 'tursya-angular.demo-tasks';

function loadTasks(): DemoTaskRow[] {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved) as DemoTaskRow[];
  } catch {
    // Storage blocked or broken: start from the sample data.
  }
  return structuredClone(DEMO_TASKS);
}

function saveTasks(tasks: DemoTaskRow[]): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Not saved: the changes still live until the page is reloaded.
  }
}

/** A short pause, so loading states are visible like with a real network. */
const LATENCY_MS = 250;

/**
 * Only in the public demo build: answers requests to the Supabase address from the in-browser
 * fake backend instead of the network. Registered after supabaseInterceptor, so it sees the
 * same headers (apikey, Authorization) the real server would.
 */
export const demoBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.supabaseUrl)) return next(req);

  backend ??= new FakeSupabase(loadTasks(), environment.supabaseUrl, saveTasks);
  const res = backend.handle({
    method: req.method,
    url: req.urlWithParams,
    body: req.body,
    authorization: req.headers.get('Authorization'),
    prefer: req.headers.get('Prefer'),
  });
  const headers = new HttpHeaders(res.headers ?? {});

  if (res.status >= 400) {
    // materialize/dematerialize: delay() does not delay errors on its own.
    return throwError(
      () => new HttpErrorResponse({ status: res.status, error: res.body, headers, url: req.url }),
    ).pipe(materialize(), delay(LATENCY_MS), dematerialize());
  }
  return of(new HttpResponse({ status: res.status, body: res.body, headers, url: req.url })).pipe(
    delay(LATENCY_MS),
  );
};
