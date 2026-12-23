"""Convert inert text into a sequence of evidence-backed decisions."""
import re

from .features import hostname
from .model import predict
from .rules import matches

MAX_CHARS = 8000
MAX_TURNS = 80
MAX_LINKS = 25
# A conservative extractor. Explicit URL mode also accepts bare hostnames.
LINK = re.compile(r"(?<![\w@.])(?:https?://|www\.)[^\s<>\"']+", re.I)
SPEAKER = re.compile(r"^(?:\[(\d{1,2}:\d{2})\] )?([\w .'-]{1,32}):\s+(.+)$")
ALERT = 60


def parse(raw, mode):
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError("Add some text or a URL to analyze.")
    if len(raw) > MAX_CHARS:
        raise ValueError(f"Use at most {MAX_CHARS:,} characters.")
    if mode not in ("transcript", "message", "url"):
        raise ValueError("Choose a transcript, message or URL.")
    lines = raw.splitlines() if mode == "transcript" else [raw]
    turns = []
    for line in lines:
        text = " ".join(line.split())
        if not text:
            continue
        label = {"message": "Message", "url": "Website", "transcript": "Speaker"}[mode]
        time = None
        speaker = SPEAKER.match(text) if mode == "transcript" else None
        if speaker:
            time, label, text = speaker.groups()
        turns.append({"speaker": label, "time": time, "text": text})
    if len(turns) > MAX_TURNS:
        raise ValueError(f"Use at most {MAX_TURNS} non-empty turns.")
    return turns


def analyze(raw: str, mode="transcript") -> dict:
    turns = parse(raw, mode)
    seen = set()
    context = 0
    strongest = None
    link_count = 0
    for number, turn in enumerate(turns, start=1):
        text = turn["text"]
        findings, links = [], []
        masked = list(text)
        if mode == "url":
            candidates = [(0, text)]
        else:
            candidates = [(m.start(), m.group().rstrip(".,;:!?)]}")) for m in LINK.finditer(text)]
        for start, address in candidates:
            link_count += 1
            if link_count > MAX_LINKS:
                raise ValueError(f"Check at most {MAX_LINKS} links at once.")
            end = start + len(address)
            masked[start:end] = " " * len(address)
            try:
                result = predict(hostname(address))
            except ValueError:
                if mode == "url":
                    raise
                links.append({"start": start, "end": end, "error": "Could not parse this address."})
                continue
            result.update(start=start, end=end, turn=number)
            links.append(result)
            if strongest is None or result["points"] > strongest["points"]:
                strongest = result
        # Prevent text in a URL path from activating a language rule.
        for rule, match in matches("".join(masked)):
            if rule.key in seen:
                continue
            seen.add(rule.key)
            context += rule.points
            findings.append({"key": rule.key, "label": rule.label, "points": rule.points,
                             "why": rule.explanation, "turn": number, "quote": match.group(),
                             "start": match.start(), "end": match.end()})
        baseline = strongest["points"] if strongest else 0
        turn.update(findings=findings, links=links, context=context, baseline=baseline,
                    score=min(100, baseline + context))
    return {"mode": mode, "turns": turns, "threshold": ALERT}
