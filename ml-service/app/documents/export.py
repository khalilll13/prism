"""The Prism visit summary as a PDF, in the app's light style.

What is on the page: the patient, the values with the date each was measured, the screening
results with their main reasons, and "Decision support, not a diagnosis." on every result.
What is inside the file: the same data as prism-data.json (exact re-import) and a QR code
holding it too, for a printed copy that is scanned or photographed.
No model metrics are printed anywhere.
"""
import io
import json
from datetime import date, datetime
from pathlib import Path

import qrcode
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from .labels import BY_KEY, FIELDS, SECTIONS, shown_value
from .payload import ATTACHMENT, make_payload, to_qr_text

ASSETS = Path(__file__).parent / "assets"
for weight in ("400", "700", "800"):
    pdfmetrics.registerFont(TTFont(f"Nunito-{weight}", str(ASSETS / f"Nunito-{weight}.ttf")))

INK, PURPLE, MUTED, ACCENT = HexColor("#2B1D33"), HexColor("#4C3370"), HexColor("#6B5F71"), HexColor("#77558C")
LAVENDER, LINE, PAPER = HexColor("#F0E7FA"), HexColor("#D8C3F2"), HexColor("#FCFAF5")
LEVEL_COLOURS = {"low": (HexColor("#E3F2E8"), HexColor("#2F6B45")),
                 "moderate": (HexColor("#FFF1D6"), HexColor("#8A5A00")),
                 "high": (HexColor("#FFE3DC"), HexColor("#A8432F"))}
DISEASES = {"heart": "Heart disease", "diabetes": "Diabetes", "kidney": "Chronic kidney disease",
            "liver": "Liver disease", "skin": "Skin condition"}
PICTURES = {"heart": "heart", "diabetes": "pancreas", "kidney": "kidneys", "liver": "liver", "skin": "skin"}
DISCLAIMER = "Decision support, not a diagnosis."

WIDTH, HEIGHT = A4
MARGIN = 42


def nice_date(text):
    if not text:
        return ""
    d = datetime.fromisoformat(str(text)[:10]).date()
    return d.strftime("%d %b %Y").lstrip("0")


def age_on(born, day):
    b = datetime.fromisoformat(born[:10]).date()
    return day.year - b.year - ((day.month, day.day) < (b.month, b.day))


class Page:
    """A small helper around the reportlab canvas: text, a running y position, new pages."""

    def __init__(self, pdf, footer):
        self.pdf, self.footer, self.number = pdf, footer, 1
        self.y = HEIGHT - MARGIN

    def text(self, x, y, words, size=10, weight="400", colour=INK, right=False):
        self.pdf.setFont(f"Nunito-{weight}", size)
        self.pdf.setFillColor(colour)
        (self.pdf.drawRightString if right else self.pdf.drawString)(x, y, words)

    def wrap(self, words, size, width, weight="400"):
        """Split text into lines that fit the width."""
        lines, line = [], ""
        for word in str(words).split():
            test = f"{line} {word}".strip()
            if pdfmetrics.stringWidth(test, f"Nunito-{weight}", size) <= width:
                line = test
            else:
                lines.append(line)
                line = word
        return lines + [line] if line else lines

    def need(self, space):
        """Start a new page when there isn't enough room left."""
        if self.y - space < MARGIN + 40:
            self.finish_page()
            self.pdf.showPage()
            self.number += 1
            self.y = HEIGHT - MARGIN

    def finish_page(self):
        self.pdf.setStrokeColor(LINE)
        self.pdf.line(MARGIN, MARGIN + 18, WIDTH - MARGIN, MARGIN + 18)
        self.text(MARGIN, MARGIN + 4, self.footer, 7.5, colour=MUTED)
        self.text(WIDTH - MARGIN, MARGIN + 4, f"Page {self.number}", 7.5, colour=MUTED, right=True)


