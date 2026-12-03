import { inject } from '@angular/core';
import { Actions, ROOT_EFFECTS_INIT, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { filter, fromEvent, map, merge, tap, withLatestFrom } from 'rxjs';
import { TaskFormActions } from '../tasks/state/task-list.actions';
import { SAVED_STORAGE_KEY, readSaved, writeSaved } from './saved-storage';
import { SavedActions, SavedStorageActions, savedFeature } from './saved.feature';

/**
 * Side effects of the saved list, kept out of the reducer (which must stay pure):
 * - restore: read localStorage when the app starts, and again when another tab changed it;
 * - persist: write after every change made in this tab.
 */
export const restoreSaved = createEffect(
  (actions$ = inject(Actions)) =>
    merge(
      actions$.pipe(ofType(ROOT_EFFECTS_INIT)),
      // The "storage" event fires in the *other* tabs, so the lists stay the same everywhere.
      fromEvent<StorageEvent>(window, 'storage').pipe(filter((e) => e.key === SAVED_STORAGE_KEY)),
    ).pipe(map(() => SavedStorageActions.restored({ items: readSaved() }))),
  { functional: true },
);

export const persistSaved = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(
        SavedActions.toggle,
        SavedActions.remove,
        SavedActions.clearAll,
        TaskFormActions.taskSaved,
      ),
      withLatestFrom(store.select(savedFeature.selectItems)),
      tap(([, items]) => writeSaved(items)),
    ),
  { functional: true, dispatch: false },
);
