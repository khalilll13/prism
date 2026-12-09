# Prism — 5-minute demo (24 December)

**Before:** `docker compose down -v && docker compose up` (fresh demo data, today's visits are today).
Light theme. Browser at http://localhost, zoom 90%. Have `ml-service/samples/` open in a file window.
One person drives, one speaks. Times are cumulative.

---

**0:00 — Sign in** (Amira Ben Salah, GP)
Sign in with `amira.bensalah@clinic.test` / `Demo-2026!`.
> "Prism is used during a routine visit. Each GP has an account and sees only their own patients."

**0:20 — Home**
Point at *Today's visits* (two in progress) and *Follow-ups* (high results with no action, tests ordered but not entered).
> "The home page is the GP's to-do list: nothing here is a model score, only the GP's own tasks."

**0:40 — Visit: values and results**
Click Hela Ferchichi's visit. Scroll the form once: values are pre-filled, each with *from 04 Jun 2026* or *this visit*.
Change the systolic pressure to 146. Click **Run all ready**.
> "Each card says if it can run or which values are missing. The backend checks the values, adds the age on the day of
> the visit, and calls the ML service."

Point at the heart card: level, estimated risk, three reasons, "Decision support, not a diagnosis."
> "The reasons come from SHAP on the model. The GP can explain the result in one sentence. No accuracy or F1 anywhere
> in the app: those are in our report."

**1:40 — Import a photographed lab report**
Click **Import document**, choose `lab-report-photo.jpg`.
> "Lab results often arrive on paper. Prism reads a photo with OCR, but never saves anything on its own."

On the review screen: point at a warning (*Haemoglobin read as 123: not possible, Prism suggests 12.3*) and at the
*Read from the document* column. Correct haemoglobin to 12.4 (*Edited (read as 12.3)*). Click **Add 15 values**.
Click **Run all ready** again: the kidney and liver cards update.
> "Every value shows the line it was read from and how sure the reader is. An OCR misread of a lab value is a real risk,
> so the GP confirms each one."

**2:40 — Export and exact re-import**
Click **Export PDF**, open the downloaded file: Prism style, results, reasons, values with their dates, the QR code.
> "The PDF carries its data inside and in the QR code."

Go to **Patients → Import document**, choose that PDF.
> "This time there is no OCR: *Prism document, the exact data was read.* Prism also recognises the patient already
> in the list." Click **Discard**.

**3:20 — A new patient from a document**
**Import document** → `lab-report-new-patient.jpg`. The patient is filled in from the report (Karim Hamdi, male,
born 1962); point at *Converted from µmol/L* on creatinine. Click **Create patient and add values**.
On the new visit, point at the diabetes card: *guideline check*.
> "Our diabetes model was trained on women only (Pima). For men Prism uses the ADA thresholds instead, and says so."
Click **Run guideline check**.

**4:00 — History**
Back to Hela's file → **Screening history**: the trend lines, the timeline with the GP's actions, and *Documents*
(the import and the export: who, when, which document).
> "Everything the GP did is in the patient's history."

**4:30 — Security**
User menu → **Settings → Security**: the notice of a failed sign-in, the sessions, the login history with this session.
> "The login history is real: every attempt, successful or not, with the browser, device and IP address. Five wrong
> passwords lock the account for five minutes."

**4:50 — Close**
> "Four services in Docker: Angular, Spring Boot with MySQL, and the Python service with the models and the OCR.
> One command starts it all. Thank you."

---

**If asked**
- *Why is the liver risk often moderate?* The Indian liver dataset (D6) has 71% patients, so the model's baseline is high. We say so in the report.
- *Where are the metrics?* In the report and the slides (cross-validation), not in a tool for GPs.
- *Is the file kept?* No: it is read in memory, the values are reviewed, the file is dropped. Only the import is logged.
- *Dark theme?* User menu → theme. It is saved with the account.
