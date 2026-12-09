"""Read a document and find the values the visit form needs.

The reader tries the exact ways first and OCR last:
  1. A Prism PDF: read the attached prism-data.json. Exact.
  2. A Prism QR code on a photo or scan: decode it. Exact.
  3. A PDF with real text (a lab's own PDF): read the text lines.
  4. A photo or a scanned PDF: OCR with Tesseract (English + French).

Nothing is saved here. The answer goes to the review screen, where the GP checks,
corrects, accepts or discards every value. The uploaded file is only kept in memory.
"""
import io
import json
import re
import unicodedata
from datetime import datetime

import numpy as np
from PIL import Image, ImageOps

from .labels import BY_KEY, FIELDS
from .payload import ATTACHMENT, each_value, from_qr_text

URINE_ALBUMIN_OPTIONS = [0, 1, 2, 3, 4, 5]
URINE_SG_OPTIONS = [1.005, 1.010, 1.015, 1.020, 1.025]
LOW_CONFIDENCE = 0.80
NUMBER = re.compile(r"(?<![\w.])-?\d+(?:[.,]\d+)?")
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
MONTHS.update({"fev": 2, "avr": 4, "mai": 5, "juin": 6, "juil": 7, "aou": 8, "déc": 12})


def plain(text):
    """Lower case, no accents, single spaces: 'Créatinine  Sérique' -> 'creatinine serique'."""
    text = text.replace("µ", "u").replace("μ", "u")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", text.lower()).strip()


def to_number(text):
    return float(text.replace(",", "."))


# ---------- 1 and 2: the exact ways ----------

def prism_attachment(pdf_bytes):
    """The payload attached to a Prism PDF, or None."""
    from pypdf import PdfReader
    try:
        files = PdfReader(io.BytesIO(pdf_bytes)).attachments
    except Exception:
        return None
    if ATTACHMENT in files:
        return json.loads(files[ATTACHMENT][0])
    return None


def prism_qr(image):
    """The payload in a Prism QR code on the image, or None."""
    import cv2
    grey = np.array(ImageOps.exif_transpose(image).convert("L"))
    if grey.shape[1] > 3000:
        grey = cv2.resize(grey, None, fx=3000 / grey.shape[1], fy=3000 / grey.shape[1])
    for detector in (cv2.QRCodeDetector(), cv2.QRCodeDetectorAruco()):
        for picture in (grey, cv2.resize(grey, None, fx=0.6, fy=0.6)):
            try:
                text, _, _ = detector.detectAndDecode(picture)
            except cv2.error:
                continue
            payload = from_qr_text(text)
            if payload:
                return payload
    return None


def from_payload(payload, source):
    values = {}
    for key, value, measured in each_value(payload):
        if key in BY_KEY:
            values[key] = {"value": value, "unit": BY_KEY[key].unit, "confidence": 1.0,
                           "sourceText": "Prism data", "measuredAt": measured}
    return {"source": source, "document": payload.get("document"), "patient": payload.get("patient"),
            "collectedAt": payload.get("visitDate"), "values": values, "warnings": []}


# ---------- 3 and 4: getting text lines ----------

def pdf_text_lines(pdf_bytes):
    """Text lines of a PDF that has real text; empty when it is a scan."""
    import pdfplumber
    lines = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages[:5]:
            for line in (page.extract_text(layout=False) or "").splitlines():
                if line.strip():
                    lines.append((line.strip(), 0.97))
    return lines


def pdf_pages_as_images(pdf_bytes, scale=3):
    import pypdfium2 as pdfium
    pdf = pdfium.PdfDocument(pdf_bytes)
    return [pdf[i].render(scale=scale).to_pil() for i in range(min(len(pdf), 5))]


def ocr_lines(image):
    """OCR text lines with a confidence (0-1) for each line."""
    import pytesseract
    image = ImageOps.exif_transpose(image).convert("L")
    if image.width < 1800:  # small photos read better enlarged
        factor = 1800 / image.width
        image = image.resize((int(image.width * factor), int(image.height * factor)), Image.LANCZOS)
    data = pytesseract.image_to_data(image, lang="eng+fra", config="--psm 6", output_type=pytesseract.Output.DICT)
    lines = {}
    for i, word in enumerate(data["text"]):
        if not word.strip():
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        lines.setdefault(key, []).append((word, float(data["conf"][i])))
    out = []
    for words in lines.values():
        text = " ".join(w for w, _ in words)
        confidences = [c for _, c in words if c >= 0]
        out.append((text, (sum(confidences) / len(confidences) / 100) if confidences else 0.5))
    return out


# ---------- finding the values in the lines ----------

