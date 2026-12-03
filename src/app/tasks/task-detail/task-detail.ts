import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { CategoryNamePipe } from '../category-name.pipe';
import { SaveButton } from '../../saved/save-button';
import { TaskDetail as TaskDetailModel } from '../task.model';
import { TasksService } from '../tasks.service';
import { AuthService } from '../../auth/auth.service';

type DetailState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'not-found' }
  | { status: 'ready'; task: TaskDetailModel };

/** Page "/task/:id": one task with its full description. */
@Component({
  selector: 'app-task-detail',
  imports: [RouterLink, CategoryNamePipe, CurrencyPipe, DatePipe, SaveButton],
  templateUrl: './task-detail.html',
  styleUrl: './task-detail.css',
})
export class TaskDetail {
  private readonly tasksService = inject(TasksService);
  private readonly auth = inject(AuthService);

  /** Filled by the router from the URL (":id"), thanks to withComponentInputBinding(). */
  readonly id = input.required<string>();

  protected readonly state = toSignal(
    toObservable(this.id).pipe(
      switchMap((id) =>
        this.tasksService.getById(id).pipe(
          map((task): DetailState => (task ? { status: 'ready', task } : { status: 'not-found' })),
          catchError(() => of<DetailState>({ status: 'error' })),
          startWith<DetailState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as DetailState },
  );

  /** Only the author sees "Редактирай" (the server checks it again when saving). */
  protected readonly isMine = computed(() => {
    const s = this.state();
    return s.status === 'ready' && s.task.user_id === this.auth.session()?.userId;
  });
}
