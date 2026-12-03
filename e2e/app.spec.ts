import { expect, test } from '@playwright/test';
import { DEMO_MONTHS } from '../src/app/demo/demo-data';
import { ADMIN_EMAIL, TASKS, USER_EMAIL, manyTasks, mockSupabase, signIn } from './mock-api';

test.describe('tasks', () => {
  test('lists active tasks and opens one', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');

    const cards = page.getByTestId('task-card');
    await expect(cards).toHaveCount(TASKS.length);

    await cards.filter({ hasText: 'Смяна на гуми' }).click();
    await expect(page).toHaveURL(`/task/${TASKS[1].id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TASKS[1].title);
    await expect(page.getByText('Сезонна смяна на четири гуми')).toBeVisible();

    await page.getByRole('link', { name: '← Всички задачи' }).click();
    await expect(page).toHaveURL('/');
  });

  test('category filter asks the server only for that category', async ({ page }) => {
    const requests = await mockSupabase(page);
    await page.goto('/');
    await page.getByLabel('Категория').selectOption('avto');

    await expect(page.getByTestId('task-card')).toHaveCount(1);
    await expect(page.getByTestId('task-card')).toContainText('Смяна на гуми');
    await expect(page).toHaveURL('/?category=avto');
    expect(requests.at(-1)).toContain('category=eq.avto');
  });

  test('a broken or unknown task link shows "not found"', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/task/not-a-real-id');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Задачата не е намерена');
  });
});

test.describe('sign-in and admin page', () => {
  test('wrong password shows an error, the right one signs in', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login');

    await signIn(page, 'client@example.com', 'wrong-password');
    await expect(page.getByRole('alert')).toHaveText('Грешен имейл или парола.');

    await signIn(page, 'client@example.com');
    await expect(page).toHaveURL('/');
    await expect(page.getByTestId('signed-in-as')).toHaveText('client@example.com');
  });

  test('admin page: login first, no access for a normal user, numbers for staff', async ({
    page,
  }) => {
    await mockSupabase(page);

    await page.goto('/admin');
    await expect(page).toHaveURL('/login?returnUrl=%2Fadmin');

    await signIn(page, 'client@example.com');
    await expect(page).toHaveURL('/admin');
    await expect(page.getByTestId('forbidden')).toBeVisible();

    await page.getByRole('button', { name: 'Изход' }).click();
    await page.goto('/login?returnUrl=%2Fadmin');
    await signIn(page, ADMIN_EMAIL);
    await expect(page.getByTestId('stats-grid')).toContainText('128');
    await expect(page.locator('tbody tr')).toHaveCount(DEMO_MONTHS.length);
  });

  test('sign-out clears the session, also after a reload', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/login');
    await signIn(page, 'client@example.com');
    await page.reload();
    await expect(page.getByTestId('signed-in-as')).toBeVisible();

    await page.getByRole('button', { name: 'Изход' }).click();
    await page.reload();
    await expect(page.getByRole('link', { name: 'Вход' })).toBeVisible();
  });
});

test.describe('search and pages', () => {
  test('typing searches once after a short pause; the search is in the address and survives a reload', async ({
    page,
  }) => {
    const requests = await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByTestId('task-card')).toHaveCount(2);
    const before = requests.length;

    await page.getByLabel('Търсене').pressSequentially('гуми', { delay: 50 }); // faster than the 300 ms pause
    await expect(page).toHaveURL('/?q=%D0%B3%D1%83%D0%BC%D0%B8');
    await expect(page.getByTestId('task-card')).toHaveCount(1);
    await expect(page.getByTestId('result-count')).toHaveText('1 задача');
    // Debounce: normally exactly one search request; never one per key press.
    const searches = requests.slice(before).filter((r) => r.includes('title=ilike'));
    expect(searches.length).toBeLessThanOrEqual(2);
    expect(searches.at(-1)).toContain('title=ilike.*гуми*');

    await page.reload();
    await expect(page.getByLabel('Търсене')).toHaveValue('гуми');
    await expect(page.getByTestId('task-card')).toHaveCount(1);
  });

  test('no results offers to clear the filters', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/?q=nothing-like-this');
    await expect(page.getByTestId('empty')).toContainText('Няма задачи по тези критерии.');
    await page.getByRole('button', { name: 'Изчисти филтрите' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByLabel('Търсене')).toHaveValue('');
    await expect(page.getByTestId('task-card')).toHaveCount(2);
  });

  test('pages: next and back, the page is in the address, a page after the last one moves to the last', async ({
    page,
  }) => {
    await mockSupabase(page, manyTasks(12));
    await page.goto('/');
    await expect(page.getByTestId('page-info')).toHaveText('Страница 1 от 3');
    await expect(page.getByTestId('task-card').first()).toContainText('Задача 1');

    await page.getByRole('link', { name: 'Напред →' }).click();
    await expect(page).toHaveURL('/?page=2');
    await expect(page.getByTestId('task-card').first()).toContainText('Задача 6');

    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.getByTestId('page-info')).toHaveText('Страница 1 от 3');

    await page.goto('/?page=9');
    await expect(page).toHaveURL('/?page=3');
    await expect(page.getByTestId('task-card')).toHaveCount(2); // tasks 11 and 12
  });

  test('a server error offers to try again', async ({ page }) => {
    let fail = true;
    await mockSupabase(page);
    // Added last, so it runs first (Playwright): fails while `fail` is true, then hands over to the mock.
    await page.route('**/rest/v1/tasks**', (route) =>
      fail ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
    );

    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText('не можаха да се заредят');
    fail = false;
    await page.getByRole('button', { name: 'Опитай отново' }).click();
    await expect(page.getByTestId('task-card')).toHaveCount(2);
  });
});

test.describe('create and edit a task', () => {
  const title = 'Монтаж на кухненски шкафове';
  const description = 'Шест горни и четири долни шкафа, всичко е купено и сглобено.';

  async function signInAs(page: import('@playwright/test').Page, email: string, returnUrl = '/') {
    await page.goto(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
    await signIn(page, email);
    await expect(page).toHaveURL(returnUrl);
  }

  test('a guest is sent to sign in first and comes back to the form', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/new');
    await expect(page).toHaveURL('/login?returnUrl=%2Fnew');
    await signIn(page, USER_EMAIL);
    await expect(page).toHaveURL('/new');
    await expect(page.getByRole('heading', { name: 'Нова задача' })).toBeVisible();
  });

  test('new task in three steps: errors per step, detail lines, publish, then it is first in the list', async ({
    page,
  }) => {
    await mockSupabase(page);
    await signInAs(page, USER_EMAIL);
    await page.getByRole('link', { name: '+ Нова задача' }).click();

    await page.getByRole('button', { name: 'Напред →' }).click();
    await expect(page.getByText('Попълни това поле.')).toHaveCount(3);

    await page.getByLabel('Заглавие').fill('Шкафове');
    await page.getByLabel('Заглавие').blur();
    await expect(page.getByText('Заглавието трябва да е поне 10 символа.')).toBeVisible();
    await page.getByLabel('Заглавие').fill(title);
    await page.getByLabel('Категория').selectOption('remonti');
    await page.getByLabel('Описание').fill(description);
    await page.getByRole('button', { name: '+ Добави подробност' }).click();
    await page.getByLabel('Подробност 1', { exact: true }).fill('Има асансьор');
    await page.getByRole('button', { name: 'Напред →' }).click();

    await expect(page.getByLabel('Град')).toBeVisible();
    await page.getByLabel('Град').fill('Варна');
    await page.getByLabel('Бюджет (€)').fill('3');
    await page.getByRole('button', { name: 'Напред →' }).click();
    await expect(page.getByText('Поне 5 €.')).toBeVisible();
    await page.getByLabel('Бюджет (€)').fill('180');
    await page.getByRole('button', { name: 'Напред →' }).click();

    await expect(page.getByTestId('review')).toContainText(title);
    await expect(page.getByTestId('review')).toContainText('• Има асансьор');
    await page.getByRole('button', { name: 'Публикувай' }).click();

    await expect(page).toHaveURL(/\/task\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId('flash')).toHaveText(/Задачата е публикувана\./);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.locator('.description')).toContainText('• Има асансьор');

    await page.getByRole('link', { name: '← Всички задачи' }).click();
    await expect(page.getByTestId('flash')).toHaveCount(0); // the message is shown once
    await expect(page.getByTestId('task-card').first()).toContainText(title);
  });

  test('the same title as one of my active tasks is refused while typing', async ({ page }) => {
    await mockSupabase(page);
    await signInAs(page, USER_EMAIL, '/new');
    await page.getByLabel('Заглавие').fill(TASKS[1].title);
    await page.getByLabel('Заглавие').blur();
    await expect(page.getByText('Вече имаш активна задача с това заглавие.')).toBeVisible();
  });

  test('the author edits a task; someone else cannot', async ({ page }) => {
    await mockSupabase(page);
    await signInAs(page, USER_EMAIL);

    await page.goto(`/task/${TASKS[0].id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TASKS[0].title);
    await expect(page.getByRole('link', { name: 'Редактирай' })).toHaveCount(0);
    await page.goto(`/task/${TASKS[0].id}/edit`);
    await expect(page.getByTestId('forbidden')).toBeVisible();

    await page.goto(`/task/${TASKS[1].id}`);
    await page.getByRole('link', { name: 'Редактирай' }).click();
    await expect(page.getByLabel('Заглавие')).toHaveValue(TASKS[1].title);
    await page.getByRole('button', { name: 'Напред →' }).click();
    await page.getByLabel('Бюджет (€)').fill('55');
    await page.getByRole('button', { name: 'Напред →' }).click();
    await page.getByRole('button', { name: 'Запази промените' }).click();

    await expect(page).toHaveURL(`/task/${TASKS[1].id}`);
    await expect(page.getByTestId('flash')).toHaveText(/Промените са запазени\./);
    await expect(page.locator('.price')).toContainText('55');
  });

  test('leaving the form with changes asks first', async ({ page }) => {
    await mockSupabase(page);
    await signInAs(page, USER_EMAIL, '/new');
    await page.getByLabel('Заглавие').fill('Нещо започнато');

    const questions: string[] = [];
    page.once('dialog', (d) => {
      questions.push(d.message());
      void d.dismiss();
    });
    await page.getByRole('link', { name: 'ТърсяБГ' }).click();
    await expect(page).toHaveURL('/new');
    expect(questions[0]).toContain('незапазени промени');

    page.once('dialog', (d) => void d.accept());
    await page.getByRole('link', { name: 'ТърсяБГ' }).click();
    await expect(page).toHaveURL('/');
  });

  test("the server's refusal is shown in words", async ({ page }) => {
    await mockSupabase(page);
    // Added last, so it runs first: the database trigger refuses the new row.
    await page.route(
      (url) => url.pathname.endsWith('/rest/v1/tasks'),
      (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 400, json: { code: 'P0001', message: 'PHONE_NOT_VERIFIED' } })
          : route.fallback(),
    );
    await signInAs(page, USER_EMAIL, '/new');
    await page.getByLabel('Заглавие').fill(title);
    await page.getByLabel('Категория').selectOption('remonti');
    await page.getByLabel('Описание').fill(description);
    await page.getByRole('button', { name: 'Напред →' }).click();
    await page.getByLabel('Град').fill('Варна');
    await page.getByLabel('Бюджет (€)').fill('180');
    await page.getByRole('button', { name: 'Напред →' }).click();
    await page.getByRole('button', { name: 'Публикувай' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Потвърди телефона си в профила, за да публикуваш задачи.',
    );
    await expect(page).toHaveURL('/new');
  });
});

