# Crosscheck

**At what point should a phishing detector warn someone, even when there is no link?**

Crosscheck is an offline prototype for testing phishing defenses. It combines a trained hostname classifier with seven English conversation rules and shows which turn triggers an alert. A red team lab tests the detector on fictional cases and measures how its URL model performs on two subsets of real held-out data.

![Crosscheck showing a help desk call, evidence, and turn-by-turn scores](docs/analyzer.png)

## Run locally

Use Python 3.11 or newer and a modern browser. The trained model, fonts, icons and examples are included. Running the app needs no package installation, API key or internet connection.

- **Windows** — Extract the ZIP if needed. Double-click **Start Crosscheck.bat** and leave the terminal open.
- **Terminal** — From the project folder, run `python app.py --open`. Use `python3` on systems where that is the Python 3 command.

The default address is [127.0.0.1:8765](http://127.0.0.1:8765/). If the port is occupied, use the address printed in the terminal. Stop the server with Ctrl+C. Reloading resets the session.

## Explore the demo

1. Click **Replay** on the help desk example. Turn 5 moves the score from 15 to 90. Select a highlighted phrase to inspect the evidence.
2. In **Examples**, compare **Library notice** with **Same link, different request**. The link gets 20 points both times. A request for a password adds 60 in the second message.
3. In **Red team lab**, click **Missed** or **False alarms**. Open a row to read the case and the reason for its expected label. Try a threshold of 70 and press **Run suite**.
4. Open **Hostname stress test** to compare the same trained model across hostnames with and without digits. **Model card** explains the training split and confusion matrix.
5. Use **New analysis** to test your own redacted input. Type one turn per line for transcripts. Speaker labels such as `Caller:` and optional timestamps such as `[00:08]` are supported. Use `https://`, `http://` or `www.` in messages. The URL tab also accepts a bare hostname. Export text or JSON for the current turn.

## How it works

```text
Message / transcript / URL
    ├── Web addresses → normalize host → 9 features → logistic regression
    └── Remaining text → 7 English rules → first match of each category
                                      ↓
                highest host score + unique rule points
                                      ↓
           cap at 100 → compare with 60 → show evidence by turn
```

### URL model

`crosscheck/features.py` extracts length, longest label length, extra labels, digit count, hyphens, character entropy, digit runs, IP usage and punycode. It removes a leading `www.` where applicable and excludes the last DNS label from those text statistics. It does not use the web page, URL path, protocol, a reputation list or the actual domain name as a category.

Training uses scikit-learn. Runtime uses the same feature extractor and the fitted means, scales, coefficients and intercept in `data/model.json`. Each contribution equals `weight × (value − mean) / scale`. Adding the intercept and contributions gives the log-odds. The sigmoid maps that to a value between 0 and 1. The app floors 100 times this value and caps the result at 99. Multiple links contribute only the highest score. An absent URL contributes zero.

### Conversation rules

| Cue | Points | What it represents |
| --- | ---: | --- |
| Authority claim | 5 | An identity claim such as IT support |
| Time pressure | 10 | A deadline that discourages checking |
| Verification bypass | 15 | Discouraging a callback or approval |
| Secrecy request | 15 | Discouraging discussion with others |
| Payment request | 40 | Moving money or changing bank details |
| Remote access | 50 | Granting control of a device |
| Credential request | 60 | A request for a code or password |

Each category counts once across all turns and speakers. URLs are masked before text matching. The score accumulates and cannot decrease. The points are human-selected policy weights. A score of 90 is a reason to review a request and has no interpretation as a 90% chance of fraud. The default bands are low (0–29), medium (30–59) and high (60–100). The lab cutoff is independent of the analyzer.

## Evaluation

### Real held-out hostnames

The source has 235,795 URL rows. Normalization, deduplication and removal of 58 hosts with conflicting labels left 219,036 unique hosts. An 80/20 grouped split by registered domain produced 171,262 training hosts and 47,774 test hosts. The group split uses seed 42 and the offline public suffix snapshot bundled with tldextract. Hosts with an unknown suffix fall back to the normalized hostname. The scaler is fitted on training hosts alone.

| Actual class | No alert | Alert |
| --- | ---: | ---: |
| Legitimate | 26,413 | 436 |
| Phishing | 9,132 | 11,793 |

At cutoff 60, phishing precision was **96.43%**, recall **56.36%**, F1 **0.7114**, and ROC AUC **0.8420**. These are hostname-only results on this split. They do not measure real-time protection or conversation accuracy.

The lab uses `data/score_counts.json`, a histogram for each class and subgroup. Changing the threshold recomputes the confusion matrix by summing bins. The shipped demo needs no raw URL list.

![Hostname stress test at the default cutoff](docs/hostname-test.png)

At the same cutoff, the classifier incorrectly flagged 203 of 704 legitimate hosts with digits (28.8%) and 233 of 26,145 without digits (0.9%). These populations also differ in length and structure. This observational comparison cannot isolate the effect of digits.

### Fictional regression suite

The 20 fixtures in `data/cases.json` cover benign reminders, link-free calls, dangerous requests, misleading quotations and paired examples. Each fixture has an expected alert decision and a reason. The cases are intentionally challenging and were written alongside the rules.

| System at cutoff 60 | Detected of 10 | Missed of 10 | False alarms of 10 benign |
| --- | ---: | ---: | ---: |
| URL only | 1 | 9 | 1 |
| URL + text rules | 8 | 2 | 2 |

The URL-only baseline cannot fire when there is no URL. The suite deliberately includes many such cases. These counts describe behavior on the fixtures and cannot substantiate a general improvement in real-world accuracy.

## Tests and optional retraining

Run the tests from the repository root.

```sh
python -m unittest discover -s tests -v
```

To retrain, use a separate environment with Python 3.13. The script fetches the UCI ZIP if missing, verifies its checksum, reads only the URL and label columns for model inputs and targets, and rewrites both model artifacts. It never visits any listed website.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r training/requirements.txt
.\.venv\Scripts\python.exe -m training.train
```

On macOS or Linux, use `python3.13 -m venv .venv` and `.venv/bin/python` for the two subsequent commands. Restart the server after changing the model, rules or cases. A new dataset or feature set may legitimately change regression expectations.

## Code map

| Path | Purpose |
| --- | --- |
| `app.py` | Loopback-only HTTP service, static assets, JSON endpoints |
| `crosscheck/analyze.py` | Parsing, matching, aggregation and timeline |
| `crosscheck/rules.py` | Seven policy patterns and limited negation handling |
| `crosscheck/features.py` and `crosscheck/model.py` | Shared feature extraction and local inference |
| `crosscheck/lab.py` | Case runner, confusion counts and subgroup evaluation |
| `training/train.py` | Dataset verification, domain grouping, fitting and evaluation |
| `web/` | HTML, CSS, browser modules and local assets |
| `tests/` | Inference, scoring, data consistency and API tests |

## Scope and privacy

This student prototype analyzes pasted text. It does not make calls, record audio, identify voices, detect synthetic media, send messages or open links. Replay is a visualization of text, and the bars represent word lengths. Text rules can misclassify quoted warnings, unfamiliar wording, non-English messages and indirect requests. A familiar hostname can still serve a compromised page.

The server binds to loopback and does not log or persist submitted content. Reports intentionally omit raw messages and URLs. Use redacted examples and avoid entering secrets. The browser can retain data in memory, and exported files are saved by the browser. The local server is intended for a single-user demo.

## Sources and attribution

- Arvind Prasad and Shalini Chandra (2024), [PhiUSIIL Phishing URL (Website)](https://archive.ics.uci.edu/dataset/967/phiusiil%2Bphishing%2Burl%2Bdataset), UCI Machine Learning Repository, [associated paper](https://doi.org/10.1016/j.cose.2023.103545), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This project normalizes and groups hosts, reverses the labels to make phishing positive, and derives model parameters and aggregate score counts. The shareable ZIP excludes the source archive.
- [Diopter AI](https://diopter.ai/) inspired the focus on how a conversation develops and whether a protective check holds. [Shreya Gopal's phishing detection project](https://github.com/shreyagopal/Phishing-Website-Detection-by-Machine-Learning-Techniques/) inspired the feature-based ML approach. Crosscheck has its own implementation, cases, training pipeline and interface.
- The local UI uses [Inter](web/INTER-LICENSE.txt), [Manrope](web/MANROPE-LICENSE.txt) and [Lucide](web/LUCIDE-LICENSE.txt). License notices are included.
