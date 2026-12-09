# Prism

A screening assistant for general practitioners: during a routine visit, five models estimate the risk of heart
disease, diabetes, chronic kidney disease and liver disease, and suggest the most likely skin condition, each with the
three main reasons in plain words. **Decision support, not a diagnosis.**

ESPRIT, Machine Learning project (replication and improvement of Mahajan et al., 2024).

```
notebooks/    the replication and improvement notebooks, one folder per disease family
frontend/     Angular 22: the app the GP uses                       → frontend/README.md
backend/      Spring Boot 4 (Java 21) + MySQL: accounts, JWT, patients, visits, history
ml-service/   FastAPI (Python): the 5 models, SHAP reasons, PDF export, document reading (OCR)  → ml-service/README.md
tools/        make-seed.ts: builds the demo data with real model results
docker-compose.yml
DEMO.md       the 5-minute demo script
```

```
Browser ──► frontend (Nginx :80) ──/api──► backend (Spring Boot :8080) ──► ml-service (FastAPI :8000)
                                               │
                                               ▼
                                          MySQL 8 (volume)
```

## Get it running (after cloning)

You need **Git** and **Docker Desktop** (running). Nothing else: Java, Node, Python and MySQL all run inside Docker.

```bash
git clone https://github.com/khalilll13/prism.git
cd prism
docker compose up --build
```

The first build takes several minutes (it downloads Maven, npm and pip packages). It's ready when the log shows
`Started PrismApplication`. Then open **http://localhost** and sign in:

| Email | Password | Role |
|---|---|---|
| amira.bensalah@clinic.test | `Demo-2026!` | GP (main demo account) |
| youssef.trabelsi@clinic.test | `Demo-2026!` | GP, must change the password at first sign-in |
| admin@clinic.test | `Demo-2026!` | Administrator (accounts only, no medical data) |

The demo data (30 patients, 79 visits, 277 results computed by the real models, referrals, notes, a login history)
is loaded into an empty database. Its dates move with the calendar: the two "today" visits are always today.

### Everyday commands

| To… | Run |
|---|---|
| Start the app (in the background) | `docker compose up -d` |
| Stop it (the data is kept) | `docker compose down` |
| Get the team's latest changes | `git pull` then `docker compose up -d --build` |
| Start again from the demo data | `docker compose down -v` then `docker compose up -d` |
| See the database in phpMyAdmin | `docker compose --profile tools up -d phpmyadmin` → http://localhost:8081 (`prism` / `prism`) |
| See the logs of one part | `docker compose logs -f backend` (or `ml-service`, `frontend`, `mysql`) |

- Port 80 already taken: change `"80:80"` to `"8082:80"` in `docker-compose.yml` and open http://localhost:8082.
- Sample documents to import: `ml-service/samples/` (a lab PDF, two phone photos of lab reports, an exported visit summary).
- New GP accounts: sign in as the administrator → **New GP account** (the temporary password is shown once).

### Sharing changes with the team

```bash
git pull                          # always first
# ... change files ...
git add .
git commit -m "Say what changed"
git push
```

## Run without Docker (for development)

1. **ML service** (Python 3.13, and Tesseract for OCR):
   `cd ml-service && pip install -r requirements.txt && uvicorn app.main:app --port 8000`
2. **Backend** (Java 21, Maven), with MySQL running and a `prism` database and user:
   `cd backend && mvn spring-boot:run`
   Without MySQL, use the in-memory database:
   `DB_URL="jdbc:h2:mem:prism;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1" DB_USER=sa DB_PASSWORD= mvn spring-boot:run`
3. **Front end** (Node 24): `cd frontend && npm install && npm start` → http://localhost:4200

## How it works

**Visit.** A visit starts with the patient's latest values, each with the date it was measured. The GP updates what
changed; each card shows whether it can run or which values are missing. The backend checks the values, adds the age on
the day of the visit, and asks the ML service. Results are saved with the visit; the GP refers, notes, orders a test or
dismisses.

**Models.** Trained offline in Python (`ml-service/train/`), one per disease, calibrated, reasons from SHAP. The
diabetes model (Pima, women only) is not used for men: they get the ADA guideline check instead. The cross-validated
scores are in the report and the slides; the app shows none.

**Documents.**
- *Export* (in a visit): the visit summary as a PDF in Prism's style, with the values, their dates, the results and
  reasons. The data is also inside the file and in the QR code, so importing it back is exact.
- *Import* (in a visit, or "Import document" in the patient list to create a patient): a Prism PDF is read exactly;
  a photo of a Prism page through its QR code; a lab's PDF through its text; a photo or scan with OCR.
- The GP **always reviews** before anything is saved: each value with the line it was read from, how sure the reader
  is, the range checks of the form; edit, accept or discard. Imports and exports are written in the patient's history
  (who, when, which document). The uploaded file is read in memory and never stored.

**Security.** Passwords hashed with PBKDF2-HMAC-SHA256; JWT access tokens (15 minutes) with refresh tokens that change
at every use (only their hash is stored); five wrong passwords lock the account for five minutes; every sign-in attempt
is in the login history, visible in Settings → Security, with the sessions and "Sign out of all other sessions". Each GP
sees only their own patients; the administrator sees accounts, not medical data.

## API (backend, all under /api)

| | |
|---|---|
| Auth | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password` |
| Account | `GET/PUT /me`, `GET /me/login-history`, `GET /me/sessions`, `DELETE /me/sessions/others` |
| Patients | `GET/POST /patients`, `GET/PUT/DELETE /patients/{id}`, `GET /patients/{id}/latest-values`, `GET /patients/{id}/documents` |
| Visits | `GET/POST /patients/{id}/visits`, `GET/PUT /visits/{id}`, `POST /visits/{id}/close`, `GET /visits/{id}/readiness`, `GET /visits/today` |
| Results | `GET/POST /visits/{id}/screenings`, `GET /patients/{id}/screenings`, `PUT /screenings/{id}`, `GET /screenings/unactioned` |
| Care | `GET/POST /referrals`, `GET/PUT /referrals/{id}`, `GET/POST /patients/{id}/notes`, `PUT /notes/{id}`, `GET /follow-ups`, `GET/POST /patients/{id}/follow-ups`, `PUT /follow-ups/{id}` |
| Documents | `POST /patients/import`, `POST /visits/{id}/import` (file → values for review), `GET /visits/{id}/export` (PDF) |
| Admin | `GET/POST /admin/users`, `PUT /admin/users/{id}` |

Errors always have the shape `{status, code, message, details}`.

## Checks

```bash
cd ml-service && python -m tests.check_samples      # one realistic request per disease
cd ml-service && python -m tests.check_documents    # export → re-import gives the same values; OCR on the samples
```
