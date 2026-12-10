"""Hard stop: nothing from a live run reaches the public repository (AUTOPILOT.md live path; built 10 Dec 2026).

  python3 hunt-engine/tools/live_guard.py start [--slug <bounty slug>] [--programme "<name>"]   live only: make the run
          folder hunt-engine/live-runs/<live-YYYYMMDD-xxxxxxxx>/ (git-ignored) with RUN-MODE.json; prints its path
  python3 hunt-engine/tools/live_guard.py check [--run <run dir>]          before EVERY git commit, live or practice night
  python3 hunt-engine/tools/live_guard.py check --push [<sha> ...] [--run <run dir>]   before EVERY git push
  python3 hunt-engine/tools/live_guard.py msg <commit message file>        a commit message (the commit-msg hook)
  python3 hunt-engine/tools/live_guard.py daily <YYYY-MM-DD> --step <name>=<status> ... [--packages W,S,P]
          [--outcomes N] [--tokens N] [--minutes N] [--held L,P]           live only: write the detail-free daily summary
          (--held: how many lessons and rule proposals of the night are held privately; live_learning.py count)
  python3 hunt-engine/tools/live_guard.py install-hooks                    every night (step 0): git hooks for this checkout (pre-commit,
          commit-msg, pre-push all call this tool; they never need --no-verify and must never get it)

Exit 0 = clean; 2 = REFUSED with ONE plain line naming the class of path (never the path's content, never a term).

Which mode: read from MODE.json itself, never from a flag. Fails closed (REFUSED) when MODE.json is missing, unreadable
or names no known mode; when the run given with --run has no readable RUN-MODE.json; and when MODE.json and a run's
RUN-MODE.json disagree (the given run, or any run folder whose RUN-MODE.json was started today or yesterday).

Refused in BOTH modes (these are git-ignored; staging them takes `git add -f`): live run folders (live-runs/,
runs/live-*), packages (bounties/packages/, which holds the private seals), private outcomes, private live records.
Refused in LIVE mode, staged or in unpushed commits: any run folder (`runs/`), any `packages/` folder, claims and lists
files, report files (REPORT/PROOF/COVER/WRITER/STOP.md), test files (.t.sol, tests/*.sol|*.rs), a new practice seal
folder under holdout-runs/ (one without a committed SEAL.json; a grade beside an old seal is fine), a daily summary that
is not in the live shape (`daily` writes it), a live run record that is not the redacted shape (run_record.py writes
it), a live-seals/ file that is not the five-key public record, and any added line or commit message holding a term of
a live run (its programme and slug, claim titles, test names, package folder names, the seal secret). The public
bounty-list files the hub pull commits (bounties/selected.json, hub-bounty-list.json, ranked.json, also-known-as.json)
are not scanned for terms: they hold the hub's public list, not a claim.
The term scan runs in BOTH modes and over every live run folder and package still on disk, whatever its age: a
later practice night, or a live hunt that runs past two days, cannot carry a live run's terms into a commit.
A term of five characters or more matches anywhere in a line. A shorter NAME (a run's programme, slug or target, a
package folder's name) is not skipped: it matches as a whole word, case-insensitive (letters and digits on either side
make it part of another word; anything else, or the line's end, is a word edge). Shorter claim titles and test names
are still skipped (a three-letter test name would refuse everything).

THE LIVE ALLOW-LIST (11 Dec 2026; TSK, 10 Dec 2026: on live nights, lessons and rule proposals from a live run go to
the hub only, never the repository). The term scan matches names, not meaning: a lesson, library entry or rule proposal
that describes a live bug in other words would pass it. So in LIVE mode the guard refuses EVERY staged or to-be-pushed
path, anywhere in the repository (added, changed or deleted), except the few a live night legitimately commits, and
each of those must be in a fixed shape that has no room for free text:
  hunt-engine/live-seals/<run id>.json          the five-key fingerprint record
  hunt-engine/runs-index/records/<run id>.json  the redacted live record only (on a live night a practice record is
                                                refused too), with a rules version RULES-CURRENT.json knows
  hunt-engine/runs-index/index.json             rows unchanged from the commit before, or the redacted live row
  hunt-engine/autopilot/scorecard.json          unchanged but for the time and the fixed line for a live run
  hunt-engine/autopilot/outcome-ledger.json     the counting shape hub_outcomes.py writes
  hunt-engine/bounties/reports/daily/<date>.md  the fixed live shape (`daily` writes it)
  hunt-engine/bounties/selected.json, hub-bounty-list.json   the shape hub_pull.py writes (the hub's public list)
Everything else is refused as "a path outside the live allow-list": hunt-library/ (lessons, hack-note folds, inbox,
auto), rule-proposals/, autopilot notes, selections and the weakness ledger, grade files, practice records, PROGRESS.md,
tools, prompts, this runbook. What a practice night would have committed there waits for the next practice night.
Live-run learning has a private home instead (tools/live_learning.py).

WHAT A LIVE RUN TAUGHT NEVER BECOMES PUBLIC, IN EITHER MODE (12 Dec 2026; AUTOPILOT.md hard rule 12; the origin rule
is tools/provenance.py). An outcome of a live run can come back on a practice night, in a container that never held
the run. So in BOTH modes the guard also:
  - reads the hub's term file (autopilot/private-outcomes/live-terms.json, written by hub_lessons.py at step 0 from the
    hub's lessons: bounty slugs and programme names as whole words, package keys and claim titles anywhere in a line)
    and the names in any outcome record on disk. If the file is missing or older than yesterday the check still runs
    on what the machine has, exits as before, and its ONE line says the live term list is missing or stale: a practice
    night is never stopped because the hub could not be reached. Hub slugs and programme names are not looked for in
    the bounty-list files, autopilot/selections/, the hack feed (inbox/x-hacks.jsonl, hacks/) or the bulk-loaded
    contest findings (findings-v2/, findings.jsonl, auto/): tools write those from public sources that name protocols.
  - refuses any added line, or commit message, that repeats 12 or more consecutive words of a privately held lesson
    (the pulled hub lessons, the outcome records' lessons, the live-learning store), whitespace, case and edge
    punctuation ignored. The matching text is never printed.
  - refuses, on a practice night, a line added to hunt-library/lessons.jsonl or hunt-library/inbox/lessons/, a
    rule-proposal folder or a new QUEUE.json entry that says origin live, says no origin or names a live run or a
    private folder (proposals written before 12 Dec 2026 are listed in provenance.py and need no origin field).
Otherwise practice mode is unchanged."""
import datetime as D, json, os, re, secrets, subprocess, sys
from pathlib import Path
sys.path.insert(0, os.path.dirname(__file__))
import apcommon as C
import provenance as PV

