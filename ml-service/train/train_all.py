"""Train the five models, one after the other: python train_all.py"""
import runpy
from pathlib import Path

for disease in ["heart", "diabetes", "kidney", "liver", "skin"]:
    print(f"\n=== {disease} ===")
    runpy.run_path(str(Path(__file__).parent / f"train_{disease}.py"), run_name="__main__")
