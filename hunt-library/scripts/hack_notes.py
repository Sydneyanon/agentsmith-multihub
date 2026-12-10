"""Hack notes from the X scout (TSK, 8 Dec 2026). Two commands:
  python3 scripts/hack_notes.py fold
      inbox/x-hacks.jsonl -> hacks/notes.jsonl. Removes duplicates (same link and same protocol), matches each note to a bug-type card by
      plain keyword overlap, and writes a "new shape" proposal for notes that match none. A note never becomes a library
      rule here: promotion needs a recheck on 2+ older contests (hunt-engine/AUTOPILOT.md step 4); until then it stays
      a searchable note.
  python3 scripts/hack_notes.py recent [--before YYYY-MM-DD] [--days 60]
      The "recent hacks" list reviewers read at the start of a hunt. For a sealed blind run pass --before <the day the
      contest ended>: a hack that happened after the contest would leak hindsight into the score.
A note is free text: {"links": [...], "date": "YYYY-MM-DD", "protocol", "loss_usd", "what_went_wrong", "guessed_type",
"code_kind": [...], "vulnerable_ref"}; the older inbox keys (source_url, date_of_incident, root_cause) are read too.
Origin rule (12 Dec 2026; hunt-engine/tools/provenance.py): a note that says an origin other than hack-note, names a
live run or a private folder, carries a term of a live run or repeats a private live lesson is never folded (counted
as `refused`); if the rule cannot be loaded, nothing is folded."""
import sys, json, re, datetime as D
from pathlib import Path
LIB = Path(__file__).resolve().parent.parent
INBOX, NOTES = LIB / "inbox/x-hacks.jsonl", LIB / "hacks/notes.jsonl"

def norm(n):
    links = n.get("links") or ([n["source_url"]] if n.get("source_url") else [])
    return {"key": re.sub(r"[?#].*$", "", (links[0] if links else n.get("protocol", "")).lower().rstrip("/")), "links": links,
            "date": n.get("date") or n.get("date_of_incident") or "", "protocol": n.get("protocol", ""), "loss_usd": n.get("loss_usd"),
            "what_went_wrong": n.get("what_went_wrong") or n.get("root_cause") or n.get("notes") or "", "guessed_type": n.get("guessed_type") or n.get("promise_broken") or "",
            "code_kind": n.get("code_kind") or [], "vulnerable_ref": n.get("vulnerable_ref") or ""}

def words(s): return set(re.findall(r"[a-z]{4,}", s.lower())) - {"that", "this", "with", "from", "which", "were", "when", "their", "into", "have", "been", "attacker", "contract", "protocol", "funds"}

def match(note, cards):
    w = words(note["what_went_wrong"] + " " + note["guessed_type"]); best, score = None, 0
    for k, c in cards.items():
        s = len(w & words(" ".join(str(c.get(f, "")) for f in ("name", "bug_class", "code_shape_that_causes_it", "how_to_spot"))))
        if s > score: best, score = k, s
    return (best, score) if score >= 3 else (None, score)

def slug(s): return re.sub(r"[^a-z0-9]+", "", (s or "").lower())

def load(p): return [json.loads(l) for l in open(p) if l.strip()] if p.exists() else []

def fold():
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "hunt-engine" / "tools"))
    try: import provenance as PV
    except ImportError: sys.exit("REFUSED: the origin rule (hunt-engine/tools/provenance.py) could not be loaded; nothing folded")
    he, cache, refused = LIB.parent / "hunt-engine", {}, 0
    cards = json.loads((LIB / "findings-v2/patterns.json").read_text())["patterns"]
    have = {n["key"]: n for n in load(NOTES)}; new, shapes = 0, []
    for raw in load(INBOX):
        if not isinstance(raw, dict) or raw.get("origin") not in (None, "hack-note") or PV.refuse_reason(raw, he, need_origin=False, cache=cache, hub_names=False):
            refused += 1; continue
        n = norm(raw)
        if not n["key"]: continue
        if n["key"] in have:
            # one note per hack, not per link: a roundup post can cover several hacks (same rule as the hub)
            if slug(have[n["key"]]["protocol"]) == slug(n["protocol"]): continue
            n["key"] = n["key"] + "#" + slug(n["protocol"])
            if n["key"] in have: continue
        card, score = match(n, cards); n["card"] = card; n["card_overlap"] = score; n["folded_on"] = D.date.today().isoformat()
        have[n["key"]] = n; new += 1
        if not card: shapes.append({"kind": "new-shape-from-hack", "protocol": n["protocol"], "date": n["date"], "what_went_wrong": n["what_went_wrong"], "links": n["links"],
                                    "status": "proposed: needs a recheck on 2+ older contests before it may become a rule"})
    NOTES.parent.mkdir(exist_ok=True); NOTES.write_text("".join(json.dumps(n) + "\n" for n in sorted(have.values(), key=lambda x: x["date"])))
    if shapes:
        with open(LIB / f"proposals/{D.date.today().isoformat()}-hacks.jsonl", "a") as f: f.write("".join(json.dumps(s) + "\n" for s in shapes))
    print(json.dumps({"notes": len(have), "new": new, "new_shape_proposals": len(shapes), "refused": refused}))

def recent(before, days):
    end = D.date.fromisoformat(before) if before else D.date.today(); start = end - D.timedelta(days=days)
    rows = [n for n in load(NOTES) if n["date"] and start.isoformat() <= n["date"] < end.isoformat()] if before else [n for n in load(NOTES) if n["date"] and n["date"] >= start.isoformat()]
    print(f"# Hacks in the {days} days before {end.isoformat()} ({len(rows)})\nCheck each against the code in front of you: same kind of code, same mistake?\n")
    for n in rows: print(f"- {n['date']} {n['protocol']} (${n['loss_usd'] or '?'} lost; {n['card'] or 'new shape'}): {n['what_went_wrong']}" + (f" Code kind: {', '.join(n['code_kind'])}." if n["code_kind"] else ""))

if __name__ == "__main__":
    a = sys.argv[1:]; opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    fold() if a[:1] == ["fold"] else recent(opt("--before"), int(opt("--days", "60"))) if a[:1] == ["recent"] else sys.exit(__doc__)
