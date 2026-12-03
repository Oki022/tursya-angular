import { EnvironmentProviders } from '@angular/core';
import { provideEffects } from '@ngrx/effects';
import { provideState, provideStore } from '@ngrx/store';
import * as savedEffects from './saved/saved.effects';
import { savedFeature } from './saved/saved.feature';
import * as taskListEffects from './tasks/state/task-list.effects';
import { taskListFeature } from './tasks/state/task-list.feature';

/**
 * The NgRx store of the app: the task list (a cache of the last page) and the saved tasks
 * (shared by the list, the task page, the header and /saved). Used by app.config and by tests.
 */
export function provideAppState(): EnvironmentProviders[] {
  return [
    provideStore(),
    provideState(taskListFeature),
    provideState(savedFeature),
    provideEffects(taskListEffects, savedEffects),
  ];
}
