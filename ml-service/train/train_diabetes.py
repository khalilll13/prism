"""Diabetes card (women): D9, Pima. Final model: LightGBM with class weights, tuned on F1 (D9 notebook)."""
import numpy as np
import pandas as pd
from lightgbm import LGBMClassifier

from common import DATA, train_and_save

# Cleaning, copied from the D9 notebook (section 5): a living person can't have 0 for these
df = pd.read_csv(DATA / "diabetes_D9.csv")
for col in ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]:
    df.loc[df[col] == 0, col] = np.nan

numbers = ["Pregnancies", "Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI", "Pedigree", "Age"]
X = df.drop(columns="Outcome")
y = df["Outcome"]                                               # 1 = diabetes

# Family history -> Pedigree. The form asks a yes/no question, the model wants the pedigree score
# (a number that grows with the relatives who have diabetes). D9 has no yes/no column, so we can't
# split the women by family history directly. We use the closest honest stand-in: the median of
# the women in the lower half of the pedigree scores (= 25th percentile) for "no family history",
# and the median of the upper half (= 75th percentile) for "family history".
pedigree = {
    "no_family_history": round(float(X["Pedigree"].quantile(0.25)), 3),
    "family_history": round(float(X["Pedigree"].quantile(0.75)), 3),
}
print("Pedigree used for the yes/no question:", pedigree)

train_and_save(
    "diabetes", X, y, numbers, [],
    # class_weight="balanced" gives the same weights as compute_sample_weight("balanced", y) in the notebook.
    # Written this way, calibration (below, in common.py) learns on the real, unweighted proportions.
    model=LGBMClassifier(verbose=-1, random_state=42, class_weight="balanced"),
    settings={"num_leaves": [4, 8, 15, 31]},
    scoring="f1",
    extra={"pedigree": pedigree},
)
