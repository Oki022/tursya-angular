import { provideAppState } from '../../app-state';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PAGE_SIZE } from '../tasks.service';
import { TaskList, parsePage } from './task-list';

describe('TaskList', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: '', component: TaskList },
            { path: 'elsewhere', children: [] },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAppState(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const lastRequest = () => http.expectOne((r) => r.url.endsWith('/rest/v1/tasks'));

  it('reads search, category and page from the address', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?q=гуми&category=avto&page=2');
    const req = lastRequest();
    expect(req.request.params.get('title')).toBe('ilike.*гуми*');
    expect(req.request.params.get('category')).toBe('eq.avto');
    expect(req.request.params.get('offset')).toBe(String(PAGE_SIZE));
    req.flush([]);
  });

  it('ignores an unknown category and a broken page number', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?category=nope&page=abc');
    const req = lastRequest();
    expect(req.request.params.has('category')).toBe(false);
    expect(req.request.params.get('offset')).toBe('0');
    req.flush([]);
  });

  it('shows the total and the pages', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?page=2');
    lastRequest().flush(
      [
        {
          id: 'a',
          title: 'Задача',
          category: 'avto',
          city: null,
          budget: 0,
          created_at: '2026-11-10T10:00:00Z',
        },
      ],
      { headers: { 'Content-Range': '5-5/12' } },
    );
    await harness.fixture.whenStable();
    const text = (harness.routeNativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('12 задачи');
    expect(text).toContain('Страница 2 от 3');
  });

  it('coming back to the same list shows the stored page without a new request (NgRx cache)', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?page=2');
    lastRequest().flush(
      [
        {
          id: 'a',
          title: 'Задача',
          category: 'avto',
          city: null,
          budget: 0,
          created_at: '2026-11-10T10:00:00Z',
        },
      ],
      { headers: { 'Content-Range': '5-5/12' } },
    );
    await harness.navigateByUrl('/elsewhere');
    await harness.navigateByUrl('/?page=2');
    http.expectNone((r) => r.url.endsWith('/rest/v1/tasks'));
    await harness.fixture.whenStable();
    expect((harness.routeNativeElement as HTMLElement).textContent).toContain('Страница 2 от 3');

    await harness.navigateByUrl('/?page=3'); // another query: a request
    lastRequest().flush([]);
  });

  const el = (h: RouterTestingHarness) => h.routeNativeElement as HTMLElement;
  const button = (h: RouterTestingHarness, text: string) =>
    [...el(h).querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

  it('the category menu changes the address and starts from page 1', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?page=2');
    lastRequest().flush([]);
    const select = el(harness).querySelector('select')!;
    select.value = 'avto';
    select.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/?category=avto');
    expect(lastRequest().request.params.get('category')).toBe('eq.avto');
  });

  it('"Изчисти филтрите" clears search and category', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/?q=нищо&category=avto');
    lastRequest().flush([], { headers: { 'Content-Range': '*/0' } });
    await harness.fixture.whenStable();
    button(harness, 'Изчисти филтрите').click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/');
    lastRequest().flush([]);
  });

  it('after an error, "Опитай отново" asks again', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/');
    lastRequest().flush(null, { status: 500, statusText: 'Server Error' });
    await harness.fixture.whenStable();
    expect(el(harness).querySelector('[role="alert"]')).not.toBeNull();
    button(harness, 'Опитай отново').click();
    lastRequest().flush([
      {
        id: 'a',
        title: 'Задача',
        category: 'avto',
        city: null,
        budget: 0,
        created_at: '2026-11-10T10:00:00Z',
      },
    ]);
    await harness.fixture.whenStable();
    expect(el(harness).querySelector('[role="alert"]')).toBeNull();
  });

  it('turns a page number from the address into a safe number', () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage('3')).toBe(3);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('-2')).toBe(1);
    expect(parsePage('1.5')).toBe(1);
  });
});
