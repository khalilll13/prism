"""Diabetes check for men: the model was trained on women only (Pima), so men get the standard
American Diabetes Association thresholds instead. No probability, no model."""
from datetime import datetime, timezone

from .fields import Field, InputError, read

# (form key, words, unit, prediabetes from, diabetes from, accepted range)
TESTS = [
    ("hba1c", "HbA1c", "%", 5.7, 6.5, (3, 20)),
    ("fasting_glucose", "Fasting glucose", "mg/dL", 100, 126, (20, 900)),
    ("ogtt_glucose", "Glucose 2 h after the glucose test", "mg/dL", 140, 200, (20, 900)),
]
FIELDS = [Field(key, words, unit, required=False, limits=limits) for key, words, unit, _, _, limits in TESTS]
LEVEL = {"normal": "low", "prediabetes": "moderate", "diabetes": "high"}
ORDER = {"normal": 0, "prediabetes": 1, "diabetes": 2}


def check(values):
    findings = []
    for (key, words, unit, pre, diabetes, (low, high)), field in zip(TESTS, FIELDS):
        value = read(values, field)
        if value is None:
            continue
        if not low <= value <= high:
            raise InputError(f"{words} {value:g} {unit} is not possible. Check the value.", [key])
        category = "normal" if value < pre else "prediabetes" if value < diabetes else "diabetes"
        shown = f"{value:g}%" if unit == "%" else f"{value:g} {unit}"
        findings.append((category, key, f"Guideline check (not a model): {words} {shown} is in the {category} range"))

    if not findings:
        raise InputError("Men get a guideline check: enter a fasting glucose, an HbA1c "
                         "or a glucose 2 h after the glucose test.", [t[0] for t in TESTS])

    findings.sort(key=lambda f: -ORDER[f[0]])                  # the most worrying first
    worst = findings[0][0]
    return {
        "disease": "diabetes",
        "kind": "guideline",
        "probability": None,
        "level": LEVEL[worst],
        "reasons": [{"feature": key, "label": label, "direction": "up" if cat != "normal" else "down", "weight": None}
                    for cat, key, label in findings],
        "modelVersion": "guideline-ada",
        "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "filledWithTypical": [],
        "note": "Prism's diabetes model was trained on women only.",
    }
