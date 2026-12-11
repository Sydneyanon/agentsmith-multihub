"""Post a run's result to the hub's Results tab (TSK, 9 Dec 2026: "Yes do the results tab").

  python3 hunt-engine/tools/hub_results.py <run record.json> [--claims <claims-for-hub.json>] [--harm-stated N] [--dry]

Run it twice per run: after the seal (lists without matches) and again after the grade (same run_key; the hub
replaces the WHOLE row, so pass the same --claims and --harm-stated both times). The hub refuses (409) a later post
that changes mode, unseen or the seal time. It builds the body from the run record (tools/run_record.py), its candidate arms
(`candidate_arm`, `candidate_info`), its miss breakdown and coverage, and rule-proposals/QUEUE.json + RULES-CURRENT.json.
`--claims` is a list of {id, title, list, proof_replays, harm_text?, matched?, payout_usd?, note?} for PRACTICE runs
only: old public contests. A LIVE run never sends claims: they are unsubmitted bugs and stay in the hunt report; this
tool drops them and says so (the hub also refuses them). A live run's row is still posted (mode live, kind live, no
claims): the hub's real-bounty replay needs it. Given the redacted live record from runs-index/records/ (run_record.py),
it posts from the full private copy in autopilot/private-live/records/ when that exists (the hub is private).
It never stops a night: if the hub is unreachable, refuses, or the tab is not installed yet, it says so and exits 0.
Needs HUB_URL (or COUNCIL_API_URL) and COUNCIL_TOKEN; the token is never printed."""
import sys, os, re, json, urllib.request, urllib.error
sys.path.insert(0, os.path.dirname(__file__))
import apcommon as C

LISTS = ("CERTAIN", "PROBABLE", "LEADS")
KIND = {"blind": "holdout"}          # the hub knows past / shadow / holdout / hack_replay / live
LABELS = {"judge-reasons": "Judge reasons", "certain-evidence": "Certain by evidence", "code-history": "Code history",
          "repeat-rounds": "Repeat rounds", "no-mocks": "No stand-ins", "no-hints": "No hints"}
NEEDS_OWNER = "needs TSK's word"


def label(cid):
    tail = re.sub(r"^RC-\d+-", "", cid)
    return LABELS.get(tail, tail.replace("-", " ").capitalize())


def lists_of(L, graded):
    out = {}
    for k in LISTS:
        x = (L or {}).get(k) or {}
        out[k] = {"count": int(x.get("count") or 0), "matched": x.get("matched") if graded else None,
                  "payout_usd": x.get("payout_usd") if graded else None}
    return out