def find_field(line, in_urine_section):
    """Which form field a line is about, or None."""
    text = plain(line)
    if in_urine_section:
        if re.search(r"specific gravity|densite", text):
            return BY_KEY["urine_sg"], text
        if re.search(r"albumin|protein", text):
            return BY_KEY["urine_albumin"], text
    for f in FIELDS:
        for pattern in f.words:
            match = re.search(pattern, text)
            if match:
                return f, text
    return None, text


def unit_key(unit):
    """A unit written in a comparable way: 'µmol/L' -> 'umoll', 'mg/dL' -> 'mgdl'."""
    unit = unit.replace("µ", "u").replace("μ", "u")
    return re.sub(r"[^a-z%]", "", plain(unit))


def ocr_unit_key(unit):
    """The same, also undoing the usual OCR slips: 'pU/mL' (µ read as p), 'mmoVL' (l/ read as V), 'mg/di'."""
    key = unit_key(unit)
    if key.startswith("p"):
        key = "u" + key[1:]
    key = key.replace("v", "l")
    if key.endswith("di"):
        key = key[:-2] + "dl"
    if key.endswith("1"):
        key = key[:-1] + "l"
    return key


def find_unit(f, unit_text):
    """(factor to Prism's unit, the unit's proper name) for a unit as written, or None if unknown."""
    known = {unit_key(f.unit): (1.0, f.unit)} if f.unit else {}
    known.update({unit_key(k): (v, k) for k, v in f.other_units.items()})
    for key in (unit_key(unit_text), ocr_unit_key(unit_text)):
        if key in known:
            return known[key]
    key = ocr_unit_key(unit_text)
    if len(key) >= 2:  # 'IU' for 'IU/L'
        for known_key, found in known.items():
            if known_key.startswith(key):
                return found
    return None


def tidy(number):
    """Round a converted value to what a lab would print: 133.3, 1.9, 0.24."""
    return round(number, 1) if abs(number) >= 10 else round(number, 2)


def read_value(f, text):
    """(value in Prism's unit, unit as written, a warning or None) from one line of text."""
    if f.key == "urine_albumin":
        plus = re.search(r"(\d)\s?\+|(\++)", text)
        if plus:
            return min(5, int(plus.group(1)) if plus.group(1) else len(plus.group(2))), "", None
        if re.search(r"negati|absent|trace", text):
            return 0, "", None
    numbers = [(m, to_number(m.group())) for m in NUMBER.finditer(text)]
    if f.key == "hba1c":
        for m, n in numbers:
            after = text[m.end():m.end() + 10].strip()
            if after.startswith("mmol/mol"):
                return round(n / 10.929 + 2.15, 1), "mmol/mol", None
    # prefer a number followed by a unit this field knows
    for m, n in numbers:
        # the unit is the next word, skipping stray marks OCR adds ('150 = mg/dL')
        words = [w for w in text[m.end():].split() if re.search(r"[a-z%µ]", w)]
        unit = words[0] if words else ""
        found = find_unit(f, unit) if unit else None
        if found is not None:
            factor, name = found
            return (n if factor == 1 else tidy(n * factor)), (name if factor != 1 else ""), None
    # otherwise the first number that is possible for this field
    low, high = f.hard
    for m, n in numbers:
        if low is None or low <= n <= high:
            return n, "", (None if not f.unit else f"No unit found for {f.label}; check it is in {f.unit}.")
    return None, "", None


def snap(value, options):
    return min(options, key=lambda o: abs(o - value))


def find_values(lines, collected_at):
    values, warnings, urine = {}, [], False
    for line, confidence in lines:
        text = plain(line)
        if re.fullmatch(r"(urinalysis|urine|examen des urines|bandelette urinaire)( .*)?", text) and len(text) < 40:
            urine = True
            continue
        if re.fullmatch(r"(blood sugar|kidney function|blood count|liver panel|lipids|glycemie|bilan hepatique|bilan renal)( .*)?", text):
            urine = False
            continue
        f, text = find_field(line, urine)
        if f is None or f.key in values:
            continue
        value, unit, warning = read_value(f, text)
        if value is None:
            continue
        if f.key == "urine_sg":
            value = snap(value, URINE_SG_OPTIONS)
        if f.key == "urine_albumin":
            value = snap(value, URINE_ALBUMIN_OPTIONS)
        low, high = f.hard
        if low is not None and not (low <= value <= high):
            # OCR often drops a decimal point: '12.3' read as '123'
            for divide in (10, 100):
                if low <= value / divide <= high and f.kind == "number":
                    warnings.append(f"{f.label}: read as {value:g}, which is not possible; Prism suggests {value / divide:g} {f.unit} (a missing decimal point). Check it.")
                    value, confidence = round(value / divide, 3), min(confidence, 0.6)
                    break
        if low is not None and not (low <= value <= high):
            warnings.append(f"{f.label}: {value:g} {f.unit} is outside what is possible ({low}–{high}); check the document.")
        if warning:
            warnings.append(warning)
        if confidence < LOW_CONFIDENCE and not any(w.startswith(f.label + ":") for w in warnings):
            warnings.append(f"{f.label}: the text was hard to read; check {value:g} {f.unit} against the document.")
        values[f.key] = {"value": value, "unit": f.unit, "confidence": round(min(confidence, 1.0), 2),
                         "sourceText": line.strip(), "measuredAt": collected_at}
        if unit:
            values[f.key]["convertedFrom"] = unit
    return values, warnings


