"""The machine-readable copy of a Prism document.

Every exported PDF carries its data twice, so re-importing it is exact and needs no OCR:
  1. as an attached file, prism-data.json, inside the PDF;
  2. in the QR code printed on the page (for a printed copy that is photographed or scanned).
The QR code holds the same JSON, compressed: "PRISM1:" + base64(zlib(json)).
"""
import base64
import json
import zlib

PREFIX = "PRISM1:"
ATTACHMENT = "prism-data.json"


def make_payload(patient, visit_date, values, document_id):
    """Only what an import needs: who, when, and the values with their dates."""
    return {
        "prism": 1,
        "document": document_id,
        "patient": {k: patient.get(k) for k in ("firstName", "lastName", "dateOfBirth", "sex", "fileNumber")},
        "visitDate": visit_date,
        "values": values_by_date(values),
    }


def values_by_date(values):
    """{'2026-11-18': {'haemoglobin': 12.3, ...}, ...}: each date written once keeps the QR code small."""
    out = {}
    for key, v in values.items():
        if v and v.get("value") not in (None, ""):
            out.setdefault(v["measuredAt"][:10], {})[key] = v["value"]
    return out


def each_value(payload):
    """(key, value, date measured) for every value in a payload."""
    for day, group in payload.get("values", {}).items():
        for key, value in group.items():
            yield key, value, day


def to_qr_text(payload):
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    return PREFIX + base64.urlsafe_b64encode(zlib.compress(raw, 9)).decode()


def from_qr_text(text):
    """The payload from a QR code's text, or None when it isn't a Prism code."""
    text = (text or "").strip()
    if not text.startswith(PREFIX):
        return None
    try:
        return json.loads(zlib.decompress(base64.urlsafe_b64decode(text[len(PREFIX):])))
    except Exception:
        return None
