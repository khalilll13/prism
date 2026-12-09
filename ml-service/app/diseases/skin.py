"""Skin card (D16, the 12 clinical attributes). The result is the most likely of 6 conditions."""
from ..fields import Field, check_required, read

SIGNS = {  # form key: (model column, words used in the reasons)
    "erythema": ("erythema", "redness (erythema)"),
    "scaling": ("scaling", "scaling"),
    "definite_borders": ("definite_borders", "definite borders"),
    "itching": ("itching", "itching"),
    "koebner": ("koebner_phenomenon", "Koebner phenomenon"),
    "polygonal_papules": ("polygonal_papules", "polygonal papules"),
    "follicular_papules": ("follicular_papules", "follicular papules"),
    "oral_mucosal": ("oral_mucosal_involvement", "oral mucosal involvement"),
    "knee_elbow": ("knee_and_elbow_involvement", "knee and elbow involvement"),
    "scalp": ("scalp_involvement", "scalp involvement"),
}
FIELDS = [Field(key, words.capitalize() if key != "koebner" else words, "0–3", kind="score", column=column)
          for key, (column, words) in SIGNS.items()]
FIELDS += [
    Field("skin_family_history", "Family history of skin disease", kind="yes_no", column="family_history"),
    Field("age", "Age", "years", column="age", from_patient=True),
]
WORDS = {column: words for column, words in SIGNS.values()}


def to_row(values, extra):
    check_required(values, FIELDS)
    return {f.column: read(values, f) for f in FIELDS}


def describe(column, row, values):
    v = row[column]
    if column == "age":
        return f"Age ({v:g} years)"
    if column == "family_history":
        return "Family history of skin disease" if v == 1 else "No family history of skin disease"
    strength = {0: "No", 1: "Mild", 2: "Moderate", 3: "Strong"}[int(v)]
    return f"{strength} {WORDS[column]}" + (f" ({int(v)} of 3)" if v else "")
