import { expect, test } from '@playwright/test';
import { DEMO_MONTHS } from '../src/app/demo/demo-data';
import { ADMIN_EMAIL, TASKS, manyTasks, mockSupabase, signIn } from './mock-api';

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

  test('admin page: login first, no access for a normal user, numbers for staff', async ({ page }) => {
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
  test('typing searches once after a short pause; the search is in the address and survives a reload', async ({ page }) => {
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

  test('pages: next and back, the page is in the address, a page after the last one moves to the last', async ({ page }) => {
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
