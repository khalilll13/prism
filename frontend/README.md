# Prism — front end

Screening assistant for general practitioners. Angular 22 (standalone components, signals, zoneless, reactive forms).
It talks to the Spring Boot backend at `/api`. It can also run alone on in-browser demo data (mock mode).

## Run

Needs Node `^22.22.3 || ^24.15.0` (Node 24 LTS recommended; see `.nvmrc`).

```bash
npm install
npm start                 # http://localhost:4200, /api proxied to the backend on :8080 (proxy.conf.json)
npm run build             # production build → dist/frontend (what the Docker image serves)
npm run build:preview     # static build on the demo data, hash URLs (#/patients) → dist/preview
```

The whole app (front end, backend, ML service, MySQL) starts with `docker compose up --build` in the repository folder.

## Demo accounts

Password for all: `Demo-2026!`

| Email | Role | Note |
|---|---|---|
| amira.bensalah@clinic.test | GP | Main demo account: 15 patients, 2 visits in progress today, history, referrals |
| youssef.trabelsi@clinic.test | GP | Password was reset by the admin: must choose a new one |
| admin@clinic.test | Admin | Accounts only, no medical data |

Fast idle sign-out for a demo: `localStorage.setItem('gp.debug.idleSeconds','30')`.

## What's in it

| Area | Where |
|---|---|
| Sign-in, lockout after 5 tries, forced password change, idle sign-out, guards | `features/auth`, `core/auth`, `core/session` |
| Home: today's visits, recent patients, follow-ups, quick search | `features/home` |
| Patients: search, filters, sort, pages; create / edit / soft delete; **import a document** | `features/patients` |
| Patient file: overview, visits, screening history (trends, timeline, compare, documents), referrals and notes | `features/patients/file` |
| Visit: pre-filled values with dates, units, range checks, autosave; readiness cards; results with reasons; refer / order a test / note / dismiss; **import and export documents**; close visit | `features/visits` |
| Document review: every value found, its source line, how sure the reader is; edit, accept or discard | `features/documents/import-review.ts` |
| Referrals: list, edit draft, mark sent / answered, print | `features/referrals` |
| Settings: profile + signature, password, login history, sessions, theme / units / date format | `features/settings` |
| Admin: create accounts (temporary password), deactivate, reset password | `features/admin` |
| Print (referral letter, lab request, visit summary): always light theme | `core/ui/print.service.ts` |

No model metric appears anywhere. Every result shows "Decision support, not a diagnosis."

Three kinds of result:
- **risk** (heart, diabetes for women, kidney, liver): level, estimated risk, three reasons;
- **guideline check** (diabetes for men): ADA thresholds on HbA1c, fasting glucose or the 2-hour glucose, no probability, because the diabetes model was trained on women only;
- **skin**: the most likely condition and the next two, with a dermatology referral suggested when the model is unsure.

## Mock mode

`src/environments/environment.preview.ts` has `useMockApi: true`: the app then runs on `core/mock/mock-api.ts`,
which implements the same API in the browser (`localStorage`, key `gp.mockdb`) with simple fixed rules instead of the
models, and a sample lab report instead of the document reader. Reset it: browser console → `localStorage.clear()`.
