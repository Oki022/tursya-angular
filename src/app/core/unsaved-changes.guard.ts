import { CanDeactivateFn } from '@angular/router';

/** A page that can tell whether leaving it would lose the user's input. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const LEAVE_QUESTION = 'Имаш незапазени промени. Да излезем ли без да ги запазим?';

/**
 * CanDeactivate: asks before leaving a form with changes (links, back button inside the app).
 * Closing or reloading the tab is covered separately by the page's "beforeunload" handler.
 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) =>
  !component.hasUnsavedChanges() || window.confirm(LEAVE_QUESTION);
