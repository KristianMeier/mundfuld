import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../i18n/da';
import { AppNav } from './app-nav';

@Component({ template: '' })
class Blank {}

describe('AppNav', () => {
  async function render(path: string, loggedIn = true) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AuthService, useValue: { isLoggedIn: signal(loggedIn) } },
      ],
    });
    const fixture = TestBed.createComponent(AppNav);
    await TestBed.inject(Router).navigateByUrl(path);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the tab bar with the four destinations on top-level pages', async () => {
    const el = await render('/historik');
    const tabs = el.querySelector('[data-testid=tab-bar]')!;
    expect([...tabs.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/log',
      '/historik',
      '/indstillinger',
    ]);
    expect(tabs.textContent).toContain(da.nav.log);
  });

  it('hides the tab bar on sub-pages but keeps the desktop top bar', async () => {
    const el = await render('/search?dato=2026-11-27');
    expect(el.querySelector('[data-testid=tab-bar]')).toBeNull();
    expect(el.querySelector('[data-testid=nav-log]')).not.toBeNull();
  });

  it('shows no chrome when signed out or on the auth pages', async () => {
    expect((await render('/login', false)).querySelector('header, nav')).toBeNull();
  });
});