def stamp(t):
    """the hub wants a full time with an offset; a bare date becomes midnight UTC"""
    return t + "T00:00:00Z" if isinstance(t, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", t) else t


def one_line(s, n):
    return " ".join(str(s).split())[:n]


def rule_queue(root=None):
    root = root or C.HE
    out = []
    cand = (C.load_json(root / "RULES-CURRENT.json", {}) or {}).get("candidate")
    if cand: out.append({"id": cand["id"], "label": label(cand["id"]), "status": "testing", "position": None})
    q = (C.load_json(root / "rule-proposals/QUEUE.json", {}) or {}).get("queue") or []
    for i, e in enumerate(q, 1):
        p = (C.load_json(C.ROOT / e["proposal"], {}) if str(e.get("proposal", "")).endswith(".json") else {}) or {}
        owner = NEEDS_OWNER in str(p.get("adoption", ""))
        out.append({"id": e["id"], "label": label(e["id"]), "status": "needs_owner" if owner else "waiting", "position": i})
    return out[:20]


def body_from(rec, claims=None, harm_stated=None, queue=None):
    graded = rec.get("grade_state") == "graded"
    d = rec["dates"]; t = rec["target"]
    b = {"run_key": re.sub(r"[^a-z0-9._-]+", "-", rec["run_id"].lower()).strip("-.")[:120],
         "target": one_line(f"{t.get('contest')} · {t.get('platform')}", 120), "platform": one_line(t.get("platform") or "unknown", 40),
         "mode": rec["mode"], "kind": KIND.get(rec["kind"], rec["kind"]), "sealed_at": stamp(d.get("sealed")),
         "graded_at": stamp(d.get("graded")) if graded else None, "unseen": bool(rec.get("counts_on_scorecard")) or rec["kind"] in ("shadow", "holdout", "blind") and not graded,
         "grade_due": d.get("grade_due"), "judged_total": rec.get("judged_hm") if graded else None,
         "caught_total": rec.get("matched_judged") if graded else None, "claims_total": int(rec.get("claims") or 0),
         "harm_stated": harm_stated, "lists": lists_of(rec.get("lists"), graded), "tokens": rec.get("tokens"),
         "minutes": int(rec["minutes"]) if rec.get("minutes") is not None else None}
    mb = rec.get("miss_breakdown")
    if graded and mb:
        import miss_breakdown as MB
        b["miss_breakdown"] = [{"stage": st, "label": MB.PLAIN[st], "bugs": mb["by_stage"][st]["bugs"], "highs": mb["by_stage"][st]["highs"],
                                "payout_usd": mb["by_stage"][st]["payout_usd"]} for st in MB.STAGES if mb["by_stage"][st]["bugs"]]
    cov = rec.get("coverage")
    if cov: b["coverage"] = {"stones": int(cov.get("stones") or 0), "turned": int(cov.get("turned") or 0), "unturned_value": int(cov.get("unturned_value") or 0)}
    arms = []
    for key, info in (("candidate_arm", False), ("candidate_info", True)):
        a = rec.get(key)
        for x in (a if isinstance(a, list) else [a] if a else []):
            if x.get("candidate_id"):
                arms.append({"candidate_id": x["candidate_id"], "label": label(x["candidate_id"]), "info_only": info or rec["kind"] == "past",
                             "lists": lists_of(x.get("lists"), graded), "tokens": x.get("tokens")})
    if arms: b["arms"] = arms[:12]
    note = None
    if claims and rec["mode"] == "live":
        note = "claims not sent: a live run's claims are unsubmitted bugs and stay in the hunt report"
    elif claims:
        b["claims"] = [{"id": one_line(c["id"], 40), "title": one_line(c["title"], 160), "list": c["list"], "proof_replays": bool(c.get("proof_replays")),
                        "harm_text": one_line(c["harm_text"], 200) if c.get("harm_text") else None, "matched": one_line(c["matched"], 40) if c.get("matched") and graded else None,
                        "payout_usd": c.get("payout_usd") if graded else None, "note": one_line(c["note"], 200) if c.get("note") else None}
                       for c in claims if c.get("list") in LISTS][:80]
    q = rule_queue() if queue is None else queue
    if q: b["rule_queue"] = q
    return b, note


def full_record(rec, private=None):
    """a redacted live record -> its full private copy when there is one (the hub is private; the repository is not)"""
    if isinstance(rec, dict) and rec.get("redacted") and re.fullmatch(r"live-\d{8}-[0-9a-f]{8}", str(rec.get("run_id") or "")):
        full = C.load_json((private or C.AP / "private-live" / "records") / f"{rec['run_id']}.json")
        if isinstance(full, dict) and full.get("run_id") == rec["run_id"]: return full
    return rec


def main(argv):
    if not argv or argv[0].startswith("--"): print(__doc__); return 0
    def val(flag): return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None
    try:
        with open(argv[0]) as fh: rec = json.loads(fh.read())
        rec = full_record(rec)
        claims = json.loads(open(val("--claims")).read()) if val("--claims") else None
        body, note = body_from(rec, claims, int(val("--harm-stated")) if val("--harm-stated") else None)
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"results not sent: {type(e).__name__}: {e}"); return 0
    if note: print(note)
    if "--dry" in argv: print(json.dumps(body, indent=1)); return 0
    url, tok = os.environ.get("HUB_URL") or os.environ.get("COUNCIL_API_URL"), os.environ.get("COUNCIL_TOKEN")
    if not url or not tok: print("results not sent: HUB_URL/COUNCIL_API_URL or COUNCIL_TOKEN is not set"); return 0
    req = urllib.request.Request(url.rstrip("/") + "/v1/council/participant/hunt-results", data=json.dumps(body).encode(), method="POST",
                                 headers={"authorization": "Bearer " + tok, "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: r.read(); print(f"results sent: {body['run_key']} ({'graded' if body['graded_at'] else 'sealed'})")
    except urllib.error.HTTPError as e:
        print("results not sent: the hub has no Results tab yet (404)" if e.code == 404 else f"results not sent: HTTP {e.code} {e.read()[:200].decode(errors='replace')}")
    except OSError as e:
        print(f"results not sent: hub unreachable ({type(e).__name__})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
