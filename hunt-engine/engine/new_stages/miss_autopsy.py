"""miss_autopsy: given a key finding the run missed (or found late) + the run outputs, write which cheap signal already
pointed at it (or would have), and append a candidate detector to /home/box/hunt-library/detectors.jsonl.
Input: JSON {id, title, contract, functions[], summary, tags[]} - only public finding text, never held-out material."""
import re, json, datetime
from pathlib import Path
from ..common import read_json

DET = Path("/home/box/hunt-library/detectors.jsonl")
COST = {"static": 1, "money_map": 1, "fork_diff": 1, "untested_money": 3, "time_adversary": 2, "order_swap": 2,
        "shadow_ledger": 3, "fuzz": 4, "symbolic": 5}

def _mentions(obj, fns, contract):
    s = json.dumps(obj, default=str)
    return any(re.search(rf"\b{re.escape(f)}\b", s) for f in fns) and (not contract or contract in s or True)

def signals(rd: Path, f):
    fns, c = f.get("functions", []), f.get("contract")
    out = []
    model = read_json(rd / "stage1/model.json", {"money_functions": []})
    mm = [m for m in model["money_functions"] if m["function"] in fns and (not c or m["contract"] == c)]
    out.append({"source": "money_map", "hit": bool(mm), "detail": [f"{m['contract']}.{m['function']} flows={len(m.get('flows', []))}" for m in mm]})
    sl = read_json(rd / "stage1/static-leads.json", [])
    kw = {w for t in f.get("tags", []) for w in re.findall(r"[a-z]{4,}", t.lower())}
    # a static lead counts only if it is on the finding's function AND about the finding's theme (not e.g. a reentrancy note)
    # theme keywords only: words that merely name the function (e.g. "flash") don't make a static lead relevant
    kw = {k for k in kw if not any(k in f.lower() for f in fns)}
    hits = [l for l in sl if _mentions(l, fns, c) and kw and any(k in json.dumps(l, default=str).lower() for k in kw)]
    out.append({"source": "static", "hit": bool(hits), "detail": [str(l.get("title") or l.get("check") or l)[:160] for l in hits[:5]]})
    for st in ("fork_diff", "untested_money", "time_adversary", "order_swap", "shadow_ledger"):
        r = read_json(rd / f"new-stages/{st}/result.json")
        if r is None: out.append({"source": st, "hit": None, "detail": ["stage not run"]}); continue
        hits = [l for l in r.get("leads", []) if l.get("function") in fns or any(re.search(rf"\b{re.escape(x)}\b", l.get("title", "")) for x in fns)]
        if st in ("time_adversary", "shadow_ledger", "order_swap"):
            tags = " ".join(f.get("tags", [])).lower()
            # behavioural stages report properties, not functions: count a break if the finding's tags match the stage's theme
            theme = {"time_adversary": "time|period|epoch|skip", "shadow_ledger": "reward|accounting|owed|inflat", "order_swap": "order|sequence"}[st]
            if re.search(theme, tags + " " + f.get("summary", "").lower()): hits = hits or r.get("leads", [])
        out.append({"source": st, "hit": bool(hits), "detail": [l["title"][:200] for l in hits[:5]]})
    s2 = read_json(rd / "stage2/summary.json", {"runs": []})
    fz = []
    for r in s2.get("runs", []):
        for b in r.get("breaks", []) or []:
            seq = " ".join(x.get("fn", "") for x in b.get("sequence", []))
            if any(x in seq or x in b.get("property", "") for x in fns) or re.search("|".join(map(re.escape, f.get("tags", []) or ["$^"])), b.get("property", ""), re.I):
                fz.append(f"{r.get('tool')}/{r.get('phase')}: {b.get('property')}")
    out.append({"source": "fuzz", "hit": bool(fz), "detail": sorted(set(fz))[:8]})
    return out

def run_autopsy(rd: Path, finding: dict):
    sig = signals(rd, finding)
    hits = sorted([s for s in sig if s["hit"]], key=lambda s: COST.get(s["source"], 9))
    cheapest = hits[0]["source"] if hits else None
    if cheapest in ("money_map",) and len(hits) > 1: cheapest = hits[1]["source"]   # money_map alone only says "it moves money"
    lines = [f"# miss autopsy: {finding['id']} - {finding['title']}", "",
             f"run: `{rd}`  ·  generated {datetime.datetime.now().astimezone().strftime('%Y-%m-%d %H:%M %Z (UTC%z)')}", "",
             f"functions: {', '.join(finding.get('functions', []))} ({finding.get('contract')})", "", "| signal | flagged? | detail |", "|---|---|---|"]
    for s in sig:
        lines.append(f"| {s['source']} | {'yes' if s['hit'] else ('n/a' if s['hit'] is None else 'no')} | {'; '.join(s['detail'])[:300].replace('|', '/')} |")
    lines += ["", f"**cheapest signal that flagged it:** {cheapest or 'none'}", ""]
    det = {"id": f"DET-{finding['id']}-{datetime.datetime.now().strftime('%Y%m%d%H%M')}", "created": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
           "from_finding": finding["id"], "title": finding["title"], "status": "candidate", "cheapest_signal": cheapest,
           "signals_that_hit": [s["source"] for s in hits]}
    if cheapest == "fork_diff":
        det["rule"] = "fork_diff partial-port: an identifier whose arithmetic role was changed vs upstream in one function but not in a sibling function -> lead (rank first when on the money map)"
    elif cheapest in ("time_adversary", "shadow_ledger"):
        det["rule"] = f"run {cheapest} whenever the money map has period/epoch state; promote its breaks above generic fuzz leads"
    elif cheapest == "untested_money":
        det["rule"] = "money-line mutants that survive the property suite in this function -> write a property for that line before fuzzing"
    elif cheapest:
        det["rule"] = f"signal from {cheapest} already pointed here; raise its rank weight for findings tagged {finding.get('tags')}"
    else:
        det["rule"] = "no cheap signal fired; candidate: add a promise covering: " + finding.get("summary", "")[:200]
    lines += ["candidate detector appended to `/home/box/hunt-library/detectors.jsonl`:", "", "```json", json.dumps(det, indent=1), "```"]
    (rd / "new-stages/miss_autopsy").mkdir(parents=True, exist_ok=True)
    md = rd / "new-stages/miss_autopsy" / f"autopsy-{finding['id']}.md"; md.write_text("\n".join(lines) + "\n")
    with open(DET, "a") as fh: fh.write(json.dumps(det) + "\n")
    return {"finding": finding["id"], "cheapest": cheapest, "signals": sig, "md": str(md), "detector": det}
