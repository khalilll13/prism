"""Checks the document features without the backend.

  1. Export a visit summary PDF, read it back: the values must be exactly the same (no OCR).
  2. The same page photographed: the QR code must give the same values.
  3. A lab's PDF and a phone photo of a lab report: the values must be found, with warnings where OCR slipped.

Run: python -m tests.check_documents   (from the ml-service folder)
"""
import io

import pypdfium2 as pdfium

from app.documents.export import build_pdf
from app.documents.extract import read_document

PATIENT = {"firstName": "Hela", "lastName": "Ferchichi", "dateOfBirth": "1982-11-23", "sex": "female", "fileNumber": "F-1041"}
VALUES = {
    "systolic_bp": {"value": 146, "measuredAt": "2026-12-09T09:20:00Z"},
    "haemoglobin": {"value": 12.3, "measuredAt": "2026-12-07T08:10:00Z"},
    "urine_sg": {"value": "1.010", "measuredAt": "2026-12-07T08:10:00Z"},
    "diabetes_family": {"value": True, "measuredAt": "2026-06-04T09:00:00Z"},
    "chest_pain_type": {"value": "atypical", "measuredAt": "2026-12-09T09:20:00Z"},
}


def same_values(found):
    return all(found[k]["value"] == v["value"] and found[k]["measuredAt"] == v["measuredAt"][:10] for k, v in VALUES.items())


pdf = build_pdf(PATIENT, {"date": "2026-12-09T09:15:00Z", "gpName": "Dr. Amira Ben Salah"}, VALUES, [], "PRISM-TEST-0001", "Dr. Amira Ben Salah")
back = read_document(pdf, "export.pdf")
print("1. Prism PDF:", back["source"], "same values:", same_values(back["values"]), "patient:", back["patient"] == PATIENT)

photo = io.BytesIO()
pdfium.PdfDocument(pdf)[0].render(scale=4).to_pil().save(photo, "PNG")
back = read_document(photo.getvalue(), "photo.png")
print("2. Photo of the Prism page:", back["source"], "same values:", same_values(back["values"]))

for name in ("lab-report-hela-ferchichi.pdf", "lab-report-photo.jpg", "lab-report-new-patient.jpg"):
    found = read_document(open(f"samples/{name}", "rb").read(), name)
    print(f"3. {name}: {found['source']}, {len(found['values'])} values, patient {found['patient'].get('lastName')}, "
          f"{len(found['warnings'])} warnings")
