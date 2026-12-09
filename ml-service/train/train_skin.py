"""Skin card: D16, Dermatology, with the 12 clinical attributes only (a GP has no biopsy).

New for the app: we compare four methods with 5-fold cross-validation and keep the best.
The result is the most likely of 6 skin conditions, not a cancer risk, so it is not calibrated
like the binary models: the card shows the condition and its probability.
"""
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier
from sklearn.ensemble import ExtraTreesClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GridSearchCV
from sklearn.pipeline import Pipeline

from common import DATA, make_preprocessing, train_and_save

# Cleaning, copied from the D16 notebook (section 5)
df = pd.read_csv(DATA / "skin_D16.csv", na_values="?")         # 8 ages written '?'
df.loc[df["age"] == 0, "age"] = np.nan                          # age 0: a missing age

signs = ["erythema", "scaling", "definite_borders", "itching", "koebner_phenomenon", "polygonal_papules",
         "follicular_papules", "oral_mucosal_involvement", "knee_and_elbow_involvement", "scalp_involvement",
         "family_history"]
numbers = ["age"]
X = df[numbers + signs]
y = df["class"]                                                 # 1 to 6

conditions = {1: "psoriasis", 2: "seborrheic dermatitis", 3: "lichen planus", 4: "pityriasis rosea",
              5: "chronic dermatitis", 6: "pityriasis rubra pilaris"}

candidates = {
    "CatBoost": (CatBoostClassifier(verbose=0, random_state=42, allow_writing_files=False), {"depth": [4, 6]}),
    "Extra trees": (ExtraTreesClassifier(random_state=42), {"n_estimators": [100, 200], "min_samples_leaf": [1, 5]}),
    "Random forest": (RandomForestClassifier(random_state=42), {"n_estimators": [100, 200], "min_samples_leaf": [1, 5]}),
    "Logistic regression": (LogisticRegression(max_iter=2000), {"C": [0.1, 1, 10]}),
}

# Compare the four with 5-fold cross-validation on all rows (accuracy, as in the D16 notebook)
scores = {}
for name, (model, settings) in candidates.items():
    pipeline = Pipeline([("prepare", make_preprocessing(numbers, signs)), ("model", model)])
    search = GridSearchCV(pipeline, {f"model__{k}": v for k, v in settings.items()}, cv=5, scoring="accuracy", n_jobs=-1)
    search.fit(X, y)
    scores[name] = search.best_score_
    print(f"   {name}: cross-validated accuracy {search.best_score_:.3f} (report only)")

winner = max(scores, key=scores.get)
print("Kept:", winner)
model, settings = candidates[winner]

train_and_save(
    "skin", X, y, numbers, signs, model=model, settings=settings, scoring="accuracy",
    calibrate=False, extra={"conditions": conditions, "method": winner},
)
