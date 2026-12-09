"""Liver card (D6). The albumin/globulin ratio is computed from albumin and total proteins."""
from ..fields import Field, InputError, check_required, describe_number, read

FIELDS = [
    Field("age", "Age", "years", column="Age", from_patient=True),
    Field("sex", "Sex", kind="choice", options={"female": 0, "male": 1}, column="Gender", from_patient=True),
    Field("total_bilirubin", "Total bilirubin", "mg/dL", column="TB"),
    Field("direct_bilirubin", "Direct bilirubin", "mg/dL", column="DB"),
    Field("alk_phos", "Alkaline phosphatase", "IU/L", column="Alkphos"),
    Field("alt", "ALT", "IU/L", column="Sgpt"),
    Field("ast", "AST", "IU/L", column="Sgot"),
    Field("total_proteins", "Total proteins", "g/dL", column="TP"),
    Field("albumin", "Albumin", "g/dL", column="ALB"),
]

COMPUTED = {"A/G Ratio": "albumin"}   # model column -> form value it comes from


def to_row(values, extra):
    check_required(values, FIELDS)
    row = {f.column: read(values, f) for f in FIELDS}
    if row["DB"] > row["TB"]:
        raise InputError("Direct bilirubin can't be higher than total bilirubin. Check both values.",
                         ["direct_bilirubin", "total_bilirubin"])
    if row["ALB"] >= row["TP"]:
        raise InputError("Albumin must be lower than total proteins. Check both values.", ["albumin", "total_proteins"])
    row["A/G Ratio"] = round(row["ALB"] / (row["TP"] - row["ALB"]), 2)    # albumin / globulin
    return row


def describe(column, row, values):
    v = row[column]
    names = {"TB": ("total bilirubin", "mg/dL", (0.1, 1.2)), "DB": ("direct bilirubin", "mg/dL", (0, 0.3)),
             "Alkphos": ("alkaline phosphatase", "IU/L", (44, 147)), "Sgpt": ("ALT", "IU/L", (7, 56)),
             "Sgot": ("AST", "IU/L", (10, 40)), "TP": ("total proteins", "g/dL", (6.0, 8.3)),
             "ALB": ("albumin", "g/dL", (3.5, 5.0))}
    if column in names:
        name, unit, normal = names[column]
        return describe_number(name, v, unit, normal)
    if column == "A/G Ratio":
        return f"{'Low' if v < 1 else 'Normal'} albumin/globulin ratio ({v:g})"
    if column == "Age":
        return f"Age ({v:g} years)"
    if column == "Gender":
        return "Male sex" if v == 1 else "Female sex"
    return column
