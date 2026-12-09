"""The form's values as they appear on paper: label, unit, section, and the words a lab report uses.

Used by the export (to print labels and units) and by the reader (to find each value in a document).
Keys are the same as the visit form (frontend/src/app/core/clinical/fields.ts).
Lab reports in Tunisia are often in French, so the synonyms cover English and French.
"""
from dataclasses import dataclass, field


@dataclass
class PaperField:
    key: str
    label: str
    unit: str                      # unit Prism stores
    section: str
    words: list = field(default_factory=list)       # regular expressions, lower case, without accents
    hard: tuple = (None, None)     # impossible outside this range (same as the form)
    # other units seen on reports -> factor to multiply by to get Prism's unit
    other_units: dict = field(default_factory=dict)
    kind: str = "number"           # number | yes_no | choice | score


SECTIONS = {
    "vitals": "Vitals", "sugar": "Blood sugar", "kidney": "Kidney panel",
    "liver": "Liver panel", "heart": "Heart and exercise test", "skin": "Skin examination",
}

GLUCOSE = {"g/L": 100, "mmol/L": 18.016}
FIELDS = [
    PaperField("systolic_bp", "Resting systolic blood pressure", "mmHg", "vitals", [r"systolic", r"pression arterielle systolique"], (50, 300)),
    PaperField("diastolic_bp", "Diastolic blood pressure", "mmHg", "vitals", [r"diastolic", r"pression arterielle diastolique"], (20, 200)),
    PaperField("weight", "Weight", "kg", "vitals", [r"\bweight\b", r"\bpoids\b"], (20, 300)),
    PaperField("height", "Height", "cm", "vitals", [r"\bheight\b", r"\btaille\b"], (100, 230)),
    PaperField("pregnancies", "Number of pregnancies", "", "vitals", [r"pregnanc", r"grossesse"], (0, 25)),
    PaperField("diabetes_family", "Family history of diabetes", "", "vitals", [], kind="yes_no"),
    PaperField("triceps_skinfold", "Triceps skinfold thickness", "mm", "vitals", [r"skinfold", r"pli cutane"], (1, 100)),

    # specific before general: the 2-hour glucose before the fasting glucose, HbA1c before haemoglobin
    PaperField("ogtt_glucose", "Glucose 2 h after a 75 g oral glucose tolerance test", "mg/dL", "sugar",
               [r"ogtt", r"\b2\s?h(ours?)?\b.*glucose", r"glucose.*\b2\s?h", r"hgpo", r"glycemie.*\b2\s?h", r"tolerance"],
               (20, 900), GLUCOSE),
    PaperField("hba1c", "HbA1c", "%", "sugar", [r"hb\s?a[1il]c", r"glycated", r"glyquee", r"\ba1c"], (3, 20)),
    PaperField("insulin", "Insulin, 2 h", "µU/mL", "sugar", [r"insulin"], (0, 1000), {"mU/L": 1, "µU/mL": 1, "uU/mL": 1}),
    PaperField("fasting_glucose", "Fasting blood glucose", "mg/dL", "sugar",
               [r"fasting.*glucose", r"glucose.*fasting", r"glycemie a jeun", r"\bglycemie\b", r"blood glucose"], (20, 900), GLUCOSE),

    PaperField("haemoglobin", "Haemoglobin", "g/dL", "kidney", [r"ha?emoglobin(?!.*(a1c|glyc))", r"hemoglobine(?!.*glyq)", r"\bhgb\b", r"^hb\b"],
               (2, 25), {"g/L": 0.1}),
    PaperField("urine_sg", "Urine specific gravity", "", "kidney", [r"specific gravity", r"densite"], (1.000, 1.040), kind="choice"),
    PaperField("urine_albumin", "Urine albumin (dipstick 0–5)", "", "kidney", [r"urine albumin", r"albuminurie", r"proteinurie"], (0, 5), kind="choice"),
    PaperField("serum_creatinine", "Serum creatinine", "mg/dL", "kidney", [r"creatinin"], (0.1, 25),
               {"mg/L": 0.1, "µmol/L": 1 / 88.42, "umol/L": 1 / 88.42}),
    PaperField("hypertension", "High blood pressure (known)", "", "kidney", [], kind="yes_no"),
    PaperField("diabetes_known", "Diabetes (known)", "", "kidney", [], kind="yes_no"),

    PaperField("direct_bilirubin", "Direct bilirubin", "mg/dL", "liver", [r"direct bilirubin", r"conjugated bilirubin", r"bilirubine (directe|conjuguee)"],
               (0, 40), {"mg/L": 0.1, "µmol/L": 1 / 17.1, "umol/L": 1 / 17.1}),
    PaperField("total_bilirubin", "Total bilirubin", "mg/dL", "liver", [r"total bilirubin", r"bilirubine totale", r"bilirubin,? total"],
               (0, 80), {"mg/L": 0.1, "µmol/L": 1 / 17.1, "umol/L": 1 / 17.1}),
    PaperField("alk_phos", "Alkaline phosphatase", "IU/L", "liver", [r"alkaline phosphatase", r"phosphatases? alcalines?", r"\balp\b", r"\bpal\b"],
               (10, 3000), {"U/L": 1, "UI/L": 1, "IU/L": 1}),
    PaperField("alt", "ALT", "IU/L", "liver", [r"\balt\b", r"sgpt", r"\balat\b", r"\btgp\b"], (1, 5000), {"U/L": 1, "UI/L": 1, "IU/L": 1}),
    PaperField("ast", "AST", "IU/L", "liver", [r"\bast\b", r"sgot", r"\basat\b", r"\btgo\b"], (1, 6000), {"U/L": 1, "UI/L": 1, "IU/L": 1}),
    PaperField("total_proteins", "Total proteins", "g/dL", "liver", [r"total proteins?", r"protides totaux", r"proteines totales"], (2, 12), {"g/L": 0.1}),
    PaperField("albumin", "Albumin", "g/dL", "liver", [r"^albumin", r"serum albumin", r"albumine"], (0.5, 7), {"g/L": 0.1}),

    PaperField("cholesterol", "Serum cholesterol", "mg/dL", "heart", [r"(total )?cholesterol(?!.*(hdl|ldl))", r"cholesterol total"],
               (50, 800), {"g/L": 100, "mmol/L": 38.67}),
    PaperField("chest_pain_type", "Chest pain type", "", "heart", [], kind="choice"),
    PaperField("max_heart_rate", "Maximum heart rate (exercise test)", "bpm", "heart", [r"max(imum)? heart rate", r"frequence cardiaque max"], (50, 240)),
    PaperField("exercise_angina", "Exercise-induced angina", "", "heart", [], kind="yes_no"),
    PaperField("oldpeak", "ST depression (oldpeak)", "mm", "heart", [r"oldpeak", r"st depression", r"sous-decalage"], (-3, 8)),
    PaperField("st_slope", "ST slope", "", "heart", [], kind="choice"),
    PaperField("resting_ecg", "Resting ECG", "", "heart", [], kind="choice"),
]
for sign, words in [("erythema", "Erythema"), ("scaling", "Scaling"), ("definite_borders", "Definite borders"),
                    ("itching", "Itching"), ("koebner", "Koebner phenomenon"), ("polygonal_papules", "Polygonal papules"),
                    ("follicular_papules", "Follicular papules"), ("oral_mucosal", "Oral mucosal involvement"),
                    ("knee_elbow", "Knee and elbow involvement"), ("scalp", "Scalp involvement")]:
    FIELDS.append(PaperField(sign, words, "0–3", "skin", [], (0, 3), kind="score"))
