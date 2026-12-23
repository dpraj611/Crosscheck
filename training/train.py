"""Run from the project root with python -m training.train. Only this step uses sklearn."""
import csv
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
from zipfile import ZipFile

import numpy as np
import tldextract
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, precision_score, recall_score, f1_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import StandardScaler

from crosscheck.features import features, hostname

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "training/phiusiil.zip"
SOURCE = "https://archive.ics.uci.edu/static/public/967/phiusiil+phishing+url+dataset.zip"
DIGEST = "0a639fd03aea6308c5b1c10c92aa23c2ce1505447a9137271865cd0badc9a59a"
SEED = 42


def read_data():
    if not ARCHIVE.exists():
        with urlopen(SOURCE, timeout=90) as response:
            ARCHIVE.write_bytes(response.read())
    if hashlib.sha256(ARCHIVE.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Unexpected UCI archive checksum. Check training/phiusiil.zip.")
    labels = {}
    path_counts = [[0, 0], [0, 0]]
    skipped = 0
    with ZipFile(ARCHIVE) as archive, archive.open("PhiUSIIL_Phishing_URL_Dataset.csv") as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig")):
            # UCI encodes phishing as 0. Crosscheck uses 1 for phishing.
            y = 1 - int(row["label"])
            try:
                host = hostname(row["URL"])
                has_path = urlsplit(row["URL"]).path not in ("", "/")
            except ValueError:
                skipped += 1
                continue
            path_counts[y][int(has_path)] += 1
            labels.setdefault(host, set()).add(y)
    # A host-only model cannot distinguish pages with opposite labels on one host.
    clean = {host: next(iter(ys)) for host, ys in labels.items() if len(ys) == 1}
    stats = {
        "source_rows": sum(map(sum, path_counts)) + skipped,
        "invalid_rows": skipped,
        "ambiguous_hosts": len(labels) - len(clean),
        "path_rate_by_class": [round(yes / (no + yes), 4) for no, yes in path_counts],
    }
    return clean, stats


def main():
    examples, stats = read_data()
    # Offline snapshot of the public suffix list. Keep related hosts on the same side.
    suffix = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)
    groups = np.array([suffix(h).top_domain_under_public_suffix or h for h in examples])
    names = list(features(next(iter(examples))))
    X = np.array([list(features(h).values()) for h in examples])
    y = np.array(list(examples.values()))
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=SEED)
    train, test = next(splitter.split(X, y, groups))
    assert set(groups[train]).isdisjoint(groups[test])

    scale = StandardScaler().fit(X[train])
    model = LogisticRegression(max_iter=500).fit(scale.transform(X[train]), y[train])
    scores = model.predict_proba(scale.transform(X[test]))[:, 1]
    predicted = scores >= 0.6  # same 60-point boundary as the analyst view
    # Export only aggregate score counts. The offline lab can recalculate the
    # confusion matrix for an integer cutoff without shipping any raw addresses.
    points = np.minimum(99, np.floor(scores * 100).astype(int))
    digits = X[test, names.index("Digits")] > 0
    slices = {}
    for name, mask in [("With digits", digits), ("Without digits", ~digits)]:
        slices[name] = [
            np.bincount(points[mask & (y[test] == label)], minlength=100).tolist()
            for label in (0, 1)
        ]
    stats.update({
        "seed": SEED, "train": len(train), "test": len(test),
        "train_groups": len(set(groups[train])), "test_groups": len(set(groups[test])),
        "threshold": 0.6,
        "precision": round(precision_score(y[test], predicted), 4),
        "recall": round(recall_score(y[test], predicted), 4),
        "f1": round(f1_score(y[test], predicted), 4),
        "roc_auc": round(roc_auc_score(y[test], scores), 4),
        "confusion": confusion_matrix(y[test], predicted).tolist(),
    })
    # Save plain numbers, which lets the app run offline without ML dependencies.
    payload = {"names": names, "mean": scale.mean_.tolist(), "scale": scale.scale_.tolist(),
               "weights": model.coef_[0].tolist(), "bias": float(model.intercept_[0]),
               "metrics": stats}
    dest = ROOT / "data/model.json"
    dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    (ROOT / "data/score_counts.json").write_text(json.dumps(slices) + "\n", encoding="utf-8")
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