ALWAYS = [("live run folder", re.compile(r"^hunt-engine/live-runs/|(^|/)runs/live-[^/]+/")),
          ("package or private seal", re.compile(r"^hunt-engine/bounties/packages/")),
          ("private outcomes", re.compile(r"^hunt-engine/autopilot/private-outcomes/")),
          ("private live record", re.compile(r"^hunt-engine/autopilot/private-live/"))]
LIVE = [("run folder", re.compile(r"(^|/)runs/")),
        ("package", re.compile(r"(^|/)packages/")),
        ("claims or lists", re.compile(r"(^|/)(claims[^/]*|lists[^/]*|hub-claims|claim)\.json$")),
        ("report", re.compile(r"(^|/)(REPORT|PROOF|COVER|WRITER|STOP)\.md$")),
        ("tests", re.compile(r"\.t\.sol$|(^|/)tests?/[^/]*\.(sol|rs)$"))]
DAILY_RE = re.compile(r"^hunt-engine/bounties/reports/daily/[^/]+\.md$")
RECORD_RE = re.compile(r"^hunt-engine/runs-index/records/[^/]+\.json$")
SEAL_PUB_RE = re.compile(r"^hunt-engine/live-seals/")
HOLDOUT_RE = re.compile(r"^hunt-engine/holdout-runs/")
NOT_SCANNED = re.compile(r"^hunt-engine/bounties/(selected|hub-bounty-list|ranked|also-known-as)\.json$")
INDEX_RE = re.compile(r"^hunt-engine/runs-index/index\.json$")
SCORECARD_RE = re.compile(r"^hunt-engine/autopilot/scorecard\.json$")
LEDGER_RE = re.compile(r"^hunt-engine/autopilot/outcome-ledger\.json$")
HUB_LIST_RE = re.compile(r"^hunt-engine/bounties/(selected|hub-bounty-list)\.json$")
LIVE_ALLOW = (SEAL_PUB_RE, RECORD_RE, DAILY_RE, INDEX_RE, SCORECARD_RE, LEDGER_RE, HUB_LIST_RE)   # each content-checked
# public feeds written by tools from public sources, which name protocols by design: the hub's slugs and programme names are
# not looked for there (its package keys and claim titles, a live run folder's terms and the copy check still are)
HUB_NAMES_NOT_SCANNED = re.compile(r"^hunt-engine/(bounties/(selected|hub-bounty-list|ranked|also-known-as)\.json|autopilot/selections/[^/]+\.json)$"
                                   r"|^hunt-library/(inbox/x-hacks\.jsonl|hacks/|findings-v2/|findings\.jsonl|auto/|proposals/[^/]*-hacks\.jsonl)")
