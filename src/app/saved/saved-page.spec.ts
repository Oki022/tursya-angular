import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Store, provideState, provideStore } from '@ngrx/store';
import { SavedPage } from './saved-page';
import { SavedStorageActions, SavedTask, savedFeature } from './saved.feature';

const t = (n: number): SavedTask => ({
  id: `t${n}`,
  title: `Задача ${n}`,
  category: 'avto',
  city: 'Варна',
  budget: n * 10,
});

describe('SavedPage', () => {
  async function render(items: SavedTask[]) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideStore(), provideState(savedFeature)],
    });
    TestBed.inject(Store).dispatch(SavedStorageActions.restored({ items }));
    const fixture = TestBed.createComponent(SavedPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const button = (el: HTMLElement, text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

  it('explains how to save when the list is empty', async () => {
    const { el } = await render([]);
    expect(el.textContent).toContain('Още нямаш запазени задачи.');
    expect(el.querySelector('button')).toBeNull();
  });

  it('lists the saved tasks; "Махни" removes one, "Изчисти всички" the rest', async () => {
    const { fixture, el } = await render([t(1), t(2), t(3)]);
    expect(el.querySelectorAll('[data-testid="saved-item"]').length).toBe(3);
    expect(el.textContent).toContain('Задача 1');

    button(el, 'Махни').click();
    await fixture.whenStable();
    expect(el.querySelectorAll('[data-testid="saved-item"]').length).toBe(2);

    button(el, 'Изчисти всички').click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Още нямаш запазени задачи.');
  });
});
