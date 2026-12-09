"""Kidney card (D12, the 6 routine tests)."""
from ..fields import Field, check_required, describe_number, read

FIELDS = [
    Field("haemoglobin", "Haemoglobin", "g/dL", column="hemo"),
    Field("urine_sg", "Urine specific gravity", column="sg"),
    Field("urine_albumin", "Urine albumin (dipstick 0–5)", column="al"),
    Field("serum_creatinine", "Serum creatinine", "mg/dL", column="sc"),
    Field("hypertension", "High blood pressure", kind="yes_no", column="htn"),
    Field("diabetes_known", "Diabetes", kind="yes_no", column="dm"),
]


def to_row(values, extra):
    check_required(values, FIELDS)
    return {f.column: read(values, f) for f in FIELDS}


def describe(column, row, values):
    v = row[column]
    if column == "hemo":
        return describe_number("haemoglobin", v, "g/dL", (12, 17))
    if column == "sg":
        word = "Low" if v <= 1.010 else "Normal" if v >= 1.020 else "Borderline"
        return f"{word} urine specific gravity ({v:.3f})"
    if column == "al":
        return "No albumin in the urine" if v == 0 else f"Albumin in the urine (level {v:g} of 5)"
    if column == "sc":
        return describe_number("serum creatinine", v, "mg/dL", (0.6, 1.3))
    if column == "htn":
        return "High blood pressure" if v == 1 else "No high blood pressure"
    if column == "dm":
        return "Diabetes" if v == 1 else "No diabetes"
    return column
