import { CurrencyPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { CategoryNamePipe } from '../tasks/category-name.pipe';
import { SavedActions, savedFeature } from './saved.feature';

/** Page "/saved": the saved tasks, from the store (no request). */
@Component({
  selector: 'app-saved-page',
  imports: [RouterLink, CategoryNamePipe, CurrencyPipe],
  template: `
    <section class="saved">
      <h1>Запазени задачи</h1>
      @for (t of items(); track t.id) {
        <div class="row" data-testid="saved-item">
          <a [routerLink]="['/task', t.id]">
            <strong>{{ t.title }}</strong>
            <span class="meta">
              {{ t.category | categoryName }}
              @if (t.city) {
                · {{ t.city }}
              }
              ·
              @if (t.budget > 0) {
                {{ t.budget | currency: 'EUR' : 'symbol' : '1.0-0' }}
              } @else {
                По договаряне
              }
            </span>
          </a>
          <button
            type="button"
            class="remove"
            (click)="remove(t.id)"
            [attr.aria-label]="'Махни ' + t.title"
          >
            Махни
          </button>
        </div>
      } @empty {
        <p class="muted">Още нямаш запазени задачи. Натисни ☆ до задача, за да я запазиш тук.</p>
        <a routerLink="/">← Към задачите</a>
      }
      @if (items().length > 1) {
        <button type="button" class="clear" (click)="clearAll()">Изчисти всички</button>
      }
      <p class="note muted">Списъкът се пази само в този браузър.</p>
    </section>
  `,
  styles: `
    .saved {
      max-width: 720px;
      margin: 0 auto;
      padding: 16px;
    }
    h1 {
      margin: 0 0 12px;
      font-size: 1.4rem;
    }
    .row {
      display: flex;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
      border: 1px solid #e5e5e5;
      border-radius: 12px;
      padding: 10px 12px;
      margin-bottom: 8px;
      background: #fff;
    }
    .row a {
      color: inherit;
      text-decoration: none;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .row strong {
      overflow-wrap: anywhere;
    }
    .meta {
      color: #666;
      font-size: 0.85rem;
    }
    .remove,
    .clear {
      border: 1px solid #ccc;
      background: #fff;
      border-radius: 8px;
      padding: 6px 10px;
      font: inherit;
      cursor: pointer;
      flex-shrink: 0;
    }
    .clear {
      margin-top: 6px;
    }
    .muted {
      color: #777;
    }
    .note {
      font-size: 0.8rem;
      margin-top: 14px;
    }
  `,
})
export class SavedPage {
  private readonly store = inject(Store);
  protected readonly items = this.store.selectSignal(savedFeature.selectItems);

  protected remove(id: string): void {
    this.store.dispatch(SavedActions.remove({ id }));
  }

  protected clearAll(): void {
    this.store.dispatch(SavedActions.clearAll());
  }
}
