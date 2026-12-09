"""Heart card: D1, Heart Disease Comprehensive. Final model: CatBoost (the winner of the D1 notebook)."""
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier

from common import DATA, train_and_save

# Cleaning, copied from the D1 notebook (section 5)
df = pd.read_csv(DATA / "heart_D1.csv")
df = df.drop_duplicates()                                       # 272 copied rows -> 918 patients
df.loc[df["cholesterol"] == 0, "cholesterol"] = np.nan          # cholesterol 0 is impossible: missing
df.loc[df["resting bp s"] == 0, "resting bp s"] = np.nan        # blood pressure 0 is impossible: missing
df.loc[df["ST slope"] == 0, "ST slope"] = np.nan                # ST slope 0 is not a valid category

numbers = ["age", "resting bp s", "cholesterol", "max heart rate", "oldpeak"]
categories = ["sex", "chest pain type", "fasting blood sugar", "resting ecg", "exercise angina", "ST slope"]
X = df.drop(columns="target")
y = df["target"]                                                # 1 = heart disease

train_and_save(
    "heart", X, y, numbers, categories,
    model=CatBoostClassifier(verbose=0, random_state=42, allow_writing_files=False),  # no log folder
    settings={"depth": [2, 4, 6]},
    scoring="accuracy",
)
