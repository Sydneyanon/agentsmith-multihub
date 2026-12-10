"""Automatic library fold with validation (TSK, 9 Dec 2026: learning without a human; AUTOPILOT.md steps 1 and 7).

  python3 hunt-library/scripts/library_fold.py [--lib <hunt-library dir>] [--today YYYY-MM-DD] [--dry]

Two kinds of entry go into the library automatically, each validated first:
1. LESSONS from autopsies: every batch file in inbox/lessons/*.jsonl (one autopsy = one batch) -> lessons.jsonl.
   A batch is all or nothing: if any entry fails validation, NOTHING from that batch is written, the library is left
   byte-identical, and the batch is moved to inbox/lessons/rejected/ with its errors in the log.
2. HACK NOTES from the hub (inbox/x-hacks.jsonl, appended by hub_pull.py): each note is validated; a failing note is
   recorded once in hacks/rejected.jsonl and never folded; the valid ones go through hack_notes.py fold.
Every run appends one line per batch to auto/fold-log.jsonl.

Validation: schema (required fields and types), duplicates (same id, same contest+finding, same contest+title, already
in the library or twice in the batch), study line (the contest must be graded: a graded run record, holdout/graded.json,
or an end date on or before bulk_load.CUTOFF; never a date after today), hold-out names (no hold-out, excluded or
reserved name unless graded), and the source grade file must exist.
Repetition (10 Dec 2026, after the Panoptic batch where 18 of 27 lessons carried the same check): a batch is refused when
more than a third of its lessons share the same normalised text in `check`, `fact_lacked` or `what_went_wrong`; the
log names each repeated text and the lesson ids that share it. Already folded entries are never re-checked or rewritten.
This changes the library's lessons and notes only. RULES (prompts, drop rule, gate) are never changed here.

ORIGIN (12 Dec 2026; hunt-engine/AUTOPILOT.md hard rule 12; hunt-engine/tools/provenance.py). The public library learns
only from public contests and public hacks. Before anything else, in BOTH modes, every lesson line must carry
`origin` practice, shadow or hack-note; a batch with a line that says origin live, says no origin, names a live run or a
private folder, carries a term of a live run or repeats 12 consecutive words of a private live lesson is REFUSED whole:
it is moved OUT of the repository into the git-ignored hunt-engine/autopilot/private-live/quarantine/, the library is
left byte-identical and the log line holds only the batch's fingerprint and the class of the refusal (never its name
or text). A hack note that says an origin other than hack-note, or fails the same text checks, is never folded and is
recorded in hacks/rejected.jsonl by fingerprint only. If the origin rule cannot be loaded, nothing is folded (exit 2)."""
import sys, json, re, shutil, hashlib, datetime as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent.parent / "hunt-engine" / "tools"))
try:
    import provenance as PV      # the origin rule; without it nothing is folded (fail closed)
except ImportError:
    PV = None
LESSON_FIELDS = {"id": str, "kind": str, "contest": str, "platform": str, "contest_end": str, "finding_id": str, "severity": str,
                 "title": str, "what_went_wrong": str, "fact_lacked": str, "check": str, "source": str, "run_id": str}
KINDS = {"miss", "false-claim", "lost-to-drop", "hack-shape"}
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def norm(s): return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


REPEAT_FIELDS = ("check", "fact_lacked", "what_went_wrong")


def repeated(entries, fields=REPEAT_FIELDS):
    """[(field, normalised text, [ids])] for every text two or more lessons of the batch share, and whether any one of
    them covers more than a third of the batch (the refusal line)"""
    groups, refuse = [], False
    n = len(entries)
    for f in fields:
        by = {}
        for e in entries:
            if isinstance(e, dict) and isinstance(e.get(f), str) and norm(e[f]):
                by.setdefault(norm(e[f]), []).append(e.get("id") or "?")
        for t, ids in by.items():
            if len(ids) >= 2:
                groups.append((f, t, ids))
                if len(ids) * 3 > n: refuse = True
    return groups, refuse