LESSON_FILE_RE = re.compile(r"^hunt-library/(lessons\.jsonl|inbox/lessons/.+\.jsonl)$")
PROPOSAL_DIR_RE = re.compile(r"^hunt-engine/rule-proposals/([^/]+)/")
QUEUE_RE = re.compile(r"^hunt-engine/rule-proposals/QUEUE\.json$")
OUTSIDE = "path outside the live allow-list"
MIN_TERM = 5
LIVE_ID_RE = re.compile(r"^live-\d{8}-[0-9a-f]{8}$")
TIME_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_LIST_STRING = 2000

STEPS = ("setup", "pull", "fold", "outcomes", "grade", "pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal",
         "package", "post", "record", "results", "learn", "summary")
STATUSES = ("done", "skipped", "stopped", "refused", "failed", "none", "not-reached")
# (line, optional): the whole live daily summary, in this order
DAILY_LINES = [(re.compile(r"# Nightly hunt, \d{4}-\d{2}-\d{2} \(live\)"), False), (re.compile(r""), False), (re.compile(r"- Mode: live\."), False),
               (re.compile(r"- Steps: (?:(?:%s): (?:%s))(?:; (?:%s): (?:%s))*\." % (("|".join(STEPS), "|".join(STATUSES)) * 2)), False),
               (re.compile(r"- Packages: \d{1,4} written, \d{1,4} stopped, \d{1,4} posted to the hub\."), False),
               (re.compile(r"- Outcomes recorded tonight: \d{1,4}\."), True),
               (re.compile(r"- Tokens: (?:\d{1,12}|unknown)\. Minutes: (?:\d{1,6}|unknown)\."), False),
               (re.compile(r"- Held privately \(hub only\): \d{1,4} lessons, \d{1,4} rule proposals\."), True),
               (re.compile(r"- Details are in the hub \(private\)\."), False)]


def refuse(why): return 2, f"REFUSED: live guard: {why}"


def git(root, *args, binary=False):
    r = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=not binary)
    return r.returncode, r.stdout


def read_json(p):
    try:
        d = json.loads(Path(p).read_text())
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


# ---------- modes ----------
def run_dirs(he):
    """run folders that carry a RUN-MODE.json"""
    out = []
    for base in (he / "live-runs", he / "runs", he / "rust-track/runs"):
        if base.is_dir(): out += sorted(p.parent for p in base.glob("*/RUN-MODE.json"))
    return out


def recent(rm, today):
    s = str((rm or {}).get("started_on") or "")
    return not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s) or s >= C.add_days(today, -1)


def modes(he, run=None, today=None):
    """(mode, runs to check, None) or (None, None, reason). Fails closed."""
    today = today or C.today()
    m = read_json(he / "MODE.json")
    if not m or m.get("mode") not in ("practice", "live"): return None, None, "MODE.json missing, unreadable or names no known mode"
    mode = m["mode"]
    runs = []
    if run is not None:
        rm = read_json(Path(run) / "RUN-MODE.json")
        if not rm or rm.get("mode") not in ("practice", "live"): return None, None, "the run's RUN-MODE.json is missing or unreadable"
        if rm["mode"] != mode: return None, None, "MODE.json and the run's RUN-MODE.json disagree"
        runs.append((Path(run), rm))
    for d in run_dirs(he):
        rm = read_json(d / "RUN-MODE.json")
        if rm is None: return None, None, "a run folder's RUN-MODE.json is unreadable"
        if not recent(rm, today): continue
        if rm.get("mode") != mode: return None, None, "MODE.json and a recent run's RUN-MODE.json disagree"
        if run is None or d.resolve() != Path(run).resolve(): runs.append((d, rm))
    return mode, runs, None


# ---------- terms of live runs (never printed) ----------
def claim_terms(c):
    out = [c.get("title"), c.get("proof_test"), c.get("test")]
    out += [Path(f).name for f in (c.get("proof_file"), c.get("test_file")) if isinstance(f, str) and f]
    return out


def live_runs(he):
    """every live run folder still on disk, whatever its age (their terms are scanned in BOTH modes)"""
    out = []
    for d in run_dirs(he):
        rm = read_json(d / "RUN-MODE.json")
        if rm and rm.get("mode") == "live": out.append((d, rm))
    return out


class Terms(set):
    """the long terms (matched anywhere in a line); .short holds the names under MIN_TERM characters (whole words)"""
    def __init__(self, long=(), short=()):
        super().__init__(long); self.short = set(short)
    def any(self): return bool(self) or bool(self.short)