test.describe('NgRx: saved tasks and the list cache', () => {
  test('save from the list: the header counts it, it survives a reload, the task page agrees, /saved removes it', async ({
    page,
  }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByTestId('saved-link')).toHaveText('Запазени');

    const card = page.getByTestId('task-card').filter({ hasText: 'Смяна на гуми' });
    await card.getByRole('button', { name: 'Запази задачата' }).click();
    await expect(page).toHaveURL('/'); // the star did not open the task
    await expect(page.getByTestId('saved-link')).toHaveText('Запазени (1)');

    await page.reload();
    await expect(page.getByTestId('saved-link')).toHaveText('Запазени (1)');
    await page
      .getByTestId('task-card')
      .filter({ hasText: 'Смяна на гуми' })
      .getByRole('link')
      .click();
    await expect(page.getByRole('button', { name: 'Махни от запазените' })).toContainText(
      'Запазена',
    );

    await page.getByTestId('saved-link').click();
    await expect(page.getByTestId('saved-item')).toHaveCount(1);
    await page.getByRole('button', { name: `Махни ${TASKS[1].title}` }).click();
    await expect(page.getByText('Още нямаш запазени задачи.')).toBeVisible();
    await expect(page.getByTestId('saved-link')).toHaveText('Запазени');
  });

  test('another tab of the same browser follows the saved list', async ({ page, context }) => {
    await mockSupabase(page);
    await page.goto('/');
    const other = await context.newPage();
    await mockSupabase(other);
    await other.goto('/saved');
    await expect(other.getByText('Още нямаш запазени задачи.')).toBeVisible();

    await page
      .getByTestId('task-card')
      .first()
      .getByRole('button', { name: 'Запази задачата' })
      .click();
    await expect(other.getByTestId('saved-link')).toHaveText('Запазени (1)');
    await expect(other.getByTestId('saved-item')).toHaveCount(1);
  });

  test('back from a task shows the list from the store, without asking the server again', async ({
    page,
  }) => {
    const requests = await mockSupabase(page, manyTasks(12));
    await page.goto('/?page=2');
    await expect(page.getByTestId('page-info')).toHaveText('Страница 2 от 3');
    const before = requests.length;

    await page.getByTestId('task-card').first().getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Задача 6');
    await page.goBack();
    await expect(page.getByTestId('page-info')).toHaveText('Страница 2 от 3');
    await expect(page.getByTestId('loading')).toHaveCount(0);
    // Only the task page asked for something; the list came from the store.
    expect(requests.slice(before).filter((r) => r.includes('offset='))).toEqual([]);
  });
});