def draw_header(page, patient, visit, document_id, qr_image):
    pdf = page.pdf
    pdf.drawImage(ImageReader(str(ASSETS / "prism-mark.png")), MARGIN, HEIGHT - MARGIN - 30, 30, 30, mask="auto")
    page.text(MARGIN + 38, HEIGHT - MARGIN - 13, "Prism", 17, "800", PURPLE)
    page.text(MARGIN + 38, HEIGHT - MARGIN - 27, "Visit summary · screening support for general practice", 8.5, colour=MUTED)
    qr = 118
    pdf.drawImage(ImageReader(qr_image), WIDTH - MARGIN - qr, HEIGHT - MARGIN - qr, qr, qr)
    page.text(WIDTH - MARGIN - qr - 10, HEIGHT - MARGIN - 12, "Document", 7.5, colour=MUTED, right=True)
    page.text(WIDTH - MARGIN - qr - 10, HEIGHT - MARGIN - 24, document_id, 9, "700", right=True)
    page.text(WIDTH - MARGIN - qr - 10, HEIGHT - MARGIN - 40, "Import this page back into Prism:", 7.5, colour=MUTED, right=True)
    page.text(WIDTH - MARGIN - qr - 10, HEIGHT - MARGIN - 50, "the PDF or a photo of the code.", 7.5, colour=MUTED, right=True)

    # patient card
    top = HEIGHT - MARGIN - qr - 12
    pdf.setFillColor(LAVENDER)
    pdf.roundRect(MARGIN, top - 62, WIDTH - 2 * MARGIN, 62, 10, stroke=0, fill=1)
    day = datetime.fromisoformat(visit["date"][:10]).date()
    sex = "Female" if patient.get("sex") == "female" else "Male"
    page.text(MARGIN + 14, top - 20, "Patient", 7.5, colour=MUTED)
    page.text(MARGIN + 14, top - 36, f"{patient['firstName']} {patient['lastName'].upper()}", 14, "800", PURPLE)
    page.text(MARGIN + 14, top - 51, f"Born {nice_date(patient['dateOfBirth'])} ({age_on(patient['dateOfBirth'], day)} y) · {sex}"
              f" · File {patient.get('fileNumber') or '—'}", 8.5, colour=MUTED)
    x = MARGIN + 300
    page.text(x, top - 20, "Visit", 7.5, colour=MUTED)
    page.text(x, top - 36, nice_date(visit["date"]), 11, "700")
    page.text(x, top - 51, f"GP: {visit.get('gpName') or '—'}", 8.5, colour=MUTED)
    page.y = top - 84


def draw_values(page, values):
    page.need(40)
    page.text(MARGIN, page.y, "Values used", 12, "800", PURPLE)
    page.text(WIDTH - MARGIN, page.y, "Each value with the date it was measured", 8, colour=MUTED, right=True)
    page.y -= 16
    for section, title in SECTIONS.items():
        rows = [f for f in FIELDS if f.section == section and values.get(f.key) not in (None, {}) and values[f.key].get("value") not in (None, "")]
        if not rows:
            continue
        page.need(34)
        page.text(MARGIN, page.y, title.upper(), 7.5, "800", ACCENT)
        page.y -= 5
        for f in rows:
            page.need(16)
            page.pdf.setStrokeColor(LINE)
            page.pdf.setLineWidth(0.5)
            page.pdf.line(MARGIN, page.y, WIDTH - MARGIN, page.y)
            page.y -= 12
            v = values[f.key]
            page.text(MARGIN, page.y, f.label, 9)
            page.text(MARGIN + 330, page.y, shown_value(f.key, v["value"]), 9, "700")
            page.text(WIDTH - MARGIN, page.y, nice_date(v.get("measuredAt")), 8.5, colour=MUTED, right=True)
            page.y -= 4
        page.y -= 12


def result_line(s):
    if s["disease"] == "skin":
        top = (s.get("topConditions") or [{}])[0]
        return f"Most likely: {top.get('label', '—')} ({round(top.get('probability', 0) * 100)}%)"
    level = (s.get("level") or "").capitalize()
    if s.get("kind") == "guideline":
        return f"{level} (guideline check, not a model)"
    return f"{level} risk · estimated {round((s.get('probability') or 0) * 100)}%"


