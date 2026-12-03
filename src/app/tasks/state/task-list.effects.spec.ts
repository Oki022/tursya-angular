import { Action } from '@ngrx/store';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { TaskPage, TaskQuery, TasksService } from '../tasks.service';
import { TaskListActions, TasksApiActions } from './task-list.actions';
import { loadTaskPage } from './task-list.effects';
import { TaskListState, initialTaskListState } from './task-list.feature';

/**
 * A functional effect is a plain function: the test passes its dependencies (actions, store,
 * service) as arguments instead of setting up TestBed.
 */
describe('loadTaskPage effect', () => {
  const query: TaskQuery = { q: '', category: '', page: 1 };
  const page: TaskPage = { tasks: [], total: 0 };

  function setup(state: Partial<TaskListState>, search: (q: TaskQuery) => Observable<TaskPage>) {
    const actions$ = new Subject<Action>();
    const store = { select: () => new BehaviorSubject({ ...initialTaskListState, ...state }) };
    const service = { search: vi.fn(search) };
    const out: Action[] = [];
    loadTaskPage(actions$, store as never, service as unknown as TasksService).subscribe((a) =>
      out.push(a),
    );
    return { actions$, service, out };
  }

  it('loads when the reducer set "loading", and reports the page', () => {
    const { actions$, service, out } = setup({ status: 'loading', query }, () => of(page));
    actions$.next(TaskListActions.queryChanged({ query }));
    expect(service.search).toHaveBeenCalledWith(query);
    expect(out).toEqual([TasksApiActions.pageLoaded({ query, page })]);
  });

  it('a cache hit (status "ready") makes no request', () => {
    const { actions$, service, out } = setup({ status: 'ready', query }, () => of(page));
    actions$.next(TaskListActions.queryChanged({ query }));
    expect(service.search).not.toHaveBeenCalled();
    expect(out).toEqual([]);
  });

  it('a failed request becomes "Page Failed", and the effect keeps working', () => {
    const { actions$, out } = setup({ status: 'loading', query }, () =>
      throwError(() => new Error('500')),
    );
    actions$.next(TaskListActions.queryChanged({ query }));
    actions$.next(TaskListActions.retry());
    expect(out).toEqual([
      TasksApiActions.pageFailed({ query }),
      TasksApiActions.pageFailed({ query }),
    ]);
  });
});
