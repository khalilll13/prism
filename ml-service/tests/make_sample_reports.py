"""Make the sample lab reports used in the demo and the tests.

  samples/lab-report-hela-ferchichi.pdf  a lab's own PDF (real text, read without OCR), for a demo patient
  samples/lab-report-photo.jpg           the same report photographed with a phone (read with OCR)
  samples/lab-report-new-patient.jpg     a report for a patient not yet in Prism (creates a patient)

The layout is the "Prism-ready" lab report designed for the project (Atelier Biolab).
Run: python -m tests.make_sample_reports
"""
import io
import random
from pathlib import Path

import pypdfium2 as pdfium
from PIL import Image, ImageFilter
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

import app.documents.export  # registers the Nunito fonts

OUT = Path(__file__).resolve().parent.parent / "samples"
INK, PURPLE, MUTED, LINE, LAVENDER, RED = (HexColor(c) for c in ("#2B1D33", "#4C3370", "#6B5F71", "#D8C3F2", "#F0E7FA", "#A8432F"))
W, H = A4

# Hela Ferchichi is in the demo data (file F-1041), with a visit open today.
HELA = {
    "name": "Hela FERCHICHI", "born": "Born 23 Nov 1982 (44 y) · Female · File F-1041",
    "collected": "7 Dec 2026, 08:10", "reported": "7 Dec 2026, 14:32", "request": "REQ-2026-11-0457",
    "sections": [
        ("Blood sugar", "· fasting, then 2 h after 75 g glucose", [
            ("Fasting blood glucose", "150", "mg/dL", "70 – 110", True),
            ("Plasma glucose, 2 h (OGTT)", "210", "mg/dL", "< 140", True),
            ("Serum insulin, 2 h", "247", "µU/mL", "16 – 166", True)]),
        ("Kidney function", "", [
            ("Serum creatinine", "2.60", "mg/dL", "0.60 – 1.30", True),
            ("Blood urea", "52", "mg/dL", "15 – 45", True),
            ("Sodium", "139", "mEq/L", "135 – 145", False)]),
        ("Blood count", "", [
            ("Haemoglobin", "12.3", "g/dL", "12.0 – 16.0", False),
            ("Packed cell volume", "42", "%", "36 – 46", False)]),
        ("Liver panel", "", [
            ("Total bilirubin", "0.7", "mg/dL", "0.1 – 1.2", False),
            ("Direct bilirubin", "0.14", "mg/dL", "0.00 – 0.30", False),
            ("Alkaline phosphatase", "94", "IU/L", "44 – 147", False),
            ("ALT (SGPT)", "39", "IU/L", "7 – 56", False),
            ("AST (SGOT)", "27", "IU/L", "10 – 40", False),
            ("Total proteins", "7.0", "g/dL", "6.0 – 8.3", False),
            ("Albumin", "4.0", "g/dL", "3.5 – 5.0", False)]),
        ("Lipids", "", [("Total cholesterol", "188", "mg/dL", "< 200", False)]),
        ("Urinalysis", "· dipstick", [
            ("Specific gravity", "1.010", "", "1.005 – 1.030", False),
            ("Albumin", "2+", "", "negative", True)]),
    ],
}

# A patient who is not in the demo data: used for "Import document" -> new patient.
# SI units on purpose (µmol/L, mmol/L, g/L) to show the conversions.
KARIM = {
    "name": "Karim HAMDI", "born": "Born 3 Mar 1962 (64 y) · Male · File F-2210",
    "collected": "2 Dec 2026, 07:45", "reported": "2 Dec 2026, 12:05", "request": "REQ-2026-12-0102",
    "sections": [
        ("Blood sugar", "· fasting", [
            ("Fasting blood glucose", "7.4", "mmol/L", "3.9 – 6.1", True),
            ("HbA1c", "6.9", "%", "4.0 – 5.6", True)]),
        ("Kidney function", "", [
            ("Serum creatinine", "168", "µmol/L", "62 – 106", True)]),
        ("Blood count", "", [("Haemoglobin", "128", "g/L", "130 – 170", True)]),
        ("Liver panel", "", [
            ("Total bilirubin", "0.9", "mg/dL", "0.1 – 1.2", False),
            ("Direct bilirubin", "0.2", "mg/dL", "0.00 – 0.30", False),
            ("Alkaline phosphatase", "110", "IU/L", "44 – 147", False),
            ("ALT (SGPT)", "48", "IU/L", "7 – 56", False),
            ("AST (SGOT)", "41", "IU/L", "10 – 40", True),
            ("Total proteins", "72", "g/L", "60 – 83", False),
            ("Albumin", "41", "g/L", "35 – 50", False)]),
        ("Lipids", "", [("Total cholesterol", "2.31", "g/L", "< 2.00", True)]),
        ("Urinalysis", "· dipstick", [
            ("Specific gravity", "1.020", "", "1.005 – 1.030", False),
            ("Albumin", "1+", "", "negative", True)]),
    ],
}


