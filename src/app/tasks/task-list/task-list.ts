import { CurrencyPipe, DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { debounceTime, distinctUntilChanged, filter, map } from 'rxjs';
import { SaveButton } from '../../saved/save-button';
import { CategoryNamePipe } from '../category-name.pipe';
import { CATEGORIES } from '../task.model';
import { TaskQuery } from '../tasks.service';
import { TaskListActions } from '../state/task-list.actions';
import { sameQuery, taskListFeature } from '../state/task-list.feature';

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
  imports: [RouterLink, CategoryNamePipe, CurrencyPipe, DatePipe, SaveButton],
  templateUrl: './task-list.html',
  styleUrl: './task-list.css',
})
export class TaskList {
  private readonly store = inject(Store);
  private readonly router = inject(Router);

  /** Query parameters (undefined when missing from the URL). */
  readonly q = input<string>();
  readonly category = input<string>();
  readonly page = input<string>();

  protected readonly categories = Object.entries(CATEGORIES);

  /** The URL turned into a clean query: unknown category → all, bad page → 1. */
  protected readonly query = computed<TaskQuery>(
    () => {
      const category = this.category() ?? '';
      return {
        q: (this.q() ?? '').trim(),
        category: category in CATEGORIES ? category : '',
        page: parsePage(this.page()),
      };
    },
    // Same values → same query: no new dispatch when an unrelated parameter is touched.
    { equal: (a, b) => a.q === b.q && a.category === b.category && a.page === b.page },
  );

  /**
   * What is in the search box. linkedSignal: follows the URL (back button, shared link),
   * but the user can type into it freely in between.
   */
  protected readonly searchText = linkedSignal(() => this.q() ?? '');

  /**
   * The list lives in the NgRx store (tasks/state): this page only says which query the URL asks
   * for, and shows what the store holds. Coming back to the same query shows the stored page at
   * once; the request itself is made by an effect.
   */
  private readonly view = this.store.selectSignal(taskListFeature.selectView);
  private readonly storedQuery = this.store.selectSignal(taskListFeature.selectQuery);
  protected readonly pageCount = this.store.selectSignal(taskListFeature.selectPageCount);

  /** The stored page only when it belongs to the URL's query (not a page left from before). */
  protected readonly state = computed(() =>
    sameQuery(this.storedQuery(), this.query()) ? this.view() : ({ status: 'loading' } as const),
  );

  protected readonly hasFilters = computed(
    () => this.query().q !== '' || this.query().category !== '',
  );

  constructor() {
    // URL → store, again whenever the query signal changes (NgRx's signal-based dispatch).
    // The reducer decides whether the page must be loaded or is already there.
    this.store.dispatch(() => TaskListActions.queryChanged({ query: this.query() }));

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
    this.store.dispatch(TaskListActions.retry());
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
    void this.router.navigate([], {
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}

/** "2" → 2; missing, "0", "-1", "abc", "1.5" → 1. */
export function parsePage(value: string | undefined): number {
  return value && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
}
