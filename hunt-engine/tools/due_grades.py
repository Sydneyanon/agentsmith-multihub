"""Sealed runs waiting for their answers (AUTOPILOT.md step 2). Metadata only: it checks whether judged results EXIST
(Code4rena report page HEAD; Sherlock API report field non-empty, dropped unread) and never opens them.

  python3 hunt-engine/tools/due_grades.py [--apply] [--with-holdout-runs] [--fixture <file>]

Sources: run records in grade_state "sealed-grade-due" (shadow runs first) and HOLDOUT.json hold-outs. With
--with-holdout-runs (the nightly worker only) it also lists hunt-engine/holdout-runs/* folder NAMES that have no
GRADE.json; it reads nothing inside them. Prints one line per run: GRADE NOW / WAIT / UNSCOREABLE / CANNOT CHECK.
--apply marks a run whose unscoreable_after date has passed as "unscoreable" in its record and adds its
platform+type to autopilot/banned-types.json (that type is never picked again), then rebuilds the index."""
import json, re, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C


class Live:
    def c4(self, name): return C.c4_results_public(name)
    def sherlock(self, cid): return C.sherlock_results_public(cid)[0]


class Fixture:
    def __init__(self, d): self.d = d
    def c4(self, name): return self.d.get("c4_public", {}).get(name)
    def sherlock(self, cid): return (self.d.get("sherlock_public", {}).get(str(cid)) or [None])[0]


def probe(src, platform, contest, slug=None, cid=None):
    if platform == "Code4rena":
        got = [src.c4(n) for n in dict.fromkeys([contest, slug]) if n]
        if any(got): return True
        # only a clean "not found" (404) on every name counts as not published; any failed probe is "could not tell"
        return False if got and all(g is False for g in got) else None
    if platform == "Sherlock" and cid:
        return src.sherlock(cid)
    return None


def items(recs, holdout, today, src, holdout_runs=()):
    out = []
    for r in recs:
        if r["grade_state"] != "sealed-grade-due": continue
        t = r["target"]; pub = probe(src, t["platform"], t["contest"], t.get("slug"), t.get("platform_id"))
        d = r["dates"]
        if pub: act = "GRADE NOW"
        elif pub is None: act = "CANNOT CHECK"           # a failed probe never makes a run unscoreable (audit 10 Dec 2026)
        elif d.get("unscoreable_after") and today > d["unscoreable_after"]: act = "UNSCOREABLE"
        else: act = f"WAIT (grade due {d.get('grade_due')}, unscoreable after {d.get('unscoreable_after')})"
        out.append({"source": "runs-index", "run_id": r["run_id"], "kind": r["kind"], "platform": t["platform"], "contest": t["contest"],
                    "type": t.get("type"), "results_public": pub, "action": act})
    for h in holdout.get("holdout", []):
        m = re.search(r"id (\d+)", h.get("contest", ""))
        if h.get("platform") == "Sherlock" and m:
            pub = src.sherlock(m.group(1))
            act = "GRADE NOW (if a sealed run exists)" if pub else "WAIT" if pub is False else "CANNOT CHECK"
        elif h.get("platform") == "Code4rena":
            pub = probe(src, "Code4rena", (h.get("code") or "").split()[0].split("/")[-1]); act = "GRADE NOW (if a sealed run exists)" if pub else "WAIT"
        else:
            pub, act = None, f"CANNOT CHECK ({h.get('platform')} is never fetched; not gradeable from here)"
        out.append({"source": "HOLDOUT.json", "run_id": h.get("id"), "kind": "holdout", "platform": h.get("platform"), "contest": h.get("contest"), "results_public": pub, "action": act})
    for name in holdout_runs:
        out.append({"source": "holdout-runs", "run_id": name, "kind": "holdout", "platform": None, "contest": name, "results_public": None,
                    "action": "match to a HOLDOUT.json entry by name; grade when that entry says GRADE NOW"})
    order = {"shadow": 0, "holdout": 1}
    out.sort(key=lambda x: (order.get(x["kind"], 2), x["run_id"] or ""))
    return out


def apply_unscoreable(rows, today):
    banned = C.load_json(C.AP / "banned-types.json", {}); changed = 0
    for x in rows:
        if x["action"] != "UNSCOREABLE" or x["source"] != "runs-index": continue
        p = C.RUNS_INDEX / "records" / f"{x['run_id']}.json"; r = json.loads(p.read_text())
        r["grade_state"] = "unscoreable"; r["notes"] = (r.get("notes") or "") + f" Marked unscoreable {today}: no public judging by the end of the grace period."
        C.write_json(p, r); changed += 1
        banned[f"{x['platform']}|{x.get('type') or ''}"] = f"{x['run_id']} unscoreable on {today}"
    if changed:
        C.write_json(C.AP / "banned-types.json", banned)
        import run_record; run_record.index()
    return changed


def main(argv):
    today = C.today()
    src = Fixture(C.load_json(argv[argv.index("--fixture") + 1])) if "--fixture" in argv else Live()
    hr = []
    if "--with-holdout-runs" in argv and (C.HE / "holdout-runs").is_dir():
        hr = sorted(p.name for p in (C.HE / "holdout-runs").iterdir() if p.is_dir() and not (p / "GRADE.json").exists())
    rows = items(C.records(), C.load_json(C.LIB / "holdout/HOLDOUT.json", {}), today, src, hr)
    for x in rows:
        print(f"{x['action']:12s} {x['source']:12s} {x['run_id']}: {x['platform']} {x['contest']}")
    if not rows: print("nothing sealed is waiting for a grade")
    if "--apply" in argv: print(f"marked unscoreable: {apply_unscoreable(rows, today)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
