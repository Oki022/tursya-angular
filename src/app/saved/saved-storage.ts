import { MAX_SAVED, SavedTask } from './saved.feature';

/** Kept in the browser (no account needed); lost only when the browser data is cleared. */
export const SAVED_STORAGE_KEY = 'tursya-angular.saved';

/** The stored list, or [] when it is missing, broken or blocked. */
export function readSaved(): SavedTask[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SAVED_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is SavedTask => typeof t?.id === 'string' && typeof t?.title === 'string')
      .slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}

export function writeSaved(items: SavedTask[]): void {
  try {
    localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the list still works until the page is closed.
  }
}
