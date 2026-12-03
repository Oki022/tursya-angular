import { createActionGroup, emptyProps, props } from '@ngrx/store';
import { TaskInput } from '../task.model';
import { TaskPage, TaskQuery } from '../tasks.service';

/** What the list page tells the store. */
export const TaskListActions = createActionGroup({
  source: 'Task List Page',
  events: {
    'Query Changed': props<{ query: TaskQuery }>(),
    Retry: emptyProps(),
  },
});

/** Answers of the API, dispatched by the effect. */
export const TasksApiActions = createActionGroup({
  source: 'Tasks API',
  events: {
    'Page Loaded': props<{ query: TaskQuery; page: TaskPage }>(),
    'Page Failed': props<{ query: TaskQuery }>(),
  },
});

/** The form saved a task: lists and saved copies may be out of date now. */
export const TaskFormActions = createActionGroup({
  source: 'Task Form',
  events: {
    'Task Saved': props<{ id: string; task: TaskInput }>(),
  },
});