def terms(he, runs):
    t = []; names = []
    seen = set()
    for d, rm in list(runs) + live_runs(he):
        if rm.get("mode") != "live" or str(d) in seen: continue
        seen.add(str(d))
        names += [rm.get("slug"), rm.get("programme"), rm.get("target")]
        for p in sorted((d / "hunt").glob("claims*.json")):
            j = None
            try: j = json.loads(p.read_text())
            except (OSError, ValueError): pass
            for c in ((j.get("claims", []) if isinstance(j, dict) else j) or []):
                if isinstance(c, dict): t += claim_terms(c)
    pk = he / "bounties/packages"
    if pk.is_dir():
        for slug in pk.iterdir():
            if not slug.is_dir(): continue
            if slug.name == "_seals":
                for s in slug.glob("*/SEAL-PRIVATE.json"):
                    t.append((read_json(s) or {}).get("secret_hex"))
                continue
            names.append(slug.name)
            for cj in slug.glob("*/claim.json"):
                t += claim_terms(read_json(cj) or {})
    po = he / "autopilot/private-outcomes"   # an outcome pulled tonight (possibly on a practice night): its programme, key and title
    if po.is_dir():
        for rp in sorted(po.glob("*.json")):
            if rp.name in ("lessons.json", PV.TERM_FILE): continue
            o = (read_json(rp) or {}).get("outcome")
            if isinstance(o, dict): names += [o.get("programme")]; t += [o.get("title"), o.get("package_key")]
    out = Terms()
    for x in t + names:
        if isinstance(x, str) and len(x.strip()) >= MIN_TERM: out.add(" ".join(x.split()).lower())
    for x in names:   # a short programme, slug or target name is never skipped: it matches as a whole word
        x = " ".join(x.split()).lower() if isinstance(x, str) else ""
        if x and len(x) < MIN_TERM and re.search(r"[a-z0-9]", x): out.short.add(x)
    return out


def hub_terms(he):
    """(Terms, state) from the hub's term file: names match as whole words whatever their length; state is None when
    the file is fresh, else the words for the output line"""
    names, long, state = PV.read_term_file(he)
    norm = lambda x: " ".join(x.split()).lower()
    out = Terms((norm(x) for x in long if len(x.strip()) >= MIN_TERM), (norm(x) for x in names if re.search(r"[a-z0-9]", x.lower())))
    return out, state


def has_term(text, ts):
    short = getattr(ts, "short", ())
    if not ts and not short: return False
    low = " ".join(text.split()).lower()
    if any(x in low for x in ts): return True
    return any(re.search(r"(?<![a-z0-9])" + re.escape(x) + r"(?![a-z0-9])", low) for x in short)


# ---------- content shapes ----------
def daily_ok(text):
    lines = text.rstrip("\n").split("\n")
    i = 0
    for rx, optional in DAILY_LINES:
        if i < len(lines) and rx.fullmatch(lines[i]): i += 1
        elif not optional: return False
    return i == len(lines)


def daily_text(date, steps, packages=(0, 0, 0), outcomes=None, tokens=None, minutes=None, held=None):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date): raise ValueError("date must be YYYY-MM-DD")
    if not steps: raise ValueError("at least one --step")
    for k, v in steps:
        if k not in STEPS or v not in STATUSES: raise ValueError(f"step names are {', '.join(STEPS)}; statuses are {', '.join(STATUSES)}")
    w, s, p = (int(x) for x in packages)
    lines = [f"# Nightly hunt, {date} (live)", "", "- Mode: live.", "- Steps: " + "; ".join(f"{k}: {v}" for k, v in steps) + ".",
             f"- Packages: {w} written, {s} stopped, {p} posted to the hub."]
    if outcomes is not None: lines.append(f"- Outcomes recorded tonight: {int(outcomes)}.")
    lines.append(f"- Tokens: {int(tokens) if tokens is not None else 'unknown'}. Minutes: {int(minutes) if minutes is not None else 'unknown'}.")
    if held is not None:
        hl, hp = (int(x) for x in held)
        lines.append(f"- Held privately (hub only): {hl} lessons, {hp} rule proposals.")
    lines.append("- Details are in the hub (private).")
    text = "\n".join(lines) + "\n"
    assert daily_ok(text)
    return text


def rules_versions(he):
    """the rules versions RULES-CURRENT.json knows (current and past); empty if it cannot be read (then nothing passes)"""
    r = read_json(Path(he) / "RULES-CURRENT.json") or {}
    hist = r.get("history") if isinstance(r.get("history"), list) else []
    return {v for v in [r.get("rules_version")] + [h.get("rules_version") for h in hist if isinstance(h, dict)] if isinstance(v, str) and v}


