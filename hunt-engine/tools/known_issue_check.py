"""Known-issue check before the seal (TSK, 12 Dec 2026: "Yes add the script check"). Read-only except its own output.

  python3 hunt-engine/tools/known_issue_check.py <run>/hunt [<run>/hunt-arm-K ...] [--no-write]

A reviewer never takes a finding out as "known" on their own. This check finds every place a reviewer did:
  KI-DROP   a dropped or seen item whose reason, outcome or code says known issue / publicly known / disclosed /
            acknowledged / previous audit (dropped*.json, seen*.json, drop-ledger.json): reopened for the gate
  KI-NOTE   a notes bullet (including "sound:" bullets) that sets something aside as known, disclosed, acknowledged or
            already audited: reopened for the gate
Every hit goes to <folder>/known-issue-reopen.json. The orchestrator gives each one to BOTH gate judges as a drop-rule
item; it stays out of the lists only if both judges rule `drop-stands` with a same-root-cause quote (DROP-RULE v4 rule 1;
under RC-20261212-known-issue-decision, all four of K1-K4). Exit 1 if anything was found, so it cannot be skipped
silently. It adds nothing to DROP-RULE: v4 already says a reviewer's known-issue call is not final; this enforces it,
because breach_check.py (frozen) reads only seen*.json and skips "sound:" notes. run.json records
"known_issue_check": true so later comparisons with older runs are not read as a rules effect.
"""
import glob, json, os, re, sys

KNOWN = re.compile(r"known[- ]issue|publicly (known|disclosed)|\bdisclosed\b|acknowledged|already (reported|known|audited)|"
                   r"(previous|prior|earlier) audit|audit report|zellic|spearbit|trail of bits|\bout of scope\b.*known|"
                   r"accepted risk|won'?t fix|as designed per (the )?(readme|docs)|known (bug|limitation|risk)", re.I)
REASON_KEYS = ("reason", "reason_code", "outcome", "tier", "why", "allowed_drop", "evidence")
ID = re.compile(r"\b[A-Z]-(?:[A-Z])?\d{2}\b")
READ_ONLY = re.compile(r"(did not|do not|never) (look up|recall|use)|sources read|inputs read", re.I)


def _items(path):
    try: d = json.load(open(path))
    except (OSError, ValueError): return []
    if isinstance(d, list): return d
    for k in ("items", "seen", "dropped", "drops", "rows", "claims"):
        if isinstance(d.get(k), list): return d[k]
    return []


def _dropped(item, path):
    """True if this item left the run: anything in a dropped file, or a seen / ledger row marked dropped and not carried"""
    if os.path.basename(path).startswith("dropped"): return True
    if item.get("carried") is True: return False
    oc = " ".join(str(item.get(k) or "") for k in ("outcome", "reason_code", "tier", "allowed_drop", "kind"))
    return bool(re.search(r"drop|known", oc, re.I))


def scan(folder):
    hits, seen_ids = [], set()
    files = sorted(glob.glob(os.path.join(folder, "dropped*.json")) + glob.glob(os.path.join(folder, "seen*.json")) +
                   glob.glob(os.path.join(folder, "drop-ledger.json")))
    for p in files:
        for it in _items(p):
            if not isinstance(it, dict): continue
            iid = it.get("id") or it.get("item")
            text = " ".join(str(it.get(k) or "") for k in REASON_KEYS)
            if iid in seen_ids or not KNOWN.search(text) or not _dropped(it, p): continue
            seen_ids.add(iid)
            hits.append({"kind": "KI-DROP", "id": iid, "title": it.get("title"), "where": it.get("where"),
                         "source": os.path.basename(p), "reason": text.strip()[:600]})
    kept = kept_ids(folder)
    for p in sorted(glob.glob(os.path.join(folder, "notes*.md"))):
        for n, line in enumerate(open(p, errors="replace"), 1):
            if not line.startswith("- "): continue
            body = line[2:].strip()
            if not KNOWN.search(body): continue
            if READ_ONLY.search(body): continue             # a statement of which sources were read, not a dismissal
            ids = ID.findall(body)
            if ids and all(i in kept or i in seen_ids for i in ids): continue   # kept as a claim, or already a KI-DROP
            hits.append({"kind": "KI-NOTE", "id": f"{os.path.basename(p)}:{n}", "mentions": ids or None,
                         "source": os.path.basename(p), "reason": body[:600]})
    return hits


def kept_ids(folder):
    """ids that went on as claims (claims*.json) or were carried forward (drop-ledger.json carried: true)"""
    out = set()
    for p in glob.glob(os.path.join(folder, "claims*.json")):
        out |= {str(c.get("id")) for c in _items(p) if isinstance(c, dict) and c.get("id")}
    for r in _items(os.path.join(folder, "drop-ledger.json")):
        if isinstance(r, dict) and r.get("carried") is True and r.get("item"): out.add(str(r["item"]))
    return out


def main(argv):
    write = "--no-write" not in argv
    folders = [a for a in argv if not a.startswith("--")]
    total = 0
    for f in folders:
        hits = scan(f); total += len(hits)
        for h in hits: print(f"{h['kind']} {os.path.basename(os.path.normpath(f))}/{h['id']}: {h['reason'][:150]}")
        if write: json.dump({"what": "reviewer known-issue calls reopened for both gate judges (tools/known_issue_check.py)", "items": hits},
                            open(os.path.join(f, "known-issue-reopen.json"), "w"), indent=1)
    print(f"SUMMARY known_issue_reopen={total}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
