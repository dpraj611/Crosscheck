"""Score one hostname with the small logistic regression saved by training/train.py."""
import json
from math import exp, floor
from pathlib import Path

from .features import features

DATA = Path(__file__).resolve().parents[1] / "data"
MODEL = json.loads((DATA / "model.json").read_text(encoding="utf-8"))


def predict(host: str) -> dict:
    values = features(host)
    terms = []
    logit = MODEL["bias"]
    for i, name in enumerate(MODEL["names"]):
        z = (values[name] - MODEL["mean"][i]) / MODEL["scale"][i]
        effect = z * MODEL["weights"][i]
        logit += effect
        terms.append({"name": name, "value": values[name], "effect": round(effect, 4)})

    probability = 1 / (1 + exp(-logit))
    return {"host": host, "points": min(99, floor(100 * probability)),
            "bias": round(MODEL["bias"], 4), "terms": terms}
