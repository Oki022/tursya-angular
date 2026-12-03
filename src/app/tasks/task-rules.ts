/**
 * The database's content rules for a task, as plain TypeScript (no Angular), so the same code
 * checks the form before sending and powers the demo's fake API.
 * Source: public.text_quality_issue / public.task_content_issue on tursya.bg's database.
 * The server stays the authority: it also rejects gibberish and runs moderation, which are not
 * repeated here.
 */

export const TITLE_RULE = { min: 10, max: 100, minWords: 2 } as const;
export const DESCRIPTION_RULE = { min: 30, max: 2000, minWords: 5 } as const;
export const BUDGET_RULE = { min: 5, max: 500_000 } as const;

export type TextIssue = 'TOO_SHORT' | 'TOO_LONG' | 'NO_LETTERS' | 'REPEATED_WORD' | 'TOO_FEW_WORDS';

/** Same steps as public.text_quality_issue(text, min_len, max_len, min_words). */
export function textQualityIssue(
  text: string | null | undefined,
  rule: { min: number; max: number; minWords: number },
): TextIssue | null {
  const s = (text ?? '').trim();
  const length = [...s].length; // characters, like Postgres length(), not UTF-16 units
  if (length < rule.min) return 'TOO_SHORT';
  if (length > rule.max) return 'TOO_LONG';
  if (!/\p{L}/u.test(s)) return 'NO_LETTERS';

  const words = s.split(/[^\p{L}\p{N}]+/u).filter((w) => [...w].length >= 2);
  const distinct = new Set(words.map((w) => w.toLocaleLowerCase('bg')));
  if (distinct.size === 1 && words.length > 1) return 'REPEATED_WORD';
  if (distinct.size < rule.minWords) return 'TOO_FEW_WORDS';
  return null;
}

/** Same steps as public.task_content_issue(title, description, budget): the first problem, or null. */
export function taskContentIssue(
  title: string,
  description: string,
  budget: number | null,
): string | null {
  const t = textQualityIssue(title, TITLE_RULE);
  if (t) return `TITLE_${t}`;
  const d = textQualityIssue(description, DESCRIPTION_RULE);
  if (d) return `DESCRIPTION_${d}`;
  if (description.trim().toLocaleLowerCase('bg') === title.trim().toLocaleLowerCase('bg')) {
    return 'DESCRIPTION_SAME_AS_TITLE';
  }
  if (budget === null || !(budget > 0)) return 'BUDGET_INVALID';
  if (budget < BUDGET_RULE.min) return 'BUDGET_TOO_LOW';
  if (budget > BUDGET_RULE.max) return 'BUDGET_TOO_HIGH';
  return null;
}

/** Bulgarian text for a rule code (TITLE_TOO_SHORT, …) or a server error code. */
export function issueMessage(code: string): string {
  // "CONTENT_QUALITY:TITLE_TOO_SHORT" from the database trigger → the rule's own message.
  const [kind, detail] = code.split(':');
  if (kind === 'CONTENT_QUALITY' && detail && MESSAGES[detail]) return MESSAGES[detail];
  return MESSAGES[code] ?? MESSAGES[kind] ?? 'Задачата не можа да бъде запазена. Опитай отново.';
}

const MESSAGES: Record<string, string> = {
  TITLE_TOO_SHORT: `Заглавието трябва да е поне ${TITLE_RULE.min} символа.`,
  TITLE_TOO_LONG: `Заглавието може да е най-много ${TITLE_RULE.max} символа.`,
  TITLE_NO_LETTERS: 'Заглавието трябва да съдържа букви.',
  TITLE_REPEATED_WORD: 'Заглавието повтаря една и съща дума.',
  TITLE_TOO_FEW_WORDS: `Заглавието трябва да има поне ${TITLE_RULE.minWords} различни думи.`,
  TITLE_GIBBERISH: 'Заглавието изглежда като случайни символи.',
  DESCRIPTION_TOO_SHORT: `Описанието трябва да е поне ${DESCRIPTION_RULE.min} символа.`,
  DESCRIPTION_TOO_LONG: `Описанието може да е най-много ${DESCRIPTION_RULE.max} символа.`,
  DESCRIPTION_NO_LETTERS: 'Описанието трябва да съдържа букви.',
  DESCRIPTION_REPEATED_WORD: 'Описанието повтаря една и съща дума.',
  DESCRIPTION_TOO_FEW_WORDS: `Опиши задачата с поне ${DESCRIPTION_RULE.minWords} различни думи.`,
  DESCRIPTION_GIBBERISH: 'Описанието изглежда като случайни символи.',
  DESCRIPTION_SAME_AS_TITLE: 'Описанието не може да повтаря заглавието.',
  BUDGET_INVALID: 'Въведи бюджет.',
  BUDGET_TOO_LOW: `Бюджетът трябва да е поне ${BUDGET_RULE.min} €.`,
  BUDGET_TOO_HIGH: `Бюджетът може да е най-много ${BUDGET_RULE.max.toLocaleString('bg-BG')} €.`,
  // Errors only the server knows about (database triggers and update_own_task).
  CONTENT_QUALITY: 'Текстът не отговаря на изискванията. Провери заглавието и описанието.',
  CONTENT_BLOCKED: 'Текстът съдържа непозволено съдържание. Промени го и опитай отново.',
  PHONE_NOT_VERIFIED: 'Потвърди телефона си в профила, за да публикуваш задачи.',
  FREE_TASK_LIMIT_REACHED: 'Достигна лимита от 5 безплатни задачи този месец.',
  RATE_LIMITED: 'Твърде много опити. Изчакай малко и опитай отново.',
  ACCOUNT_DEACTIVATED: 'Профилът е деактивиран. Активирай го отново, за да публикуваш.',
  ACCOUNT_BANNED: 'Профилът е блокиран и не може да публикува задачи.',
  POSTING_SUSPENDED: 'Публикуването временно е спряно за този профил.',
  BUDGET_LOCKED: 'Бюджетът не може да бъде намаляван: изпълнители вече са отключили задачата.',
  FORBIDDEN: 'Само авторът може да редактира тази задача.',
  NOT_FOUND: 'Задачата не е намерена.',
  TASK_DELETED: 'Задачата е изтрита.',
  UNAUTHENTICATED: 'Влез отново в профила си.',
  NOT_SIGNED_IN: 'Влез отново в профила си.',
};
