"""Automatic library update (TSK, 8 Dec 2026: "From now on I don't want to do this manually").
  python3 scripts/auto_learn.py [--dry]
Deterministic half of the loop; the AI half (grading, autopsy, proposals, rechecks) is hunt-engine/AUTOPILOT.md.
1. DISCOVER judged contests from public lists (Sherlock contest API; Code4rena findings repos). Names and dates only.
2. SORT each one:
   - already loaded, or refused for good (excluded / reserved name)            -> nothing
   - ended on or before the study line and not loaded (historical backfill)   -> LOAD now
   - ended after the study line, or on the hold-out list:
       listed in holdout/graded.json (our sealed run was graded)              -> LOAD now (exam first, textbook after)
       otherwise                                                              -> EXAM QUEUE; nothing about it is downloaded
3. LOAD appends to the raw files, then rebuilds findings.jsonl and the pattern cards.
4. Writes auto/status.json (what happened) and auto/exam-queue.json (fresh contests to run blind before they may feed).
Guards live in bulk_load.refused(): this script cannot load what that function refuses."""
import sys, json, re, os, subprocess, datetime as D, collections
from pathlib import Path
LIB = Path(__file__).resolve().parent.parent; AUTO = LIB / "auto"; AUTO.mkdir(exist_ok=True)
sys.path.insert(0, str(Path(__file__).parent))
import bulk_load as BL
DRY = "--dry" in sys.argv
NOW = D.datetime.now(D.timezone.utc)

def sherlock_list():
    out, page = [], 1
    while page and page < 80:
        f = AUTO / "tmp-page.json"
        if not BL.curl(f"https://audits.sherlock.xyz/api/contests?page={page}", f): break
        d = json.loads(f.read_text()); f.unlink()
        out += [{k: c.get(k) for k in ("id", "title", "status", "ends_at", "private", "prize_pool", "type_label")} for c in d.get("items", [])]   # never the report
        page = d.get("next_page") if d.get("has_next") else None
    return out

def c4_feed():
    """Code4rena's public audit list (names, dates, pool, repo link; no findings). Falls back to the cached slug list."""
    out, page = [], 1
    while page and page < 60:
        f = AUTO / "tmp-c4.json"
        if not BL.curl(f"https://code4rena.com/api/v1/audits?page={page}", f): break
        d = json.loads(f.read_text()); f.unlink()
        out += [{k: a.get(k) for k in ("slug", "title", "status", "startTime", "endTime", "formattedAmount", "repo", "codeAccess", "auditType", "league")} for a in d["data"]["audits"]]
        page = d["pagination"].get("nextPage")
    (AUTO / "c4-feed.json").write_text(json.dumps(out, indent=1))
    return out

C4_END = {}

def c4_slugs():
    """The report is published under the code repository's name (2024-08-wildcat), not the feed's slug."""
    feed = c4_feed(); cache = AUTO / "c4-slugs.txt"; today = NOW.strftime("%Y-%m-%d")
    ends = {(a.get("repo") or "").rstrip("/").split("/")[-1]: (a.get("endTime") or "")[:10] for a in feed
            if a.get("auditType") == "Audit" and a.get("codeAccess") == "public" and (a.get("endTime") or "9")[:10] < today}
    names = sorted(n for n in ends if re.match(r"20\d\d-\d\d-", n))
    if names: cache.write_text("\n".join(names) + "\n")
    # the repo name carries the start month; a contest named 2025-12-x can end in 2026, so the feed's end date decides the study line
    C4_END.update(ends)
    return names or (cache.read_text().split() if cache.exists() else [])

def loaded():
    done = collections.defaultdict(set)
    for l in open(LIB / "findings-v2/load-log.jsonl"):
        r = json.loads(l)
        act = r.get("action", ""); old = r["contest"][:7] < (NOW - D.timedelta(days=365)).strftime("%Y-%m")
        # a missing report is final only for an old contest: a recent one may simply not be published yet, so it is tried again
        if act == "loaded" or act.startswith("parse") or (act == "no public report" and (old or r["source"] != "c4")): done[r["source"]].add(r["contest"])
    return done

def main():
    done = loaded(); status = {"ran_at": NOW.isoformat(timespec="seconds"), "dry": DRY, "loaded": [], "exam_queue": [], "refused": 0, "errors": []}
    sh = sherlock_list(); slugs = c4_slugs()
    status["seen"] = {"sherlock": len(sh), "c4": len(slugs)}
    new_sh, new_c4, queue = [], [], []
    for c in sh:
        if c.get("status") != "FINISHED" or c.get("private") or c["title"] in done["sherlock"]: continue
        end = D.datetime.fromtimestamp(int(c["ends_at"]), D.timezone.utc).strftime("%Y-%m-%d")
        why = BL.refused(c["title"], end)
        if not why: new_sh.append(c)
        elif "study line" in why or "hold-out" in why: queue.append({"platform": "Sherlock", "contest": c["title"], "id": c["id"], "ended": end, "prize_pool": c.get("prize_pool"), "why_waiting": why})
        else: status["refused"] += 1
    for s in slugs:
        if s in done["c4"]: continue
        end = C4_END.get(s) or None
        why = BL.refused(s, end) or ("after the study line" if s[:4] >= "2026" and not any(g in s for g in BL.graded()) else None)
        if not why: new_c4.append(s)
        elif "study line" in why or "hold-out" in why: queue.append({"platform": "Code4rena", "contest": s, "ended": end or s[:7], "why_waiting": why})
        else: status["refused"] += 1
    status["to_load"] = {"sherlock": [c["title"] for c in new_sh], "c4": new_c4}
    status["exam_queue"] = queue
    (AUTO / "exam-queue.json").write_text(json.dumps(queue, indent=1))
    if not DRY and (new_sh or new_c4):
        os.environ["BULK_APPEND"] = "1"; BL.MODE = "a"; raw = AUTO / "raw"; before = sum(1 for _ in open(LIB / "findings-v2/findings.jsonl"))
        try:
            if new_sh:
                (AUTO / "tmp-sh.json").write_text(json.dumps(new_sh)); BL.sherlock(raw / "sherlock", AUTO / "tmp-sh.json"); (AUTO / "tmp-sh.json").unlink()
            if new_c4:
                (AUTO / "tmp-c4.txt").write_text("\n".join(new_c4)); BL.c4(raw / "c4", AUTO / "tmp-c4.txt"); (AUTO / "tmp-c4.txt").unlink()
            r = subprocess.run([sys.executable, str(LIB / "scripts/build_library_v2.py")], capture_output=True, text=True, cwd=LIB)
            if r.returncode: status["errors"].append("rebuild failed: " + r.stderr[-300:])
            after = sum(1 for _ in open(LIB / "findings-v2/findings.jsonl")); status["loaded"] = {"findings_before": before, "findings_after": after}
        except Exception as ex: status["errors"].append(repr(ex)[:300])
        subprocess.run(["rm", "-rf", str(raw)])
    (AUTO / "status.json").write_text(json.dumps(status, indent=1))
    hist = AUTO / "history.jsonl"
    with open(hist, "a") as f: f.write(json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in status.items() if k != "to_load"} | {"to_load": {k: len(v) for k, v in status["to_load"].items()}}) + "\n")
    print(json.dumps({"seen": status["seen"], "to_load": {k: len(v) for k, v in status["to_load"].items()}, "exam_queue": len(queue), "refused": status["refused"], "loaded": status["loaded"], "errors": status["errors"]}))

if __name__ == "__main__": main()
