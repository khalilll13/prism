import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiUrl } from '../api/api';
import { LoginEvent, LoginResponse, User, UserPreferences } from '../api/models';
import { ThemeService } from '../theme/theme.service';

interface AuthState {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: User;
}

export type SignOutReason = 'manual' | 'idle' | 'revoked' | 'expired';

const KEY = 'gp.auth';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);

  private readonly state = signal<AuthState | null>(readState());
  readonly user = computed(() => this.state()?.user ?? null);
  readonly isAuthenticated = computed(() => this.state() !== null);
  readonly role = computed(() => this.user()?.role ?? null);
  readonly displayName = computed(() => {
    const u = this.user();
    return u ? `${u.title ? u.title + ' ' : ''}${u.firstName} ${u.lastName}` : '';
  });

  /** Why the last sign-out happened; shown once on the sign-in page. */
  readonly lastSignOutReason = signal<SignOutReason | null>(null);
  /** The attempt just before this sign-in, when it failed. Shown once after sign-in. */
  readonly failedAttemptNotice = signal<LoginEvent | null>(null);

  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshing: Promise<boolean> | null = null;

  constructor() {
    // Persist, and keep tabs in sync (signing out in one tab signs out the others).
    effect(() => writeState(this.state()));
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      const next = readState();
      if (!next && this.state()) {
        this.state.set(null);
        this.lastSignOutReason.set('manual');
        this.router.navigateByUrl('/sign-in');
      } else if (next) {
        this.state.set(next);
      }
    });

    // Apply the user's saved theme when a session starts (or the page reloads).
    effect(() => {
      const pref = this.user()?.preferences.theme;
      if (pref) untracked(() => this.theme.use(pref));
    });
    // Save theme changes made from the toggle to the user's profile (skip the initial run,
    // which only reflects what was just applied from the profile).
    let themeSyncReady = false;
    effect(() => {
      const pref = this.theme.preference();
      if (!themeSyncReady) {
        themeSyncReady = true;
        return;
      }
      const u = untracked(() => this.user());
      if (u && u.preferences.theme !== pref) {
        untracked(() => {
          this.patchUser({ ...u, preferences: { ...u.preferences, theme: pref } });
          void this.updatePreferences({ theme: pref }).catch(() => {});
        });
      }
    });

    effect(() => {
      const s = this.state();
      untracked(() => this.scheduleRefresh(s));
    });
  }

  get accessToken(): string | null {
    return this.state()?.accessToken ?? null;
  }

  async signIn(email: string, password: string): Promise<User> {
    const res = await firstValueFrom(
      this.http.post<LoginResponse & { lastFailedAttempt: LoginEvent | null }>(apiUrl('/auth/login'), { email, password }),
    );
    this.lastSignOutReason.set(null);
    this.failedAttemptNotice.set(res.lastFailedAttempt ?? null);
    this.state.set({ accessToken: res.accessToken, refreshToken: res.refreshToken, expiresAt: res.expiresAt, user: res.user });
    return res.user;
  }

  /** Ends the session. Navigates to sign-in with a reason shown there. */
  async signOut(reason: SignOutReason = 'manual'): Promise<void> {
    if (!this.state()) return;
    if (reason === 'manual' || reason === 'idle') {
      try {
        await firstValueFrom(this.http.post(apiUrl('/auth/logout'), {}));
      } catch {
        /* the session is cleared locally either way */
      }
    }
    this.clear(reason);
  }

  /** Called by the interceptor when the server rejects the session. */
  clear(reason: SignOutReason): void {
    this.state.set(null);
    this.failedAttemptNotice.set(null);
    this.lastSignOutReason.set(reason);
    const returnUrl = reason === 'manual' ? null : this.router.url;
    this.router.navigateByUrl(
      returnUrl && returnUrl !== '/sign-in' && !returnUrl.startsWith('/sign-in')
        ? `/sign-in?returnUrl=${encodeURIComponent(returnUrl)}`
        : '/sign-in',
    );
  }

  /** Get a fresh access token. Shared between concurrent callers. */
  refresh(): Promise<boolean> {
    const s = this.state();
    if (!s) return Promise.resolve(false);
    this.refreshing ??= firstValueFrom(this.http.post<LoginResponse>(apiUrl('/auth/refresh'), { refreshToken: s.refreshToken }))
      .then((res) => {
        this.state.set({ accessToken: res.accessToken, refreshToken: res.refreshToken, expiresAt: res.expiresAt, user: res.user });
        return true;
      })
      .catch(() => false)
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const user = await firstValueFrom(this.http.post<User>(apiUrl('/auth/change-password'), { currentPassword, newPassword }));
    this.patchUser(user);
  }

  async updatePreferences(prefs: Partial<UserPreferences>): Promise<void> {
    const user = await firstValueFrom(this.http.put<User>(apiUrl('/me'), { preferences: prefs }));
    this.patchUser(user);
  }

  patchUser(user: User): void {
    this.state.update((s) => (s ? { ...s, user } : s));
  }

  private scheduleRefresh(s: AuthState | null): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    if (!s) return;
    const due = new Date(s.expiresAt).getTime() - Date.now() - 60_000;
    this.refreshTimer = setTimeout(() => void this.refresh(), Math.max(5_000, due));
  }
}

function readState(): AuthState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AuthState) : null;
  } catch {
    return null;
  }
}
function writeState(s: AuthState | null): void {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
