import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type ThemePreference = 'light' | 'dark' | 'system';
export type EffectiveTheme = 'light' | 'dark';

const STORAGE_KEY = 'gp.theme';

/**
 * Owns the theme. The pre-paint script in index.html reads the same storage key,
 * so a reload never flashes the wrong theme. When a user signs in, AuthService
 * calls `use()` with the preference saved in their profile.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly media = this.doc.defaultView?.matchMedia('(prefers-color-scheme: dark)');

  readonly preference = signal<ThemePreference>(readStored());
  private readonly systemDark = signal(this.media?.matches ?? false);

  readonly effective = computed<EffectiveTheme>(() => {
    const p = this.preference();
    if (p === 'system') return this.systemDark() ? 'dark' : 'light';
    return p;
  });

  constructor() {
    this.media?.addEventListener('change', (e) => this.systemDark.set(e.matches));

    effect(() => {
      const theme = this.effective();
      const root = this.doc.documentElement;
      // Switch instantly, without colour transitions running on every element.
      root.classList.add('no-transitions');
      root.setAttribute('data-theme', theme);
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('no-transitions')));
    });

    effect(() => {
      try {
        localStorage.setItem(STORAGE_KEY, this.preference());
      } catch {
        /* storage unavailable: theme still applies for this page */
      }
    });
  }

  use(pref: ThemePreference | undefined | null): void {
    this.preference.set(pref === 'dark' || pref === 'system' ? pref : 'light');
  }
}

function readStored(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'dark' || v === 'system' ? v : 'light';
  } catch {
    return 'light';
  }
}
