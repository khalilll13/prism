"""Shared training steps, used by the five train_<disease>.py scripts.

Each script cleans its dataset exactly as in its notebook, then calls train_and_save().
The steps here are the notebooks' steps 2 to 5, run once on all rows:

  fill the gaps (median for numbers, most frequent value for categories)
  -> min-max scaling -> the winning model, tuned with GridSearchCV (5-fold)
  -> calibration (binary models), so that "62%" really means about 62%.
"""
from datetime import date
from pathlib import Path

import joblib
import numpy as np
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import GridSearchCV
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MinMaxScaler

DATA = Path(__file__).resolve().parent.parent / "data"
MODELS = Path(__file__).resolve().parent.parent / "models"
VERSION_SUFFIX = date.today().strftime("%Y-%m")      # e.g. "2026-12"


def make_preprocessing(numbers, categories):
    """Fill the gaps, then scale every column between 0 and 1 (as in the notebooks)."""
    fill = ColumnTransformer(
        [("numbers", SimpleImputer(strategy="median"), numbers),
         ("categories", SimpleImputer(strategy="most_frequent"), categories)],
        verbose_feature_names_out=False,
    )
    return Pipeline([("fill", fill), ("scale", MinMaxScaler())])


def input_ranges(X, numbers, margin=0.10):
    """Values the service accepts: the range seen in training, plus a margin of 10% of that range."""
    ranges = {}
    for col in numbers:
        low, high = float(X[col].min()), float(X[col].max())
        extra = (high - low) * margin
        ranges[col] = [round(max(low - extra, 0.0) if low >= 0 else low - extra, 3), round(high + extra, 3)]
    return ranges


def train_and_save(disease, X, y, numbers, categories, model, settings, scoring,
                   calibrate=True, extra=None):
    """Tune on all rows with 5-fold GridSearchCV, calibrate, and save everything in models/<disease>.joblib."""
    X = X[numbers + categories]                     # fixed column order
    pipeline = Pipeline([("prepare", make_preprocessing(numbers, categories)), ("model", model)])

    # 1. Choose the settings with GridSearchCV, 5-fold, on all rows
    grid = {f"model__{name}": values for name, values in settings.items()}
    search = GridSearchCV(pipeline, grid, cv=5, scoring=scoring, n_jobs=-1)
    search.fit(X, y)
    best = search.best_estimator_                   # refitted on all rows
    print(f"{disease}: best settings {search.best_params_}, cross-validated {scoring} {search.best_score_:.3f}")
    print("   (this score is for the report only: the service never returns it)")

    # 2. Calibrate the probabilities (binary models). The tree model stays as it is, for the SHAP reasons.
    tree_model = best.named_steps["model"]
    if calibrate:
        final = Pipeline([
            ("prepare", make_preprocessing(numbers, categories)),
            ("model", CalibratedClassifierCV(clone(tree_model), cv=5)),
        ])
        final.fit(X, y)
    else:
        final = best

    prepare = best.named_steps["prepare"]
    fill = prepare.named_steps["fill"]
    fill_values = dict(zip(numbers + categories, np.concatenate(
        [t.statistics_ for name, t, cols in fill.transformers_ if name != "remainder" and len(cols)])))

    bundle = {
        "disease": disease,
        "model_version": f"{disease}-{VERSION_SUFFIX}",
        "pipeline": final,                          # what predicts the probability
        "prepare": prepare,                         # the same filling + scaling, for the explanations
        "tree_model": tree_model,                   # uncalibrated model, explained with SHAP
        "background": prepare.transform(X),         # preprocessed training rows (needed only by a linear model)
        "columns": numbers + categories,            # column order after preparation
        "numbers": numbers,
        "categories": categories,
        "fill_values": {k: float(v) for k, v in fill_values.items()},
        "ranges": input_ranges(X, numbers),
        "classes": [int(c) for c in search.classes_],
        "settings": {k.replace("model__", ""): v for k, v in search.best_params_.items()},
        "rows": len(X),
        "extra": extra or {},
    }
    MODELS.mkdir(exist_ok=True)
    path = MODELS / f"{disease}.joblib"
    joblib.dump(bundle, path)
    print(f"   saved {path.name} ({bundle['model_version']}, {len(X)} rows)")
    return bundle
