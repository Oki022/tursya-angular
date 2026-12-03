import {
  DESCRIPTION_RULE,
  TITLE_RULE,
  issueMessage,
  taskContentIssue,
  textQualityIssue,
} from './task-rules';

describe('task rules (same as the database)', () => {
  const okTitle = 'Боядисване на две стаи';
  const okDescription = 'Две стаи по 12 кв.м, стените са шпакловани, боята е осигурена.';

  it('checks length, letters and words of a text', () => {
    expect(textQualityIssue('Кратко', TITLE_RULE)).toBe('TOO_SHORT');
    expect(textQualityIssue('a'.repeat(101) + ' б', TITLE_RULE)).toBe('TOO_LONG');
    expect(textQualityIssue('1234567890 123', TITLE_RULE)).toBe('NO_LETTERS');
    expect(textQualityIssue('гуми гуми гуми', TITLE_RULE)).toBe('REPEATED_WORD');
    expect(textQualityIssue('Почистване', { ...TITLE_RULE, min: 5 })).toBe('TOO_FEW_WORDS');
    expect(textQualityIssue(okTitle, TITLE_RULE)).toBeNull();
    // Words are counted case-insensitively, one-letter words do not count.
    expect(textQualityIssue('Боя боя и боя а БОЯ', { min: 5, max: 100, minWords: 2 })).toBe(
      'REPEATED_WORD',
    );
  });

  it('counts characters, not UTF-16 units (like Postgres length())', () => {
    expect(textQualityIssue('🙂🙂🙂🙂🙂 тест', { min: 11, max: 100, minWords: 1 })).toBe(
      'TOO_SHORT',
    );
  });

  it('checks a whole task in the database order', () => {
    expect(taskContentIssue('Кратко', okDescription, 50)).toBe('TITLE_TOO_SHORT');
    expect(taskContentIssue(okTitle, 'Само няколко думи тук.', 50)).toBe('DESCRIPTION_TOO_SHORT');
    const same = 'Боядисване на две стаи по 12 квадрата всяка';
    expect(taskContentIssue(same, same.toUpperCase(), 50)).toBe('DESCRIPTION_SAME_AS_TITLE');
    expect(taskContentIssue(okTitle, okDescription, null)).toBe('BUDGET_INVALID');
    expect(taskContentIssue(okTitle, okDescription, 4)).toBe('BUDGET_TOO_LOW');
    expect(taskContentIssue(okTitle, okDescription, 500_001)).toBe('BUDGET_TOO_HIGH');
    expect(taskContentIssue(okTitle, okDescription, 250)).toBeNull();
    expect(DESCRIPTION_RULE.minWords).toBe(5);
  });

  it('turns rule and server codes into Bulgarian messages', () => {
    expect(issueMessage('TITLE_TOO_SHORT')).toContain('поне 10 символа');
    expect(issueMessage('CONTENT_QUALITY:DESCRIPTION_TOO_FEW_WORDS')).toContain(
      'поне 5 различни думи',
    );
    expect(issueMessage('CONTENT_BLOCKED:sexual')).toContain('непозволено съдържание');
    expect(issueMessage('PHONE_NOT_VERIFIED')).toContain('телефона');
    expect(issueMessage('SOMETHING_NEW')).toContain('Опитай отново');
  });
});