def seal_time_ok(v):
    return v is None or (isinstance(v, str) and bool(TIME_RE.match(v) or DAY_RE.match(v)))


def record_ok(text, he=None):
    """on a live night the only run record that may be committed is the redacted live shape, and its two open fields
    hold nothing but a time and a rules version RULES-CURRENT.json knows (a practice record is free text here)"""
    import run_record as RR
    try: r = json.loads(text)
    except ValueError: return False
    return (RR.detail_free(r) and r.get("rules_version") in rules_versions(he or C.HE) and seal_time_ok((r.get("dates") or {}).get("sealed")))


def live_index_row(r, he):
    """True iff r is exactly the index row run_record.py builds from a redacted live record"""
    import run_record as RR
    if not isinstance(r, dict) or not isinstance(r.get("run_id"), str) or not LIVE_ID_RE.match(r["run_id"]): return False
    want = {"run_id": r["run_id"], "contest": RR.REDACTED, "platform": RR.REDACTED, "mode": "live", "kind": "live",
            "grade_state": r.get("grade_state"), "sealed": r.get("sealed"), "graded": None, "grade_due": None, "judged_hm": None,
            "matched_judged": None, "highs_found": None, "payout_c_plus_p": None, "payout_all": None, "rules_version": r.get("rules_version"),
            "counts_on_scorecard": False, "record": f"records/{r['run_id']}.json"}
    return (r == want and r["grade_state"] in RR.STATES and seal_time_ok(r["sealed"]) and r["rules_version"] in rules_versions(he))


def same(a, b): return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def index_ok(text, base, he=None):
    """the runs index: every row either stood in the commit before, unchanged, or is a redacted live row"""
    try: new = json.loads(text); old = json.loads(base) if base else {}
    except ValueError: return False
    if not isinstance(new, dict) or set(new) != {"schema", "updated_at", "count", "runs"} or not isinstance(new["runs"], list): return False
    if new["schema"] != "hunt-runs-index/1" or not isinstance(new["updated_at"], str) or not TIME_RE.match(new["updated_at"]): return False
    if type(new["count"]) is not int or new["count"] != len(new["runs"]): return False
    had = (old.get("runs") if isinstance(old, dict) else None) or []
    return all(any(same(r, o) for o in had) or live_index_row(r, he or C.HE) for r in new["runs"])


def scorecard_ok(text, base):
    """the scorecard: as in the commit before, but for the time and the fixed line that says a live run does not count"""
    import run_record as RR
    try: new = json.loads(text); old = json.loads(base)
    except (ValueError, TypeError): return False
    if not isinstance(new, dict) or not isinstance(old, dict) or set(new) != set(old): return False
    for k in new:
        if k not in ("updated_at", "not_counted") and not same(new[k], old[k]): return False
    if not isinstance(new.get("updated_at"), str) or not TIME_RE.match(new["updated_at"]): return False
    had = old.get("not_counted") or []; why = RR.scorecard_rule({"mode": "live", "kind": "live"})[1]
    if not isinstance(new.get("not_counted"), list): return False
    return all(any(same(r, o) for o in had) or (isinstance(r, dict) and set(r) == {"run_id", "why"} and isinstance(r["run_id"], str)
                                                 and bool(LIVE_ID_RE.match(r["run_id"])) and r["why"] == why) for r in new["not_counted"])


def ledger_ok(text):
    """the outcome ledger: counts, a rounded total and generic words, in exactly the shape hub_outcomes.py writes"""
    import hub_outcomes as HO
    try: d = json.loads(text)
    except ValueError: return False
    tmpl = HO.ledger([], "2000-01-01")
    count = lambda v: type(v) is int and 0 <= v < 10 ** 6
    counts = lambda v: isinstance(v, dict) and set(v) == set(HO.OUTCOMES) and all(count(x) for x in v.values())
    words = {w for w, _ in HO.REASONS} | {"other"}
    reasons = lambda v: isinstance(v, dict) and set(v) <= words and all(count(x) for x in v.values())
    return (isinstance(d, dict) and set(d) == set(tmpl) and d["_rule"] == tmpl["_rule"] and d["schema"] == tmpl["schema"]
            and isinstance(d["updated_on"], str) and bool(DAY_RE.match(d["updated_on"])) and count(d["closed"]) and counts(d["by_outcome"])
            and type(d["paid_usd"]) in (int, float) and d["paid_usd"] >= 0 and d["paid_usd"] % HO.PAID_STEP == 0
            and isinstance(d["paid_usd_as_of_month"], str) and bool(re.fullmatch(r"\d{4}-\d{2}", d["paid_usd_as_of_month"]))
            and isinstance(d["by_bug_class"], dict) and all(isinstance(k, str) and HO.CLASS_RE.match(k) and counts(v) for k, v in d["by_bug_class"].items())
            and reasons(d["rejection_reasons"]) and reasons(d["not_sent_reasons"]))


