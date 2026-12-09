"""Liver card: D6, Indian Liver Patient Dataset. Final model: extra trees with class weights,
tuned on balanced accuracy, with simpler trees (D6 notebook)."""
import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesClassifier

from common import DATA, train_and_save

# Cleaning, copied from the D6 notebook (sections 2 and 5)
columns = ["Age", "Gender", "TB", "DB", "Alkphos", "Sgpt", "Sgot", "TP", "ALB", "A/G Ratio", "Selector"]
df = pd.read_csv(DATA / "liver_D6.csv", header=None, names=columns)   # the file has no header row
df = df.drop_duplicates()                                             # 13 copied rows
df["A/G Ratio"] = df["A/G Ratio"].fillna((df["ALB"] / (df["TP"] - df["ALB"])).round(2))
df.loc[df["DB"] > df["TB"], "DB"] = np.nan                            # direct > total bilirubin: impossible

X = df.drop(columns="Selector")
X["Gender"] = (X["Gender"] == "Male").astype(int)                     # male = 1
y = (df["Selector"] == 1).astype(int)                                 # 1 = liver patient

numbers = ["Age", "TB", "DB", "Alkphos", "Sgpt", "Sgot", "TP", "ALB", "A/G Ratio"]
categories = ["Gender"]

train_and_save(
    "liver", X, y, numbers, categories,
    # class_weight="balanced" = compute_sample_weight("balanced", y) in the notebook (no bootstrap here)
    model=ExtraTreesClassifier(random_state=42, class_weight="balanced"),
    settings={"n_estimators": [100, 200], "min_samples_leaf": [1, 5, 10]},
    scoring="balanced_accuracy",
)
