import {
  createActionGroup,
  createFeature,
  createReducer,
  createSelector,
  emptyProps,
  on,
  props,
} from '@ngrx/store';
import { TaskFormActions } from '../tasks/state/task-list.actions';
import { Task } from '../tasks/task.model';

/** A saved task: a small copy, so the saved list works without asking the server. */
export type SavedTask = Pick<Task, 'id' | 'title' | 'category' | 'city' | 'budget'>;

/** Enough for a personal list; the oldest is dropped beyond it. */
export const MAX_SAVED = 50;

export const SavedActions = createActionGroup({
  source: 'Saved Tasks',
  events: {
    Toggle: props<{ task: SavedTask }>(),
    Remove: props<{ id: string }>(),
    'Clear All': emptyProps(),
  },
});

/** Dispatched by the effects (read from localStorage, or changed in another tab). */
export const SavedStorageActions = createActionGroup({
  source: 'Saved Storage',
  events: {
    Restored: props<{ items: SavedTask[] }>(),
  },
});

export interface SavedState {
  /** Newest first. */
  items: SavedTask[];
}

export const savedFeature = createFeature({
  name: 'saved',
  reducer: createReducer<SavedState>(
    { items: [] },
    on(SavedActions.toggle, (state, { task }) =>
      state.items.some((t) => t.id === task.id)
        ? { items: state.items.filter((t) => t.id !== task.id) }
        : { items: [toSaved(task), ...state.items].slice(0, MAX_SAVED) },
    ),
    on(SavedActions.remove, (state, { id }) => ({ items: state.items.filter((t) => t.id !== id) })),
    on(SavedActions.clearAll, () => ({ items: [] })),
    on(SavedStorageActions.restored, (_state, { items }) => ({ items })),
    // An edited task keeps its saved copy up to date.
    on(TaskFormActions.taskSaved, (state, { id, task }) => ({
      items: state.items.map((t) =>
        t.id === id
          ? {
              ...t,
              title: task.title,
              category: task.category,
              city: task.city,
              budget: task.budget,
            }
          : t,
      ),
    })),
  ),
  extraSelectors: ({ selectItems }) => ({
    selectCount: createSelector(selectItems, (items) => items.length),
    selectIds: createSelector(selectItems, (items) => new Set(items.map((t) => t.id))),
  }),
});

/** Only the fields we keep (a Task from the list may carry more). */
function toSaved(t: SavedTask): SavedTask {
  return { id: t.id, title: t.title, category: t.category, city: t.city, budget: t.budget };
}