# ---------- patient and dates ----------

def find_date(text):
    """A date in '18 Nov 2026', '18/11/2026' or '2026-11-18' form, as YYYY-MM-DD."""
    t = plain(text)
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", t)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"(\d{1,2})[/.](\d{1,2})[/.](\d{4})", t)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    m = re.search(r"(\d{1,2}) ([a-z]{3,9})\.? (\d{4})", t)
    if m:
        month = MONTHS.get(m.group(2)[:4]) or MONTHS.get(m.group(2)[:3])
        if month:
            return f"{m.group(3)}-{month:02d}-{int(m.group(1)):02d}"
    return None


def find_patient(lines):
    texts = [line for line, _ in lines]
    patient, collected = {}, None
    for i, line in enumerate(texts):
        t = plain(line)
        found = re.search(r"collected|prelev", t)
        if collected is None and found:
            collected = find_date(t[found.end():]) or (find_date(texts[i + 1]) if i + 1 < len(texts) else None)
        found = re.search(r"\bborn\b|\bne\(?e?\)? le\b|date de naissance", t)
        if "dateOfBirth" not in patient and found:
            born = find_date(t[found.end():])
            if born:
                patient["dateOfBirth"] = born
        if "sex" not in patient:
            if re.search(r"\b(female|femme|feminin)\b", t):
                patient["sex"] = "female"
            elif re.search(r"\b(male|homme|masculin)\b", t):
                patient["sex"] = "male"
        if "fileNumber" not in patient:
            m = re.search(r"\b(?:file|dossier)\s*(?:no\.?|n°)?\s*([A-Z]-?\d{3,6})", line, re.I)
            if m:
                patient["fileNumber"] = m.group(1).upper()
        if "lastName" not in patient:
            # 'Meriem ZOUARI': a first name followed by a last name in capitals
            for m in re.finditer(r"\b([A-Z][a-zà-ÿ'\-]+(?: [A-Z][a-zà-ÿ'\-]+)?) ([A-Z][A-Z'\-]{2,}(?: [A-Z][A-Z'\-]{2,})?)\b", line):
                before = plain(line[:m.start()])
                if re.search(r"\b(dr|doctor|docteur|pr)\.?$", before) or plain(m.group(2)) in ("ogtt", "sgpt", "sgot", "req", "alt", "ast"):
                    continue
                patient["firstName"], patient["lastName"] = m.group(1), m.group(2).title()
                break
    return (patient or None), collected


# ---------- the whole reader ----------

def read_document(content, filename="", content_type=""):
    name = filename.lower()
    is_pdf = content[:5] == b"%PDF-" or name.endswith(".pdf") or content_type == "application/pdf"
    images = []
    if is_pdf:
        payload = prism_attachment(content)
        if payload:
            return from_payload(payload, "prism")
        lines = pdf_text_lines(content)
        source = "pdf-text"
        if len(lines) < 5:  # a scan: no real text inside
            images = pdf_pages_as_images(content)
    else:
        try:
            images = [Image.open(io.BytesIO(content))]
        except Exception:
            raise ValueError("This file is not a PDF or an image Prism can read.")
        lines = []
    if images:
        for image in images:
            payload = prism_qr(image)
            if payload:
                return from_payload(payload, "prism-qr")
        lines = [line for image in images for line in ocr_lines(image)]
        source = "ocr"

    patient, collected = find_patient(lines)
    values, warnings = find_values(lines, collected)
    if not values:
        warnings.insert(0, "No values for the visit form were found in this document.")
    if source == "ocr":
        warnings.insert(0, "Read with OCR: check every value against the document before accepting it.")
    if collected is None:
        warnings.append("The collection date was not found; the visit date will be used.")
    return {"source": source, "document": None, "patient": patient, "collectedAt": collected,
            "values": values, "warnings": warnings}
