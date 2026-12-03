import { AbstractControl, AsyncValidatorFn, ValidationErrors, ValidatorFn } from '@angular/forms';
import { Observable, catchError, map, of, switchMap, timer } from 'rxjs';
import { textQualityIssue } from '../task-rules';

/**
 * The database's text rule as a form validator.
 * Error: { quality: 'TITLE_TOO_SHORT' } — the code is turned into a message by issueMessage().
 */
export function textQuality(
  prefix: 'TITLE' | 'DESCRIPTION',
  rule: { min: number; max: number; minWords: number },
): ValidatorFn {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    if (!control.value) return null; // "required" reports an empty field
    const issue = textQualityIssue(control.value, rule);
    return issue ? { quality: `${prefix}_${issue}` } : null;
  };
}

/** Whole euros only. */
export const wholeNumber: ValidatorFn = (control) =>
  control.value === null || control.value === '' || Number.isInteger(Number(control.value))
    ? null
    : { wholeNumber: true };

/**
 * Group validator (it needs two fields): the description may not just repeat the title.
 * Set on the step's FormGroup; the error is shown under the description.
 */
export const descriptionNotTitle: ValidatorFn = (group) => {
  const title = String(group.get('title')?.value ?? '')
    .trim()
    .toLocaleLowerCase('bg');
  const description = String(group.get('description')?.value ?? '')
    .trim()
    .toLocaleLowerCase('bg');
  return title && title === description ? { sameAsTitle: true } : null;
};

/** How long to wait after the last key press before asking the server. */
export const TITLE_CHECK_DELAY_MS = 400;

/**
 * Async validator: "you already have an active task with this title".
 * Angular unsubscribes from the previous check on every new value, so the timer works as a
 * debounce: the server is asked only after a pause in typing. It runs only when the sync
 * validators passed. A failed check never blocks the form (the server decides in the end).
 */
export function uniqueOwnTitle(exists: (title: string) => Observable<boolean>): AsyncValidatorFn {
  return (control: AbstractControl<string>) =>
    timer(TITLE_CHECK_DELAY_MS).pipe(
      switchMap(() => exists(control.value.trim())),
      map((taken) => (taken ? { duplicateTitle: true } : null)),
      catchError(() => of(null)),
    );
}
