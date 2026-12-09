"""Checkpoint for step 1: one realistic request per disease, plus the error cases.
Run from the ml-service folder:  python -m tests.check_samples
"""
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

SAMPLES = [
    ("kidney (brief's example)", "kidney", "male",
     {"haemoglobin": 7.9, "urine_sg": "1.010", "urine_albumin": 1, "serum_creatinine": 10.8,
      "hypertension": False, "diabetes_known": True}),
    ("kidney, healthy", "kidney", "female",
     {"haemoglobin": 14.6, "urine_sg": "1.020", "urine_albumin": 0, "serum_creatinine": 0.9,
      "hypertension": False, "diabetes_known": False}),
    ("heart, typical high-risk", "heart", "male",
     {"age": 63, "chest_pain_type": "asymptomatic", "systolic_bp": 150, "max_heart_rate": 118,
      "exercise_angina": True, "oldpeak": 2.3, "st_slope": "flat", "cholesterol": 260}),
    ("heart, low-risk (no cholesterol: typical value used)", "heart", "female",
     {"age": 42, "chest_pain_type": "atypical", "systolic_bp": 120, "max_heart_rate": 172,
      "exercise_angina": False, "oldpeak": 0, "st_slope": "up"}),
    ("diabetes, woman", "diabetes", "female",
     {"age": 50, "ogtt_glucose": 168, "weight": 88, "height": 162, "diastolic_bp": 82,
      "pregnancies": 4, "diabetes_family": True}),
    ("diabetes, man (guideline)", "diabetes", "male",
     {"hba1c": 6.1, "fasting_glucose": 104}),
    ("liver, abnormal tests", "liver", "male",
     {"age": 55, "total_bilirubin": 3.8, "direct_bilirubin": 1.9, "alk_phos": 310, "alt": 120, "ast": 160,
      "total_proteins": 6.4, "albumin": 2.8}),
    ("liver, normal tests", "liver", "female",
     {"age": 38, "total_bilirubin": 0.7, "direct_bilirubin": 0.2, "alk_phos": 90, "alt": 22, "ast": 24,
      "total_proteins": 7.2, "albumin": 4.3}),
    ("skin, psoriasis-like", "skin", "female",
     {"erythema": 2, "scaling": 3, "definite_borders": 3, "itching": 1, "koebner": 2, "polygonal_papules": 0,
      "follicular_papules": 0, "oral_mucosal": 0, "knee_elbow": 3, "scalp": 2, "skin_family_history": True, "age": 34}),
    ("skin, lichen-planus-like", "skin", "male",
     {"erythema": 2, "scaling": 1, "definite_borders": 2, "itching": 3, "koebner": 1, "polygonal_papules": 3,
      "follicular_papules": 0, "oral_mucosal": 2, "knee_elbow": 0, "scalp": 0, "skin_family_history": False, "age": 45}),
]

ERRORS = [
    ("missing required values", "kidney", "female", {"haemoglobin": 12}),
    ("impossible value", "kidney", "female",
     {"haemoglobin": 60, "urine_sg": "1.020", "urine_albumin": 0, "serum_creatinine": 0.9,
      "hypertension": False, "diabetes_known": False}),
    ("direct > total bilirubin", "liver", "male",
     {"age": 55, "total_bilirubin": 1.0, "direct_bilirubin": 1.9, "alk_phos": 310, "alt": 120, "ast": 160,
      "total_proteins": 6.4, "albumin": 2.8}),
    ("man without any glucose value", "diabetes", "male", {}),
]

for title, disease, sex, values in SAMPLES:
    r = client.post(f"/predict/{disease}", json={"values": values, "sex": sex})
    assert r.status_code == 200, (title, r.status_code, r.text)
    res = r.json()
    head = f"{res['level'] or '-'} · {res['probability']}" if res["probability"] is not None else res["level"]
    print(f"\n{title}: {res['kind']} · {head} · {res['modelVersion']}")
    if res.get("topConditions"):
        print("   ", " | ".join(f"{c['label']} {c['probability']:.0%}" for c in res["topConditions"]), "·", res["suggestion"])
    for reason in res["reasons"]:
        print(f"   {'↑' if reason['direction'] == 'up' else '↓'} {reason['label']}")
    if res["filledWithTypical"]:
        print("    typical value used for:", ", ".join(res["filledWithTypical"]))
    if res.get("note"):
        print("    note:", res["note"])

print("\nError cases:")
for title, disease, sex, values in ERRORS:
    r = client.post(f"/predict/{disease}", json={"values": values, "sex": sex})
    print(f"   {title}: {r.status_code} · {r.json()['detail']['message']}")

models = client.get("/models").json()
print("\n/models:", ", ".join(f"{m['disease']} ({m['modelVersion']}, {len(m['inputs'])} inputs)" for m in models))
text = str(models).lower()
assert not any(w in text for w in ["accuracy", "auc", "f1", "precision", "recall"]), "a metric leaked into /models"
print("No metric in /models. Health:", client.get("/health").json())