def hub_list_ok(path, text):
    """the two files hub_pull.py writes from the hub's list: its keys and plain values only (the content is the hub's)"""
    import hub_pull as HP
    try: d = json.loads(text)
    except ValueError: return False
    tmpl, rows = (HP.to_selected([{}], ""), "items") if path.endswith("/selected.json") else (HP.to_bounty_list({"items": [{}]}, ""), "bounties")
    if not isinstance(d, dict) or set(d) != set(tmpl) or d.get("source") != tmpl["source"] or not isinstance(d.get(rows), list): return False
    if not isinstance(d.get("pulled_at"), str) or not TIME_RE.match(d["pulled_at"]): return False
    if "count" in tmpl and (type(d["count"]) is not int or d["count"] != len(d[rows]) or type(d["whole_list"]) is not bool): return False
    plain = lambda v: v is None or type(v) in (bool, int, float) or (isinstance(v, str) and len(v) <= MAX_LIST_STRING)
    return all(isinstance(r, dict) and set(r) == set(tmpl[rows][0]) and all(plain(v) for v in r.values()) for r in d[rows])


def seal_pub_ok(text):
    import live_seal as LS
    try: return LS.public_record_ok(json.loads(text))
    except ValueError: return False


# ---------- origin of lessons and proposals staged by hand (practice nights; a live night refuses these paths whole) ----------
def origin_class(path, lines, show, base_show):
    """None, or the refusal class for a lesson line, a rule-proposal folder or a queue entry without a public origin"""
    if LESSON_FILE_RE.match(path):
        for l in lines:
            if not l.strip(): continue
            try: e = json.loads(l)
            except ValueError: e = None
            if PV.origin_problem(e): return "lesson without a public origin (practice, shadow or hack-note)"
        return None
    if QUEUE_RE.match(path):
        try: new = json.loads(show(path)); old = json.loads(base_show(path) or "{}")
        except ValueError: return "rule-proposal queue that cannot be read"
        had = [json.dumps(e, sort_keys=True) for e in ((old.get("queue") if isinstance(old, dict) else None) or [])]
        for e in ((new.get("queue") if isinstance(new, dict) else None) or []):
            if json.dumps(e, sort_keys=True) in had: continue
            if PV.origin_problem(e, grandfathered=isinstance(e, dict) and e.get("id") in PV.GRANDFATHERED):
                return "rule-proposal queue entry without a public origin"
        return None
    m = PROPOSAL_DIR_RE.match(path)
    if m:
        try: d = json.loads(show(f"hunt-engine/rule-proposals/{m.group(1)}/PROPOSAL.json") or "null")
        except ValueError: d = None
        if PV.origin_problem(d, grandfathered=isinstance(d, dict) and d.get("id") == m.group(1) and m.group(1) in PV.GRANDFATHERED):
            return "rule proposal without a public origin (practice, shadow or hack-note)"
    return None


def note(state):
    return "" if state is None else f"; live term list {state}: names of live runs this machine never held are not checked"


# ---------- the check ----------
def path_class(path, status, live, root, rev):
    for name, rx in ALWAYS:
        if rx.search(path): return name
    if not live: return None
    if SEAL_PUB_RE.match(path) or DAILY_RE.match(path) or RECORD_RE.match(path): return None   # content-checked
    for name, rx in LIVE:
        if rx.search(path): return name
    if HOLDOUT_RE.match(path) and status.startswith("A"):
        parts = path.split("/")
        for i in range(len(parts) - 1, 2, -1):
            if git(root, "cat-file", "-e", f"{rev}:{'/'.join(parts[:i])}/SEAL.json")[0] == 0: return OUTSIDE
        return "new practice seal folder"
    return None if any(rx.match(path) for rx in LIVE_ALLOW) else OUTSIDE   # live: the allow-list, nothing else


