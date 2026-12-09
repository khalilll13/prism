"""Diabetes card (D9, women only). Men get the guideline check in guideline.py instead."""
from ..fields import Field, InputError, check_required, describe_number, is_empty, read

FIELDS = [
    Field("age", "Age", "years", column="Age", from_patient=True),
    Field("ogtt_glucose", "Glucose 2 h after a 75 g oral glucose tolerance test", "mg/dL", column="Glucose"),
    Field("bmi", "BMI (or weight and height)", "kg/m²", column="BMI"),
    Field("diastolic_bp", "Diastolic blood pressure", "mm Hg", column="BloodPressure"),
    Field("pregnancies", "Number of pregnancies", column="Pregnancies"),
    Field("diabetes_family", "Family history of diabetes (parent or sibling)", kind="yes_no"),
    # Optional
    Field("insulin", "Insulin, 2 h", "µU/mL", required=False, column="Insulin"),
    Field("triceps_skinfold", "Triceps skinfold thickness", "mm", required=False, column="SkinThickness"),
    # Used to compute the BMI when it isn't given
    Field("weight", "Weight", "kg", required=False, limits=(20, 300)),
    Field("height", "Height", "cm", required=False, limits=(100, 230)),
]
BY_KEY = {f.key: f for f in FIELDS}
COMPUTED = {"Pedigree": "diabetes_family"}   # model column -> form value it comes from


def to_row(values, extra):
    pedigree = extra["pedigree"]          # see train_diabetes.py
    values = dict(values)
    if is_empty(values.get("bmi")) and not is_empty(values.get("weight")) and not is_empty(values.get("height")):
        weight, height = read(values, BY_KEY["weight"]), read(values, BY_KEY["height"])
        values["bmi"] = round(weight / (height / 100) ** 2, 1)
    check_required(values, FIELDS)

    row = {f.column: read(values, f) for f in FIELDS if f.column}
    family = read(values, BY_KEY["diabetes_family"])
    row["Pedigree"] = pedigree["family_history"] if family == 1 else pedigree["no_family_history"]
    if row["Pregnancies"] < 0 or row["Pregnancies"] != int(row["Pregnancies"]):
        raise InputError("Number of pregnancies: a whole number, 0 or more.", ["pregnancies"])
    return row


def describe(column, row, values):
    v = row[column]
    if column == "Age":
        return f"Age ({v:g} years)"
    if column == "Glucose":
        return describe_number("glucose 2 h after the glucose test", v, "mg/dL", (70, 139))
    if column == "BMI":
        word = "Low" if v < 18.5 else "Healthy" if v < 25 else "Overweight" if v < 30 else "High"
        return f"{word} BMI ({v:g})"
    if column == "BloodPressure":
        return describe_number("diastolic blood pressure", v, "mm Hg", (60, 89))
    if column == "Pregnancies":
        n = int(v)
        return "No pregnancy" if n == 0 else "1 pregnancy" if n == 1 else f"{n} pregnancies"
    if column == "Pedigree":
        return "Diabetes in the family" if str(values.get("diabetes_family")).lower() in ("1", "yes", "true") \
            else "No diabetes in the family"
    if column == "Insulin":
        return describe_number("insulin 2 h after the glucose test", v, "µU/mL", (16, 166))
    if column == "SkinThickness":
        return describe_number("triceps skinfold", v, "mm", (10, 30), words=("Thin", "Normal", "Thick"))
    return column