def load(p):
    if not Path(p).exists(): return []
    with open(p) as f: return [json.loads(l) for l in f if l.strip()]


class Guards:
    """study line and names, from bulk_load (the loader's own guard) and the runs index"""
    def __init__(self, lib, today):
        self.lib, self.today = lib, today
        self.he, self.pv = lib.parent / "hunt-engine", {}      # where the private folders are; the origin rule's cache
        import bulk_load as BL
        self.cutoff, self.excluded, self.reserved, self.hold_words = BL.CUTOFF, BL.EXCLUDED, BL.RESERVED_TOKENS, BL.HOLD_WORDS
        g = lib / "holdout/graded.json"
        self.graded = [x["match"].lower() for x in json.loads(g.read_text())] if g.exists() else []
        recs = lib.parent / "hunt-engine/runs-index/records"
        self.graded_runs = [json.loads(p.read_text())["target"]["contest"].lower() for p in recs.glob("*.json")
                            if json.loads(p.read_text()).get("grade_state") == "graded"] if recs.exists() else []

    def is_graded(self, contest):
        c = contest.lower()
        return any(g and g in c for g in self.graded) or any(norm(g) == norm(c) for g in self.graded_runs)

    def name_problem(self, text, contest):
        if self.is_graded(contest): return None
        t = (text or "").lower()
        for w in self.excluded:
            if w in t: return f"excluded name {w!r}"
        for w in self.reserved + self.hold_words:
            if re.search(rf"(^|[^a-z]){re.escape(w)}([^a-z]|$)", t): return f"hold-out or reserved name {w!r}"
        return None


def check_lesson(e, G, have_ids, have_pairs, have_titles):
    errs = []
    for k, t in LESSON_FIELDS.items():
        if not isinstance(e.get(k), t) or not str(e.get(k)).strip(): errs.append(f"{k} missing or not a {t.__name__}")
    if errs: return errs
    if e["kind"] not in KINDS: errs.append(f"kind {e['kind']!r} not in {sorted(KINDS)}")
    if not DATE.match(e["contest_end"]): errs.append("contest_end is not YYYY-MM-DD")
    elif e["contest_end"] > G.today: errs.append("contest_end is after today")
    elif e["contest_end"] > G.cutoff and not G.is_graded(e["contest"]):
        errs.append(f"study line: contest ended {e['contest_end']}, after {G.cutoff}, and has no graded run")
    if not (G.lib.parent / e["source"]).exists(): errs.append(f"source {e['source']} does not exist")
    np = G.name_problem(" ".join([e["contest"], e["title"], e["what_went_wrong"]]), e["contest"])
    if np: errs.append(np)
    if e["id"] in have_ids: errs.append(f"duplicate id {e['id']}")
    if (norm(e["contest"]), norm(e["finding_id"])) in have_pairs: errs.append(f"duplicate: {e['contest']} {e['finding_id']} already in the library")
    if (norm(e["contest"]), norm(e["title"])) in have_titles: errs.append("duplicate: same contest and title already in the library")
    return errs


def private_origin(item, G, need_origin=True, only=None):
    """None, or the class of the origin-rule refusal for this item (never its content)"""
    if only and isinstance(item, dict) and item.get("origin") not in (None, only): return f"its origin is not {only}"
    return PV.refuse_reason(item, G.he, need_origin=need_origin, cache=G.pv, hub_names=only != "hack-note")


def check_hack(n, G):
    errs = []
    links = n.get("links") or ([n["source_url"]] if n.get("source_url") else [])
    if not links or not all(isinstance(l, str) and l.startswith("http") for l in links): errs.append("links missing or not URLs")
    d = n.get("date") or n.get("date_of_incident") or ""
    if not DATE.match(d): errs.append("date is not YYYY-MM-DD")
    elif d > G.today: errs.append("date is after today")
    if not str(n.get("protocol") or "").strip(): errs.append("protocol missing")
    if not str(n.get("what_went_wrong") or n.get("root_cause") or "").strip(): errs.append("what_went_wrong missing")
    np = G.name_problem(n.get("protocol") or "", n.get("protocol") or "")
    if np: errs.append(np)
    return errs


