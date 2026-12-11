"""Report packages for CERTAIN claims (AUTOPILOT.md step 5b and live step L4). Built 9 Dec 2026. The worker never
submits, never creates accounts, never spends money; TSK sends every live package himself.

  python3 hunt-engine/tools/live_package.py prepare <run dir> <claim id> [<bounty slug>] [--lists <lists.json>] [--platform <p>]
  python3 hunt-engine/tools/live_package.py check <package dir>
  python3 hunt-engine/tools/live_package.py select <run dir> [--lists <lists.json>]   (which claims to package tonight)
  (the old form `live_package.py <run dir> <claim id> <bounty slug>` still means `prepare`)

MODES (MODE.json via mode_check):
  practice  the package is still produced for every CERTAIN claim, because it is part of what gets graded, but it is
            NEVER sent: it is written inside the run, <run>/packages/<claim id>/, and SEND.json says "never (practice)".
            PROBABLE (10 Dec 2026, after Panoptic: 9 packages cost 256k tokens, 7 of them for claims matching nothing):
            at most the TOP 2 PROBABLE claims are packaged (PRACTICE_PROBABLE_MAX), ranked by `probable_rank`: more
            first-ruling VALIDs, then a higher stated severity, then a harm asserted in numbers (hunt/harm.json), then id.
            'prepare' refuses any other PROBABLE claim; 'select' prints the ids to package.
  live      written to hunt-engine/bounties/packages/<bounty slug>/<claim id>/ for TSK to send (or not).
  refused   nothing is written (exit 2).

'prepare' refuses a claim that is not on the CERTAIN list and writes the writer's inputs:
  claim.json      the claim as sealed (copied)
  PROOF.md        the replay command and the replay log lines for this claim's test, verbatim (rule 10 pastes them)
  test/           the claim's test file(s), copied as replayed
  READINESS.json  LIVE-READINESS.md steps 1-12 (live only; "not done" until the run fills them)
  SEND.json       mode, who sends, and "never (practice)" in practice mode
  WRITER.md       the brief for the writer agent: the writer prompt (prompts/08-write-report.md, hard rules and
                  stop rule), the template for the platform, REPORT-STYLE.md, REPORT-RUBRIC.md, JUDGE-REASONS.md, the
                  pre-send checks, and the output files it must write (REPORT.md, RUN.md, COVER.md; or STOP.md)
The orchestrator then runs ONE writer agent (Opus, model passed explicitly) with WRITER.md, and finally 'check'.

'check' is mechanical and exits 1 on any problem: either STOP.md alone (the test does not show the claimed impact),
or REPORT.md + RUN.md + COVER.md where COVER.md has the five headings, `Rubric score: n/10` and G1-G4, and REPORT.md
passes the pre-send checks the blind readers asked for (report-study/sanity-check/SANITY.md): the real replay output
is pasted, no internal test name or claim id is left in, and every mock or cheat in the test is disclosed in the report.
It never sends anything; in practice mode it also confirms SEND.json still says never.

PLATFORM LAYOUTS (TSK, 10 Dec 2026: TSK pastes a live report box by box into the platform's own form, by hand):
  every template in templates/reports/ marks each form box with a line `<!-- box: <Box name> -->`; the hub splits the
  report on those lines and gives each box its own Copy button. 'prepare' picks the template by platform (a live
  programme whose key or official URL is Immunefi's or HackenProof's gets immunefi.md / hackenproof.md, any other
  programme bounty-generic.md; a practice contest gets code4rena.md / sherlock.md) and writes LAYOUT.json (platform,
  template, box names) and, live, PROGRAMME.json (the programme's tick from bounties/selected.json as pulled).
  'check' then also checks the layout (every box of the template present in REPORT.md: a problem in live, a warning in
  practice) and the claimed severity (and on Immunefi the claimed impact) against the programme's own lists when the
  programme data carries them. When it does not, it never passes silently and never refuses: it prints a WARNING line
  ("impact list not available: TSK to confirm by eye") and writes it to CHECK-WARNINGS.txt in the package, which
  hub_submissions.py carries to the hub with the proof text."""
import json, re, shutil, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import mode_check as MC

