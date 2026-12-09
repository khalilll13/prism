"""Settings in one place."""
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"

# Risk levels on the estimated probability (spec: Low < 20%, Moderate 20–50%, High > 50%)
RISK_THRESHOLDS = {"low": 0.20, "high": 0.50}

# Skin: suggest a dermatology referral when the most likely condition is below this probability
SKIN_REFER_BELOW = 0.60


def level_for(probability):
    if probability < RISK_THRESHOLDS["low"]:
        return "low"
    if probability > RISK_THRESHOLDS["high"]:
        return "high"
    return "moderate"
