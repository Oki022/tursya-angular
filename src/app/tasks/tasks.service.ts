import { HttpClient, HttpErrorResponse, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { Task, TaskDetail, TaskInput, UUID_PATTERN } from './task.model';

/** Tasks per page on the list. */
export const PAGE_SIZE = 5;

/** What the list shows: search text, category ('' = all) and page (from 1). */
export interface TaskQuery {
  q: string;
  category: string;
  page: number;
}

/** One page of results and the total number of matching tasks. */
export interface TaskPage {
  tasks: Task[];
  total: number;
}

/** Reads tasks through the Supabase REST API (PostgREST). */
@Injectable({ providedIn: 'root' })
export class TasksService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.supabaseUrl}/rest/v1/tasks`;

  /**
   * One page of active tasks, newest first, optionally filtered by category and by words in
   * the title. Row Level Security on the server already hides anything that is not public;
   * the status filter just makes the intent explicit.
   *
   * The total comes from the Content-Range header ("0-4/23"), which PostgREST sends when asked
   * with "Prefer: count=exact". A page after the last one is answered with 416 by PostgREST;
   * that is turned into an empty page so the list can move to the last real page.
   */
  search(query: TaskQuery): Observable<TaskPage> {
    let params = new HttpParams()
      .set('select', 'id,title,category,city,budget,created_at')
      .set('status', 'eq.active')
      // id as a tie-breaker keeps the order stable between pages.
      .set('order', 'bumped_at.desc,id.desc')
      .set('limit', PAGE_SIZE)
      .set('offset', (Math.max(1, query.page) - 1) * PAGE_SIZE);
    if (query.category) params = params.set('category', `eq.${query.category}`);
    const words = cleanSearch(query.q);
    if (words) params = params.set('title', `ilike.*${words}*`);

    return this.http
      .get<Task[]>(this.url, { params, observe: 'response', headers: { Prefer: 'count=exact' } })
      .pipe(
        map((res: HttpResponse<Task[]>): TaskPage => {
          const tasks = res.body ?? [];
          return {
            tasks,
            total: totalFromContentRange(res.headers.get('Content-Range')) ?? tasks.length,
          };
        }),
        catchError((e: unknown) =>
          e instanceof HttpErrorResponse && e.status === 416
            ? of({ tasks: [], total: totalFromContentRange(e.headers.get('Content-Range')) ?? 0 })
            : throwError(() => e),
        ),
      );
  }

  /**
   * One task with its description, or null when it does not exist or is not public
   * (Row Level Security returns an empty list then, not an error).
   * An id that is not a UUID is answered with null without asking the server.
   */
  getById(id: string): Observable<TaskDetail | null> {
    if (!UUID_PATTERN.test(id)) return of(null);
    const params = new HttpParams()
      .set(
        'select',
        'id,title,description,category,city,neighborhood,budget,created_at,user_id,status',
      )
      .set('id', `eq.${id}`)
      .set('limit', 1);
    return this.http.get<TaskDetail[]>(this.url, { params }).pipe(map((rows) => rows[0] ?? null));
  }

  /**
   * New task (POST /rest/v1/tasks). Row Level Security only allows user_id = the signed-in user.
   * Database triggers check the text, phone verification, the monthly limit and moderation; a
   * held task comes back with status "pending".
   * "Prefer: return=representation" makes PostgREST answer with the new row.
   */
  create(userId: string, input: TaskInput): Observable<{ id: string; status: string }> {
    return this.http
      .post<{ id: string; status: string }[]>(
        this.url,
        { ...input, user_id: userId, status: 'active' },
        { params: { select: 'id,status' }, headers: { Prefer: 'return=representation' } },
      )
      .pipe(
        map((rows) => rows[0]),
        catchError((e: unknown) => throwError(() => new TaskSaveError(serverErrorCode(e)))),
      );
  }

  /**
   * Edit through the database function update_own_task, which checks the author, runs the same
   * moderation as a new task and answers { ok, error } or { ok, pending }.
   */
  update(id: string, input: TaskInput): Observable<{ pending: boolean }> {
    return this.http
      .post<{ ok: boolean; error?: string; pending?: boolean }>(
        `${environment.supabaseUrl}/rest/v1/rpc/update_own_task`,
        {
          _task_id: id,
          _title: input.title,
          _description: input.description,
          _category: input.category,
          _budget: input.budget,
          _city: input.city,
          _neighborhood: input.neighborhood,
        },
      )
      .pipe(
        catchError((e: unknown) => throwError(() => new TaskSaveError(serverErrorCode(e)))),
        map((r) => {
          if (!r.ok) throw new TaskSaveError(r.error ?? 'UNKNOWN');
          return { pending: r.pending === true };
        }),
      );
  }

  /** Does this user already have an active task with exactly this title (except one)? */
  ownActiveTitleExists(userId: string, title: string, exceptId?: string): Observable<boolean> {
    let params = new HttpParams()
      .set('select', 'id')
      .set('user_id', `eq.${userId}`)
      .set('status', 'eq.active')
      .set('title', `eq.${title}`)
      .set('limit', 1);
    if (exceptId) params = params.set('id', `neq.${exceptId}`);
    return this.http
      .get<{ id: string }[]>(this.url, { params })
      .pipe(map((rows) => rows.length > 0));
  }
}

/** A save that the server refused; `code` is turned into a message by issueMessage(). */
export class TaskSaveError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The error code from a PostgREST error. A trigger's RAISE EXCEPTION 'PHONE_NOT_VERIFIED' arrives
 * as { code: 'P0001', message: 'PHONE_NOT_VERIFIED' }; a refused row as a 401/403.
 */
export function serverErrorCode(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) return 'UNKNOWN';
  const message = (e.error as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && /^[A-Z_]+(:[A-Za-z_]*)?$/.test(message)) return message;
  if (e.status === 401) return 'NOT_SIGNED_IN';
  if (e.status === 403) return 'FORBIDDEN';
  if (e.status === 429) return 'RATE_LIMITED';
  return 'UNKNOWN';
}

/**
 * The search text as it goes into the filter: wildcard characters (* and %) and PostgREST's
 * separators (, ( )) are removed, spaces are squeezed. Fewer than 2 characters means "no search".
 */
export function cleanSearch(text: string): string {
  const cleaned = text
    .replace(/[*%,()\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length >= 2 ? cleaned.slice(0, 60) : '';
}

/** "0-4/23" → 23, "*\/0" → 0; null when the header is missing or has no total ("0-4/*"). */
export function totalFromContentRange(header: string | null): number | null {
  const total = header?.split('/')[1];
  return total !== undefined && /^\d+$/.test(total) ? Number(total) : null;
}
