// In-browser implementation of the backend contract (spec section 7).
// Features call HttpClient exactly as they will against Spring Boot; when
// environment.useMockApi is true the interceptor routes /api/* here instead.
import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { DISEASES, Disease, LOCKOUT, PASSWORD_RULES } from '../config';
import {
  ApiError, DocumentEvent, Extraction, FollowUp, LoginEvent, LoginResponse, Note, Page, Patient, Referral, Session, User, Visit, VisitValues,
} from '../api/models';
import { ageAt, readinessFor } from '../clinical/derived';
import { MockData, MockDb } from './mock-db';
import { guidelineCheck, predict, toScreening } from './mock-predictor';
import { b64url, fromB64url, hashPassword, mockClientInfo, parseUserAgent, uid } from './mock-utils';

const ACCESS_TTL_MS = 15 * 60_000;

interface Ctx {
  req: HttpRequest<unknown>;
  params: Record<string, string>;
  query: URLSearchParams;
  body: any;
  user: User | null;
  session: Session | null;
}
type Handler = (ctx: Ctx) => unknown;
interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  auth: 'none' | 'any' | 'gp' | 'admin';
}

class MockError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, unknown>) {
    super(message);
  }
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: string;
  iat: number;
  exp: number;
}

@Injectable({ providedIn: 'root' })
export class MockApi {
  private readonly db = inject(MockDb);
  private readonly routes: Route[] = [];

  constructor() {
    this.registerRoutes();
  }

  /** Returns a response or throws an HttpErrorResponse, like a real server would. */
  handle(req: HttpRequest<unknown>, base: string): HttpResponse<unknown> {
    const url = new URL(req.urlWithParams, 'http://mock.local');
    const path = url.pathname.replace(new URL(base, 'http://mock.local').pathname, '') || '/';
    const query = new URLSearchParams(url.search);
    req.params.keys().forEach((k) => query.set(k, req.params.get(k)!));

    for (const r of this.routes) {
      if (r.method !== req.method) continue;
      const m = path.match(r.pattern);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      try {
        const ctx: Ctx = { req, params, query, body: req.body ?? {}, user: null, session: null };
        if (r.auth !== 'none') this.authenticate(ctx, r.auth);
        const out = r.handler(ctx);
        // Serialise like a real server: callers get copies, never the mock's own objects.
        const body = out === undefined ? null : JSON.parse(JSON.stringify(out));
        return new HttpResponse({ status: out === undefined ? 204 : 200, body, url: req.url });
      } catch (e) {
        if (e instanceof MockError) throw this.error(req, e.status, e.code, e.message, e.details);
        console.error('[mock] handler crashed', e);
        throw this.error(req, 500, 'server_error', 'Something went wrong on our side. Please try again.');
      }
    }
    throw this.error(req, 404, 'not_found', `No mock route for ${req.method} ${path}`);
  }

  private error(req: HttpRequest<unknown>, status: number, code: string, message: string, details?: Record<string, unknown>) {
    const body: ApiError = { status, code, message, details };
    return new HttpErrorResponse({ status, statusText: code, error: body, url: req.url });
  }

  // ---------------------------------------------------------------- auth

