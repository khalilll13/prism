// Demo seed: 1 admin, 2 GPs, 15 patients per GP with 1–4 past visits, screenings,
// referrals, notes, follow-ups and a realistic login history (with two failed attempts).
// Generated deterministically, with dates relative to the moment it is seeded.
import { DISEASES, Disease, RiskLevel } from '../config';
import {
  FollowUp, LoginEvent, MeasuredValue, Note, Patient, Referral, Screening, ScreeningAction, Session, Sex,
  Specialty, User, UserPreferences, Visit, VisitValues,
} from '../api/models';
import { ageAt, readinessFor } from '../clinical/derived';
import { SCREENING_INPUTS, SKIN_SIGNS } from '../clinical/fields';
import type { MockData } from './mock-db';
import { guidelineCheck, predict, toScreening } from './mock-predictor';
import { hashPassword, mulberry32 } from './mock-utils';

export const DEMO_PASSWORD = 'Demo-2026!';
export const DEMO_ACCOUNTS = [
  { email: 'amira.bensalah@clinic.test', role: 'GP', note: 'Main demo account' },
  { email: 'youssef.trabelsi@clinic.test', role: 'GP', note: 'Password was reset: must choose a new one' },
  { email: 'admin@clinic.test', role: 'Admin', note: '' },
];

const DAY = 86_400_000;
const PREFS: UserPreferences = { theme: 'light', glucoseUnit: 'mg/dL', creatinineUnit: 'mg/dL', dateFormat: 'dd MMM yyyy' };

const UA = {
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  androidFx: 'Mozilla/5.0 (Android 14; Mobile; rv:144.0) Gecko/144.0 Firefox/144.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
};
const PLACES = {
  practice: { ip: '196.203.44.17', location: 'Ariana, Tunisia' },
  home: { ip: '41.226.19.88', location: 'Tunis, Tunisia' },
  unknown: { ip: '102.157.81.9', location: 'Sfax, Tunisia' },
  admin: { ip: '196.203.44.20', location: 'Ariana, Tunisia' },
};

const FEMALE = ['Amel', 'Sonia', 'Rim', 'Meriem', 'Nadia', 'Ines', 'Hela', 'Salma', 'Fatma', 'Olfa', 'Sarra', 'Mouna', 'Leila', 'Asma', 'Khadija', 'Yosra'];
const MALE = ['Karim', 'Hichem', 'Mehdi', 'Sami', 'Walid', 'Anis', 'Mourad', 'Nabil', 'Riadh', 'Slim', 'Hatem', 'Bilel', 'Fares', 'Moez', 'Tarek', 'Ali'];
const LAST = ['Gharbi', 'Jaziri', 'Mabrouk', 'Hamdi', 'Ayari', 'Chaabane', 'Dridi', 'Zouari', 'Belhaj', 'Mejri', 'Karoui', 'Ferchichi', 'Saidi', 'Bouazizi', 'Riahi', 'Khelifi', 'Masmoudi', 'Ben Amor', 'Sassi', 'Jebali'];
const STREETS = ['Rue de Marseille', 'Avenue Habib Bourguiba', 'Rue Ibn Khaldoun', 'Avenue de la Liberté', 'Rue de Palestine', 'Avenue Hédi Nouira', 'Rue du Lac Biwa'];
const CITIES = ['Ariana', 'La Marsa', 'Tunis', 'El Menzah', 'Raoued', 'La Soukra'];
const ALLERGIES = ['', '', '', 'Penicillin', 'None known', 'Aspirin (rash)', '', 'Iodine contrast', ''];
const FAMILY = ['', 'Father: type 2 diabetes', 'Mother: hypertension', 'Brother: myocardial infarction at 52', '', 'Mother: psoriasis', 'Father: chronic kidney disease', ''];

const SPECIALTY_FOR: Record<Disease, Specialty> = {
  heart: 'cardiology', diabetes: 'endocrinology', kidney: 'nephrology', liver: 'hepatology', skin: 'dermatology',
};

