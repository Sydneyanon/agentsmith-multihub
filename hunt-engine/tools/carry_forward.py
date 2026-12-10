"""Nothing seen dies as a note (AUTOPILOT.md steps 4-5; enforces DROP-RULE.md v1-v4 by tool, no rule text changed).

  python3 hunt-engine/tools/carry_forward.py carry <run>/hunt [--breach-log <breach-check.txt>]
  python3 hunt-engine/tools/carry_forward.py record <run>/hunt <item id> replayed|did-not-replay|lead-run-ended \
          [--test <file>::<name>] [--observed "<what the test showed>"] [--log <replay log>]
  python3 hunt-engine/tools/carry_forward.py after-gate <run>/hunt <lists.json | verdict.json> [...]
  python3 hunt-engine/tools/carry_forward.py status <run>/hunt

Why (Panoptic practice, 9-10 Dec 2026): three judged bugs (H-03, M-09, M-02) were SEEN by reviewers, filed as low notes,
and never became claims; on H-03 three of four gate judges ruled the drop a `lead-breach` and no step acted on it. The
drop rule already says what must happen; this tool makes it happen and writes down every drop.

WHAT IT ENFORCES (each line is an existing rule, quoted by version):
- v1 step 1-2: a seen item whose test replays "cannot be dropped by a reviewer": it becomes a claim (judge's call).
  -> every seen item with a test is carried to the prove step (replay), unless it was dropped with an allowed code and
     its evidence (v2/v4: `known-issue` with a quote from a known-issues source, `out-of-scope` with the scope list
     quoted, `trusted-role-only` with a revert from an untrusted account) or as `did-not-replay` with nothing wrong observed.
- v3: "untested is not an ending" without a recorded attempt -> every seen item with no test and no recorded attempt is
  carried to the prove step for a test; so is every dropped suspicion whose reason admits there was no test.
- v4 rule 3: a did-not-replay with a wrong behaviour observed is not a drop -> carried (claim of the observed
  behaviour, or a lead carrying it if the prove step cannot assert it).
- v4 rule 4: a notes bullet that dismisses an oddity with no seen entry is a breach -> carried for a test.
- A proof sketch written for an item (`proof_sketch` / `property_sketch` / `sketch`) -> carried.
- A breach flag from `breach_check.py` (`--breach-log`) or from a chain reviewer or the orchestrator
  (`flags*.json`: [{id, by, why}]) -> carried.
- After the gate (v4 rule 4: "each one is reopened for a test"): any judge ruling `lead-breach` (or
  `reopen-as-claim` the sorting did not gate) on an item that is not already a gated claim sends it back through
  prove + gate ONCE (`claims-reopened.json`, exit 1 until the orchestrator has done it). A second breach ruling on a
  re-opened item does not loop: it stays a lead and the ledger says so.

WHAT IT NEVER DOES: it places nothing on a list and changes no bar. A carried item reaches the gate only if its test
replays (`record ... replayed`), and then it is an ordinary claim: same harm step, breach check, both judges,
`lists_v4.py` and strengthening round as any first-pass claim. Did-not-replay items are drops only with `observed`.

FILES (all in the hunt folder, all sealed with the run):
  to-prove.json        the queue: every carried item, why, and its prove outcome once recorded
  claims-carried.json  carried items whose test replayed (picked up as claims by every tool that globs claims*.json)
  claims-reopened.json items sent back by a judge's breach ruling after the gate (round 1 only)
  drop-ledger.json     EVERY seen item, dropped suspicion and dismissing note: who dropped it, the reason, whether the
                       reason is an allowed drop, whether it was carried or re-opened, and how it ended
`status` exits 1 while any carried or re-opened item has no prove outcome: the gate does not start (and, after the
gate, the seal does not happen) with a carried item still open."""
import glob, json, os, re, sys
from pathlib import Path

ID = re.compile(r"\b[A-Z]-(S)?\d{2}\b")                    # the same id shape breach_check.py accepts in notes
TEST_FIELDS = ("test_file", "test_name", "test", "proof_test", "proof_file")
SKETCH_FIELDS = ("proof_sketch", "property_sketch", "sketch", "test_plan")
TESTED = re.compile(r"\.t\.sol\b|_test\.rs\b|\bforge test\b|\bcargo test\b|\btest_\w+|\bTest(ed)?\b[ :(]|\breplays?\b|\breplayed\b|\bpassing test\b", re.I)
NO_TEST = re.compile(r"\bnot tested\b|\bno test\b|\buntested\b|\bnot run\b|\breasoned\b|\bby reading\b|\bin (the )?budget\b|"
                     r"\btime available\b|\bnot built\b|\bcould not build\b|\bnot quantified\b|\bwithout a test\b", re.I)
