"""One rule for "is this library row from that contest?" (10 Dec 2026, Malda: the library filed Sherlock's Malda as
2025-08-malda while the contest repo is 2025-07-malda and the title is "Malda", so an exact or substring match on the
contest field missed it and a practice run saw its answers).

A row matches a name when the name's core (lower case, date prefix and -judging / -audit / -contest suffixes dropped,
letters and digits only) equals the core of the row's contest field or of any repository named in its source URL, or
when the raw name appears inside either. Over-matching only hides extra library rows; under-matching leaks answers."""
import re

_DATE = re.compile(r"^\d{4}-\d{2}-")
_TAIL = re.compile(r"(-judging|-audit-contest|-audit|-contest|-findings)+$")
_REPO = re.compile(r"github\.com/[^/\s]+/([^/\s#?]+)")


def core(name):
    n = (name or "").strip().lower().rstrip("/").split("/")[-1]
    n = _TAIL.sub("", _DATE.sub("", n))
    return re.sub(r"[^a-z0-9]", "", n)


def row_cores(row):
    out = {core(row.get("contest"))}
    for url in (row.get("source_url"), row.get("url"), row.get("source")):
        for m in _REPO.finditer(str(url or "")):
            out.add(core(m.group(1)))
    return out - {""}


def matches(names, row):
    names = [n for n in (names if isinstance(names, (list, tuple, set)) else str(names or "").split(",")) if n and n.strip()]
    if not names: return False
    raw = " ".join(str(row.get(k) or "") for k in ("contest", "source_url", "url", "source")).lower()
    cores = row_cores(row)
    return any(n.strip().lower() in raw or core(n) in cores for n in names if core(n))
