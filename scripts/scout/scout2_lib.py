"""SCOUT-2 shared pieces: answer parsers (tolerant of long lists), the union of the four lens lists, and the rank order.

Matching and places are SCOUT-1's, imported unchanged from scripts/scout/grade.py (norm_file, norm_fn, rng, at, place, same_place,
blocks); grade.py itself is frozen and never edited.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade  # noqa: E402  (SCOUT-1's frozen grader: matching rule and place rule)

LENS_ARMS = ("MONEY", "PERMS", "MATHS", "ORDER")
PLAIN_ARMS = ("PLAIN1", "PLAIN2", "PLAIN3", "PLAIN4")  # four independent unlensed sweeps, one neutral prompt (TSK, after the draft)
LENS_NAME = {"MONEY": "money", "PERMS": "permissions", "MATHS": "maths", "ORDER": "order", **{a: "plain" for a in PLAIN_ARMS}}
CTRL = "CTRL"
RANK = "RANK"


def _item_ok(o):
    return isinstance(o, dict) and isinstance(o.get("file"), str) and o.get("file").strip() != ""


def parse_anomalies(text):
    """(items, mode). mode is one of:
      "strict"   the LAST fenced ```json block that parses to an object with an "anomalies" list (SCOUT-1's rule, applied to the
                 SCOUT-2 key); its dict items with a non-empty "file", in list order;
      "salvage"  no such block, but the text after the last `"anomalies"` key holds JSON objects: each `{...}` that json can decode
                 at its position and that has a non-empty "file" is kept, in text order (a long list cut off or with one broken
                 item loses only the broken items);
      "none"     neither: answered, no items.
    """
    bs = [b for b in grade.blocks(text) if isinstance(b, dict) and isinstance(b.get("anomalies"), list)]
    if bs:
        return [o for o in bs[-1]["anomalies"] if _item_ok(o)], "strict"
    k = text.rfind('"anomalies"')
    if k < 0:
        return [], "none"
    dec = json.JSONDecoder()
    out, i, tail = [], 0, text[k:]
    while True:
        j = tail.find("{", i)
        if j < 0:
            break
        try:
            o, end = dec.raw_decode(tail, j)
        except ValueError:
            i = j + 1
            continue
        if _item_ok(o):
            out.append(o)
            i = end
        else:
            i = j + 1
    return out, ("salvage" if out else "none")


def parse_order(text):
    """the rank step's order: the LAST fenced ```json block with an "order" list of strings; None when there is none"""
    bs = [b for b in grade.blocks(text) if isinstance(b, dict) and isinstance(b.get("order"), list)]
    if not bs:
        return None
    return [str(x) for x in bs[-1]["order"]]


def read_text(path):
    return open(path, encoding="utf-8", errors="replace").read() if os.path.exists(path) else None


def build_union(lists, arms=LENS_ARMS):
    """lists = {arm: [items]} for the four lens arms, or the four PLAIN arms with arms=PLAIN_ARMS (missing arm = []). Entries are places (SCOUT-1's place rule: (file, function),
    or (file, line range) for an item with no function, joining an overlapping function-less entry of the same file). Entries are
    numbered U001... in the order first met, reading the arms in the given order and each list in its order. Every item is kept as
    a member of exactly one entry; nothing is deduplicated away."""
    entries = []
    for arm in arms:
        for idx, it in enumerate(lists.get(arm) or []):
            p = grade.place(it)
            e = next((e for e in entries if grade.same_place(e["place"], p)), None)
            if e is None:
                e = {"id": f"U{len(entries) + 1:03d}", "place": p, "members": []}
                entries.append(e)
            e["members"].append({"arm": arm, "index": idx, "item": it})
    return entries


def union_public(entries):
    """what the rank step sees (UNION.json): id, file, function, line ranges and notes; no arm-internal indices"""
    out = []
    for e in entries:
        m0 = e["members"][0]["item"]
        out.append({"id": e["id"], "file": grade.norm_file(m0.get("file")), "function": grade.norm_fn(m0.get("function")),
                    "lines": [r for r in (grade.rng(m["item"].get("lines")) for m in e["members"]) if r],
                    "notes": [{"lens": LENS_NAME[m["arm"]] if str(m["item"].get("lens", "")).lower() != "outside" else "outside",
                               "what": str(m["item"].get("what", ""))[:300]} for m in e["members"]]})
    return out


def ranked(entries, order):
    """the rank step's full order of entries. Ids in `order` that are unknown or repeated are ignored; ids it leaves out are
    appended in union order (the rank step cannot delete). order None (no parsable answer) = union order."""
    by = {e["id"]: e for e in entries}
    seen, out = set(), []
    for i in order or []:
        if i in by and i not in seen:
            seen.add(i)
            out.append(by[i])
    missing = [e for e in entries if e["id"] not in seen]
    return out + missing, len(missing)


def entry_at(e, loc):
    return any(grade.at(m["item"], loc["file"], loc["lines"], loc["functions"]) for m in e["members"])


# ---- checker tags (scripts/scout/scout2-checkers.mts signals -> items). Checkers never remove an item.
# A "kill" needs the rule's class to be what the item is about: the item's `what` must contain one of the class's cue words.
KILL_CUES = {
    "vault-share-inflation": ("share", "inflat", "donat", "first deposit", "exchange rate", "totalassets"),
    "precision-rounding": ("round", "precision", "truncat", "division", "divide"),
    "token-mechanics": ("self-transfer", "from == to", "totalsupply", "total supply"),
    "oracle-manipulation": ("price", "oracle", "spot", "reserve", "manipul"),
    "slippage-mev": ("slippage", "minout", "min out", "sandwich", "front-run", "frontrun", "mev"),
    "reentrancy": ("reentr", "re-entr", "callback"),
    "read-only-reentrancy": ("reentr", "re-entr", "callback"),
    "callback-trust": ("callback",),
    "arbitrary-call": ("arbitrary", "call target", "calldata", "approval", "allowance"),
    "access-control-initializer": ("access", "onlyowner", "permission", "initializ", "anyone can", "unprotected", "role", "modifier", "unauthori"),
    "solvency-liquidation": ("health", "liquidat", "collateral", "solven"),
    "reward-accounting": ("reward", "claim", "duplicate"),
    "amm-math": ("invariant", "reserve", "swap"),
}


def same_file(a, b):
    a, b = grade.norm_file(a), grade.norm_file(b)
    return bool(a and b) and (a == b or a.endswith("/" + b) or b.endswith("/" + a))


def item_tag(it, signals):
    """'confirm' when a confirm signal is in the item's file and overlaps its lines (inclusive) or names its function;
    else 'kill' when a kill signal is in its file, names its function and the rule's class cue is in the item's `what`;
    else 'no-signal'. Returns (tag, ids of the signals that set it)."""
    r = grade.rng(it.get("lines"))
    fn = grade.norm_fn(it.get("function"))
    what = str(it.get("what") or it.get("reason") or "").lower()
    conf, kill = [], []
    for s in signals:
        if not same_file(it.get("file"), s.get("file")):
            continue
        sl = s.get("lines") or ([s["line"], s["line"]] if s.get("line") else None)
        hit_lines = bool(r and sl and r[0] <= sl[1] and r[1] >= sl[0])
        hit_fn = bool(fn) and grade.norm_fn(s.get("function")) == fn
        if s.get("effect") == "confirm" and (hit_lines or hit_fn):
            conf.append(f"{s['tool']}:{s['id']}")
        elif s.get("effect") == "kill" and hit_fn and any(c in what for c in KILL_CUES.get(s.get("class", ""), ())):
            kill.append(f"{s['tool']}:{s['id']}")
    if conf:
        return "confirm", sorted(set(conf))
    if kill:
        return "kill", sorted(set(kill))
    return "no-signal", []


def entry_tag(e, signals):
    """an entry is 'confirm' if any member item is, else 'kill' if any member is, else 'no-signal'"""
    tags = [item_tag(m["item"], signals)[0] for m in e["members"]]
    return "confirm" if "confirm" in tags else "kill" if "kill" in tags else "no-signal"
