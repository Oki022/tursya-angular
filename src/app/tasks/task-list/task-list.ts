import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';
import { CategoryNamePipe } from '../category-name.pipe';
import { CATEGORIES, Task } from '../task.model';
import { PAGE_SIZE, TaskQuery, TasksService } from '../tasks.service';

type ListState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; tasks: Task[]; total: number };

/** How long to wait after the last key press before searching. */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * Page "/": active tasks with search, category filter and pages.
 *
 * The address bar is the single source of truth: /?q=гуми&category=avto&page=2.
 * withComponentInputBinding() gives the query parameters to the inputs below, so a shared link,
 * a reload and the browser's back button all show the same list. The controls only change the URL.
 */
@Component({
  selector: 'app-task-list',
  imports: [RouterLink, CategoryNamePipe, CurrencyPipe, DatePipe],
  templateUrl: './task-list.html',
  styleUrl: './task-list.css',
})
export class TaskList {
  private readonly tasksService = inject(TasksService);
  private readonly router = inject(Router);

  /** Query parameters (undefined when missing from the URL). */
  readonly q = input<string>();
  readonly category = input<string>();
  readonly page = input<string>();

  protected readonly categories = Object.entries(CATEGORIES);

  /** The URL turned into a clean query: unknown category → all, bad page → 1. */
  protected readonly query = computed<TaskQuery>(() => ({
    q: (this.q() ?? '').trim(),
    category: this.category() && this.category()! in CATEGORIES ? this.category()! : '',
    page: parsePage(this.page()),
  }));

  /**
   * What is in the search box. linkedSignal: follows the URL (back button, shared link),
   * but the user can type into it freely in between.
   */
  protected readonly searchText = linkedSignal(() => this.q() ?? '');

  /** "Опитай отново" bumps this, which runs the same request again. */
  private readonly retries = signal(0);

  /**
   * URL query (+ retry) → HTTP request → state for the template.
   * switchMap cancels the previous request when the query changes before it answered.
   */
  protected readonly state = toSignal(
    toObservable(computed(() => ({ query: this.query(), retry: this.retries() }))).pipe(
      switchMap(({ query }) =>
        this.tasksService.search(query).pipe(
          map((page): ListState => ({ status: 'ready', ...page })),
          catchError(() => of<ListState>({ status: 'error' })),
          startWith<ListState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as ListState },
  );

  protected readonly pageCount = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? Math.max(1, Math.ceil(s.total / PAGE_SIZE)) : 1;
  });

  protected readonly hasFilters = computed(() => this.query().q !== '' || this.query().category !== '');

  constructor() {
    // Typing searches 300 ms after the last key press, and only when the text really changed.
    toObservable(this.searchText)
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        map((text) => text.trim()),
        distinctUntilChanged(),
        filter((text) => text !== this.query().q), // already in the URL (e.g. after "back")
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((text) => this.setParams({ q: text || null, page: null }, true));

    // A page after the last one (old link, fewer tasks now): go to the last page.
    effect(() => {
      const s = this.state();
      if (s.status === 'ready' && this.query().page > this.pageCount()) {
        this.setParams({ page: this.pageCount() === 1 ? null : this.pageCount() }, true);
      }
    });
  }

  protected onSearchInput(event: Event): void {
    this.searchText.set((event.target as HTMLInputElement).value);
  }

  protected onCategoryChange(event: Event): void {
    this.setParams({ category: (event.target as HTMLSelectElement).value || null, page: null });
  }

  protected clearFilters(): void {
    this.searchText.set('');
    this.setParams({ q: null, category: null, page: null });
  }

  protected retry(): void {
    this.retries.update((n) => n + 1);
  }

  /** Page links keep the other parameters; page 1 is the address without "page". */
  protected pageParams(page: number): Record<string, number | null> {
    return { page: page === 1 ? null : page };
  }

  /**
   * Changes some query parameters and keeps the rest (null removes one).
   * replaceUrl for typing, so every search does not become a step of the back button.
   */
  private setParams(params: Record<string, string | number | null>, replaceUrl = false): void {
    void this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge', replaceUrl });
  }
}

/** "2" → 2; missing, "0", "-1", "abc", "1.5" → 1. */
export function parsePage(value: string | undefined): number {
  return value && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
}
