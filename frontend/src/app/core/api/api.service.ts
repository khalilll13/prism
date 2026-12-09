import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Disease } from '../config';
import { apiUrl } from './api';
import {
  DocumentEvent, Extraction, FollowUp, ImportInfo, LoginEvent, Note, Page, Patient, Readiness, Referral, Role, Screening, ScreeningAction, Session, Specialty,
  User, UserPreferences, Visit, VisitValues,
} from './models';

export interface PatientRow extends Patient {
  age: number;
  hasHighRisk: boolean;
}
export interface ReferralRow extends Referral {
  patientName: string;
  patientFileNumber: string;
}
export interface FollowUpRow extends FollowUp {
  patientName: string;
}
export interface TodayVisit extends Visit {
  patientName: string;
  patientFileNumber: string;
}
export interface UnactionedScreening extends Screening {
  patientName: string;
}
export interface AdminUser {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  lastName: string;
  title: string;
  practiceName: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}
export interface PatientQuery {
  q?: string;
  sex?: string;
  ageMin?: number | null;
  ageMax?: number | null;
  highRisk?: boolean;
  sort?: 'name' | 'lastVisit' | 'recent';
  page?: number;
  size?: number;
}

function params(obj: Record<string, unknown>): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p = p.set(k, String(v));
  }
  return p;
}

function form(file: File): FormData {
  const data = new FormData();
  data.append('file', file, file.name);
  return data;
}

/** Typed client for the backend contract (spec section 7). Same calls in mock and real mode. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private get<T>(path: string, query: Record<string, unknown> = {}) {
    return firstValueFrom(this.http.get<T>(apiUrl(path), { params: params(query) }));
  }
  private post<T>(path: string, body: unknown = {}) {
    return firstValueFrom(this.http.post<T>(apiUrl(path), body));
  }
  private put<T>(path: string, body: unknown) {
    return firstValueFrom(this.http.put<T>(apiUrl(path), body));
  }
  private del<T>(path: string) {
    return firstValueFrom(this.http.delete<T>(apiUrl(path)));
  }

  // me
  me = () => this.get<User>('/me');
  updateMe = (body: Partial<User> & { preferences?: Partial<UserPreferences> }) => this.put<User>('/me', body);
  loginHistory = (q: { page?: number; size?: number; result?: string; from?: string; to?: string }) =>
    this.get<Page<LoginEvent>>('/me/login-history', q);
  sessions = () => this.get<Session[]>('/me/sessions');
  signOutOthers = () => this.del<{ signedOut: number }>('/me/sessions/others');

  // patients
  patients = (q: PatientQuery) => this.get<Page<PatientRow>>('/patients', q as Record<string, unknown>);
  patient = (id: string) => this.get<PatientRow>(`/patients/${id}`);
  createPatient = (body: Partial<Patient>) => this.post<PatientRow>('/patients', body);
  updatePatient = (id: string, body: Partial<Patient>) => this.put<PatientRow>(`/patients/${id}`, body);
  deletePatient = (id: string) => this.del<void>(`/patients/${id}`);
  latestValues = (id: string) => this.get<VisitValues>(`/patients/${id}/latest-values`);

  // visits
  visits = (patientId: string) => this.get<Visit[]>(`/patients/${patientId}/visits`);
  startVisit = (patientId: string) => this.post<Visit>(`/patients/${patientId}/visits`);
  visit = (id: string) => this.get<Visit>(`/visits/${id}`);
  saveVisit = (id: string, values: VisitValues, imported?: ImportInfo) =>
    this.put<Visit>(`/visits/${id}`, imported ? { values, import: imported } : { values });
  closeVisit = (id: string) => this.post<Visit>(`/visits/${id}/close`);
  readiness = (id: string) => this.get<Readiness[]>(`/visits/${id}/readiness`);
  visitScreenings = (id: string) => this.get<Screening[]>(`/visits/${id}/screenings`);
  runScreenings = (id: string, diseases: Disease[]) => this.post<Screening[]>(`/visits/${id}/screenings`, { diseases });
  todayVisits = () => this.get<TodayVisit[]>('/visits/today');

  // screenings
  patientScreenings = (patientId: string) => this.get<Screening[]>(`/patients/${patientId}/screenings`);
  setScreeningAction = (id: string, action: ScreeningAction | null, actionNote: string | null = null) =>
    this.put<Screening>(`/screenings/${id}`, { action, actionNote });
  unactionedHighRisk = () => this.get<UnactionedScreening[]>('/screenings/unactioned');

  // referrals
  referrals = (q: { status?: string; q?: string; patientId?: string; page?: number; size?: number }) =>
    this.get<Page<ReferralRow>>('/referrals', q);
  referral = (id: string) => this.get<ReferralRow>(`/referrals/${id}`);
  createReferral = (body: { patientId: string; screeningId: string | null; specialty: Specialty; letterText: string }) =>
    this.post<Referral>('/referrals', body);
  updateReferral = (id: string, body: Partial<Pick<Referral, 'letterText' | 'specialty' | 'status'>>) =>
    this.put<Referral>(`/referrals/${id}`, body);

  // notes
  notes = (patientId: string) => this.get<Note[]>(`/patients/${patientId}/notes`);
  addNote = (patientId: string, text: string) => this.post<Note>(`/patients/${patientId}/notes`, { text });
  updateNote = (id: string, text: string) => this.put<Note>(`/notes/${id}`, { text });

  // follow-ups
  followUps = (done?: boolean) => this.get<FollowUpRow[]>('/follow-ups', done === undefined ? {} : { done: String(done) });
  patientFollowUps = (patientId: string) => this.get<FollowUp[]>(`/patients/${patientId}/follow-ups`);
  addFollowUp = (patientId: string, body: Partial<FollowUp>) => this.post<FollowUp>(`/patients/${patientId}/follow-ups`, body);
  updateFollowUp = (id: string, body: Partial<FollowUp>) => this.put<FollowUp>(`/follow-ups/${id}`, body);

  // documents: the file is read, the values come back for review; nothing is saved until the GP confirms
  importIntoVisit = (visitId: string, file: File) => this.post<Extraction>(`/visits/${visitId}/import`, form(file));
  importForNewPatient = (file: File) => this.post<Extraction>('/patients/import', form(file));
  patientDocuments = (patientId: string) => this.get<DocumentEvent[]>(`/patients/${patientId}/documents`);
  /** The visit summary PDF and its file name. */
  exportVisit = async (visitId: string) => {
    const res = await firstValueFrom(this.http.get(apiUrl(`/visits/${visitId}/export`), { observe: 'response', responseType: 'blob' }));
    const header = res.headers.get('Content-Disposition') ?? '';
    const name = /filename="?([^";]+)"?/.exec(header)?.[1] ?? 'Prism-visit.pdf';
    return { blob: res.body!, name };
  };

  // admin
  adminUsers = () => this.get<AdminUser[]>('/admin/users');
  createUser = (body: { email: string; firstName: string; lastName: string; practiceName?: string }) =>
    this.post<{ user: User; temporaryPassword: string }>('/admin/users', body);
  updateUser = (id: string, body: { active?: boolean; resetPassword?: boolean }) =>
    this.put<{ user: User; temporaryPassword: string | null }>(`/admin/users/${id}`, body);
}