FIELDS.append(PaperField("skin_family_history", "Family history of skin disease", "", "skin", [], kind="yes_no"))

BY_KEY = {f.key: f for f in FIELDS}

CHOICE_WORDS = {
    "chest_pain_type": {"typical": "Typical angina", "atypical": "Atypical angina", "non_anginal": "Non-anginal pain", "asymptomatic": "Asymptomatic"},
    "st_slope": {"up": "Upsloping", "flat": "Flat", "down": "Downsloping"},
    "resting_ecg": {"normal": "Normal", "st_t": "ST-T wave abnormality", "lvh": "Left ventricular hypertrophy"},
}


def shown_value(key, value):
    """A stored value as printed on the export: 'Yes', 'Flat', '1.010', '2.6 mg/dL'."""
    f = BY_KEY.get(key)
    if f is None:
        return str(value)
    if f.kind == "yes_no":
        return "Yes" if value in (True, 1, "1", "yes", "true") else "No"
    if key == "urine_sg":
        return f"{float(value):.3f}"
    if f.kind == "choice":
        return CHOICE_WORDS.get(key, {}).get(str(value), str(value))
    if f.kind == "score":
        return f"{value} of 3"
    number = f"{value:g}" if isinstance(value, (int, float)) else str(value)
    return f"{number} {f.unit}".strip()