def text(c, x, y, words, size=9, weight="400", colour=INK, right=False):
    c.setFont(f"Nunito-{weight}", size)
    c.setFillColor(colour)
    (c.drawRightString if right else c.drawString)(x, y, words)


def report_pdf(r):
    out = io.BytesIO()
    c = canvas.Canvas(out, pagesize=A4)
    m = 40
    text(c, m, H - 52, "Atelier Biolab", 18, "800", PURPLE)
    text(c, m, H - 66, "Medical analysis laboratory · 9 Rue des Jasmins, 2080 Ariana", 8, colour=MUTED)
    text(c, W - m, H - 52, "Laboratory report", 12, "800", right=True)
    text(c, W - m, H - 66, f"Request no. {r['request']}", 8, colour=MUTED, right=True)
    c.setFillColor(LAVENDER)
    c.roundRect(m, H - 150, W - 2 * m, 66, 10, stroke=0, fill=1)
    text(c, m + 14, H - 102, "Patient", 7.5, colour=MUTED)
    text(c, m + 14, H - 118, r["name"], 13, "800", PURPLE)
    text(c, m + 14, H - 134, r["born"], 8.5, colour=MUTED)
    text(c, m + 300, H - 102, "Requested by", 7.5, colour=MUTED)
    text(c, m + 300, H - 118, "Dr. Amira Ben Salah", 10, "700")
    text(c, m + 300, H - 134, f"Collected {r['collected']}", 8.5, colour=MUTED)
    y = H - 178
    text(c, m, y, "Test", 7.5, "800", MUTED)
    text(c, m + 250, y, "Result", 7.5, "800", MUTED, right=True)
    text(c, m + 262, y, "Unit", 7.5, "800", MUTED)
    text(c, m + 350, y, "Reference", 7.5, "800", MUTED)
    text(c, W - m, y, "Flag", 7.5, "800", MUTED, right=True)
    y -= 14
    for name, note, rows in r["sections"]:
        y -= 8
        text(c, m, y, name, 10, "800", PURPLE)
        if note:
            text(c, m + 6 + c.stringWidth(name, "Nunito-800", 10), y, note, 8, colour=MUTED)
        y -= 6
        for test, result, unit, ref, high in rows:
            c.setStrokeColor(LINE)
            c.setLineWidth(0.5)
            c.line(m, y, W - m, y)
            y -= 13
            text(c, m, y, test, 9)
            text(c, m + 250, y, result, 9, "800", RED if high else INK, right=True)
            text(c, m + 262, y, unit, 8.5, colour=MUTED)
            text(c, m + 350, y, ref, 8.5, colour=MUTED)
            if high:
                text(c, W - m, y, "H", 9, "800", RED, right=True)
            y -= 5
    text(c, m, 60, "Validated by Dr. Sonia Mabrouk, clinical biologist", 8, colour=MUTED)
    text(c, m, 48, "Results are interpreted by the prescribing doctor. Page 1", 7.5, colour=MUTED)
    c.save()
    return out.getvalue()


def as_photo(pdf_bytes, seed):
    """The page as a slightly tilted, soft phone photo."""
    random.seed(seed)
    page = pdfium.PdfDocument(pdf_bytes)[0].render(scale=2.2).to_pil().convert("RGB")
    page = page.rotate(random.uniform(-1.5, 1.5), expand=True, fillcolor=(232, 226, 214), resample=Image.BICUBIC)
    page = page.filter(ImageFilter.GaussianBlur(0.6))
    tint = Image.new("RGB", page.size, (255, 247, 232))
    return Image.blend(page, tint, 0.08)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    hela = report_pdf(HELA)
    (OUT / "lab-report-hela-ferchichi.pdf").write_bytes(hela)
    as_photo(hela, 1).save(OUT / "lab-report-photo.jpg", quality=85)
    as_photo(report_pdf(KARIM), 2).save(OUT / "lab-report-new-patient.jpg", quality=85)
    print("Wrote", sorted(p.name for p in OUT.iterdir()))