# ===== HOOK(winning-reports), wired 9 Dec 2026: the writer prompt, templates and rubric landed from
# claude/winning-reports. The writer was renumbered 07 -> 08 (07 is the gate judge). =====
WRITER_PROMPT = C.HE / "prompts/08-write-report.md"
TEMPLATES = C.HE / "templates/reports"
RUBRIC = C.HE / "REPORT-RUBRIC.md"
STYLE = C.HE / "REPORT-STYLE.md"
REASONS = C.HE / "JUDGE-REASONS.md"
READINESS_STEPS = 12
BOX_RE = re.compile(r"^<!-- box: ([^<>\n]+?) -->[ \t]*$", re.M)
# Severity levels a contest accepts for a report package (the templates' own Risk / Severity lines: High or Medium).
CONTEST_SEVERITIES = {"code4rena": ["High", "Medium"], "sherlock": ["High", "Medium"]}
SEVERITY_FIELDS = ("severities", "accepted_severities", "severity_levels", "in_scope_severities", "tiers", "rewards")
IMPACT_FIELDS = ("impacts", "in_scope_impacts", "impacts_in_scope")
SEVERITY_BOXES = ("Severity", "Severity claimed", "Risk")
LEVELS = ("critical", "high", "medium", "low", "informational", "insight", "none")
IMPACT_NA = "impact list not available: TSK to confirm by eye"
SEVERITY_NA = "severity list not available: TSK to confirm by eye"
COVER_HEADINGS = ("What it is", "Why it is valid under the rules", "What a judge may push back on", "Eligibility notes", "Rubric score")
MOCK_RE = re.compile(r"\bvm\.etch\b|\bvm\.mockCall\b|\bvm\.mockCallRevert\b|\bcontract\s+\w*(Mock|Fake|Stub)\w*|\b(Mock|Fake|Stub)[A-Z]\w*|\bmock_\w+|\bstruct\s+\w*(Mock|Fake|Stub)\w*")
INTERNAL_RE = re.compile(r"\b(?:hunt|test)_[a-z]{1,2}\d{1,3}[a-z]?(?:_\w+)?\b|\btest_[A-Z]{1,2}-?\d{1,3}[a-z]?\w*|\bhunt_[a-z]\b|\b[A-C]-C?\d{2}[a-z]?\b", re.I)


def load_claims(run):
    out = []
    for p in sorted((Path(run) / "hunt").glob("claims*.json")):
        d = json.loads(p.read_text())
        out += d.get("claims", []) if isinstance(d, dict) else d
    return out


def certain_ids(lists):
    """CERTAIN ids from any of the list shapes the runs have written"""
    if not lists: return set()
    if isinstance(lists.get("claims"), dict):                         # lists_v4.py: {"claims": {id: {"list": ...}}}
        return {k for k, v in lists["claims"].items() if (v or {}).get("list") == "CERTAIN"}
    c = lists.get("CERTAIN") or []
    if isinstance(c, dict): c = c.get("ids") or c.get("claims") or []
    return {x if isinstance(x, str) else x.get("id") for x in c}


def list_ids(lists, name):
    """ids on one named list (CERTAIN / PROBABLE / LEADS), same shapes as certain_ids"""
    if not lists: return set()
    if isinstance(lists.get("claims"), dict):
        return {k for k, v in lists["claims"].items() if (v or {}).get("list") == name}
    c = lists.get(name) or []
    if isinstance(c, dict): c = c.get("ids") or c.get("claims") or []
    return {x if isinstance(x, str) else x.get("id") for x in c}


PRACTICE_PROBABLE_MAX = 2
SEV_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def probable_rank(run, lists, claims=None):
    """PROBABLE ids in packaging order (practice). Deterministic: (VALID first rulings desc, severity, harm asserted, id).
    It decides only which PROBABLE claims get a practice report package; it never moves a claim between lists."""
    ids = list_ids(lists, "PROBABLE")
    claims = {c.get("id"): c for c in (claims if claims is not None else load_claims(run))}
    harm = C.load_json(Path(run) / "hunt/harm.json", []) or []
    harmed = {h.get("claim_id") for h in harm if isinstance(h, dict) and str(h.get("harm") or "").lower() in ("added", "asserted", "yes", "true") and h.get("amount")}
    def valids(i):
        v = (lists.get("claims") or {}).get(i) if isinstance(lists.get("claims"), dict) else None
        if not v: return 0
        return sum(1 for j in ("opus", "fable") if isinstance(v.get(j), (list, tuple)) and v[j] and str(v[j][0]).upper() == "VALID")
    sev = lambda i: SEV_RANK.get(str((claims.get(i) or {}).get("severity") or "").lower(), 4)
    return sorted(ids, key=lambda i: (-valids(i), sev(i), i not in harmed, i))


