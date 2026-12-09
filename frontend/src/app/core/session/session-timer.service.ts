import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { SESSION } from '../config';

const SHARED_KEY = 'gp.lastActivity';
const DEBUG_KEY = 'gp.debug.idleSeconds';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];

/**
 * Signs the user out after SESSION.idleMinutes without activity, with a warning
 * dialog SESSION.warningSeconds before. Activity in any tab counts.
 * In mock mode, localStorage 'gp.debug.idleSeconds' shortens the delay for demos.
 */
@Injectable({ providedIn: 'root' })
export class SessionTimerService {
  private readonly auth = inject(AuthService);
  private readonly doc = inject(DOCUMENT);

  private lastActivity = Date.now();
  private lastShared = 0;
  private tick: ReturnType<typeof setInterval> | null = null;

  /** Seconds left before sign-out while the warning is showing, otherwise null. */
  readonly secondsLeft = signal<number | null>(null);
  readonly warning = computed(() => this.secondsLeft() !== null);

  private readonly onActivity = () => {
    if (this.warning()) return; // only "Stay signed in" dismisses the warning
    this.touch();
  };

  constructor() {
    effect(() => (this.auth.isAuthenticated() ? this.start() : this.stop()));
  }

  stayActive(): void {
    this.touch();
    this.secondsLeft.set(null);
  }

  private get idleMs(): number {
    if (environment.useMockApi) {
      const dbg = Number(localStorage.getItem(DEBUG_KEY));
      if (dbg > 0) return dbg * 1000;
    }
    return SESSION.idleMinutes * 60_000;
  }
  private get warnMs(): number {
    return Math.min(SESSION.warningSeconds * 1000, this.idleMs / 2);
  }

  private touch(): void {
    this.lastActivity = Date.now();
    if (this.lastActivity - this.lastShared > 5_000) {
      this.lastShared = this.lastActivity;
      try {
        localStorage.setItem(SHARED_KEY, String(this.lastActivity));
      } catch { /* ignore */ }
    }
  }

  private start(): void {
    if (this.tick) return;
    this.touch();
    EVENTS.forEach((e) => this.doc.addEventListener(e, this.onActivity, { passive: true, capture: true }));
    this.tick = setInterval(() => this.check(), 1000);
  }

  private stop(): void {
    EVENTS.forEach((e) => this.doc.removeEventListener(e, this.onActivity, { capture: true }));
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    this.secondsLeft.set(null);
  }

  private check(): void {
    let shared = 0;
    try {
      shared = Number(localStorage.getItem(SHARED_KEY) ?? 0);
    } catch { /* ignore */ }
    const last = Math.max(this.lastActivity, shared);
    if (shared > this.lastActivity && this.warning()) this.secondsLeft.set(null); // another tab was used
    const idle = Date.now() - last;
    if (idle >= this.idleMs) {
      this.stop();
      void this.auth.signOut('idle');
    } else if (idle >= this.idleMs - this.warnMs) {
      this.secondsLeft.set(Math.ceil((this.idleMs - idle) / 1000));
    }
  }
}
