import { TaskDetail } from '../tasks/task.model';

/** Accounts of the public demo. The password is shown on the sign-in page. */
export const DEMO_PASSWORD = 'demo1234';
export const DEMO_ADMIN_EMAIL = 'admin@demo.bg';
export const DEMO_USER_EMAIL = 'user@demo.bg';

/** The user id the demo backend gives an account (stands in for Supabase's UUID). */
export function demoUserId(email: string): string {
  return `demo-user:${email.toLowerCase()}`;
}

/** Author of the sample tasks that are not the demo user's. */
const SOMEONE = demoUserId('someone@demo.bg');
const ME = demoUserId(DEMO_USER_EMAIL);

/** A task row as the fake backend stores it. */
export interface DemoTaskRow extends TaskDetail {
  status: 'active' | 'pending' | 'assigned' | 'inactive';
  bumped_at: string;
}

const day = (d: number): string => new Date(Date.UTC(2026, 10, 30 - d, 9, 0)).toISOString();

const task = (
  n: number,
  category: string,
  title: string,
  description: string,
  city: string,
  neighborhood: string | null,
  budget: number,
  daysAgo: number,
  status: DemoTaskRow['status'] = 'active',
  user_id = SOMEONE,
): DemoTaskRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  title,
  description,
  category,
  city,
  neighborhood,
  budget,
  created_at: day(daysAgo),
  bumped_at: day(daysAgo),
  status,
  user_id,
});

/**
 * Sample tasks (invented, not real posts). One is not active and must never be listed.
 * Three belong to user@demo.bg, so the demo can show editing.
 */
export const DEMO_TASKS: DemoTaskRow[] = [
  task(
    1,
    'pochistvane',
    'Основно почистване на апартамент 60 кв.м',
    'Почистване след ремонт: прозорци, баня, кухня и подове. Апартаментът е празен.',
    'София',
    'Лозенец',
    80,
    0,
  ),
  task(
    2,
    'avto',
    'Смяна на зимни гуми с баланс',
    'Четири гуми на джанти 16", смяна и баланс. Удобно е събота сутрин.',
    'Шумен',
    null,
    40,
    1,
    'active',
    ME,
  ),
  task(
    3,
    'remonti',
    'Боядисване на две стаи',
    'Две стаи по 12 кв.м, стените са шпакловани. Боята е осигурена.',
    'Пловдив',
    'Кършияка',
    250,
    1,
  ),
  task(
    4,
    'prevoz',
    'Пренасяне на пиано до 3-ти етаж',
    'Пиано около 250 кг, има асансьор, но е тесен. Нужни са поне трима души.',
    'Варна',
    'Чайка',
    0,
    2,
  ),
  task(
    5,
    'it',
    'Настройка на Wi-Fi мрежа в къща',
    'Слаб сигнал на втория етаж. Търся човек да предложи и монтира решение.',
    'София',
    'Бояна',
    120,
    3,
    'active',
    ME,
  ),
  task(
    6,
    'gradina',
    'Косене на двор 400 кв.м',
    'Еднократно косене и събиране на тревата. Има ток за косачка.',
    'Русе',
    null,
    60,
    4,
  ),
  task(
    7,
    'uroci',
    'Уроци по математика за 7 клас',
    'Подготовка за НВО, два пъти седмично онлайн или в Младост.',
    'София',
    'Младост',
    25,
    5,
  ),
  task(
    9,
    'pochistvane',
    'Почистване на офис веднъж седмично',
    'Офис 80 кв.м в центъра, всеки петък след 18 ч. Търся дългосрочно сътрудничество.',
    'София',
    'Център',
    100,
    6,
  ),
  task(
    10,
    'avto',
    'Диагностика на двигател – свети лампа',
    'Лек автомобил, бензин, 2014 г. Свети лампата за двигателя от няколко дни.',
    'Пловдив',
    'Тракия',
    50,
    6,
  ),
  task(
    11,
    'domashni',
    'Разходка на куче през работните дни',
    'Спокоен лабрадор, по 45 минути на обяд, понеделник до петък.',
    'Варна',
    'Левски',
    15,
    7,
    'active',
    ME,
  ),
  task(
    12,
    'foto',
    'Фотограф за детски рожден ден',
    'Два часа снимки в заведение, около 20 деца. Нужни са обработени снимки.',
    'София',
    'Люлин',
    150,
    8,
  ),
  task(
    13,
    'remonti',
    'Монтаж на ламинат 30 кв.м',
    'Ламинатът и подложката са купени. Старата настилка вече е махната.',
    'Стара Загора',
    null,
    0,
    8,
  ),
  task(
    8,
    'remonti',
    'Смяна на смесител в баня',
    'Старият смесител тече. Новият е купен, трябва само монтаж.',
    'Бургас',
    'Лазур',
    0,
    9,
    'assigned',
  ),
];

/** Numbers for the admin statistics page (invented). */
export const DEMO_STATS = {
  total_users: 128,
  new_users_7d: 4,
  total_tasks: 31,
  active_tasks: 12,
  tasks_7d: 3,
  unlocks_total: 57,
  revenue_total: 245.5,
  revenue_30d: 40,
  moderation_pending: 2,
  pending_reports: 1,
};

export const DEMO_MONTHS = [
  { month: '2026-06-01', sales_count: 2, net_eur: 15 },
  { month: '2026-07-01', sales_count: 4, net_eur: 30 },
  { month: '2026-08-01', sales_count: 3, net_eur: 25 },
  { month: '2026-09-01', sales_count: 6, net_eur: 45.5 },
  { month: '2026-10-01', sales_count: 5, net_eur: 40 },
  { month: '2026-11-01', sales_count: 7, net_eur: 52 },
];
