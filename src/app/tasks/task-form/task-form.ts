import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import {
  Observable,
  catchError,
  filter,
  interval,
  map,
  merge,
  of,
  startWith,
  switchMap,
  take,
} from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { FlashService } from '../../core/flash.service';
import { HasUnsavedChanges } from '../../core/unsaved-changes.guard';
import { CategoryNamePipe } from '../category-name.pipe';
import { TaskFormActions } from '../state/task-list.actions';
import { CATEGORIES, TaskDetail, TaskInput } from '../task.model';
import { BUDGET_RULE, DESCRIPTION_RULE, TITLE_RULE, issueMessage } from '../task-rules';
import { TaskSaveError, TasksService } from '../tasks.service';
import { descriptionNotTitle, textQuality, uniqueOwnTitle, wholeNumber } from './task-validators';

/** Largest cities first; any other city can be typed. */
export const CITIES = [
  'София',
  'Пловдив',
  'Варна',
  'Бургас',
  'Русе',
  'Стара Загора',
  'Плевен',
  'Шумен',
  'Добрич',
  'Сливен',
];

/** At most this many extra lines ("Боята е осигурена") on a new task. */
export const MAX_DETAILS = 5;

type LoadState =
  | { status: 'new' }
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'forbidden' }
  | { status: 'error' }
  | { status: 'ready'; task: TaskDetail };

const STEPS = ['Какво', 'Къде и колко', 'Преглед'] as const;

/**
 * Pages "/new" and "/task/:id/edit": one form in three steps.
 * Each step is its own FormGroup, so "Напред" checks only the fields of that step.
 * The rules are the database's (task-rules.ts); the server checks them again and has the last word.
 */
