import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideStore, provideState, Store } from '@ngrx/store';
import { TaskFormActions } from '../tasks/state/task-list.actions';
import { SaveButton } from './save-button';
import { SAVED_STORAGE_KEY, readSaved } from './saved-storage';
import {
  MAX_SAVED,
  SavedActions,
  SavedStorageActions,
  SavedTask,
  savedFeature,
} from './saved.feature';

const t = (n: number): SavedTask => ({
  id: `t${n}`,
  title: `Задача ${n}`,
  category: 'avto',
  city: 'Варна',
  budget: n,
});
const { reducer } = savedFeature;

describe('saved tasks', () => {
  it('toggle adds (newest first) and removes; the list is capped', () => {
    let s = reducer(undefined, SavedActions.toggle({ task: t(1) }));
    s = reducer(s, SavedActions.toggle({ task: t(2) }));
    expect(s.items.map((x) => x.id)).toEqual(['t2', 't1']);
    s = reducer(s, SavedActions.toggle({ task: t(1) }));
    expect(s.items.map((x) => x.id)).toEqual(['t2']);

    let full = reducer(
      undefined,
      SavedStorageActions.restored({ items: Array.from({ length: MAX_SAVED }, (_, i) => t(i)) }),
    );
    full = reducer(full, SavedActions.toggle({ task: t(999) }));
    expect(full.items.length).toBe(MAX_SAVED);
    expect(full.items[0].id).toBe('t999');
  });

  it('keeps only the saved fields, and follows an edit of the task', () => {
    const fromList = { ...t(1), created_at: '2026-11-10T10:00:00Z' };
    let s = reducer(undefined, SavedActions.toggle({ task: fromList }));
    expect(s.items[0]).toEqual(t(1));
    s = reducer(
      s,
      TaskFormActions.taskSaved({
        id: 't1',
        task: {
          title: 'Ново заглавие',
          description: 'x',
          category: 'remonti',
          city: 'Русе',
          neighborhood: null,
          budget: 70,
        },
      }),
    );
    expect(s.items[0]).toEqual({
      id: 't1',
      title: 'Ново заглавие',
      category: 'remonti',
      city: 'Русе',
      budget: 70,
    });
  });

  it('reads the stored list defensively', () => {
    localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify([t(1), { nonsense: true }]));
    expect(readSaved()).toEqual([t(1)]);
    localStorage.setItem(SAVED_STORAGE_KEY, '{broken');
    expect(readSaved()).toEqual([]);
    localStorage.removeItem(SAVED_STORAGE_KEY);
  });

  it('two buttons for the same task share one state through the store', async () => {
    @Component({
      imports: [SaveButton],
      template: `<app-save-button id="a" [task]="task()" /><app-save-button
          id="b"
          [task]="task()"
        />`,
    })
    class Host {
      task = signal(t(1));
    }
    TestBed.configureTestingModule({ providers: [provideStore(), provideState(savedFeature)] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const [a, b] = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    expect(b.textContent).toContain('☆');

    a.click();
    await fixture.whenStable();
    expect(b.textContent).toContain('★');
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(TestBed.inject(Store).selectSignal(savedFeature.selectCount)()).toBe(1);
  });
});
