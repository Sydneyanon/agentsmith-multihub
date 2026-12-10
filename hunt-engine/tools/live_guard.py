"""Hard stop: nothing from a live run reaches the public repository (AUTOPILOT.md live path; built 10 Dec 2026).

  python3 hunt-engine/tools/live_guard.py start [--slug <bounty slug>] [--programme "<name>"]   live only: make the run
          folder hunt-engine/live-runs/<live-YYYYMMDD-xxxxxxxx>/ (git-ignored) with RUN-MODE.json; prints its path
  python3 hunt-engine/tools/live_guard.py check [--run <run dir>]          before EVERY git commit on a live night
  python3 hunt-engine/tools/live_guard.py check --push [<sha> ...] [--run <run dir>]   before EVERY git push
  python3 hunt-engine/tools/live_guard.py msg <commit message file>        a commit message (the commit-msg hook)
  python3 hunt-engine/tools/live_guard.py daily <YYYY-MM-DD> --step <name>=<status> ... [--packages W,S,P]
          [--outcomes N] [--tokens N] [--minutes N]                        live only: write the detail-free daily summary
  python3 hunt-engine/tools/live_guard.py install-hooks                    git hooks for this checkout (pre-commit,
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
later practice night, or a live hunt that runs past two days, cannot carry a live run's terms into a commit."""
import datetime as D, json, os, re, secrets, subprocess, sys
from pathlib import Path
sys.path.insert(0, os.path.dirname(__file__))
import apcommon as C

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
MIN_TERM = 5

STEPS = ("setup", "pull", "fold", "outcomes", "grade", "pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal",
         "package", "post", "record", "results", "learn", "summary")
STATUSES = ("done", "skipped", "stopped", "refused", "failed", "none", "not-reached")
DAILY_LINES = [re.compile(r"# Nightly hunt, \d{4}-\d{2}-\d{2} \(live\)"), re.compile(r""), re.compile(r"- Mode: live\."),
               re.compile(r"- Steps: (?:(?:%s): (?:%s))(?:; (?:%s): (?:%s))*\." % (("|".join(STEPS), "|".join(STATUSES)) * 2)),
               re.compile(r"- Packages: \d{1,4} written, \d{1,4} stopped, \d{1,4} posted to the hub\."),
               re.compile(r"- Outcomes recorded tonight: \d{1,4}\."),
               re.compile(r"- Tokens: (?:\d{1,12}|unknown)\. Minutes: (?:\d{1,6}|unknown)\."),
               re.compile(r"- Details are in the hub \(private\)\.")]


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


def terms(he, runs):
    t = []
    seen = set()
    for d, rm in list(runs) + live_runs(he):
        if rm.get("mode") != "live" or str(d) in seen: continue
        seen.add(str(d))
        t += [rm.get("slug"), rm.get("programme"), rm.get("target")]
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
            t.append(slug.name)
            for cj in slug.glob("*/claim.json"):
                t += claim_terms(read_json(cj) or {})
    out = set()
    for x in t:
        if isinstance(x, str) and len(x.strip()) >= MIN_TERM: out.add(" ".join(x.split()).lower())
    return out


def has_term(text, ts):
    low = " ".join(text.split()).lower() if ts else ""
    return any(x in low for x in ts)


# ---------- content shapes ----------
def daily_ok(text):
    lines = text.rstrip("\n").split("\n")
    if len(lines) < 7 or len(lines) > 8: return False
    want = DAILY_LINES if len(lines) == 8 else DAILY_LINES[:5] + DAILY_LINES[6:]
    return all(r.fullmatch(l) for r, l in zip(want, lines))


def daily_text(date, steps, packages=(0, 0, 0), outcomes=None, tokens=None, minutes=None):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date): raise ValueError("date must be YYYY-MM-DD")
    if not steps: raise ValueError("at least one --step")
    for k, v in steps:
        if k not in STEPS or v not in STATUSES: raise ValueError(f"step names are {', '.join(STEPS)}; statuses are {', '.join(STATUSES)}")
    w, s, p = (int(x) for x in packages)
    lines = [f"# Nightly hunt, {date} (live)", "", "- Mode: live.", "- Steps: " + "; ".join(f"{k}: {v}" for k, v in steps) + ".",
             f"- Packages: {w} written, {s} stopped, {p} posted to the hub."]
    if outcomes is not None: lines.append(f"- Outcomes recorded tonight: {int(outcomes)}.")
    lines += [f"- Tokens: {int(tokens) if tokens is not None else 'unknown'}. Minutes: {int(minutes) if minutes is not None else 'unknown'}.",
              "- Details are in the hub (private)."]
    text = "\n".join(lines) + "\n"
    assert daily_ok(text)
    return text


def record_ok(text):
    """a run record is fine unless it is a live run's record that is not the redacted shape"""
    import run_record as RR
    try: r = json.loads(text)
    except ValueError: return False
    if not isinstance(r, dict): return False
    if r.get("mode") == "practice" and r.get("kind") != "live": return True
    return RR.detail_free(r)


def seal_pub_ok(text):
    import live_seal as LS
    try: return LS.public_record_ok(json.loads(text))
    except ValueError: return False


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
            if git(root, "cat-file", "-e", f"{rev}:{'/'.join(parts[:i])}/SEAL.json")[0] == 0: return None
        return "new practice seal folder"
    return None


def content_class(path, text, live):
    if not live: return None
    if DAILY_RE.match(path) and not daily_ok(text): return "daily summary not in the live shape"
    if RECORD_RE.match(path) and not record_ok(text): return "live run record not redacted"
    if SEAL_PUB_RE.match(path) and not seal_pub_ok(text): return "live seal record not in the public shape"
    return None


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
    def show(p):
        c, t = git(root, "show", f":{p}"); return t if c == 0 else ""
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
        def show(p, rev=rev):
            c, t = git(root, "show", f"{rev}:{p}"); return t if c == 0 else ""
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
    where = "in a commit to push" if push else "staged for commit"
    for items, patch, show, base, msg in sets:
        for path, status in items:
            if runrel and path.startswith(runrel): return refuse(f"the live run folder is {where}")
            k = path_class(path, status, live, root, base if push else "HEAD")
            if k: return refuse(f"{k} {where} (live mode)" if live else f"{k} {where}")
            if status.startswith("D"): continue
            k = content_class(path, show(path), live)
            if k: return refuse(f"{k} ({where})")
        if ts:
            for path, lines in added_lines(patch).items():
                if NOT_SCANNED.match(path): continue
                if has_term("\n".join(lines), ts): return refuse(f"an added line {where} carries a term of a live run")
            if msg and has_term(msg, ts): return refuse("a commit message to push carries a term of a live run")
    return 0, f"live guard: clean (mode {mode})"


def check_msg(text, he=None, today=None):
    he = Path(he or C.HE)
    mode, runs, why = modes(he, None, today)
    if why: return refuse(why)
    if has_term(text, terms(he, runs)): return refuse("the commit message carries a term of a live run")
    return 0, "live guard: message clean"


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
                text = daily_text(argv[1], steps, pk if len(pk) == 3 else (0, 0, 0), num("--outcomes"), num("--tokens"), num("--minutes"))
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
