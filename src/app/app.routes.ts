import { Routes } from '@angular/router';
import { Login } from './auth/login/login';
import { signedInGuard } from './auth/signed-in.guard';
import { unsavedChangesGuard } from './core/unsaved-changes.guard';
import { TaskDetail } from './tasks/task-detail/task-detail';
import { TaskList } from './tasks/task-list/task-list';

/**
 * The list, a task and sign-in are in the main bundle. The form, the saved list and the admin
 * page are lazy-loaded (loadComponent): their code is downloaded only when someone opens them.
 */
export const routes: Routes = [
  { path: '', component: TaskList, title: 'Задачи · tursya-angular' },
  {
    path: 'new',
    loadComponent: () => import('./tasks/task-form/task-form').then((m) => m.TaskForm),
    canActivate: [signedInGuard],
    canDeactivate: [unsavedChangesGuard],
    title: 'Нова задача · tursya-angular',
  },
  { path: 'task/:id', component: TaskDetail, title: 'Задача · tursya-angular' },
  {
    path: 'task/:id/edit',
    loadComponent: () => import('./tasks/task-form/task-form').then((m) => m.TaskForm),
    canActivate: [signedInGuard],
    canDeactivate: [unsavedChangesGuard],
    title: 'Редакция · tursya-angular',
  },
  { path: 'login', component: Login, title: 'Вход · tursya-angular' },
  {
    path: 'saved',
    loadComponent: () => import('./saved/saved-page').then((m) => m.SavedPage),
    title: 'Запазени · tursya-angular',
  },
  {
    path: 'admin',
    loadComponent: () => import('./admin/stats/stats').then((m) => m.AdminStats),
    canActivate: [signedInGuard],
    title: 'Статистика · tursya-angular',
  },
  { path: '**', redirectTo: '' },
];