def fold_lessons(lib, G, log, dry):
    inbox, target = lib / "inbox/lessons", lib / "lessons.jsonl"
    have = load(target)
    ids = {e["id"] for e in have}; pairs = {(norm(e["contest"]), norm(e["finding_id"])) for e in have}
    titles = {(norm(e["contest"]), norm(e["title"])) for e in have}
    done = 0
    for batch in sorted(inbox.glob("*.jsonl")) if inbox.exists() else []:
        try:
            entries = load(batch)
        except ValueError as ex:
            entries, errs = [], [f"not JSON lines: {ex}"]
        else:
            errs = [] if entries else ["empty batch"]
        refused = sorted({w for w in (private_origin(e, G) for e in entries) if w}) if entries else (["not JSON lines: no origin can be read"] if errs != ["empty batch"] else [])
        if refused:      # never folded, never left where git can see it, never named in the log
            log.append({"at": G.today, "batch": "inbox/lessons/(name withheld)", "kind": "lessons", "entries": len(entries),
                        "sha256": hashlib.sha256(batch.read_bytes()).hexdigest()[:16],
                        "result": "REFUSED: origin rule; library untouched; batch moved out of the repository", "errors": refused})
            if not dry: PV.quarantine(batch, G.he)
            continue
        b_ids, b_pairs, b_titles = set(ids), set(pairs), set(titles)
        groups, too_many = repeated(entries)
        if too_many:
            for f, t, gids in groups:
                if len(gids) * 3 > len(entries):
                    errs.append(f"repeated {f}: {len(gids)} of {len(entries)} lessons share one text (more than a third): {', '.join(gids[:12])}")
        for i, e in enumerate(entries, 1):
            for x in check_lesson(e, G, b_ids, b_pairs, b_titles): errs.append(f"line {i}: {x}")
            if isinstance(e.get("id"), str): b_ids.add(e["id"]); b_pairs.add((norm(e.get("contest")), norm(e.get("finding_id")))); b_titles.add((norm(e.get("contest")), norm(e.get("title"))))
        row = {"at": G.today, "batch": str(batch.relative_to(lib)), "kind": "lessons", "entries": len(entries),
               "sha256": hashlib.sha256(batch.read_bytes()).hexdigest()[:16]}
        if groups:
            row["duplicates"] = [{"field": f, "ids": gids, "text": t[:80]} for f, t, gids in groups]
        if errs:
            row.update(result="REJECTED: library untouched", errors=errs[:20])
            if not dry:
                (inbox / "rejected").mkdir(exist_ok=True); shutil.move(str(batch), str(inbox / "rejected" / batch.name))
        else:
            row.update(result="folded")
            if not dry:
                with open(target, "a") as f:
                    for e in entries: f.write(json.dumps({**e, "folded_on": G.today}, ensure_ascii=False) + "\n")
                (inbox / "folded").mkdir(exist_ok=True); shutil.move(str(batch), str(inbox / "folded" / batch.name))
            ids, pairs, titles = b_ids, b_pairs, b_titles; done += len(entries)
        log.append(row)
    return done


