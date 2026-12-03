import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { supabaseInterceptor } from '../core/supabase.interceptor';
import { TaskInput } from './task.model';
import {
  PAGE_SIZE,
  TaskSaveError,
  TasksService,
  cleanSearch,
  totalFromContentRange,
} from './tasks.service';

describe('TasksService', () => {
  let service: TasksService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([supabaseInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(TasksService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify()); // no unexpected requests

  const all = { q: '', category: '', page: 1 };

  it('asks for the first page of active tasks, newest first, with the total, and sends the public key', () => {
    let result: unknown;
    service.search(all).subscribe((page) => (result = page));

    const req = http.expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/tasks`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('status')).toBe('eq.active');
    expect(req.request.params.get('order')).toBe('bumped_at.desc,id.desc');
    expect(req.request.params.get('limit')).toBe(String(PAGE_SIZE));
    expect(req.request.params.get('offset')).toBe('0');
    expect(req.request.params.has('category')).toBe(false);
    expect(req.request.params.has('title')).toBe(false);
    expect(req.request.headers.get('Prefer')).toBe('count=exact');
    expect(req.request.headers.get('apikey')).toBe(environment.supabaseKey);

    req.flush(
      [
        {
          id: '1',
          title: 'Почистване на апартамент',
          category: 'pochistvane',
          city: 'София',
          budget: 80,
          created_at: '2026-11-10T10:00:00Z',
        },
      ],
      { headers: { 'Content-Range': '0-0/23' } },
    );
    expect(result).toMatchObject({ total: 23, tasks: [{ id: '1' }] });
  });

  it('page 3 skips two pages; category and search text become filters', () => {
    service.search({ q: '  смяна   на гуми ', category: 'avto', page: 3 }).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/rest/v1/tasks'));
    expect(req.request.params.get('offset')).toBe(String(2 * PAGE_SIZE));
    expect(req.request.params.get('category')).toBe('eq.avto');
    expect(req.request.params.get('title')).toBe('ilike.*смяна на гуми*');
    req.flush([]);
  });

  it('a page after the last one (416 from PostgREST) is an empty page with the real total', () => {
    let result: unknown;
    service.search({ ...all, page: 9 }).subscribe((page) => (result = page));
    http
      .expectOne((r) => r.url.endsWith('/rest/v1/tasks'))
      .flush(
        { code: 'PGRST103' },
        { status: 416, statusText: 'Range Not Satisfiable', headers: { 'Content-Range': '*/7' } },
      );
    expect(result).toEqual({ tasks: [], total: 7 });
  });

  it('other errors are passed on to the page', () => {
    let failed = false;
    service.search(all).subscribe({ error: () => (failed = true) });
    http
      .expectOne((r) => r.url.endsWith('/rest/v1/tasks'))
      .flush(null, { status: 500, statusText: 'Server Error' });
    expect(failed).toBe(true);
  });

  it('cleans the search text and reads the total from Content-Range', () => {
    expect(cleanSearch('a')).toBe('');
    expect(cleanSearch(' *%гуми,(16)  ')).toBe('гуми 16');
    expect(totalFromContentRange('0-4/23')).toBe(23);
    expect(totalFromContentRange('*/0')).toBe(0);
    expect(totalFromContentRange('0-4/*')).toBeNull();
    expect(totalFromContentRange(null)).toBeNull();
  });

  it('reads one task by id and returns it', () => {
    const id = '11111111-2222-3333-4444-555555555555';
    let result: unknown = 'not called';
    service.getById(id).subscribe((task) => (result = task));

    const req = http.expectOne((r) => r.url.endsWith('/rest/v1/tasks'));
    expect(req.request.params.get('id')).toBe(`eq.${id}`);
    expect(req.request.params.get('select')).toContain('description');
    req.flush([
      {
        id,
        title: 'Смяна на гуми',
        description: 'Четири гуми.',
        category: 'avto',
        city: 'Шумен',
        neighborhood: null,
        budget: 40,
        created_at: '2026-11-10T10:00:00Z',
      },
    ]);
    expect(result).toMatchObject({ id, title: 'Смяна на гуми' });
  });

  it('returns null when the server finds nothing (hidden by RLS or deleted)', () => {
    let result: unknown = 'not called';
    service.getById('11111111-2222-3333-4444-555555555555').subscribe((task) => (result = task));
    http.expectOne((r) => r.url.endsWith('/rest/v1/tasks')).flush([]);
    expect(result).toBeNull();
  });

  it('does not call the server for an id that is not a UUID', () => {
    let result: unknown = 'not called';
    service.getById('abc').subscribe((task) => (result = task));
    http.expectNone((r) => r.url.endsWith('/rest/v1/tasks'));
    expect(result).toBeNull();
  });

  describe('saving', () => {
    const input: TaskInput = {
      title: 'Боядисване на две стаи',
      description: 'Две стаи по 12 кв.м, стените са шпакловани, боята е осигурена.',
      category: 'remonti',
      city: 'Пловдив',
      neighborhood: null,
      budget: 250,
    };

    it('creates a task as the signed-in user and returns the new row', () => {
      let result: unknown;
      service.create('user-1', input).subscribe((r) => (result = r));
      const req = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/rest/v1/tasks'));
      expect(req.request.body).toEqual({ ...input, user_id: 'user-1', status: 'active' });
      expect(req.request.headers.get('Prefer')).toBe('return=representation');
      expect(req.request.params.get('select')).toBe('id,status');
      req.flush([{ id: 'new-id', status: 'active' }], { status: 201, statusText: 'Created' });
      expect(result).toEqual({ id: 'new-id', status: 'active' });
    });

    it("turns a database trigger's error into a code", () => {
      let error: unknown;
      service.create('user-1', input).subscribe({ error: (e) => (error = e) });
      http
        .expectOne((r) => r.method === 'POST')
        .flush(
          { code: 'P0001', message: 'PHONE_NOT_VERIFIED' },
          { status: 400, statusText: 'Bad Request' },
        );
      expect(error).toBeInstanceOf(TaskSaveError);
      expect((error as TaskSaveError).code).toBe('PHONE_NOT_VERIFIED');
    });

    it('edits through update_own_task; { ok: false } becomes an error', () => {
      let result: unknown;
      service.update('t1', input).subscribe((r) => (result = r));
      const ok = http.expectOne((r) => r.url.endsWith('/rest/v1/rpc/update_own_task'));
      expect(ok.request.body).toMatchObject({
        _task_id: 't1',
        _title: input.title,
        _budget: 250,
        _city: 'Пловдив',
      });
      ok.flush({ ok: true, pending: true });
      expect(result).toEqual({ pending: true });

      let error: unknown;
      service.update('t1', input).subscribe({ error: (e) => (error = e) });
      http
        .expectOne((r) => r.url.endsWith('/rest/v1/rpc/update_own_task'))
        .flush({ ok: false, error: 'FORBIDDEN' });
      expect((error as TaskSaveError).code).toBe('FORBIDDEN');
    });

    it('looks for an active task of mine with the same title, except the one being edited', () => {
      let result: unknown;
      service.ownActiveTitleExists('user-1', 'Смяна на гуми', 't1').subscribe((r) => (result = r));
      const req = http.expectOne((r) => r.url.endsWith('/rest/v1/tasks'));
      expect(req.request.params.get('user_id')).toBe('eq.user-1');
      expect(req.request.params.get('title')).toBe('eq.Смяна на гуми');
      expect(req.request.params.get('id')).toBe('neq.t1');
      req.flush([{ id: 'other' }]);
      expect(result).toBe(true);
    });
  });
});
