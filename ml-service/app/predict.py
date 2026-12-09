"""Load the five models and answer one prediction: probability, level and the three main reasons."""
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
import shap

from . import guideline
from .documents.labels import BY_KEY as PAPER_FIELDS
from .config import MODELS_DIR, SKIN_REFER_BELOW, level_for
from .diseases import diabetes, heart, kidney, liver, skin
from .fields import InputError, read

MODULES = {"heart": heart, "diabetes": diabetes, "kidney": kidney, "liver": liver, "skin": skin}


# What is physically possible, the same limits as the visit form (frontend fields.ts, documents/labels.py)
HARD_LIMITS = {key: f.hard for key, f in PAPER_FIELDS.items() if f.kind == "number" and f.hard[0] is not None}
HARD_LIMITS["age"] = (0, 120)

class DiseaseModel:
    def __init__(self, disease):
        self.disease = disease
        self.module = MODULES[disease]
        self.bundle = joblib.load(MODELS_DIR / f"{disease}.joblib")
        tree = self.bundle["tree_model"]
        try:
            self.explainer = shap.TreeExplainer(tree)         # tree models: the brief's choice
        except Exception:                                     # a linear model, if one ever wins
            self.explainer = shap.LinearExplainer(tree, self.bundle["background"])

    # ---- inputs

    def check_ranges(self, values, row):
        """Impossible values are refused. A possible value the model never saw in training is accepted,
        and the result says so: a tree model treats it like the nearest value it knows, so the estimate is less certain."""
        ranges = self.bundle["ranges"]
        unusual = []
        for f in self.module.FIELDS:
            if f.kind != "number":
                continue
            value = row.get(f.column) if f.column else read(values, f)
            if value is None:
                continue
            unit = f" {f.unit}" if f.unit else ""
            hard = HARD_LIMITS.get(f.key) or f.limits
            if hard and not hard[0] <= value <= hard[1]:
                raise InputError(f"{f.label}: {value:g}{unit} is not possible ({hard[0]:g}–{hard[1]:g}{unit}). "
                                 "Check the value.", [f.key])
            low, high = ranges.get(f.column, (None, None)) if f.column else (None, None)
            if low is not None and not low <= value <= high:
                unusual.append(f"{f.label[0].lower() + f.label[1:]} {value:g}{unit}")
        return unusual

    def column_key(self, column):
        """Form value a model column comes from (for the 'feature' of each reason)."""
        for f in self.module.FIELDS:
            if f.column == column:
                return f.key
        return getattr(self.module, "COMPUTED", {}).get(column, column)

    # ---- prediction

    def predict(self, values, sex):
        values = {**values, "sex": sex}
        row = self.module.to_row(values, self.bundle["extra"])
        unusual = self.check_ranges(values, row)

        columns = self.bundle["columns"]
        X = pd.DataFrame([[row.get(c) for c in columns]], columns=columns, dtype=float)   # missing -> NaN
        filled = [c for c in columns if row.get(c) is None]   # optional values left empty: the typical value is used

        probabilities = self.bundle["pipeline"].predict_proba(X)[0]
        classes = self.bundle["classes"]
        if self.disease == "skin":
            target = int(np.argmax(probabilities))            # explain the most likely condition
        else:
            target = classes.index(1)                         # explain "has the disease"

        reasons = self.reasons(X, row, values, target, filled)
        result = {
            "disease": self.disease,
            "kind": "model",
            "probability": round(float(probabilities[target]), 2),
            "level": None if self.disease == "skin" else level_for(float(probabilities[target])),
            "reasons": reasons,
            "modelVersion": self.bundle["model_version"],
            "createdAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
            "filledWithTypical": self.filled_labels(filled),
            "note": (f"Outside the values this model learned from: {', '.join(unusual)}. "
                     "The estimate is less certain.") if unusual else None,
        }
        if self.disease == "skin":
            result.update(self.skin_conditions(probabilities))
        return result

    def filled_labels(self, filled):
        """Names of the optional values left empty (the model used a typical value for them)."""
        labels = {f.key: f.label for f in self.module.FIELDS}
        return [labels.get(self.column_key(c), c) for c in filled]

    def reasons(self, X, row, values, target, filled):
        """The 3 values that moved the result most, in plain words (SHAP on the uncalibrated tree model)."""
        prepared = self.bundle["prepare"].transform(X)
        contributions = np.asarray(self.explainer(prepared).values)[0]
        if contributions.ndim == 2:                           # one column of contributions per class
            contributions = contributions[:, target]

        columns = self.bundle["columns"]
        entered = [i for i in range(len(columns)) if columns[i] not in filled]   # never explain a typical value
        total = sum(abs(contributions[i]) for i in entered) or 1.0
        top = sorted(entered, key=lambda i: -abs(contributions[i]))[:3]
        return [{
            "feature": self.column_key(columns[i]),
            "label": self.module.describe(columns[i], row, values),
            "direction": "up" if contributions[i] > 0 else "down",
            "weight": round(abs(float(contributions[i])) / total, 2),   # share of the explanation; never shown
        } for i in top]

    def skin_conditions(self, probabilities):
        names = self.bundle["extra"]["conditions"]
        classes = self.bundle["classes"]
        order = np.argsort(probabilities)[::-1][:3]
        top = [{"label": names[classes[i]], "probability": round(float(probabilities[i]), 2)} for i in order]
        refer = top[0]["probability"] < SKIN_REFER_BELOW
        return {
            "topConditions": top,
            "detail": f"Most likely: {top[0]['label']}",
            "suggestion": "Refer to a dermatologist: the pattern is not clear-cut." if refer
                          else "A dermatology referral can confirm the condition.",
            "suggestRefer": refer,
        }


def load_models():
    return {disease: DiseaseModel(disease) for disease in MODULES}


def predict(models, disease, values, sex):
    if disease == "diabetes" and sex == "male":
        return guideline.check(values)                       # the model was trained on women only
    return models[disease].predict(values, sex)


def describe_models(models):
    """For GET /models: each disease's inputs and model version. No metric of any kind."""
    out = []
    for disease, m in models.items():
        inputs = []
        for f in m.module.FIELDS:
            low_high = m.bundle["ranges"].get(f.column) if f.column else (list(f.limits) if f.limits else None)
            inputs.append({
                "name": f.key, "label": f.label, "unit": f.unit, "required": f.required, "kind": f.kind,
                "options": list(f.options) if f.options else None,
                "range": low_high if f.kind == "number" else ([0, 3] if f.kind == "score" else None),
                "fromPatient": f.from_patient,
            })
        entry = {"disease": disease, "modelVersion": m.bundle["model_version"], "inputs": inputs,
                 "result": "most likely condition" if disease == "skin" else "risk"}
        if disease == "diabetes":
            entry["sex"] = "female"
            entry["guidelineForMen"] = [{"name": f.key, "label": f.label, "unit": f.unit, "range": list(f.limits)}
                                        for f in guideline.FIELDS]
        out.append(entry)
    return out