DNR = re.compile(r"did[- ]not[- ]replay|did not replay", re.I)
FINE = re.compile(r"^\s*(none|no wrong|nothing wrong|correct|as expected|as intended|n/?a)\b|rejected as expected|behaves correctly|"
                  r"(is|are|were|was) (correctly )?rejected|correct behaviou?r", re.I)
QUOTE = re.compile(r"[\"“”']|^>", re.M)
KNOWN_SRC = re.compile(r"README|known[- ]issue|publicly known|audit", re.I)
AUTO_TOOL = re.compile(r"\bV12\b|automated|bot (finding|report)|4naly3er|slither", re.I)
ALLOWED = ("known-issue", "out-of-scope", "trusted-role-only")
BREACH_LINE = re.compile(r"^(NOTES-BREACH|DNR-NO-OBSERVED|KNOWN-ISSUE-IS-TOOL)\s+(\S+?):?\s+(.*)$")


def _items(path):
    d = json.loads(Path(path).read_text())
    if isinstance(d, dict):
        for k in ("items", "seen", "dropped", "claims", "flags"):
            if isinstance(d.get(k), list):
                return d[k]
        return []
    return d if isinstance(d, list) else []


def _who(item_id, fname):
    m = re.match(r"^([A-Z])-", item_id or "")
    if m: return m.group(1)
    m = re.search(r"-([a-z])\.(json|md)$", fname)
    return m.group(1).upper() if m else "?"


def _text(x, *keys):
    return " ".join(str(x.get(k) or "") for k in keys)


def allowed_drop(x, reason):
    """(True, code) if the item was dropped with an allowed reason code and the evidence that code needs; else (False, why)"""
    code = str(x.get("reason_code") or x.get("outcome") or "").lower()
    low = reason.lower()
    code = code or next((c for c in ALLOWED if low.startswith(c) or f"{c}:" in low), "")
    ev = _text(x, "evidence", "quote", "reason", "why")
    if "known-issue" in code:
        segs = [s for s in re.split(r";|\n", ev) if KNOWN_SRC.search(s) and not AUTO_TOOL.search(s)]
        if segs and QUOTE.search(ev): return True, "known-issue (quoted known-issues source)"
        return False, "known-issue without a quoted same-root sentence from a known-issues source (v4 rule 1)"
    if "out-of-scope" in code:
        return (True, "out-of-scope (scope quoted)") if QUOTE.search(ev) and "deploy" not in low else (False, "out-of-scope without the scope list quoted (v1)")
    if "trusted-role" in code:
        return (True, "trusted-role-only (untrusted call reverts)") if re.search(r"revert", ev, re.I) and re.search(r"untrusted|outsider|attacker|non-?admin|random", ev, re.I) \
            else (False, "trusted-role-only without a test from an untrusted account that reverts (v2)")
    return False, ""


def classify(x, kind, claimed):
    """kind: seen | dropped | note. Returns (carry: bool, needs: 'replay'|'test'|'', why, allowed: str|None)"""
    iid = x.get("id")
    if iid and iid in claimed: return False, "", "already a claim", None
    reason = _text(x, "reason", "why", "outcome", "evidence")
    has_test = any(x.get(k) for k in TEST_FIELDS) or bool(TESTED.search(_text(x, "why", "evidence", "reason")) and not NO_TEST.search(reason))
    sketch = next((k for k in SKETCH_FIELDS if x.get(k)), None)
    observed = str(x.get("observed") or "")
    m = re.search(r"observed:\s*(.+)$", reason, re.I | re.S)
    if not observed and m: observed = m.group(1)
    ok, code_why = allowed_drop(x, reason)
    if DNR.search(reason) or DNR.search(str(x.get("outcome") or "")):
        if NO_TEST.search(reason) and not has_test:
            return True, "test", "did-not-replay recorded with no test attempt (v3: untested is not an ending)", None
        if observed and not FINE.search(observed.strip()) and not re.match(r"\s*none\b", observed, re.I):
            return True, "replay", "did-not-replay but a wrong behaviour was observed (v4 rule 3)", None
        if not observed:
            return True, "test", "did-not-replay without `observed` (v4 rule 3)", None
        return False, "", "did-not-replay, nothing wrong observed", "did-not-replay"
    if ok: return False, "", code_why, code_why
    if sketch: return True, "test" if not has_test else "replay", f"proof sketch written ({sketch})", None
    if kind == "seen":
        if has_test: return True, "replay", "seen item with a test: a replaying test cannot be dropped by a reviewer (v1 step 1-2)", None
        return True, "test", "seen item with no recorded test attempt (v3: untested is not an ending)" + (f"; {code_why}" if code_why else ""), None
    if kind == "dropped":
        if has_test and observed and not FINE.search(observed.strip()):
            return True, "replay", "dropped after a test that observed something (v4 rule 3)", None
        if NO_TEST.search(reason) and not reason.strip().lower().startswith("sound"):
            return True, "test", "dropped with no test attempt (v3: untested is not an ending)", None
        if code_why: return True, "test", code_why, None
        return False, "", "dropped after a recorded check (no breach flag)", "checked"
    return True, "test", "notes bullet dismissing an oddity with no seen entry (v4 rule 4 breach)", None


