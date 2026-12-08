"""miss_autopsy: given a key finding the run missed (or found late) + the run outputs, write which cheap signal already
pointed at it (or would have), and append a candidate detector to /home/box/hunt-library/detectors.jsonl.
Input: JSON {id, title, contract, functions[], summary, tags[]} - only public finding text, never held-out material."""
import re, json, datetime
from pathlib import Path
from ..common import read_json

import os
# v1.2: HUNT_DETECTORS_OUT redirects candidates to a proposals file (blind grading must not touch the library)
DET = Path(os.environ.get("HUNT_DETECTORS_OUT") or "/home/box/hunt-library/detectors.jsonl")
COST = {"static": 1, "money_map": 1, "fork_diff": 1, "untested_money": 3, "time_adversary": 2, "order_swap": 2,
        "shadow_ledger": 3, "fuzz": 4, "symbolic": 5}

def _contracts(rd: Path, f):
    """the finding's contract(s) plus the contracts they inherit from (a bug in an inherited base still counts)"""
    cs = set([f["contract"]] if f.get("contract") else []) | set(f.get("contracts", []))
    model = read_json(rd / "stage1/model.json", {"contracts": []})
    for c in model.get("contracts", []):
        if c["name"] in cs: cs |= set(c.get("inherits", []))
    return cs

def _camel_tail(name):
    """wrapper name -> the target-function words it ends with: x_spokeUnstake -> {'spokeunstake','unstake'}"""
    last = name.split("_")[-1]
    parts = re.findall(r"[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])", last)
    return {"".join(parts[k:]).lower() for k in range(len(parts))}

def _lead_on(l, fns, cs):
    """v1.2 P5 strict match: structured function name == finding function (whole name) AND the lead's contract (field,
    `Contract.fn` in the title, or file stem) is the finding's contract or one of its bases. No name-only, property-name
    or substring matches."""
    fn = l.get("function")
    title = str(l.get("title", ""))
    con = l.get("contract") or (Path(l["file"]).stem if l.get("file") else None)
    if fn in fns and (not cs or con in cs or any(re.search(rf"\b{re.escape(c)}\.{re.escape(fn)}\b", title) for c in cs)):
        return True
    return any(re.search(rf"\b{re.escape(c)}\.{re.escape(x)}\b", title) for c in cs for x in fns)

def _theme_text(l):
    """lead text with identifiers/paths removed so contract/file names (e.g. VaultComposerSync, /crosschain/) can't
    satisfy the finding's theme keywords"""
    t = f"{l.get('check', '')} {l.get('title', '')} {l.get('description', '')}"
    t = re.sub(r"\([^)]*\)", " ", t); t = re.sub(r"\S*[./#]\S*", " ", t)
    t = re.sub(r"\b\w*[a-z0-9][A-Z]\w*\b", " ", t)          # camelCase / PascalCase identifiers
    return t.lower()

def _wrapper_targets(rd: Path):
    """wrapper name -> {(Contract, fn)} it calls, parsed from the run's harness (state var types from Setup)."""
    hd = rd / "workspace/test/recon"
    if not hd.exists(): return {}
    src = "\n".join(x.read_text(errors="replace") for x in hd.rglob("*.sol"))
    types = {v: t for t, v in re.findall(r"^\s*([A-Z]\w*)\s+(?:internal|public|private)\s+(?:immutable\s+)?(\w+)\s*;", src, re.M)}
    out = {}
    for m in re.finditer(r"function\s+(\w+)\s*\([^)]*\)[^{;]*\{", src):
        k = m.end(); depth = 1
        while k < len(src) and depth: depth += {"{": 1, "}": -1}.get(src[k], 0); k += 1
        body = src[m.end():k]
        out[m.group(1)] = {(types[v], fn) for v, fn in re.findall(r"\b(\w+)\s*\.\s*(\w+)\s*[({]", body) if v in types}
    return out

