import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * A one-time message for the next page ("Задачата е публикувана."). Shown on the page the app
 * navigates to right after show(), and cleared on the navigation after that.
 */
@Injectable({ providedIn: 'root' })
export class FlashService {
  readonly message = signal('');
  private navigationsToKeep = 0;

  constructor() {
    inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => {
        if (this.navigationsToKeep > 0) this.navigationsToKeep--;
        else this.message.set('');
      });
  }

  /** Call right before navigating to the page that should show the message. */
  show(message: string): void {
    this.message.set(message);
    this.navigationsToKeep = 1;
  }

  clear(): void {
    this.message.set('');
  }
}