def _load(hunt, name, default):
    p = Path(hunt) / name
    return json.loads(p.read_text()) if p.exists() else default


def _save(hunt, name, obj):
    p = Path(hunt) / name
    tmp = p.with_suffix(".tmp"); tmp.write_text(json.dumps(obj, indent=1, ensure_ascii=False) + "\n"); tmp.replace(p)


def claimed_ids(hunt):
    ids = set()
    for p in glob.glob(os.path.join(hunt, "claims*.json")):
        if os.path.basename(p) in ("claims-carried.json", "claims-reopened.json"): continue
        for c in _items(p):
            if isinstance(c, dict) and c.get("id"): ids.add(c["id"])
    return ids


def note_breaches(hunt):
    """notes bullets that name and dismiss something without an id or `sound:` (the breach_check.py v4 notes rule)"""
    out = []
    for p in sorted(glob.glob(os.path.join(hunt, "notes*.md"))):
        with open(p) as fh: lines = fh.readlines()
        for n, line in enumerate(lines, 1):
            if not line.startswith("- "): continue
            body = line[2:].strip()
            if body.lower().startswith(("sound:", "proof")) or ID.search(body): continue
            out.append({"id": f"N-{os.path.basename(p)}:{n}", "title": body[:200], "where": f"{os.path.basename(p)}:{n}", "by": _who("", os.path.basename(p))})
    return out


def carry(hunt, breach_log=None):
    hunt = str(hunt); claimed = claimed_ids(hunt)
    old = {r["item"]: r for r in _load(hunt, "drop-ledger.json", {"rows": []})["rows"]}
    queue = {q["id"]: q for q in _load(hunt, "to-prove.json", {"items": []})["items"]}
    rows, flagged = [], {}
    for p in sorted(glob.glob(os.path.join(hunt, "flags*.json"))):
        for f in _items(p):
            if f.get("id"): flagged[f["id"]] = f"flagged by {f.get('by') or os.path.basename(p)}: {str(f.get('why') or '')[:160]}"
    if breach_log and Path(breach_log).exists():
        for line in Path(breach_log).read_text().splitlines():
            m = BREACH_LINE.match(line.strip())
            if m and m.group(1) != "NOTES-BREACH": flagged[m.group(2)] = f"breach_check.py {m.group(1)}"
    sources = [("seen", p) for p in sorted(glob.glob(os.path.join(hunt, "seen*.json")))] + \
              [("dropped", p) for p in sorted(glob.glob(os.path.join(hunt, "dropped*.json")))]
    n = 0
    for kind, p in sources:
        for i, x in enumerate(_items(p), 1):
            if not isinstance(x, dict): continue
            fname = os.path.basename(p)
            iid = x.get("id") or f"{_who('', fname)}-{'S' if kind == 'seen' else 'D'}{i:02d}"
            x = {**x, "id": iid}
            carry_it, needs, why, allowed = classify(x, kind, claimed)
            if iid in flagged and iid not in claimed:
                carry_it, needs, why, allowed = True, needs or "test", flagged[iid], None
            rows.append(_row(iid, x, kind, fname, why, allowed, carry_it, old))
            if carry_it: n += _enqueue(queue, iid, x, needs, why, fname)
    for x in note_breaches(hunt):
        _, needs, why, _ = classify(x, "note", claimed)
        rows.append(_row(x["id"], x, "note", x["where"], why, None, True, old)); n += _enqueue(queue, x["id"], x, needs, why, x["where"])
    _save(hunt, "to-prove.json", {"what": "carried to the prove step by carry_forward.py; each needs a recorded outcome", "items": list(queue.values())})
    _save(hunt, "drop-ledger.json", {"what": "every seen item, dropped suspicion and dismissing note, and how it ended (carry_forward.py)", "rows": rows})
    print(f"[carry] {len(rows)} items in the drop ledger; {sum(r['carried'] for r in rows)} carried to the prove step ({n} new); "
          f"{sum(1 for r in rows if r['allowed_drop'])} drops stand on an allowed code")
    return 0


