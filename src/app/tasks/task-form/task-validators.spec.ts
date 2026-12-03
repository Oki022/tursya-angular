import { FormControl, FormGroup } from '@angular/forms';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { TITLE_RULE } from '../task-rules';
import {
  TITLE_CHECK_DELAY_MS,
  descriptionNotTitle,
  textQuality,
  uniqueOwnTitle,
  wholeNumber,
} from './task-validators';

describe('task form validators', () => {
  it('textQuality reports the database rule code, and leaves empty fields to "required"', () => {
    const v = textQuality('TITLE', TITLE_RULE);
    expect(v(new FormControl('Кратко'))).toEqual({ quality: 'TITLE_TOO_SHORT' });
    expect(v(new FormControl('Боядисване на две стаи'))).toBeNull();
    expect(v(new FormControl(''))).toBeNull();
  });

  it('descriptionNotTitle compares two fields of the group', () => {
    const group = new FormGroup(
      { title: new FormControl('Смяна на гуми'), description: new FormControl(' смяна на ГУМИ ') },
      { validators: descriptionNotTitle },
    );
    expect(group.hasError('sameAsTitle')).toBe(true);
    group.controls.description.setValue('Четири гуми на джанти, смяна и баланс в събота.');
    expect(group.hasError('sameAsTitle')).toBe(false);
  });

  it('wholeNumber refuses cents', () => {
    expect(wholeNumber(new FormControl(40))).toBeNull();
    expect(wholeNumber(new FormControl(40.5))).toEqual({ wholeNumber: true });
  });

  describe('uniqueOwnTitle (async)', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const check = (exists: (t: string) => Observable<boolean>, title: string) => {
      const result = firstValueFrom(
        uniqueOwnTitle(exists)(new FormControl(title)) as Observable<unknown>,
      );
      vi.advanceTimersByTime(TITLE_CHECK_DELAY_MS);
      return result;
    };

    it('asks the server after the pause, with the trimmed title', async () => {
      const exists = vi.fn(() => of(true));
      await expect(check(exists, '  Смяна на гуми ')).resolves.toEqual({ duplicateTitle: true });
      expect(exists).toHaveBeenCalledWith('Смяна на гуми');
    });

    it('a free title is valid, and a failed check does not block the form', async () => {
      await expect(check(() => of(false), 'Нова задача тук')).resolves.toBeNull();
      await expect(
        check(() => throwError(() => new Error('offline')), 'Нова задача тук'),
      ).resolves.toBeNull();
    });

    it('does not ask before the pause is over', () => {
      const exists = vi.fn(() => of(false));
      const sub = (
        uniqueOwnTitle(exists)(new FormControl('Смяна на гуми')) as Observable<unknown>
      ).subscribe();
      vi.advanceTimersByTime(TITLE_CHECK_DELAY_MS - 1);
      expect(exists).not.toHaveBeenCalled();
      sub.unsubscribe(); // what Angular does when the value changes again
      vi.advanceTimersByTime(TITLE_CHECK_DELAY_MS);
      expect(exists).not.toHaveBeenCalled();
    });
  });
});
