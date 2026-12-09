# Prism ML service

The five screening models behind a small FastAPI API. Plain Python, one file per disease.

```
data/       the five datasets (D1, D6, D9, D12, D16)
train/      one script per disease: clean as in its notebook, tune, calibrate, save
models/     the trained models (<disease>.joblib)
app/        the API: fields.py, diseases/<disease>.py, predict.py, guideline.py, main.py
app/documents/  export.py (visit summary PDF), extract.py (reading documents), labels.py, payload.py
samples/    lab reports for the demo: a lab PDF and two phone photos
tests/      check_samples.py (one request per disease), check_documents.py (export, re-import, OCR)
```

| Card | Dataset | Model | Probability |
|---|---|---|---|
| Heart | D1 (918 patients after removing copies) | CatBoost, depth chosen by GridSearchCV | calibrated |
| Diabetes | D9 Pima (768 women) | LightGBM, balanced class weights, tuned on F1 | calibrated; **men get the ADA guideline check** |
| Kidney | D12 (400 patients), 6 routine tests | CatBoost | calibrated |
| Liver | D6 (570 patients) | Extra trees, balanced class weights, tuned on balanced accuracy | calibrated |
| Skin | D16, 12 clinical attributes (no biopsy) | best of CatBoost / extra trees / random forest / logistic regression (5-fold CV) | most likely of 6 conditions |

## Run

```bash
pip install -r requirements.txt
cd train && python train_all.py && cd ..        # only to retrain (about 4 minutes); models/ is already filled
uvicorn app.main:app --port 8000                 # http://localhost:8000/docs
python -m tests.check_samples                    # the step-1 checkpoint
python -m tests.check_documents                  # export -> re-import gives the same values; OCR on the samples
```

OCR needs Tesseract with English and French (`apt install tesseract-ocr tesseract-ocr-fra`; on Windows, the UB-Mannheim installer). The Docker image includes it.

Docker: `docker build -t prism-ml . && docker run -p 8000:8000 prism-ml`

## API

- `GET /health`
- `GET /models` — each disease's inputs (name, label, unit, required, range) and model version
- `POST /predict/{disease}` with `{"values": {...}, "sex": "female" | "male"}`

```json
POST /predict/kidney
{"sex": "male", "values": {"haemoglobin": 7.9, "urine_sg": "1.010", "urine_albumin": 1,
 "serum_creatinine": 10.8, "hypertension": false, "diabetes_known": true}}

{"disease": "kidney", "kind": "model", "probability": 0.98, "level": "high",
 "reasons": [{"feature": "urine_sg", "label": "Low urine specific gravity (1.010)", "direction": "up", "weight": 0.37}, ...],
 "modelVersion": "kidney-2026-12", "createdAt": "...", "filledWithTypical": [], "note": null}
```

- Missing required value or impossible value → `422` with `{"detail": {"message": "...", "fields": [...]}}`.
- Optional values left empty are filled with the training median; they are listed in `filledWithTypical` and never used as a reason.
- Reasons: SHAP (TreeExplainer) on the uncalibrated tree model, the 3 largest contributions, in plain words with the patient's value.
- Levels: Low < 20%, Moderate 20–50%, High > 50% (`app/config.py`).
- `POST /documents/export` with `{patient, visit, values, screenings, documentId, exportedBy}` → the visit summary PDF.
- `POST /ocr/extract` (file upload) → `{source, patient, collectedAt, values: {field: {value, unit, confidence, sourceText, measuredAt}}, warnings}`.

## Documents

Every exported PDF carries its data twice: as an attached file (`prism-data.json`) and in the QR code on the page.
Reading a document tries the exact ways first and OCR last:

1. a Prism PDF: the attached data (exact);
2. a photo or scan of a Prism page: the QR code (exact);
3. a lab's own PDF: its text (pdfplumber);
4. a photo or scanned PDF: Tesseract OCR, English and French words, units converted (µmol/L, mmol/L, g/L → Prism's units).

OCR slips are caught where possible: a value outside what is possible gets a warning (and, when a missing decimal point
explains it, a suggestion such as 123 → 12.3); hard-to-read lines are marked. Nothing is saved here: the backend shows
every value to the GP on a review screen first. The uploaded file is read in memory and not kept.

- No model metric in any response. The cross-validated scores are printed by the training scripts, for the report only.
