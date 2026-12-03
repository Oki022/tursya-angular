import { TaskFormActions, TaskListActions, TasksApiActions } from './task-list.actions';
import { TaskListState, initialTaskListState, taskListFeature } from './task-list.feature';

const { reducer, selectView, selectPageCount } = taskListFeature;
const query = { q: '', category: '', page: 1 };
const page2 = { ...query, page: 2 };
const task = {
  id: 'a',
  title: 'Задача',
  category: 'avto',
  city: null,
  budget: 10,
  created_at: '2026-11-10T10:00:00Z',
};
const run = (...actions: Parameters<typeof reducer>[1][]) =>
  actions.reduce<TaskListState>((s, a) => reducer(s, a), initialTaskListState);

describe('taskList reducer (pure functions, no TestBed)', () => {
  it('a new query starts loading; the answer for it makes the list ready', () => {
    const loading = run(TaskListActions.queryChanged({ query }));
    expect(loading.status).toBe('loading');
    const ready = reducer(
      loading,
      TasksApiActions.pageLoaded({ query, page: { tasks: [task], total: 12 } }),
    );
    expect(ready).toMatchObject({ status: 'ready', tasks: [task], total: 12 });
  });

  it('the same query again is a cache hit: the state does not change at all', () => {
    const ready = run(
      TaskListActions.queryChanged({ query }),
      TasksApiActions.pageLoaded({ query, page: { tasks: [task], total: 1 } }),
    );
    expect(reducer(ready, TaskListActions.queryChanged({ query: { ...query } }))).toBe(ready);
  });

  it('a late answer for an old query is ignored', () => {
    const state = run(
      TaskListActions.queryChanged({ query }),
      TaskListActions.queryChanged({ query: page2 }),
    );
    const after = reducer(
      state,
      TasksApiActions.pageLoaded({ query, page: { tasks: [task], total: 1 } }),
    );
    expect(after).toBe(state);
  });

  it('a saved task makes the cache stale, so the same query loads again', () => {
    const ready = run(
      TaskListActions.queryChanged({ query }),
      TasksApiActions.pageLoaded({ query, page: { tasks: [task], total: 1 } }),
    );
    const input = {
      title: 't',
      description: 'd',
      category: 'avto',
      city: 'Варна',
      neighborhood: null,
      budget: 5,
    };
    const stale = reducer(ready, TaskFormActions.taskSaved({ id: 'a', task: input }));
    expect(reducer(stale, TaskListActions.queryChanged({ query })).status).toBe('loading');
  });

  it('errors and retry', () => {
    const failed = run(
      TaskListActions.queryChanged({ query }),
      TasksApiActions.pageFailed({ query }),
    );
    expect(failed.status).toBe('error');
    expect(reducer(failed, TaskListActions.retry()).status).toBe('loading');
  });

  it('selectors: the view in the template shape, and the number of pages', () => {
    expect(selectView.projector('ready', [task], 1)).toEqual({
      status: 'ready',
      tasks: [task],
      total: 1,
    });
    expect(selectView.projector('idle', [], 0)).toEqual({ status: 'loading' });
    expect(selectPageCount.projector(0)).toBe(1);
    expect(selectPageCount.projector(11)).toBe(3);
  });
});
