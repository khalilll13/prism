"""Heart card (D1). Turns the form into the model's columns, and model columns into plain words."""
from ..fields import Field, check_required, describe_number, read

FIELDS = [
    Field("age", "Age", "years", column="age", from_patient=True),
    Field("sex", "Sex", kind="choice", options={"female": 0, "male": 1}, column="sex", from_patient=True),
    Field("chest_pain_type", "Chest pain type", kind="choice",
          options={"typical": 1, "atypical": 2, "non_anginal": 3, "asymptomatic": 4}, column="chest pain type"),
    Field("systolic_bp", "Resting blood pressure", "mm Hg", column="resting bp s"),
    Field("max_heart_rate", "Maximum heart rate", "bpm", column="max heart rate"),
    Field("exercise_angina", "Exercise-induced angina", kind="yes_no", column="exercise angina"),
    Field("oldpeak", "ST depression (oldpeak)", "mm", column="oldpeak"),
    Field("st_slope", "ST slope", kind="choice", options={"up": 1, "flat": 2, "down": 3}, column="ST slope"),
    # Optional: filled with the training median (or most frequent value) when missing
    Field("cholesterol", "Serum cholesterol", "mg/dL", required=False, column="cholesterol"),
    Field("fasting_glucose", "Fasting blood glucose", "mg/dL", required=False, limits=(20, 900)),
    Field("resting_ecg", "Resting ECG", kind="choice", options={"normal": 0, "st_t": 1, "lvh": 2},
          required=False, column="resting ecg"),
]
GLUCOSE = FIELDS[9]
COMPUTED = {"fasting blood sugar": "fasting_glucose"}   # model column -> form value it comes from


def to_row(values, extra):
    check_required(values, FIELDS)
    row = {f.column: read(values, f) for f in FIELDS if f.column}
    glucose = read(values, GLUCOSE)                       # the model only knows "above 120 mg/dL, yes or no"
    row["fasting blood sugar"] = None if glucose is None else int(glucose > 120)
    return row


def describe(column, row, values):
    v = row[column]
    if column == "age":
        return f"Age ({v:g} years)"
    if column == "sex":
        return "Male sex" if v == 1 else "Female sex"
    if column == "chest pain type":
        return {1: "Typical angina", 2: "Atypical chest pain", 3: "Non-anginal chest pain",
                4: "Chest pain type: asymptomatic"}[int(v)]
    if column == "resting bp s":
        return describe_number("resting blood pressure", v, "mm Hg", (90, 139))
    if column == "cholesterol":
        return describe_number("cholesterol", v, "mg/dL", (120, 200))
    if column == "fasting blood sugar":
        return "Fasting blood sugar above 120 mg/dL" if v == 1 else "Fasting blood sugar 120 mg/dL or less"
    if column == "resting ecg":
        return {0: "Normal resting ECG", 1: "ST-T abnormality on resting ECG",
                2: "Left ventricular hypertrophy on ECG"}[int(v)]
    if column == "max heart rate":
        expected = 220 - row["age"]                      # usual maximum for the age
        word = "Low" if v < 0.85 * expected else "Good"
        return f"{word} maximum heart rate on exercise ({v:g} bpm)"
    if column == "exercise angina":
        return "Angina during exercise" if v == 1 else "No angina during exercise"
    if column == "oldpeak":
        word = "Little or no" if v <= 0.5 else "Mild" if v <= 1.5 else "Marked"
        return f"{word} ST depression ({v:g} mm)"
    if column == "ST slope":
        return {1: "Upsloping ST segment", 2: "Flat ST slope", 3: "Downsloping ST segment"}[int(v)]
    return column
