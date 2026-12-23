"""A small regression suite with hand-labelled fictional cases. No live targets."""
import json
from .model import DATA
from .analyze import analyze, ALERT

CASES = json.loads((DATA / "cases.json").read_text(encoding="utf-8"))
SLICES = json.loads((DATA / "score_counts.json").read_text(encoding="utf-8"))


def stress_test(threshold):
    """Count true and false decisions within each subset of the held-out hosts."""
    results = {}
    for name, (legit, phish) in SLICES.items():
        results[name] = {
            "tn": sum(legit[:threshold]), "fp": sum(legit[threshold:]),
            "fn": sum(phish[:threshold]), "tp": sum(phish[threshold:]),
        }
    return results


def evaluate(threshold=ALERT):
    if type(threshold) is not int or not 30 <= threshold <= 90:
        raise ValueError("Use an alert threshold from 30 to 90.")
    rows = []
    for case in CASES:
        turns = analyze(case["input"], case["mode"])["turns"]
        final = turns[-1]
        triggered = next((i for i, turn in enumerate(turns, 1) if turn["score"] >= threshold), None)
        rows.append({"id": case["id"], "baseline": final["baseline"], "score": final["score"],
                     "has_url": any("host" in link for t in turns for link in t["links"]),
                     "first_alert": triggered, "expected": case["alert"]})
    return {"threshold": threshold, "rows": rows,
            "host_subsets": stress_test(threshold),
            "baseline": counts(rows, "baseline", threshold),
            "combined": counts(rows, "score", threshold)}


def counts(rows, field, threshold):
    totals = {"tp": 0, "tn": 0, "fp": 0, "fn": 0}
    for row in rows:
        alert = row[field] >= threshold
        key = ("t" if alert == row["expected"] else "f") + ("p" if alert else "n")
        totals[key] += 1
    return totals
