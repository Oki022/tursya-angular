import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { FlashService } from './flash.service';

describe('FlashService', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', children: [] },
          { path: 'b', children: [] },
        ]),
      ],
    }),
  );

  it('keeps the message for the next page and clears it on the one after', async () => {
    const flash = TestBed.inject(FlashService);
    const router = TestBed.inject(Router);
    flash.show('Задачата е публикувана.');
    await router.navigateByUrl('/a');
    expect(flash.message()).toBe('Задачата е публикувана.');
    await router.navigateByUrl('/b');
    expect(flash.message()).toBe('');
  });

  it('can be closed by hand', () => {
    const flash = TestBed.inject(FlashService);
    flash.show('Промените са запазени.');
    flash.clear();
    expect(flash.message()).toBe('');
  });
});
