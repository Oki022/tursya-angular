import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeBg from '@angular/common/locales/bg';
import {
  ApplicationConfig,
  LOCALE_ID,
  isDevMode,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideAppState } from './app-state';
import { routes } from './app.routes';
import { DEMO_MODE } from './core/app-mode';
import { supabaseInterceptor } from './core/supabase.interceptor';
import { demoBackendInterceptor } from './demo/demo-backend.interceptor';

// Bulgarian dates and money format ("12 ноем.", "300 €").
registerLocaleData(localeBg);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // withComponentInputBinding: route params such as :id arrive as component inputs.
    provideRouter(routes, withComponentInputBinding()),
    // In the public demo build the Supabase API is answered inside the browser (app/demo).
    provideHttpClient(
      withInterceptors(
        DEMO_MODE ? [supabaseInterceptor, demoBackendInterceptor] : [supabaseInterceptor],
      ),
    ),
    { provide: LOCALE_ID, useValue: 'bg' },
    // NgRx: the task list (a cache of the last page) and the saved tasks (shared by four views).
    provideAppState(),
    // Redux DevTools in the browser, only while developing.
    ...(isDevMode() ? [provideStoreDevtools({ maxAge: 25 })] : []),
  ],
};