def select(run, lists_path=None, live=False):
    """(ids to package, PROBABLE ids left unpackaged)"""
    lists = C.load_json(lists_path or Path(run) / "hunt/lists.json", {})
    cert = sorted(certain_ids(lists))
    if live: return cert, []
    pr = probable_rank(run, lists)
    return cert + pr[:PRACTICE_PROBABLE_MAX], pr[PRACTICE_PROBABLE_MAX:]


TEST_ID = re.compile(r"\b(?:test|prove|invariant|statefulFuzz)\w*")


def test_names(claim):
    """every test function the claim names, from proof_test / test / test_name; reviewers write lists ("a ; b"),
    regexes ("a|b") and notes ("(control: c)"), so the names are pulled out of the text (11 Dec 2026, GTE: test_name
    was not read and no replay line was found)"""
    out = []
    for n in (claim.get("proof_test"), claim.get("test"), claim.get("test_name")):
        if not (n and isinstance(n, str)): continue
        found = [m.group(0) for m in TEST_ID.finditer(n)]
        out += found or ([n] if not n.endswith((".sol", ".rs")) else [])
    return list(dict.fromkeys(x for x in out if len(x) > 4))


def test_files(claim):
    out = []
    for f in (claim.get("proof_file"), claim.get("test_file")):
        if f and isinstance(f, str): out += [x.strip() for x in re.split(r"\s*[;,]\s*", f) if x.strip()]
    return list(dict.fromkeys(out))


def replay_now(run, cid, names, timeout=900):
    """no saved replay log names the test: run it once (forge, -vv) in the run's testbed (else workspace) and keep the
    output as hunt/replay-package-<cid>.log, so PROOF.md carries real output. Runs with isolate off (contest-era
    Foundry: one test is one transaction), then again with isolate on; when the two differ the log says so, because
    the proof then depends on several calls sharing one transaction. Returns the log path or None."""
    import os, subprocess
    run = Path(run)
    root = next((d for d in (run / "testbed", run / "workspace", run.parent.parent / "targets" / run.name, run.parent / "targets" / run.name) if (d / "foundry.toml").exists()), None)
    if root is None or not names: return None
    cmd = ["forge", "test", "--match-test", "|".join(re.escape(n) for n in names), "-vv"]
    outs = {}
    for iso in ("false", "true"):
        try: r = subprocess.run(cmd, cwd=root, capture_output=True, text=True, timeout=timeout, env={**os.environ, "FOUNDRY_ISOLATE": iso})
        except (OSError, subprocess.TimeoutExpired): return None if iso == "false" else _write_replay(run, cid, cmd, root, outs, None)
        outs[iso] = r.stdout + r.stderr
    return _write_replay(run, cid, cmd, root, outs, isolate_differs(outs["false"], outs["true"]))


def isolate_differs(off, on):
    """test names whose PASS/FAIL differs between isolate off and on"""
    rx = re.compile(r"^\[(PASS|FAIL)[^\]]*\]\s+(\S+?)\(")
    def res(t): return {m.group(2): m.group(1) for m in (rx.match(l.strip()) for l in t.splitlines()) if m}
    a, b = res(off), res(on)
    return sorted(n for n in a if n in b and a[n] != b[n])


def _write_replay(run, cid, cmd, root, outs, differs):
    log = run / "hunt" / f"replay-package-{cid}.log"; log.parent.mkdir(parents=True, exist_ok=True)
    text = f"$ FOUNDRY_ISOLATE=false {' '.join(cmd)}  (in {root})\n" + outs.get("false", "")
    if "true" in outs:
        note = (f"NOTE: with isolate on (each call its own transaction) these tests change result: {', '.join(differs)}. "
                "The proof must show why one transaction is realistic.\n" if differs else "isolate on: same results.\n")
        text += f"\n$ FOUNDRY_ISOLATE=true {' '.join(cmd)}\n" + note + outs["true"]
    log.write_text(text)
    return log


NEXT_TEST = re.compile(r"^(test \S+ \.\.\.|\[(PASS|FAIL)[^\]]*\]|---- \S+ stdout ----|Ran \d+ test|test result:)")


