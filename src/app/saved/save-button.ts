import { Component, computed, inject, input } from '@angular/core';
import { Store } from '@ngrx/store';
import { SavedActions, SavedTask, savedFeature } from './saved.feature';

/** ☆ / ★ on a task card and on the task page. Same state everywhere, through the store. */
@Component({
  selector: 'app-save-button',
  template: `
    <button
      type="button"
      class="save"
      [class.on]="saved()"
      [attr.aria-pressed]="saved()"
      [attr.aria-label]="saved() ? 'Махни от запазените' : 'Запази задачата'"
      [title]="saved() ? 'Махни от запазените' : 'Запази'"
      (click)="toggle($event)"
    >
      {{ saved() ? '★' : '☆' }}
      @if (withText()) {
        <span class="text">{{ saved() ? 'Запазена' : 'Запази' }}</span>
      }
    </button>
  `,
  styles: `
    .save {
      border: 1px solid #e5e5e5;
      background: #fff;
      border-radius: 999px;
      min-width: 40px;
      height: 40px;
      padding: 0 10px;
      font-size: 1.2rem;
      line-height: 1;
      color: #999;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .save.on {
      color: #e8590c;
      border-color: #ffd8bf;
      background: #fff4e6;
    }
    .text {
      font-size: 0.9rem;
      font-weight: 600;
    }
  `,
})
export class SaveButton {
  private readonly store = inject(Store);
  readonly task = input.required<SavedTask>();
  /** Show "Запази" next to the star (task page). */
  readonly withText = input(false);

  private readonly ids = this.store.selectSignal(savedFeature.selectIds);
  protected readonly saved = computed(() => this.ids().has(this.task().id));

  protected toggle(event: Event): void {
    event.preventDefault(); // on a card the button sits over the link
    event.stopPropagation();
    this.store.dispatch(SavedActions.toggle({ task: this.task() }));
  }
}
