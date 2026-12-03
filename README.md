# tursya-angular

[![CI](https://github.com/Oki022/tursya-angular/actions/workflows/ci.yml/badge.svg)](https://github.com/Oki022/tursya-angular/actions/workflows/ci.yml)

**Live demo: https://oki022.github.io/tursya-angular/** (sample data, see below)

A small Angular app I built to learn Angular on real data. It reads job posts ("tasks") from the
Supabase backend of [tursya.bg](https://tursya.bg), a Bulgarian marketplace for local services that I build.

The main site is written in React (TanStack Start). This project is **separate**: it does not change the site
or its database, and it only connects to the Supabase **test** project.

The **live demo** has no backend: the production build answers the same Supabase API calls inside the browser
from sample data (`src/app/demo`), so anyone can try it without accounts or keys.
Demo sign-in: `admin@demo.bg` (staff) or `user@demo.bg`, password `demo1234`.

<p>
  <img src="docs/list.png" alt="Task list" width="240" />
  <img src="docs/detail.png" alt="Task detail" width="240" />
  <img src="docs/admin.png" alt="Admin statistics" width="240" />
</p>

## Features

- **Task list** (`/`): newest active tasks; search in titles while typing, category filter and pages.
  The filters live in the address (`/?q=гуми&category=avto&page=2`), so links can be shared and
  reload and the back button keep the list.
- **Task detail** (`/task/:id`): full description; "not found" for hidden, deleted or broken links.
- **New task** (`/new`) and **edit** (`/task/:id/edit`, author only): a form in three steps with the database's
  content rules checked while typing; the server checks them again and its refusals are shown in words.
- **Saved tasks** (☆ on the list and the task page, `/saved`, a counter in the header): kept in the browser and
  shared between tabs.
- **Sign-in** (`/login`): email and password through the Supabase Auth REST API.
- **Admin statistics** (`/admin`): user, task and revenue numbers, for staff only.

## Angular concepts used

| Concept                                                                                                                                                                                                         | Where                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Standalone components, new control flow (`@if`, `@for`, `@switch`, `@let`)                                                                                                                                      | every page                                    |
| Signals, `computed`, `toSignal` / `toObservable`                                                                                                                                                                | `TaskList`, `TaskDetail`, `AuthService`       |
| RxJS: `switchMap` (cancel the old request when the filter changes), `forkJoin` (two requests in parallel)                                                                                                       | `TaskList`, `AdminService`                    |
| RxJS search: `debounceTime` (wait for a pause in typing), `distinctUntilChanged`, `filter`, `takeUntilDestroyed`                                                                                                | `TaskList`                                    |
| The URL as state: query parameters bound to inputs, `linkedSignal` for the search box, `effect`                                                                                                                 | `TaskList`                                    |
| Pages with `limit` / `offset` and the total from the `Content-Range` header (`Prefer: count=exact`), 416 handling                                                                                               | `TasksService`                                |
| Services and dependency injection (`inject()`)                                                                                                                                                                  | `TasksService`, `AuthService`, `AdminService` |
| `HttpClient` and a functional HTTP interceptor (API key, bearer token)                                                                                                                                          | `core/supabase.interceptor.ts`                |
| Routing, route parameters bound to component inputs (`withComponentInputBinding`)                                                                                                                               | `app.routes.ts`, `TaskDetail`                 |
| Route guard (`CanActivateFn`)                                                                                                                                                                                   | `auth/signed-in.guard.ts`                     |
| Reactive forms with validators                                                                                                                                                                                  | `auth/login`                                  |
| Reactive forms in depth: a `FormGroup` per step, `FormArray` (optional detail lines), custom validators built on the database's rules, a cross-field group validator, an async validator debounced with `timer` | `tasks/task-form`                             |
| `CanDeactivate` guard and `beforeunload` for unsaved changes                                                                                                                                                    | `core/unsaved-changes.guard.ts`, `TaskForm`   |
| Lazy-loaded routes (`loadComponent`): the form, the saved list and the admin page are separate chunks                                                                                                           | `app.routes.ts`                               |
| NgRx Store: `createActionGroup`, `createFeature` with extra selectors, a reducer as a cache                                                                                                                     | `tasks/state`, `saved/saved.feature.ts`       |
| NgRx Effects (functional): loading with `switchMap`, `localStorage` and the `storage` event of other tabs                                                                                                       | `task-list.effects.ts`, `saved.effects.ts`    |
| NgRx with signals: `selectSignal`, signal-based `dispatch(() => action)`; Redux DevTools in development                                                                                                         | `TaskList`, `SaveButton`, `app.config.ts`     |
| Writing through PostgREST (`Prefer: return=representation`) and an RPC; database errors turned into messages                                                                                                    | `TasksService`, `task-rules.ts`               |
| Custom pipe, built-in `date` / `currency` pipes with the Bulgarian locale                                                                                                                                       | `category-name.pipe.ts`, `app.config.ts`      |
| Build-specific providers: a second interceptor serves the API from sample data in the demo build                                                                                                                | `core/app-mode.ts`, `demo/`                   |

## Security notes

- Only the Supabase **publishable** key is used in the browser. The test project's URL and key live in
  `src/environments/environment.development.ts`, which is in `.gitignore` and never committed.
- The route guard only improves the experience. The real check is in the database: the admin functions
  refuse anyone who is not staff, and Row Level Security hides non-public tasks.
- The access token is sent only to the Supabase project, never to other sites.
- After sign-in the app only follows return paths inside the app (no open redirect).
- No token refresh: after one hour you sign in again. That is enough for a demo.
- The public demo contains no keys and makes no requests to Supabase.
- Editing: the page hides the form from anyone but the author, but the database function `update_own_task`
  is what enforces it; new rows are limited to `user_id = auth.uid()` by Row Level Security.

## Tests

| Type                     | Tool                                                                                                                  | Count | Command       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- | ----- | ------------- |
| Unit and component tests | Vitest, `TestBed`, `HttpTestingController`, `RouterTestingHarness`; reducers, selectors and effects without `TestBed` | 89    | `npm test`    |
| End-to-end tests         | Playwright, Supabase API answered by the same fake API as the demo (`e2e/mock-api.ts`)                                | 19    | `npm run e2e` |

The end-to-end tests need no network, accounts or secrets, so they always see the same data. The app still
makes real HTTP requests; they are caught at the network level and answered by `FakeSupabase`
(`src/app/demo`), so the public demo's API is tested by the same suite.

**CI** (`.github/workflows/ci.yml`, GitHub Actions): every push and pull request runs ESLint, a Prettier check,
the unit tests with coverage, the Playwright tests and a production build; pushes to `main` then publish the build
to GitHub Pages.

**Code quality**

| Check                                                                                      | Tool                                                                       | Command                                   |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------- |
| Lint: TypeScript, Angular, and accessibility rules for templates                           | ESLint 10 with `angular-eslint`, `typescript-eslint` (`eslint.config.mjs`) | `npm run lint`                            |
| Formatting                                                                                 | Prettier (`.prettierrc`)                                                   | `npm run format:check` / `npm run format` |
| Coverage: at least 85% of lines, statements and functions and 75% of branches, or CI fails | Vitest with V8 coverage (thresholds in `angular.json`)                     | `npm run test:coverage`                   |

## Why NgRx here (and not everywhere)

A store pays off when state is shared or must outlive a page. Two places in this app are like that:

- **Saved tasks** are read and changed by four views (the list, the task page, the header, `/saved`) and must
  survive reloads and follow other tabs. Actions describe what happened, the reducer is the one place that changes
  the list, and effects do the side effects (`localStorage`, the `storage` event).
- **The task list** is kept as a cache: going back from a task shows the page at once, with no request. Saving a
  task (`Task Form / Task Saved`) marks it stale, and also updates a saved copy of that task.

The URL stays the source of truth for the query, and forms keep their own state: putting those in the store would
add code without adding anything. Signal-based alternatives (NgRx SignalStore, a service with signals) would also
fit an app this size; the classic Store is used here because it is what most Angular teams run.

## A bug worth knowing about

On the edit page, pressing "Напред" right after the page opened did nothing. The title has an async validator
(is this title already used?), and "Напред" waits for it. The values were set before the form element was drawn;
when `FormGroupDirective` starts, it re-runs all validators with `emitEvent: false`, so the async result never
reached `statusChanges` and the wait never ended. The fix waits on the control's `events` stream and its
`pending` flag instead (`TaskForm.waitWhilePending`), and a component test keeps it fixed.

## Run locally

Requirements: Node.js 22.22.3+ or 24.15+.

```bash
npm install
```

Create `src/environments/environment.development.ts` with your own Supabase project:

```ts
export const environment = {
  supabaseUrl: 'https://<your-project>.supabase.co',
  supabaseKey: '<your publishable key>',
};
```

```bash
npm start      # http://localhost:4200, against your Supabase project
npm run build  # the demo build (sample data, no backend)
npm test       # unit tests
npm run e2e    # Playwright tests (needs: npx playwright install chromium)
```

## Built with

Angular 22, NgRx 22, TypeScript, RxJS, Vitest, Playwright, Supabase (REST and Auth), GitHub Actions, GitHub Pages.
Developed step by step with an AI coding assistant (Claude); I ran, checked and tested every step.