  private authenticate(ctx: Ctx, need: Route['auth']): void {
    const header = ctx.req.headers.get('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const payload = token.startsWith('mock.') ? fromB64url<AccessTokenPayload>(token.split('.')[1]) : null;
    if (!payload) throw new MockError(401, 'unauthenticated', 'Please sign in.');
    if (payload.exp < Date.now()) throw new MockError(401, 'token_expired', 'Your session token has expired.');
    const d = this.db.data;
    const session = d.sessions.find((s) => s.id === payload.sid);
    if (!session || session.revokedAt) throw new MockError(401, 'session_revoked', 'This session was signed out.');
    const user = d.users.find((u) => u.id === payload.sub);
    if (!user || !user.active) throw new MockError(401, 'account_inactive', 'This account is no longer active.');
    if (need === 'gp' && user.role !== 'gp') throw new MockError(403, 'forbidden', 'Only GP accounts can do this.');
    if (need === 'admin' && user.role !== 'admin') throw new MockError(403, 'forbidden', 'Only administrators can do this.');
    // Writes outside the auth flow are blocked until the temporary password is changed.
    const allowedWhilePending = ctx.req.url.includes('/auth/') || /\/me$/.test(ctx.req.url.split('?')[0]);
    if (user.mustChangePassword && !allowedWhilePending && ctx.req.method !== 'GET') {
      throw new MockError(403, 'password_change_required', 'Please change your temporary password first.');
    }
    this.db.write(() => (session.lastSeenAt = new Date().toISOString()));
    ctx.user = user;
    ctx.session = session;
  }

  private issueTokens(user: User, session: Session): Omit<LoginResponse, 'user'> {
    const now = Date.now();
    const payload: AccessTokenPayload = { sub: user.id, sid: session.id, role: user.role, iat: now, exp: now + ACCESS_TTL_MS };
    return {
      accessToken: `mock.${b64url(payload)}.signature`,
      refreshToken: `mockr.${session.id}.${Math.random().toString(36).slice(2)}`,
      expiresAt: new Date(payload.exp).toISOString(),
    };
  }

  private recordEvent(d: MockData, userId: string, success: boolean, reason: LoginEvent['failureReason'], sessionId: string | null) {
    const ua = navigator.userAgent;
    const { browser, device } = parseUserAgent(ua);
    const client = mockClientInfo();
    const ev: LoginEvent = {
      id: uid('le'), userId, timestamp: new Date().toISOString(), success, failureReason: reason,
      ip: client.ip, userAgent: ua, browser, device, location: client.location, sessionId,
    };
    d.loginEvents.push(ev);
    return ev;
  }

  private login(ctx: Ctx): LoginResponse & { lastFailedAttempt: LoginEvent | null } {
    const email = String(ctx.body.email ?? '').trim().toLowerCase();
    const password = String(ctx.body.password ?? '');
    if (!email || !password) throw new MockError(400, 'validation', 'Enter your email and password.');
    return this.db.write((d) => {
      const user = d.users.find((u) => u.email.toLowerCase() === email);
      // Same message for unknown email and wrong password: no account discovery.
      if (!user) throw new MockError(401, 'invalid_credentials', 'Email or password is incorrect.');
      const lock = (d.locks[user.id] ??= { failed: 0, lockedUntil: null });
      const now = Date.now();
      if (lock.lockedUntil && new Date(lock.lockedUntil).getTime() > now) {
        this.recordEvent(d, user.id, false, 'locked', null);
        throw new MockError(423, 'account_locked', 'Too many failed attempts. Sign-in is locked for a few minutes.', { retryAt: lock.lockedUntil });
      }
      if (lock.lockedUntil) lock.lockedUntil = null;
      if (!user.active) {
        this.recordEvent(d, user.id, false, 'deactivated', null);
        throw new MockError(403, 'account_deactivated', 'This account is deactivated. Contact your administrator.');
      }
      const cred = d.credentials[user.id];
      if (hashPassword(password, cred.salt) !== cred.hash) {
        lock.failed += 1;
        this.recordEvent(d, user.id, false, 'bad_password', null);
        if (lock.failed >= LOCKOUT.maxFailedAttempts) {
          lock.failed = 0;
          lock.lockedUntil = new Date(now + LOCKOUT.lockMinutes * 60_000).toISOString();
          throw new MockError(423, 'account_locked', `Too many failed attempts. Sign-in is locked for ${LOCKOUT.lockMinutes} minutes.`, { retryAt: lock.lockedUntil });
        }
        throw new MockError(401, 'invalid_credentials', 'Email or password is incorrect.', {
          attemptsLeft: LOCKOUT.maxFailedAttempts - lock.failed,
        });
      }
      // Success
      const previous = d.loginEvents.filter((e) => e.userId === user.id).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
      lock.failed = 0;
      const { browser, device } = parseUserAgent(navigator.userAgent);
      const client = mockClientInfo();
      const session: Session = {
        id: uid('ses'), userId: user.id, createdAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(),
        ip: client.ip, browser, device, location: client.location, revokedAt: null,
      };
      d.sessions.push(session);
      this.recordEvent(d, user.id, true, null, session.id);
      return { ...this.issueTokens(user, session), user, lastFailedAttempt: previous && !previous.success ? previous : null };
    });
  }

  private validateNewPassword(pw: string): void {
    if (pw.length < PASSWORD_RULES.minLength || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
      throw new MockError(400, 'weak_password', `Use at least ${PASSWORD_RULES.minLength} characters, with letters and numbers.`);
    }
  }

  // ---------------------------------------------------------------- helpers

  private ownPatient(ctx: Ctx, id: string): Patient {
    const p = this.db.data.patients.find((x) => x.id === id && !x.deleted);
    if (!p || p.gpId !== ctx.user!.id) throw new MockError(404, 'not_found', 'Patient not found.');
    return p;
  }
  private ownVisit(ctx: Ctx, id: string): Visit {
    const v = this.db.data.visits.find((x) => x.id === id);
    if (!v || v.gpId !== ctx.user!.id) throw new MockError(404, 'not_found', 'Visit not found.');
    return v;
  }
  private page<T>(items: T[], q: URLSearchParams, defaultSize = 10): Page<T> {
    const size = Math.max(1, Math.min(100, Number(q.get('size') ?? defaultSize)));
    const page = Math.max(0, Number(q.get('page') ?? 0));
    return { items: items.slice(page * size, page * size + size), page, size, total: items.length };
  }
  private latestValues(patientId: string): VisitValues {
    const out: VisitValues = {};
    for (const v of this.db.data.visits.filter((x) => x.patientId === patientId)) {
      for (const [k, mv] of Object.entries(v.values)) {
        if (!mv) continue;
        if (!out[k] || out[k]!.measuredAt < mv.measuredAt) out[k] = mv;
      }
    }
    return out;
  }
  private withMeta(p: Patient) {
    const d = this.db.data;
    const latest = d.screenings
      .filter((s) => s.patientId === p.id)
      .reduce<Record<string, (typeof d.screenings)[number]>>((acc, s) => {
        if (!acc[s.disease] || acc[s.disease].createdAt < s.createdAt) acc[s.disease] = s;
        return acc;
      }, {});
    return { ...p, age: ageAt(p.dateOfBirth), hasHighRisk: Object.values(latest).some((s) => s.level === 'high') };
  }

  // ---------------------------------------------------------------- routes

  private on(method: string, path: string, auth: Route['auth'], handler: Handler) {
    const keys: string[] = [];
    const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
    this.routes.push({ method, pattern, keys, handler, auth });
  }

  private registerRoutes(): void {
    const now = () => new Date().toISOString();

    // ---- auth
    this.on('POST', '/auth/login', 'none', (c) => this.login(c));
    this.on('POST', '/auth/logout', 'any', (c) => {
      this.db.write(() => (c.session!.revokedAt = now()));
      return undefined;
    });
    this.on('POST', '/auth/refresh', 'none', (c) => {
      const token = String(c.body.refreshToken ?? '');
      const sid = token.split('.')[1];
      const d = this.db.data;
      const session = d.sessions.find((s) => s.id === sid && !s.revokedAt);
      const user = session && d.users.find((u) => u.id === session.userId && u.active);
      if (!session || !user) throw new MockError(401, 'session_revoked', 'This session was signed out.');
      return { ...this.issueTokens(user, session), user };
    });
    this.on('POST', '/auth/change-password', 'any', (c) => {
      const { currentPassword = '', newPassword = '' } = c.body;
      return this.db.write((d) => {
        const cred = d.credentials[c.user!.id];
        if (hashPassword(currentPassword, cred.salt) !== cred.hash) throw new MockError(400, 'wrong_password', 'Your current password is incorrect.');
        if (newPassword === currentPassword) throw new MockError(400, 'same_password', 'Choose a password different from the current one.');
        this.validateNewPassword(newPassword);
        const salt = uid('salt');
        d.credentials[c.user!.id] = { salt, hash: hashPassword(newPassword, salt) };
        c.user!.mustChangePassword = false;
        // Changing the password signs out every other session.
        d.sessions.filter((s) => s.userId === c.user!.id && s.id !== c.session!.id && !s.revokedAt).forEach((s) => (s.revokedAt = now()));
        return c.user;
      });
    });

    // ---- me
    this.on('GET', '/me', 'any', (c) => c.user);
    this.on('PUT', '/me', 'any', (c) =>
      this.db.write(() => {
        const allowed = ['firstName', 'lastName', 'specialty', 'practiceName', 'practiceAddress', 'signatureDataUrl'] as const;
        for (const k of allowed) if (k in c.body) (c.user as any)[k] = c.body[k];
        if (c.body.preferences) c.user!.preferences = { ...c.user!.preferences, ...c.body.preferences };
        return c.user;
      }),
    );
    this.on('GET', '/me/login-history', 'any', (c) => {
      const result = c.query.get('result');
      const from = c.query.get('from');
      const to = c.query.get('to');
      const items = this.db.data.loginEvents
        .filter((e) => e.userId === c.user!.id)
        .filter((e) => (result === 'success' ? e.success : result === 'failure' ? !e.success : true))
        .filter((e) => (from ? e.timestamp.slice(0, 10) >= from : true))
        .filter((e) => (to ? e.timestamp.slice(0, 10) <= to : true))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .map((e) => ({ ...e, current: e.sessionId === c.session!.id }));
      return this.page(items, c.query);
    });
    this.on('GET', '/me/sessions', 'any', (c) =>
      this.db.data.sessions
        .filter((s) => s.userId === c.user!.id && !s.revokedAt)
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .map((s) => ({ ...s, current: s.id === c.session!.id })),
    );
    this.on('DELETE', '/me/sessions/others', 'any', (c) =>
      this.db.write((d) => {
        const others = d.sessions.filter((s) => s.userId === c.user!.id && s.id !== c.session!.id && !s.revokedAt);
        others.forEach((s) => (s.revokedAt = now()));
        return { signedOut: others.length };
      }),
    );

    // ---- patients
    this.on('GET', '/patients', 'gp', (c) => {
      const q = (c.query.get('q') ?? '').trim().toLowerCase();
      const sex = c.query.get('sex');
      const ageMin = c.query.get('ageMin');
      const ageMax = c.query.get('ageMax');
      const highRisk = c.query.get('highRisk') === 'true';
      const sort = c.query.get('sort') ?? 'name';
      let items = this.db.data.patients
        .filter((p) => p.gpId === c.user!.id && !p.deleted)
        .map((p) => this.withMeta(p))
        .filter((p) => !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) || `${p.lastName} ${p.firstName}`.toLowerCase().includes(q) || p.fileNumber.toLowerCase().includes(q))
        .filter((p) => !sex || p.sex === sex)
        .filter((p) => !ageMin || p.age >= +ageMin)
        .filter((p) => !ageMax || p.age <= +ageMax)
        .filter((p) => !highRisk || p.hasHighRisk);
      items = items.sort((a, b) =>
        sort === 'lastVisit' ? (b.lastVisitAt ?? '').localeCompare(a.lastVisitAt ?? '')
          : sort === 'recent' ? (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '')
          : `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`),
      );
      return this.page(items, c.query, 10);
    });
    this.on('POST', '/patients', 'gp', (c) =>
      this.db.write((d) => {
        const b = c.body;
        if (!b.firstName || !b.lastName || !b.dateOfBirth || !b.sex) throw new MockError(400, 'validation', 'First name, last name, date of birth and sex are required.');
        const p: Patient = {
          id: uid('pat'), gpId: c.user!.id, fileNumber: `F-${++d.counters.fileNumber}`,
          firstName: b.firstName, lastName: b.lastName, dateOfBirth: b.dateOfBirth, sex: b.sex,
          phone: b.phone ?? '', email: b.email ?? '', address: b.address ?? '', allergies: b.allergies ?? '',
          familyHistory: b.familyHistory ?? '', notes: b.notes ?? '', deleted: false,
          createdAt: now(), updatedAt: now(), lastOpenedAt: now(), lastVisitAt: null,
        };
        d.patients.push(p);
        return this.withMeta(p);
      }),
    );
    this.on('GET', '/patients/:id', 'gp', (c) =>
      this.db.write(() => {
        const p = this.ownPatient(c, c.params['id']);
        p.lastOpenedAt = now();
        return this.withMeta(p);
      }),
    );
    this.on('PUT', '/patients/:id', 'gp', (c) =>
      this.db.write(() => {
        const p = this.ownPatient(c, c.params['id']);
        const editable = ['firstName', 'lastName', 'dateOfBirth', 'sex', 'phone', 'email', 'address', 'allergies', 'familyHistory', 'notes'] as const;
        for (const k of editable) if (k in c.body) (p as any)[k] = c.body[k];
        p.updatedAt = now();
        return this.withMeta(p);
      }),
    );
    this.on('DELETE', '/patients/:id', 'gp', (c) => {
      this.db.write(() => {
        const p = this.ownPatient(c, c.params['id']);
        p.deleted = true; // soft delete
        p.updatedAt = now();
      });
      return undefined;
    });
    this.on('GET', '/patients/:id/latest-values', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return this.latestValues(c.params['id']);
    });

    // ---- extra read endpoints for the home page (to add to the backend contract)
    this.on('GET', '/visits/today', 'gp', (c) => {
      const d = this.db.data;
      const today = new Date().toDateString();
      return d.visits
        .filter((v) => v.gpId === c.user!.id && new Date(v.startedAt).toDateString() === today)
        .map((v) => {
          const p = d.patients.find((x) => x.id === v.patientId);
          return { ...v, patientName: p ? `${p.firstName} ${p.lastName}` : '', patientFileNumber: p?.fileNumber ?? '', deleted: p?.deleted };
        })
        .filter((v) => !v.deleted)
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    });
    this.on('GET', '/screenings/unactioned', 'gp', (c) => {
      const d = this.db.data;
      const mine = new Map(d.patients.filter((p) => p.gpId === c.user!.id && !p.deleted).map((p) => [p.id, p]));
      // latest result per patient and disease, high and with no action yet
      const latest = new Map<string, (typeof d.screenings)[number]>();
      for (const s of d.screenings) {
        if (!mine.has(s.patientId)) continue;
        const k = s.patientId + s.disease;
        if (!latest.has(k) || latest.get(k)!.createdAt < s.createdAt) latest.set(k, s);
      }
      return [...latest.values()]
        .filter((s) => s.level === 'high' && !s.action)
        .map((s) => ({ ...s, patientName: `${mine.get(s.patientId)!.firstName} ${mine.get(s.patientId)!.lastName}` }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });

    // ---- visits
    this.on('GET', '/patients/:id/visits', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return this.db.data.visits.filter((v) => v.patientId === c.params['id']).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    });
    this.on('POST', '/patients/:id/visits', 'gp', (c) =>
      this.db.write((d) => {
        const p = this.ownPatient(c, c.params['id']);
        const open = d.visits.find((v) => v.patientId === p.id && v.status === 'open');
        if (open) return open; // one open visit per patient
        const v: Visit = {
          id: uid('vis'), patientId: p.id, gpId: c.user!.id, startedAt: now(), closedAt: null, status: 'open',
          values: this.latestValues(p.id), updatedAt: now(),
        };
        d.visits.push(v);
        p.lastVisitAt = v.startedAt;
        return v;
      }),
    );
    this.on('GET', '/visits/:id', 'gp', (c) => this.ownVisit(c, c.params['id']));
    this.on('PUT', '/visits/:id', 'gp', (c) =>
      this.db.write(() => {
        const v = this.ownVisit(c, c.params['id']);
        if (v.status === 'closed') throw new MockError(409, 'visit_closed', 'This visit is closed and read-only.');
        if (c.body.values) v.values = c.body.values;
        v.updatedAt = now();
        if (c.body.import) {
          const docs = ((this.db.data as any).documentEvents ??= []) as DocumentEvent[];
          const u = c.user!;
          docs.push({ id: uid('doc'), patientId: v.patientId, visitId: v.id, userId: u.id, userName: `${u.title} ${u.firstName} ${u.lastName}`,
            createdAt: now(), kind: 'import', documentName: c.body.import.documentName,
            detail: `Values reviewed and accepted: ${c.body.import.accepted}, discarded: ${c.body.import.discarded}` });
        }
        // A test is "entered" once all its values were measured after it was ordered.
        this.db.data.followUps
          .filter((f) => f.patientId === v.patientId && !f.done && f.type === 'test' && f.fields.length)
          .forEach((f) => {
            if (f.fields.every((k) => v.values[k] && v.values[k]!.measuredAt >= f.createdAt)) f.done = true;
          });
        return v;
      }),
    );
    this.on('POST', '/visits/:id/close', 'gp', (c) =>
      this.db.write(() => {
        const v = this.ownVisit(c, c.params['id']);
        if (v.status !== 'closed') {
          v.status = 'closed';
          v.closedAt = now();
        }
        return v;
      }),
    );
    this.on('GET', '/visits/:id/readiness', 'gp', (c) => {
      const v = this.ownVisit(c, c.params['id']);
      const p = this.ownPatient(c, v.patientId);
      return DISEASES.map((dz) => readinessFor(dz, v.values, p.sex));
    });
    this.on('GET', '/visits/:id/screenings', 'gp', (c) => {
      this.ownVisit(c, c.params['id']);
      return this.db.data.screenings.filter((s) => s.visitId === c.params['id']);
    });
    this.on('POST', '/visits/:id/screenings', 'gp', (c) =>
      this.db.write((d) => {
        const v = this.ownVisit(c, c.params['id']);
        if (v.status === 'closed') throw new MockError(409, 'visit_closed', 'This visit is closed and read-only.');
        const p = this.ownPatient(c, v.patientId);
        const wanted: Disease[] = (c.body.diseases ?? []).filter((x: Disease) => DISEASES.includes(x));
        const notReady = wanted.filter((dz) => readinessFor(dz, v.values, p.sex).state !== 'ready');
        if (notReady.length) throw new MockError(422, 'not_ready', `Missing values for: ${notReady.join(', ')}.`, { diseases: notReady });
        return wanted.map((dz) => {
          // Re-running replaces this visit's previous result for that disease.
          d.screenings = d.screenings.filter((s) => !(s.visitId === v.id && s.disease === dz));
          const ids = { id: uid('scr'), visitId: v.id, patientId: p.id };
          const guide = dz === 'diabetes' && p.sex === 'male' ? guidelineCheck(v.values) : null;
          const s = guide
            ? { ...guide, ...ids, createdAt: now(), action: null, actionNote: null }
            : toScreening(predict(dz, v.values, ageAt(p.dateOfBirth), p.sex), dz, ids, now());
          d.screenings.push(s);
          return s;
        });
      }),
    );
    this.on('PUT', '/screenings/:id', 'gp', (c) =>
      this.db.write((d) => {
        const s = d.screenings.find((x) => x.id === c.params['id']);
        if (!s) throw new MockError(404, 'not_found', 'Result not found.');
        this.ownPatient(c, s.patientId);
        if ('action' in c.body) s.action = c.body.action;
        if ('actionNote' in c.body) s.actionNote = c.body.actionNote;
        return s;
      }),
    );
    this.on('GET', '/patients/:id/screenings', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return this.db.data.screenings.filter((s) => s.patientId === c.params['id']).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });

    // ---- referrals
    this.on('GET', '/referrals', 'gp', (c) => {
      const status = c.query.get('status');
      const q = (c.query.get('q') ?? '').toLowerCase();
      const patientId = c.query.get('patientId');
      const d = this.db.data;
      const items = d.referrals
        .filter((r) => r.gpId === c.user!.id)
        .filter((r) => !status || r.status === status)
        .filter((r) => !patientId || r.patientId === patientId)
        .map((r) => {
          const p = d.patients.find((x) => x.id === r.patientId);
          return { ...r, patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown patient', patientFileNumber: p?.fileNumber ?? '' };
        })
        .filter((r) => !q || r.patientName.toLowerCase().includes(q) || r.specialty.includes(q) || r.patientFileNumber.toLowerCase().includes(q))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return this.page(items, c.query, 10);
    });
    this.on('POST', '/referrals', 'gp', (c) =>
      this.db.write((d) => {
        this.ownPatient(c, c.body.patientId);
        const r: Referral = {
          id: uid('ref'), patientId: c.body.patientId, gpId: c.user!.id, screeningId: c.body.screeningId ?? null,
          specialty: c.body.specialty, letterText: c.body.letterText ?? '', status: 'draft',
          createdAt: now(), updatedAt: now(), sentAt: null, answeredAt: null,
        };
        d.referrals.push(r);
        return r;
      }),
    );
    this.on('GET', '/referrals/:id', 'gp', (c) => {
      const d = this.db.data;
      const r = d.referrals.find((x) => x.id === c.params['id'] && x.gpId === c.user!.id);
      if (!r) throw new MockError(404, 'not_found', 'Referral not found.');
      const p = d.patients.find((x) => x.id === r.patientId);
      return { ...r, patientName: p ? `${p.firstName} ${p.lastName}` : '', patientFileNumber: p?.fileNumber ?? '' };
    });
    this.on('PUT', '/referrals/:id', 'gp', (c) =>
      this.db.write((d) => {
        const r = d.referrals.find((x) => x.id === c.params['id'] && x.gpId === c.user!.id);
        if (!r) throw new MockError(404, 'not_found', 'Referral not found.');
        if (r.status !== 'draft' && ('letterText' in c.body || 'specialty' in c.body)) {
          throw new MockError(409, 'not_draft', 'Only draft referrals can be edited.');
        }
        if ('letterText' in c.body) r.letterText = c.body.letterText;
        if ('specialty' in c.body) r.specialty = c.body.specialty;
        if (c.body.status && c.body.status !== r.status) {
          r.status = c.body.status;
          if (r.status === 'sent') r.sentAt = now();
          if (r.status === 'answered') r.answeredAt = now();
        }
        r.updatedAt = now();
        return r;
      }),
    );

    // ---- notes
    this.on('GET', '/patients/:id/notes', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return this.db.data.notes.filter((n) => n.patientId === c.params['id']).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    this.on('POST', '/patients/:id/notes', 'gp', (c) =>
      this.db.write((d) => {
        this.ownPatient(c, c.params['id']);
        const text = String(c.body.text ?? '').trim();
        if (!text) throw new MockError(400, 'validation', 'The note is empty.');
        const n: Note = { id: uid('note'), patientId: c.params['id'], authorId: c.user!.id, text, createdAt: now(), updatedAt: now() };
        d.notes.push(n);
        return n;
      }),
    );
    this.on('PUT', '/notes/:id', 'gp', (c) =>
      this.db.write((d) => {
        const n = d.notes.find((x) => x.id === c.params['id']);
        if (!n || n.authorId !== c.user!.id) throw new MockError(404, 'not_found', 'Note not found.');
        n.text = String(c.body.text ?? n.text);
        n.updatedAt = now();
        return n;
      }),
    );

    // ---- follow-ups
    this.on('GET', '/follow-ups', 'gp', (c) => {
      const d = this.db.data;
      const mine = new Set(d.patients.filter((p) => p.gpId === c.user!.id && !p.deleted).map((p) => p.id));
      const names = new Map(d.patients.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
      return d.followUps
        .filter((f) => mine.has(f.patientId) && (c.query.get('done') === null || String(f.done) === c.query.get('done')))
        .map((f) => ({ ...f, patientName: names.get(f.patientId) ?? '' }))
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    });
    this.on('GET', '/patients/:id/follow-ups', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return this.db.data.followUps.filter((f) => f.patientId === c.params['id']);
    });
    this.on('POST', '/patients/:id/follow-ups', 'gp', (c) =>
      this.db.write((d) => {
        this.ownPatient(c, c.params['id']);
        const f: FollowUp = {
          id: uid('fu'), patientId: c.params['id'], type: c.body.type ?? 'test', label: c.body.label, fields: c.body.fields ?? [],
          dueDate: c.body.dueDate ?? null, done: false, createdAt: now(), screeningId: c.body.screeningId ?? null,
        };
        d.followUps.push(f);
        return f;
      }),
    );
    this.on('PUT', '/follow-ups/:id', 'gp', (c) =>
      this.db.write((d) => {
        const f = d.followUps.find((x) => x.id === c.params['id']);
        if (!f) throw new MockError(404, 'not_found', 'Follow-up not found.');
        this.ownPatient(c, f.patientId);
        for (const k of ['label', 'dueDate', 'done'] as const) if (k in c.body) (f as any)[k] = c.body[k];
        return f;
      }),
    );

    // ---- admin (no medical data)
    this.on('GET', '/admin/users', 'admin', () =>
      this.db.data.users.map((u) => ({
        id: u.id, email: u.email, role: u.role, firstName: u.firstName, lastName: u.lastName, title: u.title,
        practiceName: u.practiceName, active: u.active, mustChangePassword: u.mustChangePassword, createdAt: u.createdAt,
        lastSignInAt: this.db.data.loginEvents.filter((e) => e.userId === u.id && e.success).at(-1)?.timestamp ?? null,
      })),
    );
    this.on('POST', '/admin/users', 'admin', (c) =>
      this.db.write((d) => {
        const email = String(c.body.email ?? '').trim().toLowerCase();
        if (!email || !c.body.firstName || !c.body.lastName) throw new MockError(400, 'validation', 'Email, first name and last name are required.');
        if (d.users.some((u) => u.email === email)) throw new MockError(409, 'email_taken', 'An account with this email already exists.');
        const temporaryPassword = tempPassword();
        const u: User = {
          id: uid('u'), email, role: 'gp', firstName: c.body.firstName, lastName: c.body.lastName, title: 'Dr.',
          specialty: 'General practice', practiceName: c.body.practiceName ?? '', practiceAddress: '', signatureDataUrl: null,
          active: true, mustChangePassword: true,
          preferences: { theme: 'light', glucoseUnit: 'mg/dL', creatinineUnit: 'mg/dL', dateFormat: 'dd MMM yyyy' },
          createdAt: now(),
        };
        const salt = uid('salt');
        d.users.push(u);
        d.credentials[u.id] = { salt, hash: hashPassword(temporaryPassword, salt) };
        return { user: u, temporaryPassword };
      }),
    );
    this.on('PUT', '/admin/users/:id', 'admin', (c) =>
      this.db.write((d) => {
        const u = d.users.find((x) => x.id === c.params['id']);
        if (!u) throw new MockError(404, 'not_found', 'Account not found.');
        if (u.id === c.user!.id && c.body.active === false) throw new MockError(400, 'self', 'You cannot deactivate your own account.');
        let temporaryPassword: string | null = null;
        if (typeof c.body.active === 'boolean') {
          u.active = c.body.active;
          if (!u.active) d.sessions.filter((s) => s.userId === u.id && !s.revokedAt).forEach((s) => (s.revokedAt = now()));
        }
        if (c.body.resetPassword) {
          temporaryPassword = tempPassword();
          const salt = uid('salt');
          d.credentials[u.id] = { salt, hash: hashPassword(temporaryPassword, salt) };
          u.mustChangePassword = true;
          d.locks[u.id] = { failed: 0, lockedUntil: null };
          d.sessions.filter((s) => s.userId === u.id && !s.revokedAt).forEach((s) => (s.revokedAt = now()));
        }
        return { user: u, temporaryPassword };
      }),
    );

    // ---- documents (mock: a sample lab report stands in for the uploaded file)
    this.on('POST', '/visits/:id/import', 'gp', (c) => {
      this.ownVisit(c, c.params['id']);
      return sampleExtraction(false);
    });
    this.on('POST', '/patients/import', 'gp', () => sampleExtraction(true));
    this.on('GET', '/patients/:id/documents', 'gp', (c) => {
      this.ownPatient(c, c.params['id']);
      return (((this.db.data as any).documentEvents ?? []) as DocumentEvent[])
        .filter((e) => e.patientId === c.params['id']).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });

    // ---- mock only: reset demo data
    this.on('POST', '/_mock/reset', 'none', () => {
      this.db.reset();
      return { ok: true };
    });
  }
}