def signals(rd: Path, f):
    fns, c = f.get("functions", []), f.get("contract")
    cs = _contracts(rd, f)
    out = []
    model = read_json(rd / "stage1/model.json", {"money_functions": []})
    mm = [m for m in model["money_functions"] if (m["function"] in fns or set(m.get("via_internal", [])) & set(fns)) and (not cs or m["contract"] in cs)]
    out.append({"source": "money_map", "hit": bool(mm), "detail": [f"{m['contract']}.{m['function']} flows={len(m.get('flows', []))}" for m in mm]})
    sl = read_json(rd / "stage1/static-leads.json", [])
    kw = {w for t in f.get("tags", []) for w in re.findall(r"[a-z]{4,}", t.lower())}
    # a static lead counts only if it is on the finding's function+contract AND about the finding's theme
    kw = {k for k in kw if not any(k in x.lower() for x in fns)}
    hits = [l for l in sl if _lead_on(l, fns, cs) and kw and any(k in _theme_text(l) for k in kw)]
    out.append({"source": "static", "hit": bool(hits), "detail": [str(l.get("title") or l.get("check") or l)[:160] for l in hits[:5]]})
    for st in ("fork_diff", "untested_money", "time_adversary", "order_swap", "shadow_ledger"):
        r = read_json(rd / f"new-stages/{st}/result.json")
        if r is None: out.append({"source": st, "hit": None, "detail": ["stage not run"]}); continue
        # v1.2 P5: no theme fallback for behavioural stages; their leads must name the function (structured or Contract.fn)
        hits = [l for l in r.get("leads", []) if _lead_on(l, fns, cs)]
        out.append({"source": st, "hit": bool(hits), "detail": [l["title"][:200] for l in hits[:5]]})
    s2 = read_json(rd / "stage2/summary.json", {"runs": []})
    fz = []
    wt = _wrapper_targets(rd)
    # v1.3 (Megapot blind #3): a break also needs its PROPERTY to be about the finding's theme (property-name words vs
    # tag words), and properties the grader marked as harness artefacts (grading/artefacts.json) never count.
    # Before v1.3 any break whose sequence touched the function was credited: false credit on Megapot M-02/M-04/M-07.
    artefacts = set(read_json(rd / "grading/artefacts.json", []) or [])
    # grading/credit.json {finding_id: [property,...]} is written by the grader after replaying the repros; when present
    # it is the only way a fuzz break earns credit. Without it, the word match below is used and labelled unconfirmed.
    credit = read_json(rd / "grading/credit.json", None)
    tagw = {w for t in f.get("tags", []) for w in re.findall(r"[a-z]{4,}", t.lower())}
    for r in s2.get("runs", []):
        for b in r.get("breaks", []) or []:
            # a break counts only if its call sequence contains a wrapper that actually CALLS one of the finding's
            # functions on the finding's contract (or a base); property names / tag regexes / wrapper names don't count
            seqfns = [x.get("fn", "") for x in b.get("sequence", [])]
            prop = b.get("property") or ""
            propw = set(re.findall(r"[a-z]{4,}", prop.lower().replace("_", " "))) - {"property"}
            if prop in artefacts: continue
            if credit is not None:
                if prop in credit.get(f["id"], []): fz.append(f"{r.get('tool')}/{r.get('phase')}: {prop} (grader-confirmed)")
                continue
            if not (propw & tagw): continue
            if any((con in cs and fn in fns) for w in seqfns for con, fn in wt.get(w, ())):
                fz.append(f"{r.get('tool')}/{r.get('phase')}: {prop} (word match, unconfirmed)")
    out.append({"source": "fuzz", "hit": bool(fz), "detail": sorted(set(fz))[:8]})
    return out

def run_autopsy(rd: Path, finding: dict):
    sig = signals(rd, finding)
    hits = sorted([s for s in sig if s["hit"]], key=lambda s: COST.get(s["source"], 9))
    # money_map and untested_money are triage lists ("this function moves money / is untested"), never a catch
    # (v1.2 P5 for money_map; v1.3 adds untested_money after it was credited for 6 Megapot findings it never flagged)
    TRIAGE = ("money_map", "untested_money")
    catches = [h for h in hits if h["source"] not in TRIAGE]
    cheapest = catches[0]["source"] if catches else None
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
    elif cheapest:
        det["rule"] = f"signal from {cheapest} already pointed here; raise its rank weight for findings tagged {finding.get('tags')}"
    else:
        det["rule"] = "no cheap signal fired; candidate: add a promise covering: " + finding.get("summary", "")[:200]
    lines += [f"candidate detector appended to `{DET}`:", "", "```json", json.dumps(det, indent=1), "```"]
    (rd / "new-stages/miss_autopsy").mkdir(parents=True, exist_ok=True)
    md = rd / "new-stages/miss_autopsy" / f"autopsy-{finding['id']}.md"; md.write_text("\n".join(lines) + "\n")
    with open(DET, "a") as fh: fh.write(json.dumps(det) + "\n")
    return {"finding": finding["id"], "cheapest": cheapest, "signals": sig, "md": str(md), "detector": det}