def replay_block(lines, names, cap=40):
    """each line naming the test plus the output that follows it (forge -vv 'Logs:', cargo '---- name stdout ----'),
    up to a blank line or the next test's line; verbatim, so the writer can paste the real output (rule 10)"""
    out, i = [], 0
    while i < len(lines):
        if any(n in lines[i] for n in names):
            out.append(lines[i]); j = i + 1
            while j < len(lines) and lines[j].strip() and not NEXT_TEST.match(lines[j].strip()) and j - i <= cap:
                out.append(lines[j]); j += 1
            i = j
        else:
            i += 1
    return out


def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def tick_for(slug, selected):
    """the programme's tick in bounties/selected.json whose key (or slugified project) is the bounty slug; {} if none"""
    for i in (selected or {}).get("items") or []:
        if slug and slug in (i.get("key"), slugify(i.get("project"))):
            return i
    return {}


def platform_of(run, given=None, tick=None):
    """the report template's platform. Live (tick given, possibly {}): the programme decides; Immunefi and HackenProof
    programmes have their own forms, every other programme (Sherlock or Cantina bounties included) gets bounty-generic.
    Practice: the contest named in run.json / SELECTION.json."""
    if given: return given
    if tick is not None:
        s = " ".join(str(tick.get(k) or "") for k in ("key", "official_url", "platform")).lower()
        if "immunefi" in s: return "immunefi"
        if "hackenproof" in s: return "hackenproof"
        return "bounty-generic"
    for f in ("run.json", "SELECTION.json"):
        d = C.load_json(Path(run) / f, {}) or {}
        s = json.dumps({k: d.get(k) for k in ("contest", "platform", "target")}).lower()
        if "immunefi" in s: return "immunefi"
        if "hackenproof" in s: return "hackenproof"
        if "sherlock" in s: return "sherlock"
        if "code4rena" in s or "c4" in s: return "code4rena"
    return "bounty-generic"