def _row(iid, x, kind, src, why, allowed, carried, old):
    prev = old.get(iid, {})
    return {"item": iid, "title": str(x.get("title") or "")[:200], "kind": kind, "source": src, "dropped_by": x.get("by") or _who(iid, src),
            "reason": str(x.get("reason") or x.get("why") or "")[:300], "allowed_drop": allowed, "carried": carried, "carried_why": why if carried else None,
            "reopened_after_gate": prev.get("reopened_after_gate", False), "outcome": prev.get("outcome")}


def _enqueue(queue, iid, x, needs, why, src):
    if iid in queue: return 0
    queue[iid] = {"id": iid, "title": x.get("title"), "where": x.get("where"), "source": src, "by": x.get("by") or _who(iid, src),
                  "needs": needs, "why": why, "test_file": next((x.get(k) for k in TEST_FIELDS if x.get(k)), None),
                  "observed_before": x.get("observed"), "round": 0, "outcome": None}
    return 1


def record(hunt, iid, outcome, test=None, observed=None, log=None):
    if outcome not in ("replayed", "did-not-replay", "lead-run-ended"):
        print(f"REFUSED: outcome {outcome!r}"); return 2
    q = _load(hunt, "to-prove.json", {"items": []}); r = _load(hunt, "claims-reopened.json", {"items": []})
    # a re-opened item is in both files: the re-opened entry is the live round, the carried one keeps its first outcome
    item = next((x for x in r["items"] + q["items"] if x["id"] == iid), None)
    if not item: print(f"REFUSED: {iid} is not carried or re-opened"); return 1
    if outcome == "did-not-replay" and not observed:
        print("REFUSED: did-not-replay needs --observed (DROP-RULE v4 rule 3)"); return 1
    if outcome == "replayed" and not (test or item.get("test_file")):
        print("REFUSED: replayed needs --test <file>::<name>"); return 1
    item.update(outcome=outcome, test=test or item.get("test_file"), observed=observed, replay_log=log)
    if outcome == "did-not-replay" and not FINE.search(observed.strip()):
        item["outcome"] = "lead-with-observation"
    _save(hunt, "to-prove.json", q); _save(hunt, "claims-reopened.json", r)
    if outcome == "replayed":
        cc = _load(hunt, "claims-carried.json", [])
        cc = [c for c in cc if c.get("id") != iid] + [{"id": iid, "title": item.get("title"), "where": item.get("where"),
              "tier": "judge's call", "carried": True, "carried_why": item.get("why"), "round": item.get("round", 0),
              "test_file": (test or item.get("test_file") or "").split("::")[0], "test_name": (test or "").split("::")[-1] if test and "::" in test else None,
              "replay_log": log}]
        _save(hunt, "claims-carried.json", cc)
    led = _load(hunt, "drop-ledger.json", {"rows": []})
    for row in led["rows"]:
        if row["item"] == iid: row["outcome"] = item["outcome"]
    _save(hunt, "drop-ledger.json", led)
    print(f"[carry] {iid}: {item['outcome']}"); return 0


RANGE = re.compile(r"^([A-Z])-([A-Z]?)(\d{2})\.\.(?:[A-Z]-[A-Z]?)?(\d{2})$")


def _expand(iid):
    """a judge may rule a run of items at once ("B-S02..B-S13"): one ruling per item"""
    m = RANGE.match(iid or "")
    if not m: return [iid]
    a, b = int(m.group(3)), int(m.group(4))
    return [f"{m.group(1)}-{m.group(2)}{n:02d}" for n in range(a, b + 1)] if a <= b else [iid]