def content_class(path, text, live, base="", he=None):
    """live mode: every allow-listed file must be in its fixed shape (base: the same file in the commit before)"""
    if not live: return None
    if DAILY_RE.match(path): return None if daily_ok(text) else "daily summary not in the live shape"
    if RECORD_RE.match(path): return None if record_ok(text, he) else "live run record not redacted"
    if SEAL_PUB_RE.match(path): return None if seal_pub_ok(text) else "live seal record not in the public shape"
    if INDEX_RE.match(path): return None if index_ok(text, base, he) else "runs index with a row that is not an old row or a redacted live row"
    if SCORECARD_RE.match(path): return None if scorecard_ok(text, base) else "scorecard changed beyond the fixed line for a live run"
    if LEDGER_RE.match(path): return None if ledger_ok(text) else "outcome ledger not in the counting shape"
    if HUB_LIST_RE.match(path): return None if hub_list_ok(path, text) else "bounty list not in the shape the hub pull writes"
    return OUTSIDE   # never reached while path_class runs first; kept so a new path cannot pass unchecked


def added_lines(patch):
    cur, out = None, {}
    for l in patch.splitlines():
        if l.startswith("+++ "): cur = l[6:] if l.startswith("+++ b/") else None; continue
        if cur and l.startswith("+") and not l.startswith("+++"): out.setdefault(cur, []).append(l[1:])
    return out


def changes_staged(root):
    _, ns = git(root, "diff", "--cached", "--name-status", "--no-renames", "-z")
    f = ns.split("\0"); items = [(f[i + 1], f[i]) for i in range(0, len(f) - 1, 2)]
    _, patch = git(root, "diff", "--cached", "-U0", "--no-color", "--no-ext-diff", "--no-renames")
    def show(p, at=""):
        c, t = git(root, "show", f"{at}:{p}"); return t if c == 0 else ""
    return [(items, patch, show, "HEAD", "")]


def changes_push(root, shas):
    out = []
    revs = []
    for s in shas or ["HEAD"]:
        c, t = git(root, "rev-list", s, "--not", "--remotes")
        if c: return None
        revs += [x for x in t.split() if x]
    for rev in dict.fromkeys(revs):
        _, ns = git(root, "diff-tree", "--no-commit-id", "-r", "--root", "--name-status", "--no-renames", "-z", rev)
        f = ns.split("\0"); items = [(f[i + 1], f[i]) for i in range(0, len(f) - 1, 2)]
        _, patch = git(root, "show", "--format=", "-U0", "--no-color", "--no-ext-diff", "--no-renames", rev)
        _, msg = git(root, "log", "-1", "--format=%B", rev)
        def show(p, at=None, rev=rev):
            c, t = git(root, "show", f"{at or rev}:{p}"); return t if c == 0 else ""
        out.append((items, patch, show, f"{rev}^", msg))
    return out


def check(run=None, push=False, shas=None, he=None, today=None):
    he = Path(he or C.HE); root = he.parent
    mode, runs, why = modes(he, run, today)
    if why: return refuse(why)
    live = mode == "live"
    if git(root, "rev-parse", "--git-dir")[0]: return refuse("not a git checkout")
    # tracked: the always-private classes, and the live run's own folder
    _, tracked = git(root, "ls-files", "-z")
    runrel = None
    if run is not None and live:
        try: runrel = Path(run).resolve().relative_to(root.resolve()).as_posix() + "/"
        except ValueError: runrel = None
    for p in tracked.split("\0"):
        if not p: continue
        if any(rx.search(p) for _, rx in ALWAYS): return refuse(f"a {next(n for n, rx in ALWAYS if rx.search(p))} is tracked by git")
        if runrel and p.startswith(runrel): return refuse("the live run folder is tracked by git")
    sets = changes_push(root, shas) if push else changes_staged(root)
    if sets is None: return refuse("cannot list the commits to push")
    ts = terms(he, runs)   # both modes: a later practice night must not carry a live run's terms either
    hts, state = hub_terms(he)   # the hub's term file: what a fresh container cannot read from a run folder
    copies = PV.Copies(he)
    where = "in a commit to push" if push else "staged for commit"
    for items, patch, show, base, msg in sets:
        for path, status in items:
            if runrel and path.startswith(runrel): return refuse(f"the live run folder is {where}")
            k = path_class(path, status, live, root, base if push else "HEAD")
            if k: return refuse(f"{k} {where} (live mode)" if live else f"{k} {where}")
            if status.startswith("D"): continue
            k = content_class(path, show(path), live, show(path, base if push else "HEAD"), he) if live else None
            if k: return refuse(f"{k} ({where})")
        added = added_lines(patch)
        for path, lines in added.items():
            text = "\n".join(lines)
            if not NOT_SCANNED.match(path):
                if ts.any() and has_term(text, ts): return refuse(f"an added line {where} carries a term of a live run")
                if has_term(text, Terms(hts, ()) if HUB_NAMES_NOT_SCANNED.match(path) else hts): return refuse(f"an added line {where} carries a term of a live run")
                if copies.hit(text): return refuse(f"an added line {where} repeats the text of a private live lesson")
            if not live:
                at = (lambda p, b=base: show(p, b)) if push else (lambda p: show(p, "HEAD"))
                k = origin_class(path, lines, show, at)
                if k: return refuse(f"{k} {where}")
        if msg and (has_term(msg, ts) or has_term(msg, hts)): return refuse("a commit message to push carries a term of a live run")
        if msg and copies.hit(msg): return refuse("a commit message to push repeats the text of a private live lesson")
    return 0, f"live guard: clean (mode {mode}{note(state)})"


