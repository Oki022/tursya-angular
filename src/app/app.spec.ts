import { provideAppState } from './app-state';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SavedStorageActions } from './saved/saved.feature';
import { Store } from '@ngrx/store';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideAppState()],
    }).compileComponents();
  });

  it('renders the header with a sign-in link when signed out', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.logo')?.textContent).toContain('ТърсяБГ');
    expect(el.querySelector('a[href="/login"]')?.textContent).toContain('Вход');
  });

  it('signed in: new-task link, saved counter from the store, and sign-out', async () => {
    sessionStorage.setItem(
      'tursya-angular.session',
      JSON.stringify({
        accessToken: 't',
        userId: 'u1',
        email: 'me@x.bg',
        expiresAt: Date.now() + 3_600_000,
      }),
    );
    const fixture = TestBed.createComponent(App);
    TestBed.inject(Store).dispatch(
      SavedStorageActions.restored({
        items: [{ id: 'a', title: 'Задача', category: 'avto', city: null, budget: 5 }],
      }),
    );
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('+ Нова задача');
    expect(
      el.querySelector('[data-testid="saved-link"]')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Запазени (1)');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Изход'))!.click();
    await fixture.whenStable();
    expect(sessionStorage.getItem('tursya-angular.session')).toBeNull();
    expect(el.textContent).toContain('Вход');
    expect(navigate).toHaveBeenCalledWith('/');
  });
});