def reason_line(s, r, first):
    if s.get("kind") == "guideline":
        return r["label"]
    if s["disease"] == "skin":
        top = (s.get("topConditions") or [{}])[0].get("label", "this condition")
        return f"{r['label']} {'pointed towards' if r['direction'] == 'up' else 'pointed away from'} {top}"
    verb = "raised" if r["direction"] == "up" else "lowered"
    return f"{r['label']} {verb} the risk" + (" the most" if first else "")


def draw_results(page, screenings):
    if not screenings:
        return
    page.need(40)
    page.text(MARGIN, page.y, "Screening results", 12, "800", PURPLE)
    page.y -= 14
    for s in screenings:
        reasons = [reason_line(s, r, i == 0) for i, r in enumerate(s.get("reasons", [])[:3])]
        extra = [s["note"]] if s.get("note") else []
        if s.get("suggestion"):
            extra.append(s["suggestion"])
        lines = sum(len(page.wrap(t, 8.5, WIDTH - 2 * MARGIN - 80)) for t in reasons + extra)
        box = 50 + 12 * lines
        page.need(box + 10)
        top = page.y
        page.pdf.setFillColor(white)
        page.pdf.setStrokeColor(LINE)
        page.pdf.roundRect(MARGIN, top - box, WIDTH - 2 * MARGIN, box, 10, stroke=1, fill=1)
        page.pdf.drawImage(ImageReader(str(ASSETS / f"{PICTURES[s['disease']]}.png")), MARGIN + 10, top - 48, 38, 38, mask="auto")
        page.text(MARGIN + 58, top - 20, DISEASES[s["disease"]], 11, "800")
        # coloured pill for the level (skin results have no level)
        summary = result_line(s)
        fill, ink = LEVEL_COLOURS.get(s.get("level") or "", (LAVENDER, PURPLE))
        width = pdfmetrics.stringWidth(summary, "Nunito-700", 8.5) + 16
        page.pdf.setFillColor(fill)
        page.pdf.roundRect(WIDTH - MARGIN - 12 - width, top - 26, width, 16, 8, stroke=0, fill=1)
        page.text(WIDTH - MARGIN - 20, top - 21, summary, 8.5, "700", ink, right=True)
        page.text(MARGIN + 58, top - 34, f"{DISCLAIMER}  ·  {nice_date(s.get('createdAt'))}", 7.5, colour=MUTED)
        y = top - 50
        for t in reasons:
            for i, line in enumerate(page.wrap(t, 8.5, WIDTH - 2 * MARGIN - 80)):
                page.text(MARGIN + 58, y, ("•  " if i == 0 else "    ") + line, 8.5)
                y -= 12
        for t in extra:
            for line in page.wrap(t, 8.5, WIDTH - 2 * MARGIN - 80):
                page.text(MARGIN + 58, y, line, 8.5, colour=MUTED)
                y -= 12
        page.y = top - box - 10
    page.y -= 14


def build_pdf(patient, visit, values, screenings, document_id, exported_by):
    """The finished PDF as bytes, with prism-data.json attached."""
    payload = make_payload(patient, visit["date"][:10], values, document_id)
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_L, border=1, box_size=6)
    qr.add_data(to_qr_text(payload))
    qr_png = io.BytesIO()
    qr.make_image(fill_color="#2B1D33", back_color="white").save(qr_png)
    qr_png.seek(0)

    out = io.BytesIO()
    pdf = canvas.Canvas(out, pagesize=A4, pageCompression=1)
    pdf.setTitle(f"Prism visit summary — {patient['firstName']} {patient['lastName']}")
    pdf.setAuthor("Prism")
    footer = f"Exported by {exported_by} on {date.today().strftime('%d %b %Y').lstrip('0')} · {DISCLAIMER} The GP reviews every value before it is used."
    page = Page(pdf, footer)
    draw_header(page, patient, visit, document_id, qr_png)
    draw_results(page, screenings)
    draw_values(page, values)
    page.finish_page()
    pdf.save()

    # attach the machine-readable copy
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(out.getvalue())))
    writer.add_attachment(ATTACHMENT, json.dumps(payload, indent=1, ensure_ascii=False).encode())
    writer.add_metadata({"/PrismDocument": document_id})
    final = io.BytesIO()
    writer.write(final)
    return final.getvalue()