def prepare(run, cid, slug=None, lists_path=None, platform=None, mode_code=None, selected_path=None):
    if mode_code is None:
        mode_code, msg = MC.check(C.mode(), C.today())
    else:
        msg = "given"
    if mode_code not in (0, 10):
        return 2, f"REFUSED: mode check refused ({msg}); nothing written"
    live = mode_code == 10
    if live and not slug: return 1, "live mode needs a bounty slug"
    run = Path(run)
    claim = next((c for c in load_claims(run) if c.get("id") == cid), None)
    if not claim: return 1, f"claim {cid} not found in {run}/hunt/claims*.json"
    lists = C.load_json(lists_path or run / "hunt/lists.json", {})
    # TSK, 9 Dec 2026: CERTAIN was empty on K2 under rules v3 and v4, so a CERTAIN-only writer would never be exercised or
    # graded. In PRACTICE a PROBABLE claim is packaged too, marked as such, so the writer and its checks are measured
    # every night. In LIVE only CERTAIN is packaged; PROBABLE and LEADS are listed for TSK, never written up as reports.
    tier = "CERTAIN" if cid in certain_ids(lists) else "PROBABLE" if (not live and cid in list_ids(lists, "PROBABLE")) else None
    if tier is None: return 1, f"REFUSED: {cid} is not on the CERTAIN list" + (" (live: PROBABLE and LEADS are listed for TSK, never packaged)" if live else " or the PROBABLE list (practice packages those two; LEADS never)")
    if tier == "PROBABLE" and cid not in probable_rank(run, lists)[:PRACTICE_PROBABLE_MAX]:
        return 1, f"REFUSED: {cid} is PROBABLE but not in the top {PRACTICE_PROBABLE_MAX} (practice packages CERTAIN plus the top {PRACTICE_PROBABLE_MAX} PROBABLE; `select` lists them)"
    out = (C.HE / "bounties/packages" / slug / cid) if live else (run / "packages" / cid)
    out.mkdir(parents=True, exist_ok=True)
    (out / "TIER.txt").write_text(tier + "\n")
    C.write_json(out / "claim.json", claim)
    names = test_names(claim) or [cid]
    logs = []
    def scan():
        for p in sorted((run / "hunt").rglob("replay*.log")):
            hits = replay_block(p.read_text(errors="replace").splitlines(), names)
            if hits: logs.append((p.name, hits))
    scan()
    if not logs and replay_now(run, cid, names): scan()
    cmd = claim.get("proof_cmd") or claim.get("proof_command") or claim.get("test") or "see claim.json"
    (out / "PROOF.md").write_text(f"# Proof for {cid}\n\nReplay: `{cmd}`\n\n" + "".join(
        f"From `{n}` (verbatim):\n\n" + "\n".join(f"    {l}" for l in hits[:60]) + "\n\n" for n, hits in logs) +
        ("" if logs else "No replay log line names this test: the writer stops (rule 6) unless the orchestrator replays it and adds the output here.\n"))
    tdir = out / "test"
    for f in test_files(claim):
        src = next((b / f for b in (run, run / "hunt", run.parent / "targets" / run.name) if (b / f).exists()), None)
        if src: tdir.mkdir(exist_ok=True); shutil.copy2(src, tdir / Path(f).name)
    if live:
        C.write_json(out / "READINESS.json", {f"step_{i}": "not done" for i in range(1, READINESS_STEPS + 1)} | {"source": "hunt-engine/LIVE-READINESS.md"})
    C.write_json(out / "SEND.json", {"mode": "live" if live else "practice", "send": "TSK only, by hand" if live else "never (practice)",
                                     "sent": False, "prepared_on": C.today()})
    tick = None
    if live:
        tick = tick_for(slug, C.load_json(selected_path or C.HE / "bounties/selected.json", {})) or {"key": slug}
    plat = platform_of(run, platform, tick)
    tpl = TEMPLATES / f"{plat}.md"
    if not tpl.exists(): tpl, plat = TEMPLATES / "bounty-generic.md", "bounty-generic"
    rel = lambda p: str(Path(p).resolve().relative_to(C.ROOT)) if Path(p).resolve().is_relative_to(C.ROOT) else str(p)
    box_names = [n for n, _ in boxes(tpl.read_text())]
    C.write_json(out / "LAYOUT.json", {"platform": plat, "template": rel(tpl), "boxes": box_names})
    if live:
        C.write_json(out / "PROGRAMME.json", {"source": "bounties/selected.json (the hub's tick, as pulled)", "platform": plat, "tick": tick})
    lists_have = programme_lists(out)
    sev_line = (("the severity must be one the programme accepts: " + ", ".join(lists_have["severities"]) + ".") if lists_have["severities"] else
                "the programme's severity list is not in the engine's data (PROGRAMME.json): use the programme's own level name; TSK confirms it by eye.")
    imp_line = "" if plat != "immunefi" else (
        (" The Impact box is one of the programme's in-scope impacts, copied character for character: " + "; ".join(lists_have["impacts"]) + ".")
        if lists_have["impacts"] else " The programme's in-scope impact list is not in the engine's data: name the impact the test shows as the programme words it; TSK confirms it by eye.")
    (out / "WRITER.md").write_text(f"""# Writer brief for {cid} ({'LIVE: TSK sends' if live else 'PRACTICE: never sent'})

Run one writer agent (Opus, model passed explicitly) with the prompt `{rel(WRITER_PROMPT)}` pasted in full, then the
inputs below. It writes into this folder: REPORT.md, RUN.md, COVER.md (or STOP.md alone if the test does not show the
impact the claim states: hard rule 6). Nothing is sent from here.

Inputs: `claim.json`, `PROOF.md` (replay output, verbatim), `test/`, the contest README (or its trust / known-issue /
scope excerpts) and the platform rules file under `validity-gate/rules/` where one exists, `{rel(tpl)}`, `{rel(STYLE)}`,
`{rel(RUBRIC)}`, `{rel(REASONS)}`.

Hard rules in force (prompt rules 1-12): every statement backed by the claim's own test or a code quote with
file:line; no invented numbers; stop if the test does not show the claimed impact; plus the pre-send checks:
1. paste the real test output from PROOF.md, verbatim;
2. rename internal test names (`{'`, `'.join(names)}`) and claim ids out of REPORT.md;
3. say plainly, in the report, when a mock stands in for a real dependency, and where the real behaviour is.
4. lay REPORT.md out box by box as `{rel(tpl)}` does ({plat}): keep every `<!-- box: Name -->` line exactly as
   the template has it, one per box, in the template's order ({', '.join(box_names)}); put nothing but that box's
   content under each, and delete the template's other comments. TSK pastes each box into the form by hand.
5. {sev_line}{imp_line}
Score the draft on REPORT-RUBRIC.md (gates G1-G4, score /10) in COVER.md. {'' if live else 'COVER.md starts with `PRACTICE: never sent.`'}

Then: `python3 hunt-engine/tools/live_package.py check {rel(out)}` must exit 0.
""")
    return 0, f"package prepared: {out} ({'live: TSK sends it' if live else 'practice: never sent'}); run the writer with WRITER.md, then 'check'"


