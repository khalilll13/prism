import { Injectable } from '@angular/core';
import {
  FollowUp, LoginEvent, Note, Patient, Referral, Screening, Session, User, Visit,
} from '../api/models';
import { buildSeed } from './mock-seed';

export interface Credentials {
  salt: string;
  hash: string;
}
export interface LockState {
  failed: number;
  lockedUntil: string | null;
}

export interface MockData {
  version: number;
  seededAt: string;
  users: User[];
  credentials: Record<string, Credentials>;
  locks: Record<string, LockState>;
  loginEvents: LoginEvent[];
  sessions: Session[];
  patients: Patient[];
  visits: Visit[];
  screenings: Screening[];
  referrals: Referral[];
  notes: Note[];
  followUps: FollowUp[];
  counters: { fileNumber: number };
}

const KEY = 'gp.mockdb';
export const MOCK_DB_VERSION = 2; // 2: inputs of the real models (Dec 2026)

/** The mock backend's database: one JSON document in localStorage. */
@Injectable({ providedIn: 'root' })
export class MockDb {
  private cache: MockData | null = null;

  get data(): MockData {
    if (!this.cache) this.cache = this.load();
    return this.cache;
  }

  /**
   * Run a mutation and persist it — also when the handler then rejects the request
   * (a failed sign-in must still be recorded in the login history and lockout state).
   */
  write<T>(fn: (d: MockData) => T): T {
    try {
      return fn(this.data);
    } finally {
      this.save();
    }
  }

  reset(): void {
    this.cache = buildSeed(new Date());
    this.save();
  }

  private load(): MockData {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockData;
        if (parsed.version === MOCK_DB_VERSION) return parsed;
      }
    } catch { /* corrupted: reseed */ }
    const seeded = buildSeed(new Date());
    this.cache = seeded;
    this.save();
    return seeded;
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.cache));
    } catch (e) {
      console.error('[mock] could not persist the mock database', e);
    }
  }
}