def check_msg(text, he=None, today=None):
    he = Path(he or C.HE)
    mode, runs, why = modes(he, None, today)
    if why: return refuse(why)
    hts, state = hub_terms(he)
    if has_term(text, terms(he, runs)) or has_term(text, hts): return refuse("the commit message carries a term of a live run")
    if PV.Copies(he).hit(text): return refuse("the commit message repeats the text of a private live lesson")
    return 0, "live guard: message clean" + note(state)


# ---------- start a live run ----------
def start(slug=None, programme=None, he=None, today=None):
    import mode_check as MC
    he = Path(he or C.HE); today = today or C.today()
    m = read_json(he / "MODE.json")
    if MC.check(m, today)[0] != 10: return 2, "REFUSED: live guard: start is for live runs only (MODE.json does not say live with TSK's word)"
    rid = f"live-{today.replace('-', '')}-{secrets.token_hex(4)}"
    d = he / "live-runs" / rid
    d.mkdir(parents=True, exist_ok=False)
    C.write_json(d / "RUN-MODE.json", {"_rule": "PRIVATE (git-ignored). Written by live_guard.py start; never edited.", "mode": "live",
                                       "run_id": rid, "started_on": today, "started_at": C.now_utc(), "slug": slug, "programme": programme})
    return 0, str(d)


HOOKS = {"pre-commit": 'exec python3 hunt-engine/tools/live_guard.py check\n',
         "commit-msg": 'exec python3 hunt-engine/tools/live_guard.py msg "$1"\n',
         "pre-push": 'shas=$(awk \'$2 !~ /^0+$/ {print $2}\')\nexec python3 hunt-engine/tools/live_guard.py check --push $shas\n'}


def install_hooks(he=None):
    he = Path(he or C.HE); hd = he / "githooks"
    for n, body in HOOKS.items():
        p = hd / n
        if not p.exists() or p.read_text() != "#!/bin/sh\n" + body: p.parent.mkdir(exist_ok=True); p.write_text("#!/bin/sh\n" + body)
        p.chmod(0o755)
    c, _ = git(he.parent, "config", "core.hooksPath", "hunt-engine/githooks")
    return (0, "hooks installed: pre-commit, commit-msg and pre-push call live_guard.py") if c == 0 else (2, "REFUSED: could not set core.hooksPath")


def main(argv):
    def val(flag): return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None
    cmd = argv[0] if argv else ""
    try:
        if cmd == "check":
            shas = [a for i, a in enumerate(argv[1:], 1) if not a.startswith("--") and argv[i - 1] != "--run"] if "--push" in argv else None
            code, line = check(run=val("--run"), push="--push" in argv, shas=shas)
        elif cmd == "msg" and len(argv) == 2:
            code, line = check_msg(Path(argv[1]).read_text(errors="replace"))
        elif cmd == "start":
            code, line = start(val("--slug"), val("--programme"))
        elif cmd == "daily" and len(argv) >= 2:
            m = read_json(C.MODE_FILE)
            if not m or m.get("mode") != "live": code, line = 2, "REFUSED: live guard: daily writes the live summary only; a practice summary is written as before"
            else:
                steps = [tuple(argv[i + 1].split("=", 1)) for i, a in enumerate(argv) if a == "--step" and i + 1 < len(argv) and "=" in argv[i + 1]]
                pk = (val("--packages") or "0,0,0").split(",")
                num = lambda f: int(val(f)) if val(f) is not None else None
                held = (val("--held") or "").split(",")
                text = daily_text(argv[1], steps, pk if len(pk) == 3 else (0, 0, 0), num("--outcomes"), num("--tokens"), num("--minutes"),
                                  held if len(held) == 2 else None)
                p = C.HE / "bounties/reports/daily" / f"{argv[1]}.md"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
                code, line = 0, f"written {p.relative_to(C.ROOT)}"
        elif cmd == "install-hooks":
            code, line = install_hooks()
        else:
            print(__doc__); return 2
    except (OSError, ValueError) as e:
        code, line = 2, f"REFUSED: live guard: {type(e).__name__}: {str(e)[:120]}"
    print(line)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