def boxes(md):
    """[(box name, content)] in order: each `<!-- box: Name -->` line starts a box that runs to the next marker; text
    before the first marker is not in any box. A report without markers has no boxes."""
    marks = list(BOX_RE.finditer(md))
    return [(m.group(1).strip(), md[m.end():(marks[i + 1].start() if i + 1 < len(marks) else len(md))].strip("\n"))
            for i, m in enumerate(marks)]


def box_value(content, name):
    """a box's text with the template's label taken off: a `**Name:**` / `Name:` lead-in or a heading line"""
    s = prose(content).strip()
    s = re.sub(r"^\s*(?:\*\*)?" + re.escape(name) + r"\s*:\s*(?:\*\*)?\s*", "", s, flags=re.I)
    return re.sub(r"<!--.*?-->", "", s, flags=re.S).strip()


def _names(v, keys):
    """strings from a list of strings or dicts (the first of keys that a dict has); a dict of name -> anything gives its keys"""
    if isinstance(v, dict): v = list(v.keys())
    if not isinstance(v, list): return []
    out = []
    for x in v:
        if isinstance(x, str) and x.strip(): out.append(x.strip())
        elif isinstance(x, dict):
            n = next((x[k] for k in keys if isinstance(x.get(k), str) and x[k].strip()), None)
            if n: out.append(n.strip())
    return out


def programme_lists(pkg):
    """{"severities": [...], "impacts": [...], "impact_severity": {impact: level}, "platform": p, "source": where}
    from the package's PROGRAMME.json (top level, its tick, or a 'programme' object); contests fall back to the
    levels their templates allow. Empty lists mean the data does not carry them."""
    pkg = Path(pkg)
    layout = C.load_json(pkg / "LAYOUT.json", {}) or {}
    prog = C.load_json(pkg / "PROGRAMME.json", {}) or {}
    plat = layout.get("platform") or prog.get("platform") or "bounty-generic"
    srcs = [d for d in (prog, prog.get("tick"), prog.get("programme")) if isinstance(d, dict)]
    sev, imp, imp_sev = [], [], {}
    for d in srcs:
        for f in SEVERITY_FIELDS:
            sev += _names(d.get(f), ("severity", "level", "name"))
        for f in IMPACT_FIELDS:
            v = d.get(f)
            imp += _names(v, ("impact", "name", "title"))
            for x in v if isinstance(v, list) else []:
                if isinstance(x, dict) and isinstance(x.get("severity"), str):
                    n = next((x[k] for k in ("impact", "name", "title") if isinstance(x.get(k), str)), None)
                    if n: imp_sev[norm_text(n)] = x["severity"].strip(); sev.append(x["severity"].strip())
    source = "PROGRAMME.json" if sev or imp else None
    if not sev and plat in CONTEST_SEVERITIES: sev, source = list(CONTEST_SEVERITIES[plat]), source or f"{plat} contest levels"
    dedup = lambda xs: list(dict.fromkeys(xs))
    return {"severities": dedup(sev), "impacts": dedup(imp), "impact_severity": imp_sev, "platform": plat, "source": source}


def norm_text(s):
    return " ".join(str(s).replace("`", "").split()).strip(" .").lower()


def level_of(text):
    """the severity level named at the start of a box value ('High - because ...' -> 'high'); None if unfilled"""
    t = text.strip().lstrip("*_ ").lower()
    if not t or t.startswith("<"): return None
    m = re.match(r"([a-z]+)", t)
    return m.group(1) if m and m.group(1) in LEVELS else None