@Component({
  selector: 'app-task-form',
  imports: [ReactiveFormsModule, RouterLink, CategoryNamePipe, CurrencyPipe],
  templateUrl: './task-form.html',
  styleUrl: './task-form.css',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class TaskForm implements HasUnsavedChanges {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly tasks = inject(TasksService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly flash = inject(FlashService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly store = inject(Store);

  /** From the URL on /task/:id/edit; undefined on /new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => this.id() !== undefined);

  protected readonly steps = STEPS;
  protected readonly step = signal(0);
  protected readonly categories = Object.entries(CATEGORIES);
  protected readonly cities = CITIES;
  protected readonly maxDetails = MAX_DETAILS;
  protected readonly rules = {
    title: TITLE_RULE,
    description: DESCRIPTION_RULE,
    budget: BUDGET_RULE,
  };

  protected readonly form = this.fb.group({
    what: this.fb.group(
      {
        title: [
          '',
          [Validators.required, textQuality('TITLE', TITLE_RULE)],
          [
            uniqueOwnTitle((title) =>
              this.tasks.ownActiveTitleExists(this.userId(), title, this.id()),
            ),
          ],
        ],
        category: ['', Validators.required],
        description: ['', [Validators.required, textQuality('DESCRIPTION', DESCRIPTION_RULE)]],
        /** Optional short lines, added to the description as a list (new tasks only). */
        details: this.fb.array<FormControl<string>>([]),
      },
      { validators: descriptionNotTitle },
    ),
    where: this.fb.group({
      city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
      neighborhood: ['', Validators.maxLength(60)],
      budget: this.fb.control<number | null>(null, [
        Validators.required,
        Validators.min(BUDGET_RULE.min),
        Validators.max(BUDGET_RULE.max),
        wholeNumber,
      ]),
    }),
  });

  /** True while "Напред"/"Публикувай" waits for the title check that is still running. */
  protected readonly checking = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverError = signal('');
  private saved = false;

  /** Edit mode: load the task and check that the signed-in user wrote it. */
  protected readonly load = toSignal(
    toObservable(this.id).pipe(
      switchMap((id) => {
        if (id === undefined) return of<LoadState>({ status: 'new' });
        return this.tasks.getById(id).pipe(
          map((task): LoadState => {
            if (!task) return { status: 'not-found' };
            if (task.user_id !== this.userId()) return { status: 'forbidden' };
            return { status: 'ready', task };
          }),
          catchError(() => of<LoadState>({ status: 'error' })),
          startWith<LoadState>({ status: 'loading' }),
        );
      }),
    ),
    { initialValue: { status: 'loading' } as LoadState },
  );

  /** The description as it will be saved: the text plus the detail lines. */
  protected readonly fullDescription = toSignal(
    this.form.controls.what.valueChanges.pipe(
      startWith(null),
      map(() => composeDescription(this.form.controls.what.getRawValue())),
    ),
    { initialValue: '' },
  );

  constructor() {
    effect(() => {
      const s = this.load();
      if (s.status !== 'ready') return;
      const t = s.task;
      this.form.setValue({
        what: { title: t.title, category: t.category, description: t.description, details: [] },
        where: { city: t.city ?? '', neighborhood: t.neighborhood ?? '', budget: t.budget },
      });
      this.form.markAsPristine(); // loaded values are not "changes"
    });
  }

  protected get details(): FormArray<FormControl<string>> {
    return this.form.controls.what.controls.details;
  }

  protected addDetail(): void {
    if (this.details.length >= MAX_DETAILS) return;
    this.details.push(
      this.fb.control('', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]),
    );
    this.details.markAsDirty();
  }

  protected removeDetail(index: number): void {
    this.details.removeAt(index);
    this.details.markAsDirty();
  }

  /** "Напред": only when the fields of this step are valid; otherwise show their errors. */
  protected next(): void {
    const group = this.step() === 0 ? this.form.controls.what : this.form.controls.where;
    if (this.waitWhilePending(group, () => this.next())) return;
    if (group.invalid) {
      group.markAllAsTouched();
      return;
    }
    this.step.update((s) => s + 1);
  }

  /**
   * The async title check may still be running when the button is pressed (it waits for a pause
   * in typing). Then wait for its answer and try again, instead of ignoring the click.
   * Returns true when it is waiting.
   *
   * Not statusChanges: when the form element is first drawn, FormGroupDirective re-runs all
   * validators with emitEvent: false, and a check that ends after that never reaches
   * statusChanges (this happened on the edit page, where the values are set before the form is
   * drawn). `events` still reports it in most cases; the short interval covers the rest.
   */
  private waitWhilePending(control: AbstractControl, retry: () => void): boolean {
    if (!control.pending) return false;
    if (!this.checking()) {
      this.checking.set(true);
      merge(control.events, interval(200))
        .pipe(
          filter(() => !control.pending),
          take(1),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => {
          this.checking.set(false);
          retry();
        });
    }
    return true;
  }

  protected back(): void {
    this.step.update((s) => Math.max(0, s - 1));
  }

  protected goTo(index: number): void {
    // Steps already passed can be opened again; later ones only through "Напред".
    if (index < this.step()) this.step.set(index);
  }

  protected submit(): void {
    if (this.saving() || this.waitWhilePending(this.form, () => this.submit())) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const input = this.toInput();
    this.saving.set(true);
    this.serverError.set('');

    const id = this.id();
    // Both answers as { id, pending }: a new task returns its row, an edit returns { pending }.
    const request: Observable<{ id: string; pending: boolean }> =
      id === undefined
        ? this.tasks
            .create(this.userId(), input)
            .pipe(map((row) => ({ id: row.id, pending: row.status === 'pending' })))
        : this.tasks.update(id, input).pipe(map((r) => ({ id, pending: r.pending })));
    request.subscribe({
      next: ({ id: taskId, pending }) => {
        this.saving.set(false);
        this.saved = true;
        // The stored list is out of date now; a saved copy of this task gets the new values.
        this.store.dispatch(TaskFormActions.taskSaved({ id: taskId, task: input }));
        this.flash.show(
          pending
            ? 'Запазено. Задачата чака проверка и ще стане видима след нея.'
            : id === undefined
              ? 'Задачата е публикувана.'
              : 'Промените са запазени.',
        );
        void this.router.navigate(['/task', taskId]);
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.serverError.set(issueMessage(e instanceof TaskSaveError ? e.code : 'UNKNOWN'));
      },
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault(); // the browser asks "Leave site?"
  }

  /** The first error of a field, as text (shown only after the field was touched). */
  protected errorOf(control: AbstractControl, label: { min?: number; max?: number } = {}): string {
    if (!control.touched || !control.errors) return '';
    const e = control.errors;
    if (e['required']) return 'Попълни това поле.';
    if (e['quality']) return issueMessage(e['quality'] as string);
    if (e['duplicateTitle']) return 'Вече имаш активна задача с това заглавие.';
    if (e['minlength']) return `Поне ${e['minlength'].requiredLength} символа.`;
    if (e['maxlength']) return `Най-много ${e['maxlength'].requiredLength} символа.`;
    if (e['min']) return `Поне ${label.min ?? e['min'].min} €.`;
    if (e['max']) return `Най-много ${(label.max ?? e['max'].max).toLocaleString('bg-BG')} €.`;
    if (e['wholeNumber']) return 'Въведи цяло число евро.';
    return 'Провери това поле.';
  }

  private userId(): string {
    return this.auth.session()?.userId ?? '';
  }

  private toInput(): TaskInput {
    const { what, where } = this.form.getRawValue();
    return {
      title: what.title.trim(),
      description: composeDescription(what),
      category: what.category,
      city: where.city.trim(),
      neighborhood: where.neighborhood.trim() || null,
      budget: Number(where.budget),
    };
  }
}

/** "Текст" + details → "Текст\n\n• ред 1\n• ред 2". */
export function composeDescription(what: { description: string; details: string[] }): string {
  const lines = what.details.map((d) => d.trim()).filter(Boolean);
  const text = what.description.trim();
  return lines.length ? `${text}\n\n${lines.map((l) => `• ${l}`).join('\n')}` : text;
}
