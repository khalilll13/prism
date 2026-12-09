"""Kidney card: D12, Chronic Kidney Disease (UCI). Final model: CatBoost on the 6 routine tests (D12 notebook)."""
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier

from common import DATA, train_and_save

# Cleaning, copied from the D12 notebook (sections 4 and 5)
df = pd.read_csv(DATA / "kidney_D12.csv")
for col in df.columns:                                          # 1. remove hidden tabs and spaces
    if df[col].dtype == object or str(df[col].dtype) == "str":
        df[col] = df[col].str.strip()
df = df.replace("?", np.nan)                                    # 2. '?' means missing
for col in ["pcv", "wc", "rc"]:
    df[col] = pd.to_numeric(df[col])
df = df.drop(columns="id")                                      # 3. id = row number of a sorted file
df.loc[df["sod"] < 50, "sod"] = np.nan                          # 4. impossible sodium
df.loc[df["pot"] > 10, "pot"] = np.nan                          #    impossible potassium
for col in ["htn", "dm"]:                                       # 5. yes/no -> 1/0
    df[col] = df[col].map({"no": 0, "yes": 1})
y = (df["classification"] == "ckd").astype(int)                 # 6. 1 = chronic kidney disease

numbers = ["hemo", "sg", "al", "sc"]                            # 7. only the 6 routine tests (improvement)
categories = ["htn", "dm"]
X = df[numbers + categories]

train_and_save(
    "kidney", X, y, numbers, categories,
    model=CatBoostClassifier(verbose=0, random_state=42, allow_writing_files=False),
    settings={"depth": [4, 6]},
    scoring="accuracy",
)