def severity_impact(pkg, rep=None):
    """(problems, warnings) for the claimed severity and (Immunefi) impact against the programme's lists"""
    pkg = Path(pkg); probs, warns = [], []
    rep = rep if rep is not None else ((pkg / "REPORT.md").read_text() if (pkg / "REPORT.md").exists() else "")
    L = programme_lists(pkg); bx = dict(boxes(rep))
    claim = C.load_json(pkg / "claim.json", {}) or {}
    sbox = next((n for n in SEVERITY_BOXES if n in bx), None)
    if sbox: claimed = level_of(box_value(bx[sbox], sbox))
    else:
        m = re.search(r"^\s*(?:\*\*)?(?:Severity(?: claimed)?|Risk)\s*:\s*(?:\*\*)?\s*(.+)$", prose(rep), re.M | re.I)
        claimed = level_of(m.group(1)) if m else level_of(str(claim.get("severity") or ""))
    if not claimed: warns.append("severity: no claimed level found in REPORT.md (a Severity or Risk box): TSK to confirm by eye")
    if not L["severities"]: warns.append(SEVERITY_NA)
    elif claimed and claimed not in [s.lower() for s in L["severities"]]:
        probs.append(f"severity: '{claimed}' is not a level the programme accepts ({', '.join(L['severities'])}; from {L['source']})")
    if L["platform"] == "immunefi":
        ival = box_value(bx["Impact"], "Impact") if "Impact" in bx else ""
        if not ival or ival.startswith("<"): warns.append("impact: no impact chosen in the Impact box: TSK to confirm by eye")
        if not L["impacts"]: warns.append(IMPACT_NA)
        elif ival and not ival.startswith("<"):
            listed = {norm_text(i): i for i in L["impacts"]}
            if norm_text(ival) not in listed:
                probs.append("impact: the Impact box is not one of the programme's listed in-scope impacts (copy one exactly)")
            elif claimed and L["impact_severity"].get(norm_text(ival)) and L["impact_severity"][norm_text(ival)].lower() != claimed:
                probs.append(f"impact: the programme lists this impact as {L['impact_severity'][norm_text(ival)]}, the report claims {claimed}")
    return probs, warns


def layout_check(pkg, rep):
    """missing template boxes in REPORT.md (problems in live, warnings in practice) and other layout warnings"""
    pkg = Path(pkg); probs, warns = [], []
    layout = C.load_json(pkg / "LAYOUT.json", {}) or {}
    want = layout.get("boxes") or []
    if not want: return probs, warns
    got = [n for n, _ in boxes(rep)]
    missing = [n for n in want if n not in got]
    live = (C.load_json(pkg / "SEND.json", {}) or {}).get("mode") == "live"
    if missing:
        (probs if live else warns).append(f"layout: {layout.get('platform')} box(es) missing from REPORT.md: {missing} (keep each `<!-- box: Name -->` line)")
    extra = [n for n in got if n not in want]
    if extra: warns.append(f"layout: box(es) the {layout.get('platform')} template does not have: {extra}")
    if len(set(got)) != len(got): warns.append("layout: a box marker appears twice in REPORT.md")
    if re.search(r"<!--(?! box: )", prose(rep)): warns.append("layout: template comments left in REPORT.md (delete all but the box markers)")
    return probs, warns


def check_warnings(pkg):
    """the warnings 'check' prints (never a refusal): layout notes and missing programme lists"""
    pkg = Path(pkg)
    if (pkg / "STOP.md").exists() or not (pkg / "REPORT.md").exists(): return []
    rep = (pkg / "REPORT.md").read_text()
    return layout_check(pkg, rep)[1] + severity_impact(pkg, rep)[1]


def prose(md):
    """report text outside fenced code blocks"""
    return re.sub(r"```.*?```", "", md, flags=re.S)


