import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, filter, map, of, switchMap, withLatestFrom } from 'rxjs';
import { TasksService } from '../tasks.service';
import { TaskListActions, TasksApiActions } from './task-list.actions';
import { taskListFeature } from './task-list.feature';

/**
 * Loads a page when the reducer decided one is needed (status "loading"); a cached query passes
 * through without a request. switchMap drops the answer of a query that is no longer wanted.
 */
export const loadTaskPage = createEffect(
  (actions$ = inject(Actions), store = inject(Store), tasks = inject(TasksService)) =>
    actions$.pipe(
      ofType(TaskListActions.queryChanged, TaskListActions.retry),
      withLatestFrom(store.select(taskListFeature.selectTaskListState)),
      filter(([, state]) => state.status === 'loading' && state.query !== null),
      switchMap(([, state]) => {
        const query = state.query!;
        return tasks.search(query).pipe(
          map((page) => TasksApiActions.pageLoaded({ query, page })),
          catchError(() => of(TasksApiActions.pageFailed({ query }))),
        );
      }),
    ),
  { functional: true },
);
