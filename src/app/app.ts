import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { Store } from '@ngrx/store';
import { AuthService } from './auth/auth.service';
import { DEMO_MODE } from './core/app-mode';
import { FlashService } from './core/flash.service';
import { savedFeature } from './saved/saved.feature';

/** Root component: the header and the place where the current page is shown. */
@Component({
  imports: [RouterOutlet, RouterLink],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly demo = DEMO_MODE;
  protected readonly flash = inject(FlashService);
  protected readonly savedCount = inject(Store).selectSignal(savedFeature.selectCount);
  private readonly router = inject(Router);

  protected signOut(): void {
    this.auth.signOut();
    void this.router.navigateByUrl('/');
  }
}
