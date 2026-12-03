import { provideAppState } from '../../app-state';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../auth/auth.service';
import { TaskForm, composeDescription } from './task-form';
import { TITLE_CHECK_DELAY_MS } from './task-validators';

describe('TaskForm', () => {
  let http: HttpTestingController;
  const id = '11111111-2222-3333-4444-555555555555';
  const task = {
    id, title: 'Смяна на зимни гуми', description: 'Четири гуми на джанти 16 цола, смяна и баланс.',
    category: 'avto', city: 'Шумен', neighborhood: null, budget: 40, created_at: '2026-11-10T10:00:00Z',
    user_id: 'me', status: 'active',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'new', component: TaskForm }, { path: 'task/:id/edit', component: TaskForm }],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAppState(),
        { provide: AuthService, useValue: { session: signal({ userId: 'me', email: 'me@x.bg', accessToken: 't', expiresAt: 0 }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const el = (h: RouterTestingHarness) => h.routeNativeElement as HTMLElement;
  const click = (h: RouterTestingHarness, text: string) =>
    [...el(h).querySelectorAll('button')].find((b) => b.textContent?.includes(text))!.click();

  it('"Напред" stays on step 1 and shows the errors while the fields are empty', async () => {
    const h = await RouterTestingHarness.create('/new');
    click(h, 'Напред');
    await h.fixture.whenStable();
    expect(el(h).querySelector('h1')?.textContent).toContain('Нова задача');
    expect(el(h).querySelector('#title')).not.toBeNull(); // still the first step
    expect(el(h).querySelectorAll('.field-error').length).toBe(3); // title, category, description
  });

  it('edit: loads the task, does not count the loaded values as changes', async () => {
    const h = await RouterTestingHarness.create(`/task/${id}/edit`);
    http.expectOne((r) => r.params.get('id') === `eq.${id}`).flush([task]);
    await h.fixture.whenStable();
    expect((el(h).querySelector('#title') as HTMLInputElement).value).toBe(task.title);
    const form = h.routeDebugElement!.componentInstance as TaskForm;
    expect(form.hasUnsavedChanges()).toBe(false);
    expect(el(h).textContent).not.toContain('Подробности'); // the detail lines are for new tasks only
  });

  it('"Напред" pressed while the title check still runs waits for it instead of doing nothing', async () => {
    const h = await RouterTestingHarness.create(`/task/${id}/edit`);
    http.expectOne((r) => r.params.get('id') === `eq.${id}`).flush([task]);
    await h.fixture.whenStable();
    click(h, 'Напред'); // the title check (after setValue) is still waiting for its pause
    await h.fixture.whenStable();
    expect(el(h).querySelector('#budget')).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, TITLE_CHECK_DELAY_MS + 50));
    http.expectOne((r) => r.params.get('title') === `eq.${task.title}`).flush([]); // not taken
    await new Promise((resolve) => setTimeout(resolve, 250)); // the wait looks again every 200 ms
    await h.fixture.whenStable();
    expect(el(h).querySelector('#budget')).not.toBeNull(); // step 2
  });

  it("edit: someone else's task cannot be edited", async () => {
    const h = await RouterTestingHarness.create(`/task/${id}/edit`);
    http.expectOne((r) => r.params.get('id') === `eq.${id}`).flush([{ ...task, user_id: 'someone-else' }]);
    await h.fixture.whenStable();
    expect(el(h).querySelector('[data-testid="forbidden"]')?.textContent).toContain('Нямаш право');
    expect(el(h).querySelector('form')).toBeNull();
  });

  it('adds the detail lines to the description as a list', () => {
    expect(composeDescription({ description: ' Текст. ', details: ['Боята е осигурена', ' ', 'Има асансьор '] })).toBe(
      'Текст.\n\n• Боята е осигурена\n• Има асансьор',
    );
    expect(composeDescription({ description: 'Текст.', details: [] })).toBe('Текст.');
  });
});