/**
 * Results from the real models, used when the backend's demo data is made (prism-app/tools/make-seed.ts).
 * Returns null when it has no result for these values yet; the mock rule is used then.
 */
export type RealPredictor = (disease: Disease, values: VisitValues, age: number, sex: Sex) =>
  Omit<Screening, 'id' | 'visitId' | 'patientId' | 'createdAt' | 'action' | 'actionNote'> | null;

export function buildSeed(now: Date, real?: RealPredictor): MockData {
  const rnd = mulberry32(20261126);
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  const chance = (p: number) => rnd() < p;
  const gauss = (mu: number, sd: number) => mu + sd * ((rnd() + rnd() + rnd() - 1.5) / 0.5);
  const round = (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
  const iso = (t: number) => new Date(t).toISOString();
  const nowT = now.getTime();
  let n = 0;
  const id = (p: string) => `${p}_${(++n).toString(36).padStart(4, '0')}`;

  /** A working-day time `daysAgo` days back, at hh:mm. */
  const at = (daysAgo: number, hh: number, mm: number) => {
    const d = new Date(nowT - daysAgo * DAY);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  };

  // ---------- users ----------
  const mkUser = (u: Partial<User> & Pick<User, 'id' | 'email' | 'role' | 'firstName' | 'lastName'>, createdDaysAgo: number): User => ({
    title: u.role === 'gp' ? 'Dr.' : '',
    specialty: u.role === 'gp' ? 'General practice' : '',
    practiceName: '',
    practiceAddress: '',
    signatureDataUrl: null,
    active: true,
    mustChangePassword: false,
    preferences: { ...PREFS },
    createdAt: iso(nowT - createdDaysAgo * DAY),
    ...u,
  });
  const users: User[] = [
    mkUser({ id: 'u_admin', email: 'admin@clinic.test', role: 'admin', firstName: 'Sana', lastName: 'Admin' }, 200),
    mkUser({
      id: 'u_gp1', email: 'amira.bensalah@clinic.test', role: 'gp', firstName: 'Amira', lastName: 'Ben Salah',
      practiceName: 'Cabinet Ben Salah — General Practice', practiceAddress: '14 Rue Ibn Khaldoun, 2080 Ariana, Tunisia',
    }, 180),
    mkUser({
      id: 'u_gp2', email: 'youssef.trabelsi@clinic.test', role: 'gp', firstName: 'Youssef', lastName: 'Trabelsi',
      practiceName: 'Cabinet Trabelsi', practiceAddress: '3 Avenue Hédi Nouira, 2037 El Menzah, Tunisia',
      // The admin reset this password yesterday: next sign-in must replace the temporary one.
      mustChangePassword: true,
    }, 160),
  ];
  const credentials: MockData['credentials'] = {};
  users.forEach((u, i) => {
    const salt = `s${i}${u.id}`;
    credentials[u.id] = { salt, hash: hashPassword(DEMO_PASSWORD, salt) };
  });

  // ---------- login history and sessions ----------
  const loginEvents: LoginEvent[] = [];
  const sessions: Session[] = [];
  const event = (
    userId: string, t: number, ua: keyof typeof UA, place: keyof typeof PLACES, success: boolean, sessionId: string | null,
  ) => {
    const browsers: Record<keyof typeof UA, [string, string]> = {
      winChrome: ['Chrome 141', 'Windows computer'], ipad: ['Safari 18', 'iPad'],
      androidFx: ['Firefox 144', 'Android phone'], macSafari: ['Safari 18', 'Mac'],
    };
    loginEvents.push({
      id: id('le'), userId, timestamp: iso(t), success, failureReason: success ? null : 'bad_password',
      ip: PLACES[place].ip, userAgent: UA[ua], browser: browsers[ua][0], device: browsers[ua][1],
      location: PLACES[place].location, sessionId,
    });
  };
  const session = (userId: string, t: number, ua: keyof typeof UA, place: keyof typeof PLACES, lastSeen: number, revoked: number | null) => {
    const s: Session = {
      id: id('ses'), userId, createdAt: iso(t), lastSeenAt: iso(lastSeen),
      ip: PLACES[place].ip, browser: ua === 'winChrome' ? 'Chrome 141' : ua === 'ipad' ? 'Safari 18' : ua === 'macSafari' ? 'Safari 18' : 'Firefox 144',
      device: ua === 'winChrome' ? 'Windows computer' : ua === 'ipad' ? 'iPad' : ua === 'macSafari' ? 'Mac' : 'Android phone',
      location: PLACES[place].location, revokedAt: revoked === null ? null : iso(revoked),
    };
    sessions.push(s);
    return s.id;
  };

  // GP1: practice desktop on weekday mornings, iPad some evenings.
  for (let d = 80; d >= 1; d--) {
    const day = new Date(nowT - d * DAY).getDay();
    if (day === 0) continue;
    if (day !== 6) {
      const t = at(d, 8, 10 + Math.floor(rnd() * 35));
      if (d === 24) event('u_gp1', t - 40_000, 'winChrome', 'practice', false, null); // typo, first failed attempt
      const sid = session('u_gp1', t, 'winChrome', 'practice', t + 9 * 3600_000, t + 10 * 3600_000);
      event('u_gp1', t, 'winChrome', 'practice', true, sid);
    }
    if (d % 4 === 2) {
      const t = at(d, 20, 30 + Math.floor(rnd() * 25));
      const active = d === 2;
      const sid = session('u_gp1', t, 'ipad', 'home', active ? at(1, 21, 40) : t + 40 * 60_000, active ? null : t + 3600_000);
      event('u_gp1', t, 'ipad', 'home', true, sid);
    }
  }
  // The most recent practice-desktop session is still open (shown under "Other sessions").
  const desk = sessions.filter((s) => s.userId === 'u_gp1' && s.device === 'Windows computer').at(-1);
  if (desk) desk.revokedAt = null;
  // Most recent event: a failed attempt from an unknown phone last night (second failed attempt).
  event('u_gp1', at(1, 23, 14), 'androidFx', 'unknown', false, null);

  // GP2: used a Mac until the password reset yesterday.
  for (const d of [60, 45, 31, 17, 9]) {
    const t = at(d, 14, 20);
    event('u_gp2', t, 'macSafari', 'home', true, session('u_gp2', t, 'macSafari', 'home', t + 2 * 3600_000, t + 2 * 3600_000));
  }

  // Admin: a few sign-ins.
  for (const d of [40, 26, 12, 5]) {
    const t = at(d, 9, 5);
    event('u_admin', t, 'macSafari', 'admin', true, session('u_admin', t, 'macSafari', 'admin', t + 3600_000, t + 3600_000));
  }

  // ---------- patients, visits, screenings ----------
  const patients: Patient[] = [];
  const visits: Visit[] = [];
  const screenings: Screening[] = [];
  const referrals: Referral[] = [];
  const notes: Note[] = [];
  const followUps: FollowUp[] = [];
  let fileNumber = 1040;

  for (const gp of users.filter((u) => u.role === 'gp')) {
    const gpName = `Dr. ${gp.firstName} ${gp.lastName}`;
    for (let i = 0; i < 15; i++) {
      const sex: Sex = chance(0.5) ? 'female' : 'male';
      const first = sex === 'female' ? pick(FEMALE) : pick(MALE);
      const last = pick(LAST);
      const age = Math.round(28 + rnd() * 50);
      const dob = new Date(nowT - age * 365.25 * DAY - rnd() * 300 * DAY);
      const dobStr = dob.toISOString().slice(0, 10);
      // Risk profile 0/1/2 per disease, so values (and results) tell a coherent story.
      const r: Record<Disease, number> = {
        heart: weighted([0.66, 0.24, 0.1]), diabetes: weighted([0.6, 0.28, 0.12]), kidney: weighted([0.72, 0.19, 0.09]),
        liver: weighted([0.78, 0.15, 0.07]), skin: weighted([0.78, 0.14, 0.08]),
      };
      const patientId = id('pat');
      const created = nowT - (300 + rnd() * 400) * DAY;
      const p: Patient = {
        id: patientId, gpId: gp.id, fileNumber: `F-${++fileNumber}`, firstName: first, lastName: last,
        dateOfBirth: dobStr, sex,
        phone: `+216 ${pick(['20', '22', '25', '50', '55', '98'])} ${String(Math.floor(rnd() * 900 + 100))} ${String(Math.floor(rnd() * 900 + 100))}`,
        email: chance(0.7) ? `${first}.${last}`.toLowerCase().replace(/\s+/g, '') + '@mail.test' : '',
        address: `${Math.floor(rnd() * 80 + 1)} ${pick(STREETS)}, ${pick(CITIES)}`,
        allergies: pick(ALLERGIES), familyHistory: pick(FAMILY), notes: '', deleted: false,
        createdAt: iso(created), updatedAt: iso(created), lastOpenedAt: null, lastVisitAt: null,
      };
      patients.push(p);

      // Visits: 1–4, spaced months apart; a few open "today" for GP1.
      const visitCount = 1 + Math.floor(rnd() * 4);
      const todayVisit = gp.id === 'u_gp1' && (i === 0 || i === 3);
      const lastDaysAgo = todayVisit ? 0 : Math.floor(3 + rnd() * 70);
      let carried: VisitValues = {};
      const drift = { heart: 0, diabetes: 0, kidney: 0, liver: 0, skin: 0 };
      for (let v = visitCount - 1; v >= 0; v--) {
        const daysAgo = lastDaysAgo + v * Math.floor(80 + rnd() * 70);
        const isOpen = todayVisit && v === 0;
        const start = isOpen ? at(0, 9, 15 + i * 7) : at(daysAgo, 9 + Math.floor(rnd() * 8), Math.floor(rnd() * 60));
        // Risk drifts a little between visits so trends move.
        const progress = (visitCount - 1 - v) * 0.15;
        DISEASES.forEach((k) => (drift[k] = r[k] >= 1 ? progress : -progress * 0.3));
        const values = genValues(sex, age, r, drift, start, carried, isOpen);
        carried = values;
        const visit: Visit = {
          id: id('vis'), patientId, gpId: gp.id, startedAt: iso(start),
          closedAt: isOpen ? null : iso(start + 25 * 60_000), status: isOpen ? 'open' : 'closed',
          values, updatedAt: iso(isOpen ? start : start + 25 * 60_000),
        };
        visits.push(visit);
        p.lastVisitAt = visit.startedAt;
        if (isOpen) continue;

        // Screenings for every ready disease.
        for (const disease of DISEASES) {
          if (readinessFor(disease, values, sex).state !== 'ready') continue;
          const ids = { id: id('scr'), visitId: visit.id, patientId };
          const at = iso(start + 12 * 60_000);
          const fromModel = real?.(disease, values, ageAt(dobStr, new Date(start)), sex);
          const guide = !fromModel && disease === 'diabetes' && sex === 'male' ? guidelineCheck(values) : null;
          const s: Screening = fromModel
            ? { ...fromModel, ...ids, createdAt: at, action: null, actionNote: null }
            : guide
              ? { ...guide, ...ids, createdAt: at, action: null, actionNote: null }
              : toScreening(predict(disease, values, ageAt(dobStr, new Date(start)), sex), disease, ids, at);
          const isLatest = v === 0;
          s.action = chooseAction(s.level ?? (s.suggestRefer ? 'moderate' : 'low'), isLatest);
          if (s.action === 'dismissed') s.actionNote = 'Known and followed elsewhere';
          screenings.push(s);

          if (s.action === 'referred') {
            const status: Referral['status'] = daysAgo > 30 ? 'answered' : isLatest && chance(0.35) ? 'draft' : 'sent';
            referrals.push({
              id: id('ref'), patientId, gpId: gp.id, screeningId: s.id, specialty: SPECIALTY_FOR[disease],
              letterText: letter(p, gp, gpName, disease, s, values),
              status, createdAt: s.createdAt, updatedAt: s.createdAt,
              sentAt: status === 'draft' ? null : iso(start + 40 * 60_000),
              answeredAt: status === 'answered' ? iso(start + 12 * DAY) : null,
            });
          }
          if (s.action === 'noted') {
            notes.push({
              id: id('note'), patientId, authorId: gp.id,
              text: `${cap(disease)} screening: ${s.level ? s.level + ' risk' : s.detail ?? ''}. ${s.reasons[0]?.label ?? ''}. Discussed lifestyle measures; review at next visit.`,
              createdAt: iso(start + 20 * 60_000), updatedAt: iso(start + 20 * 60_000),
            });
          }
          if (s.action === 'test_ordered') {
            const test = TEST_FOR[disease];
            followUps.push({
              id: id('fu'), patientId, type: 'test', label: test.label, fields: test.fields,
              dueDate: iso(start + 21 * DAY).slice(0, 10), done: !isLatest, createdAt: iso(start + 18 * 60_000), screeningId: s.id,
            });
          }
        }
      }

      // A missing exercise test for some heart-risk patients: ordered, not entered yet.
      const lastVisit = visits.filter((x) => x.patientId === patientId).at(-1)!;
      if (readinessFor('heart', lastVisit.values, sex).state !== 'ready' && r.heart >= 1 && chance(0.6)) {
        followUps.push({
          id: id('fu'), patientId, type: 'test', label: 'Exercise stress test', fields: ['max_heart_rate', 'exercise_angina', 'oldpeak', 'st_slope'],
          dueDate: iso(new Date(lastVisit.startedAt).getTime() + 30 * DAY).slice(0, 10), done: false, createdAt: lastVisit.startedAt, screeningId: null,
        });
      }
      if (chance(0.2)) {
        followUps.push({
          id: id('fu'), patientId, type: 'recall', label: 'Blood pressure re-check', fields: ['systolic_bp', 'diastolic_bp'],
          dueDate: iso(nowT + Math.floor(rnd() * 40 - 10) * DAY).slice(0, 10), done: false, createdAt: lastVisit.startedAt, screeningId: null,
        });
      }
      if (chance(0.35)) {
        notes.push({
          id: id('note'), patientId, authorId: gp.id,
          text: pick(['Smoker, about 10 cigarettes a day. Wants to stop; offered support.', 'Works night shifts. Sleep is irregular.',
            'Walks 30 minutes most days.', 'Prefers morning appointments.', 'Takes metformin 850 mg twice a day.']),
          createdAt: p.createdAt, updatedAt: p.createdAt,
        });
      }
      p.lastOpenedAt = gp.id === 'u_gp1' && i < 6 ? iso(nowT - (i + 1) * 3 * 3600_000) : null;
    }
  }

  return {
    version: 2, seededAt: iso(nowT), users, credentials,
    locks: {},
    loginEvents: loginEvents.sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    sessions, patients, visits, screenings, referrals, notes, followUps, counters: { fileNumber },
  };

  // ---------- helpers (hoisted) ----------
  function weighted(ws: number[]): number {
    const x = rnd();
    let acc = 0;
    for (let i = 0; i < ws.length; i++) if ((acc += ws[i]) > x) return i;
    return ws.length - 1;
  }

  function chooseAction(level: RiskLevel, latest: boolean): ScreeningAction | null {
    if (level === 'high') return latest && chance(0.25) ? null : chance(0.75) ? 'referred' : 'noted';
    if (level === 'moderate') return latest && chance(0.2) ? null : pick<ScreeningAction | null>(['test_ordered', 'noted', 'noted', null, 'dismissed']);
    return chance(0.15) ? 'noted' : null;
  }

  function genValues(
    sex: Sex, age: number, r: Record<Disease, number>, drift: Record<Disease, number>, t: number, prev: VisitValues, isOpen: boolean,
  ): VisitValues {
    const out: VisitValues = { ...prev };
    const labDay = t - Math.floor(2 + rnd() * 6) * DAY;
    const put = (k: string, value: MeasuredValue['value'], when = t) => (out[k] = { value, measuredAt: iso(when) });
    const lvl = (d: Disease) => r[d] + drift[d];
    // Severity curve: profile 1 is mildly abnormal, profile 2 clearly abnormal.
    const sev = (d: Disease) => Math.max(0, lvl(d)) ** 1.6 / 2 ** 0.6;

    // Vitals: every visit.
    put('systolic_bp', round(gauss(118 + Math.max(lvl('heart'), lvl('kidney')) * 14 + (age - 40) * 0.3, 6)));
    put('diastolic_bp', round(gauss(74 + lvl('diabetes') * 4 + lvl('heart') * 3, 4)));
    const height = (prev['height']?.value as number) ?? round(gauss(sex === 'male' ? 175 : 162, 5));
    if (!prev['height']) put('height', height);
    put('weight', round(gauss(((22 + lvl('diabetes') * 4.5) * (height / 100) ** 2), 2), 1));
    if (chance(0.5)) put('triceps_skinfold', round(gauss(20 + lvl('diabetes') * 7, 4)));
    if (sex === 'female' && !prev['pregnancies']) put('pregnancies', Math.max(0, Math.round(gauss(age > 35 ? 3 : 1, 1.5))));
    if (prev['diabetes_family'] === undefined) put('diabetes_family', r.diabetes >= 1 ? chance(0.75) : chance(0.2));

    // Blood sugar.
    put('fasting_glucose', round(gauss(90 + lvl('diabetes') * 24, 7)), labDay);
    if (chance(0.55) || r.diabetes > 0) put('ogtt_glucose', round(gauss(108 + lvl('diabetes') * 42, 10)), labDay);
    if (sex === 'male' ? chance(0.75) : chance(0.35)) put('hba1c', round(gauss(5.2 + lvl('diabetes') * 0.7, 0.25), 1), labDay);
    if (chance(0.3)) put('insulin', round(gauss(80 + lvl('diabetes') * 60, 25)), labDay);

    // Kidney panel.
    const kidneyDone = isOpen ? chance(0.4) : chance(0.7) || r.kidney > 0;
    if (kidneyDone) {
      put('serum_creatinine', round(Math.max(0.5, gauss(0.95 + sev('kidney') * 0.85, 0.12)), 2), labDay);
      put('haemoglobin', round(gauss((sex === 'male' ? 14.6 : 13.3) - sev('kidney') * 1.7, 0.6), 1), labDay);
      put('urine_sg', ['1.025', '1.020', '1.015', '1.010', '1.010'][Math.min(4, Math.round(sev('kidney') * 1.5 + rnd()))], labDay);
      put('urine_albumin', String(Math.min(5, Math.max(0, Math.round(sev('kidney') * 1.4 + gauss(0, 0.4))))), labDay);
    }
    put('hypertension', r.kidney > 0 || r.heart === 2 ? chance(0.8) : chance(0.12));
    put('diabetes_known', r.diabetes === 2 ? chance(0.7) : false);

    // Liver panel.
    if (isOpen ? chance(0.5) : chance(0.55) || r.liver > 0) {
      const L = sev('liver');
      put('total_bilirubin', round(Math.max(0.2, gauss(0.7 + L * 1.4, 0.2)), 1), labDay);
      put('direct_bilirubin', round(Math.max(0.05, gauss(0.18 + L * 0.55, 0.06)), 2), labDay);
      put('alk_phos', round(gauss(95 + L * 110, 18)), labDay);
      put('alt', round(Math.max(8, gauss(26 + L * 55, 8))), labDay);
      put('ast', round(Math.max(8, gauss(24 + L * 50, 7))), labDay);
      put('total_proteins', round(gauss(7.1 - L * 0.35, 0.3), 1), labDay);
      put('albumin', round(gauss(4.2 - L * 0.6, 0.2), 1), labDay);
    }

    // Heart.
    const H = lvl('heart');
    if (!prev['chest_pain_type'] || chance(0.3)) {
      put('chest_pain_type', H >= 1.5 ? pick(['asymptomatic', 'typical']) : H >= 0.8 ? pick(['typical', 'non_anginal', 'asymptomatic']) : pick(['atypical', 'non_anginal']));
    }
    put('cholesterol', round(gauss(185 + H * 38, 18)), labDay);
    if (chance(0.8)) put('resting_ecg', H >= 1.5 ? pick(['st_t', 'lvh', 'normal']) : pick(['normal', 'normal', 'normal', 'st_t']));
    const stress = isOpen ? false : chance(0.4) || r.heart === 2;
    if (stress) {
      put('max_heart_rate', round(gauss((220 - age) * (0.92 - H * 0.1), 6)), labDay);
      put('exercise_angina', H >= 1.4 ? chance(0.75) : chance(0.08), labDay);
      put('oldpeak', round(Math.max(0, gauss(0.3 + H * 0.9, 0.3)), 1), labDay);
      put('st_slope', H >= 1.4 ? pick(['flat', 'flat', 'down']) : pick(['up', 'up', 'flat']), labDay);
    }

    // Skin examination.
    if (!isOpen && (r.skin > 0 ? chance(0.85) : chance(0.2))) {
      put('skin_family_history', r.skin > 0 ? chance(0.5) : chance(0.1));
      const psoriasisLike = chance(0.6);
      for (const k of SKIN_SIGNS) {
        const base = r.skin === 0 ? 0 : r.skin;
        const affinity = psoriasisLike
          ? ['scaling', 'knee_elbow', 'scalp', 'definite_borders', 'erythema'].includes(k)
          : ['polygonal_papules', 'oral_mucosal', 'itching', 'erythema'].includes(k);
        put(k, Math.max(0, Math.min(3, Math.round(affinity ? base * 1.2 + gauss(0, 0.4) : gauss(0.2, 0.35)))));
      }
    }
    return out;
  }
}

const TEST_FOR: Record<Disease, { label: string; fields: string[] }> = {
  heart: { label: 'Lipid panel and resting ECG', fields: ['cholesterol', 'resting_ecg'] },
  diabetes: { label: 'Oral glucose tolerance test', fields: ['ogtt_glucose', 'insulin'] },
  kidney: { label: 'Kidney panel (creatinine, haemoglobin, urinalysis)', fields: ['serum_creatinine', 'haemoglobin', 'urine_albumin', 'urine_sg'] },
  liver: { label: 'Liver function tests', fields: SCREENING_INPUTS.liver.required },
  skin: { label: 'Dermatology photo follow-up', fields: [] },
};

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function letter(p: Patient, gp: User, gpName: string, disease: Disease, s: Screening, values: VisitValues): string {
  const spec = SPECIALTY_FOR[disease];
  const used = SCREENING_INPUTS[disease].required
    .filter((k) => values[k])
    .slice(0, 6)
    .map((k) => `- ${k.replace(/_/g, ' ')}: ${String(values[k]!.value)}`)
    .join('\n');
  return [
    `Dear colleague in ${spec},`,
    '',
    `I am referring ${p.sex === 'female' ? 'Mrs' : 'Mr'} ${p.firstName} ${p.lastName} (born ${p.dateOfBirth}, file ${p.fileNumber}) for your opinion.`,
    s.level ? `A routine ${disease} screening during today's visit suggested a ${s.level} risk. The main reasons were:`
      : `A routine ${disease} screening suggested: ${s.detail ?? ''}. The main reasons were:`,
    ...s.reasons.slice(0, 3).map((r) => `- ${r.label}`),
    '',
    'Values used:',
    used,
    '',
    'Thank you for seeing this patient.',
    '',
    gpName,
    gp.practiceName,
  ].join('\n');
}