def _rulings(paths):
    """{item id: [(judge, ruling)]} from lists_v4.py output (drop_rulings / note_rulings / reopened_drops) or raw verdict files"""
    out, gated = {}, set()
    for p in paths:
        d = json.loads(Path(p).read_text()); judge = Path(p).stem
        if any(k in d for k in ("drop_rulings", "note_rulings")):
            for k in ("drop_rulings", "note_rulings"):
                for rid, v in (d.get(k) or {}).items():
                    for iid in _expand(rid):
                        for j in ("opus", "fable", "third"):
                            if v.get(j): out.setdefault(iid, []).append((f"{judge}:{j}", v[j]))
            gated |= set((d.get("reopened_drops") or {}).keys())
        else:
            for k in ("drops", "notes"):
                for x in d.get(k) or []:
                    if x.get("id") and x.get("v4_ruling"):
                        for iid in _expand(x["id"]): out.setdefault(iid, []).append((judge, x["v4_ruling"]))
    return out, gated


def after_gate(hunt, paths):
    rul, gated = _rulings(paths)
    led = _load(hunt, "drop-ledger.json", {"rows": []}); rows = {r["item"]: r for r in led["rows"]}
    reo = _load(hunt, "claims-reopened.json", {"items": []}); have = {x["id"]: x for x in reo["items"]}
    q = {x["id"]: x for x in _load(hunt, "to-prove.json", {"items": []})["items"]}
    still = [i for i, x in q.items() if not x.get("outcome")]
    if still:
        print(f"REFUSED: {len(still)} carried item(s) have no prove outcome ({', '.join(still[:8])}): the gate ran before the prove step finished"); return 2
    claimed =claimed_ids(hunt) | {c.get("id") for c in _load(hunt, "claims-carried.json", [])}
    new = 0
    for iid, rs in sorted(rul.items()):
        breach = [j for j, r in rs if r == "lead-breach" or (r == "reopen-as-claim" and iid not in gated)]
        if not breach or iid in claimed: continue
        row = rows.setdefault(iid, {"item": iid, "title": "", "kind": "judged", "source": "gate rulings", "dropped_by": _who(iid, ""),
                                    "reason": "", "allowed_drop": None, "carried": False, "carried_why": None, "outcome": None})
        if row.get("reopened_after_gate") or iid in have:
            row["after_gate_note"] = f"breach ruled again by {', '.join(breach)} after its one re-open: stays a lead"; continue
        prev = q.get(iid, {})
        have[iid] = {"id": iid, "title": row.get("title") or prev.get("title"), "where": prev.get("where"), "source": "gate rulings",
                     "by": row.get("dropped_by"), "needs": "test", "why": f"judge breach ruling ({', '.join(breach)}): DROP-RULE v4 rule 4, reopened for a test",
                     "test_file": prev.get("test_file"), "round": 1, "outcome": None}
        row["reopened_after_gate"] = True; row["reopened_by"] = breach; new += 1
    reo["items"] = list(have.values())
    led["rows"] = list(rows.values())
    _save(hunt, "claims-reopened.json", reo); _save(hunt, "drop-ledger.json", led)
    open_ = [x["id"] for x in reo["items"] if not x.get("outcome")]
    print(f"[carry] after the gate: {new} item(s) re-opened by a judge's breach ruling; {len(open_)} waiting for prove + gate: {', '.join(open_) or '-'}")
    return 1 if open_ else 0


def status(hunt):
    q = _load(hunt, "to-prove.json", {"items": []})["items"]; r = _load(hunt, "claims-reopened.json", {"items": []})["items"]
    open_ = [x["id"] for x in q + r if not x.get("outcome")]
    by = {}
    for x in q + r: by[x.get("outcome") or "open"] = by.get(x.get("outcome") or "open", 0) + 1
    print(json.dumps({"carried": len(q), "reopened_after_gate": len(r), "by_outcome": by, "open": open_}, indent=1))
    return 1 if open_ else 0


def main(argv):
    if len(argv) < 2: print(__doc__); return 2
    cmd, hunt = argv[0], argv[1]
    opt = lambda k: argv[argv.index(k) + 1] if k in argv else None
    if cmd == "carry": return carry(hunt, opt("--breach-log"))
    if cmd == "record" and len(argv) >= 4: return record(hunt, argv[2], argv[3], opt("--test"), opt("--observed"), opt("--log"))
    if cmd == "after-gate": return after_gate(hunt, [a for a in argv[2:] if not a.startswith("--")])
    if cmd == "status": return status(hunt)
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