/** The demo's stand-in for a document read by the ML service: a photographed lab report. */
function sampleExtraction(newPatient: boolean): Extraction {
  const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const v = (value: number, line: string, confidence = 0.9, convertedFrom?: string) =>
    ({ value, unit: '', confidence, sourceText: line, measuredAt: day, ...(convertedFrom ? { convertedFrom } : {}) });
  return {
    source: 'ocr', document: null, documentName: newPatient ? 'lab-report-new-patient.jpg' : 'lab-report-photo.jpg',
    patient: newPatient ? { firstName: 'Karim', lastName: 'Hamdi', dateOfBirth: '1962-03-03', sex: 'male', fileNumber: 'F-2210' } : null,
    collectedAt: day,
    values: {
      fasting_glucose: v(133.3, 'Fasting blood glucose 7.4 mmoVL 3.9-6.1 H', 0.89, 'mmol/L'),
      hba1c: v(6.9, 'HbAïc 69 % 40-56 H', 0.6),
      haemoglobin: v(12.8, 'Haemoglobin 128 g/L 130-170 H', 0.85, 'g/L'),
      serum_creatinine: v(1.9, 'Serum creatinine 168 pmolL 62-106 H', 0.87, 'µmol/L'),
      urine_sg: v(1.02, 'Specific gravity 1.020 1.005 - 1.030', 0.92),
      urine_albumin: v(1, 'Albumin 1+ negative H', 0.91),
      total_bilirubin: v(0.9, 'Total bilirubin 0.9 mg/dL 0.1-1.2', 0.88),
      direct_bilirubin: v(0.2, 'Direct bilirubin 0.2 mg/dL 0.00 - 0.30', 0.84),
      alk_phos: v(110, 'Alkaline phosphatase 110 IUL 44-147', 0.88),
      alt: v(48, 'ALT (SGPT) 48 IU/L 7-56', 0.89),
      ast: v(41, 'AST (SGOT) 41 IU/L 10-40 H', 0.83),
      total_proteins: v(7.2, 'Total proteins 72 g/l 60 - 83', 0.91, 'g/L'),
      albumin: v(4.1, 'Albumin 41 g/l 35-50', 0.87, 'g/L'),
      cholesterol: v(231, 'Total cholesterol 2.31 g/L < 2.00 H', 0.91, 'g/L'),
    },
    warnings: [
      'Read with OCR: check every value against the document before accepting it.',
      'HbA1c: read as 69, which is not possible; Prism suggests 6.9 % (a missing decimal point). Check it.',
    ],
    match: null,
  };
}

function tempPassword(): string {
  const words = ['Lavender', 'Paper', 'Coral', 'Plum', 'Cream', 'Fold'];
  return `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(1000 + Math.random() * 9000)}-${Math.random().toString(36).slice(2, 5)}`;
}
