"""Pure Python. Training and inference use exactly the same normalization and features."""
from collections import Counter
from ipaddress import ip_address
from math import log2
import re
from urllib.parse import urlsplit


def hostname(address: str) -> str:
    """Parse a web address without resolving it or opening a connection."""
    address = address.strip()
    if not address or "\\" in address or any(c.isspace() for c in address):
        raise ValueError("Enter a web address without spaces.")
    if "://" not in address:
        address = "https://" + address.removeprefix("//")
    try:
        url = urlsplit(address)
        host = (url.hostname or "").rstrip(".").lower()
        port = url.port  # Force validation, even though the model ignores ports.
        if url.scheme not in ("http", "https") or port == 0:
            raise ValueError
        try:
            return str(ip_address(host))
        except ValueError:
            host = host.encode("idna").decode("ascii").lower()
            labels = host.split(".")
            if (len(host) > 253 or len(labels) < 2 or labels[-1].isdigit()
                    or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?", s) for s in labels)):
                raise ValueError
        return host.removeprefix("www.") if len(labels) > 2 else host
    except (ValueError, UnicodeError) as exc:
        raise ValueError("Use a valid HTTP(S) URL or a complete hostname.") from exc


def features(host: str) -> dict[str, float]:
    """Keep only host structure. Exclude the suffix text, path, scheme and page content."""
    try:
        ip_address(host)
        is_ip = 1
    except ValueError:
        is_ip = 0
    stem = host if is_ip else host.rsplit(".", 1)[0]
    labels = stem.split(".")
    counts = Counter(stem)
    length = len(stem)
    entropy = -sum((n / length) * log2(n / length) for n in counts.values())
    return {
        "Host length": min(80, length),
        "Longest label": min(50, max(map(len, labels))),
        "Extra labels": min(5, len(labels) - 1),
        "Digits": min(12, sum(c.isdigit() for c in stem)),
        "Hyphens": min(6, stem.count("-")),
        "Character entropy": round(entropy, 5),
        "Digit runs": min(6, len(re.findall(r"\d+", stem))),
        "IP address": is_ip,
        "Punycode": int(any(s.startswith("xn--") for s in labels)),
    }
