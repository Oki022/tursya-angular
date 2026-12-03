import { HttpErrorResponse, HttpHeaders, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { delay, dematerialize, materialize, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { DEMO_TASKS } from './demo-data';
import { FakeSupabase } from './fake-supabase';

/** One fake backend per page load, created on the first request. */
let backend: FakeSupabase | undefined;

/** A short pause, so loading states are visible like with a real network. */
const LATENCY_MS = 250;

/**
 * Only in the public demo build: answers requests to the Supabase address from the in-browser
 * fake backend instead of the network. Registered after supabaseInterceptor, so it sees the
 * same headers (apikey, Authorization) the real server would.
 */
export const demoBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.supabaseUrl)) return next(req);

  backend ??= new FakeSupabase(structuredClone(DEMO_TASKS), environment.supabaseUrl);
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
    return throwError(() => new HttpErrorResponse({ status: res.status, error: res.body, headers, url: req.url })).pipe(
      materialize(),
      delay(LATENCY_MS),
      dematerialize(),
    );
  }
  return of(new HttpResponse({ status: res.status, body: res.body, headers, url: req.url })).pipe(delay(LATENCY_MS));
};