def fold_hacks(lib, G, log, dry):
    import hack_notes as HN
    inbox, rej_path = lib / "inbox/x-hacks.jsonl", lib / "hacks/rejected.jsonl"
    raw = [l for l in inbox.read_text().splitlines() if l.strip()] if inbox.exists() else []
    rejected = {r["line_sha"] for r in load(rej_path)}
    good, bad = [], []
    for l in raw:
        sha = hashlib.sha256(l.encode()).hexdigest()[:16]
        if sha in rejected: continue
        try:
            n = json.loads(l); errs = check_hack(n, G)
        except ValueError:
            n, errs = {}, ["not JSON"]
        if n:
            why = private_origin(n, G, need_origin=False, only="hack-note")
            if why: n, errs = {}, ["origin rule: " + why]      # the note's protocol and text go nowhere
        (bad if errs else good).append((sha, n, errs))
    row = {"at": G.today, "batch": "inbox/x-hacks.jsonl", "kind": "hack-notes", "entries": len(good) + len(bad), "valid": len(good), "rejected_now": len(bad),
           "errors": [f"{(n.get('protocol') or '?')[:40]}: {'; '.join(e)}" for _, n, e in bad][:20]}
    if dry:
        row["result"] = "dry run"; log.append(row); return 0
    if bad:
        rej_path.parent.mkdir(parents=True, exist_ok=True)
        with open(rej_path, "a") as f:
            for sha, n, e in bad: f.write(json.dumps({"line_sha": sha, "rejected_on": G.today, "errors": e, "protocol": n.get("protocol")}) + "\n")
    tmp = lib / "auto/tmp-valid-hacks.jsonl"; tmp.parent.mkdir(exist_ok=True)
    tmp.write_text("".join(json.dumps(n, ensure_ascii=False) + "\n" for _, n, _ in good))
    old = (HN.INBOX, HN.NOTES, HN.LIB)
    HN.INBOX, HN.NOTES, HN.LIB = tmp, lib / "hacks/notes.jsonl", lib
    try:
        before = len(load(HN.NOTES)); HN.fold(); after = len(load(HN.NOTES))
    finally:
        HN.INBOX, HN.NOTES, HN.LIB = old; tmp.unlink(missing_ok=True)
    row["result"] = f"folded {after - before} new notes"; log.append(row)
    return after - before


def lessons_md(lib, exclude):
    import contest_match as CM
    """the lessons reviewers read at the start of a hunt (tools/practice_prep.sh); the target contest's own are left out"""
    rows = [e for e in load(lib / "lessons.jsonl") if e.get("origin") != "live" and not (exclude and CM.matches(exclude, e))]
    print(f"# Lessons from graded runs ({len(rows)})\nEach is a judged bug we missed or lost, the fact we lacked, and the check that would have caught it.\n")
    for e in rows: print(f"- [{e['contest']} {e['finding_id']}] {e['title']}: {e['fact_lacked']} Check: {e['check']}")


def main(argv):
    if argv[:1] == ["lessons"]:
        lessons_md(HERE.parent, argv[argv.index("--exclude") + 1] if "--exclude" in argv else ""); return 0
    lib = Path(argv[argv.index("--lib") + 1]).resolve() if "--lib" in argv else HERE.parent
    today = argv[argv.index("--today") + 1] if "--today" in argv else D.date.today().isoformat()
    dry = "--dry" in argv
    if PV is None:
        print("REFUSED: the origin rule (hunt-engine/tools/provenance.py) could not be loaded; nothing folded"); return 2
    G = Guards(lib, today); log = []
    n_l = fold_lessons(lib, G, log, dry)
    n_h = fold_hacks(lib, G, log, dry) if "--no-hacks" not in argv else 0
    if not dry:
        with open(lib / "auto/fold-log.jsonl", "a") as f:
            for r in log: f.write(json.dumps(r) + "\n")
    for r in log: print(json.dumps(r))
    print(f"lessons folded: {n_l}; hack notes folded: {n_h}; rejected batches: {sum(1 for r in log if str(r.get('result','')).startswith('REJECTED'))}"
          f"; refused by the origin rule: {sum(1 for r in log if str(r.get('result','')).startswith('REFUSED'))}")
    return 1 if any(str(r.get("result", "")).startswith(("REJECTED", "REFUSED")) for r in log) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