def check(pkg):
    pkg = Path(pkg); probs = []
    send = C.load_json(pkg / "SEND.json", {}) or {}
    if not send: probs.append("SEND.json missing")
    if send.get("sent"): probs.append("SEND.json says sent: the worker never sends")
    if send.get("mode") == "practice" and send.get("send") != "never (practice)": probs.append("practice package must say never (practice)")
    if (pkg / "STOP.md").exists():
        if (pkg / "REPORT.md").exists(): probs.append("STOP.md and REPORT.md both present: a stopped claim has no report")
        return probs
    for f in ("REPORT.md", "RUN.md", "COVER.md"):
        if not (pkg / f).exists(): probs.append(f"{f} missing (or STOP.md if the test does not show the impact)")
    if probs: return probs
    rep, cover = (pkg / "REPORT.md").read_text(), (pkg / "COVER.md").read_text()
    claim = C.load_json(pkg / "claim.json", {}) or {}
    # 1. the real test output is pasted: at least one replay line (other than a bare file path) appears verbatim
    proof = [l.strip() for l in (pkg / "PROOF.md").read_text().splitlines() if l.startswith("    ") and len(l.strip()) >= 12] if (pkg / "PROOF.md").exists() else []
    if not proof: probs.append("PROOF.md has no replay output lines to paste")
    else:
        renamed = {o: n for o, n in re.findall(r"`?(\w+)`?\s*(?:->|→|renamed to)\s*`?(\w+)`?", (pkg / "RUN.md").read_text())}
        def norm(l):
            for o in sorted(renamed, key=len, reverse=True): l = l.replace(o, renamed[o])
            return l
        if not any(norm(l) in rep or l in rep for l in proof): probs.append("pre-send: the real replay output from PROOF.md is not pasted in REPORT.md")
    # 2. no internal test names or claim ids
    internal = set(INTERNAL_RE.findall(rep)) | {n for n in test_names(claim) + [claim.get("id") or "§"] if n in rep}
    if internal: probs.append(f"pre-send: internal names left in REPORT.md: {sorted(internal)[:6]} (rename them)")
    for bad in ("(asserted", "(full test in the file)", "WRITER PROMPT PENDING", "<Function or contract>", "<exact command>"):
        if bad in rep: probs.append(f"pre-send: template or machine phrasing left in REPORT.md: {bad!r}")
    # 3. a mock in the test is disclosed in the report's prose
    tests = "".join(p.read_text(errors="replace") for p in (pkg / "test").glob("*")) if (pkg / "test").exists() else ""
    if MOCK_RE.search(tests) or MOCK_RE.search(rep) or claim.get("mock_only"):
        if not re.search(r"\b(mock\w*|stub\w*|fake\w*|stands? in for|in place of|vm\.etch|vm\.mockCall)", prose(rep), re.I):
            probs.append("pre-send: the test uses a mock or cheat but the report's prose does not say what it stands in for")
    # cover note: headings, rubric score, gates
    for h in COVER_HEADINGS:
        if h.lower() not in cover.lower(): probs.append(f"COVER.md: heading '{h}' missing")
    m = re.search(r"Rubric score:\s*([0-9]+(?:\.[0-9]+)?)\s*/\s*10", cover)
    if not m: probs.append("COVER.md: no 'Rubric score: n/10' line")
    gates = dict(re.findall(r"\b(G[1-4])\s*:\s*(yes|no)\b", cover, re.I))
    if len(gates) < 4: probs.append("COVER.md: gates G1-G4 not all answered yes/no")
    elif any(v.lower() == "no" for v in gates.values()): probs.append(f"rubric gate failed ({', '.join(k for k, v in gates.items() if v.lower() == 'no')}): do not send; say why in COVER.md")
    if send.get("mode") == "practice" and not cover.lstrip().startswith("PRACTICE: never sent."): probs.append("COVER.md must start with 'PRACTICE: never sent.'")
    # platform layout and the programme's severity / impact lists (10 Dec 2026)
    probs += layout_check(pkg, rep)[0] + severity_impact(pkg, rep)[0]
    return probs


def main(argv):
    if not argv: print(__doc__); return 2
    if argv[0] == "check":
        p = check(argv[1]); w = check_warnings(argv[1])
        wf = Path(argv[1]) / "CHECK-WARNINGS.txt"
        if w: wf.write_text("".join(f"WARNING {x}\n" for x in w))
        elif wf.exists(): wf.unlink()
        for x in w: print("WARNING " + x)
        print("package ok (nothing sent)" if not p else "\n".join("PROBLEM " + x for x in p)); return 1 if p else 0
    if argv[0] == "select":
        lp = argv[argv.index("--lists") + 1] if "--lists" in argv else None
        mode_code, _ = MC.check(C.mode(), C.today())
        if mode_code not in (0, 10): print("REFUSED: mode check refused"); return 2
        pick, rest = select(argv[1], lp, live=mode_code == 10)
        print(json.dumps({"package": pick, "probable_not_packaged": rest}, indent=1)); return 0
    if argv[0] == "prepare": argv = argv[1:]
    opt = lambda k: argv[argv.index(k) + 1] if k in argv else None
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in ("--lists", "--platform"))]
    if len(pos) < 2: print(__doc__); return 2
    code, msg = prepare(pos[0], pos[1], pos[2] if len(pos) > 2 else None, opt("--lists"), opt("--platform"))
    print(msg); return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
