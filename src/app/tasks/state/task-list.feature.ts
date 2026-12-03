import { createFeature, createReducer, createSelector, on } from '@ngrx/store';
import { Task } from '../task.model';
import { PAGE_SIZE, TaskQuery } from '../tasks.service';
import { TaskFormActions, TaskListActions, TasksApiActions } from './task-list.actions';

export interface TaskListState {
  /** The query of the shown (or loading) page; null before the first visit. */
  query: TaskQuery | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  tasks: Task[];
  total: number;
  /** Set when a task was saved: the next visit loads again instead of showing the cache. */
  stale: boolean;
}

export const initialTaskListState: TaskListState = {
  query: null,
  status: 'idle',
  tasks: [],
  total: 0,
  stale: false,
};

export function sameQuery(a: TaskQuery | null, b: TaskQuery | null): boolean {
  return !!a && !!b && a.q === b.q && a.category === b.category && a.page === b.page;
}

/**
 * The list as a cache: coming back to the same query (e.g. from a task's page) shows the stored
 * page at once, without a request. A saved task makes it stale.
 */
export const taskListFeature = createFeature({
  name: 'taskList',
  reducer: createReducer(
    initialTaskListState,
    on(TaskListActions.queryChanged, (state, { query }): TaskListState => {
      const cached = sameQuery(state.query, query) && state.status === 'ready' && !state.stale;
      return cached ? state : { ...state, query, status: 'loading', stale: false };
    }),
    on(TaskListActions.retry, (state): TaskListState => ({
      ...state,
      status: 'loading',
      stale: false,
    })),
    // Only the answer for the current query counts (an old one may arrive late).
    on(TasksApiActions.pageLoaded, (state, { query, page }): TaskListState =>
      sameQuery(state.query, query)
        ? { ...state, status: 'ready', tasks: page.tasks, total: page.total }
        : state,
    ),
    on(TasksApiActions.pageFailed, (state, { query }): TaskListState =>
      sameQuery(state.query, query) ? { ...state, status: 'error' } : state,
    ),
    on(TaskFormActions.taskSaved, (state): TaskListState => ({ ...state, stale: true })),
  ),
  extraSelectors: ({ selectStatus, selectTasks, selectTotal }) => ({
    selectPageCount: createSelector(selectTotal, (total) =>
      Math.max(1, Math.ceil(total / PAGE_SIZE)),
    ),
    /** What the template shows, in the same shape as before the store. */
    selectView: createSelector(selectStatus, selectTasks, selectTotal, (status, tasks, total) =>
      status === 'ready'
        ? ({ status: 'ready', tasks, total } as const)
        : status === 'error'
          ? ({ status: 'error' } as const)
          : ({ status: 'loading' } as const),
    ),
  }),
});
