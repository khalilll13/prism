// Shapes shared by the real backend contract (section 7/8 of the spec) and the mock API.
import { Disease, RiskLevel } from '../config';
import { ThemePreference } from '../theme/theme.service';

export type Role = 'gp' | 'admin';

export interface UserPreferences {
  theme: ThemePreference;
  glucoseUnit: 'mg/dL' | 'mmol/L';
  creatinineUnit: 'mg/dL' | 'µmol/L';
  dateFormat: 'dd MMM yyyy' | 'dd/MM/yyyy' | 'yyyy-MM-dd';
}

export interface User {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  lastName: string;
  title: string; // "Dr." for GPs
  specialty: string;
  practiceName: string;
  practiceAddress: string;
  signatureDataUrl: string | null;
  active: boolean;
  mustChangePassword: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: User;
}

export interface LoginEvent {
  id: string;
  userId: string;
  timestamp: string;
  success: boolean;
  failureReason: 'bad_password' | 'locked' | 'deactivated' | null;
  ip: string;
  userAgent: string;
  browser: string;
  device: string;
  location: string | null;
  sessionId: string | null;
  current?: boolean;
}

export interface Session {
  id: string;
  userId: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string;
  browser: string;
  device: string;
  location: string | null;
  revokedAt: string | null;
  current?: boolean;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

// ---------- clinical ----------

export type Sex = 'female' | 'male';

export interface Patient {
  id: string;
  gpId: string;
  fileNumber: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string; // yyyy-MM-dd
  sex: Sex;
  phone: string;
  email: string;
  address: string;
  allergies: string;
  familyHistory: string;
  notes: string;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  lastVisitAt: string | null;
}

export type FieldValue = number | string | boolean;

export interface MeasuredValue {
  value: FieldValue;
  measuredAt: string; // ISO date the value was measured
}

export type VisitValues = Partial<Record<string, MeasuredValue>>;

export interface Visit {
  id: string;
  patientId: string;
  gpId: string;
  startedAt: string;
  closedAt: string | null;
  status: 'open' | 'closed';
  values: VisitValues;
  updatedAt: string;
}

export interface ScreeningReason {
  feature: string;
  label: string;
  direction: 'up' | 'down';
  weight: number;
}

export type ScreeningAction = 'referred' | 'noted' | 'test_ordered' | 'dismissed';

export interface TopCondition {
  label: string;
  probability: number;
}

export interface Screening {
  id: string;
  visitId: string;
  patientId: string;
  disease: Disease;
  /** 'model': a trained model; 'guideline': the ADA thresholds (diabetes, men). */
  kind: 'model' | 'guideline';
  /** Estimated risk (0–1). Null for a guideline check. Skin: probability of the most likely condition. */
  probability: number | null;
  /** Null for skin, which shows the most likely condition instead of a risk level. */
  level: RiskLevel | null;
  /** All factors, strongest first. The result card shows the first three. */
  reasons: ScreeningReason[];
  /** Skin only: "Most likely: psoriasis". */
  detail: string | null;
  /** Skin only: the three most likely conditions. */
  topConditions?: TopCondition[] | null;
  /** Skin only: what the card suggests (a dermatology referral). */
  suggestion?: string | null;
  suggestRefer?: boolean | null;
  /** Optional values left empty: a typical value was used for them. */
  filledWithTypical?: string[] | null;
  /** Diabetes for men: "Prism's diabetes model was trained on women only." */
  note?: string | null;
  /** Kept for history and the report; never displayed. */
  modelVersion: string;
  createdAt: string;
  action: ScreeningAction | null;
  actionNote: string | null;
}

export type Readiness =
  | { disease: Disease; state: 'ready'; missing: []; anyOf?: boolean }
  | { disease: Disease; state: 'missing'; missing: string[]; anyOf?: boolean }
  | { disease: Disease; state: 'not_started'; missing: string[]; anyOf?: boolean };

export type Specialty = 'cardiology' | 'endocrinology' | 'nephrology' | 'hepatology' | 'dermatology';

export interface Referral {
  id: string;
  patientId: string;
  gpId: string;
  screeningId: string | null;
  specialty: Specialty;
  letterText: string;
  status: 'draft' | 'sent' | 'answered';
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  answeredAt: string | null;
}

export interface Note {
  id: string;
  patientId: string;
  authorId: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUp {
  id: string;
  patientId: string;
  type: 'test' | 'recall';
  label: string;
  /** Field keys this test will fill in (for "tests ordered but not entered"). */
  fields: string[];
  dueDate: string | null;
  done: boolean;
  createdAt: string;
  screeningId: string | null;
}

// ---------- documents ----------

/** A value found in a document, for the GP to review. */
export interface FoundValue {
  value: FieldValue;
  unit: string;
  /** 0–1. 1 for Prism's own data; OCR gives less. */
  confidence: number;
  /** The line of the document the value was read from. */
  sourceText: string;
  measuredAt: string | null;
  /** The unit on the document, when Prism converted the value (e.g. µmol/L). */
  convertedFrom?: string;
}

export interface Extraction {
  /** prism: the PDF's attached data; prism-qr: its QR code; pdf-text: a lab's PDF; ocr: a photo or scan. */
  source: 'prism' | 'prism-qr' | 'pdf-text' | 'ocr';
  document: string | null;
  documentName: string;
  patient: Partial<Pick<Patient, 'firstName' | 'lastName' | 'dateOfBirth' | 'sex' | 'fileNumber'>> | null;
  collectedAt: string | null;
  values: Record<string, FoundValue>;
  warnings: string[];
  /** Import from the patient list: an existing patient the document is about. */
  match?: (Pick<Patient, 'id' | 'firstName' | 'lastName' | 'fileNumber' | 'dateOfBirth' | 'sex'>) | null;
  /** Import in a visit: the document seems to be about another patient. */
  otherPatient?: boolean;
}

/** Written with reviewed values, so the import appears in the patient's history. */
export interface ImportInfo {
  documentName: string;
  source: Extraction['source'];
  accepted: number;
  discarded: number;
}

export interface DocumentEvent {
  id: string;
  patientId: string;
  visitId: string | null;
  userId: string;
  userName: string;
  createdAt: string;
  kind: 'import' | 'export';
  documentName: string;
  detail: string | null;
}
