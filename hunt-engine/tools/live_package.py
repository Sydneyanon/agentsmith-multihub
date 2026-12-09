"""Report packages for CERTAIN claims (AUTOPILOT.md step 5b and live step L4). Built 9 Dec 2026. The worker never
submits, never creates accounts, never spends money; TSK sends every live package himself.

  python3 hunt-engine/tools/live_package.py prepare <run dir> <claim id> [<bounty slug>] [--lists <lists.json>] [--platform <p>]
  python3 hunt-engine/tools/live_package.py check <package dir>
  (the old form `live_package.py <run dir> <claim id> <bounty slug>` still means `prepare`)

MODES (MODE.json via mode_check):
  practice  the package is still produced for every CERTAIN claim, because it is part of what gets graded, but it is
            NEVER sent: it is written inside the run, <run>/packages/<claim id>/, and SEND.json says "never (practice)".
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
It never sends anything; in practice mode it also confirms SEND.json still says never."""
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


def test_names(claim):
    return [n for n in (claim.get("proof_test"), claim.get("test")) if n and isinstance(n, str) and not n.endswith((".sol", ".rs"))]


def test_files(claim):
    return [f for f in (claim.get("proof_file"), claim.get("test_file")) if f]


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


def platform_of(run, given=None):
    if given: return given
    for f in ("run.json", "SELECTION.json"):
        d = C.load_json(Path(run) / f, {}) or {}
        s = json.dumps({k: d.get(k) for k in ("contest", "platform", "target")}).lower()
        if "sherlock" in s: return "sherlock"
        if "code4rena" in s or "c4" in s: return "code4rena"
    return "bounty-generic"


def prepare(run, cid, slug=None, lists_path=None, platform=None, mode_code=None):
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
    out = (C.HE / "bounties/packages" / slug / cid) if live else (run / "packages" / cid)
    out.mkdir(parents=True, exist_ok=True)
    (out / "TIER.txt").write_text(tier + "\n")
    C.write_json(out / "claim.json", claim)
    names = test_names(claim) or [cid]
    logs = []
    for p in sorted((run / "hunt").glob("replay*.log")):
        hits = replay_block(p.read_text(errors="replace").splitlines(), names)
        if hits: logs.append((p.name, hits))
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
    plat = platform_of(run, "bounty-generic" if live else platform)
    tpl = TEMPLATES / f"{plat}.md"
    if not tpl.exists(): tpl = TEMPLATES / "bounty-generic.md"
    rel = lambda p: str(Path(p).resolve().relative_to(C.ROOT)) if Path(p).resolve().is_relative_to(C.ROOT) else str(p)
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
Score the draft on REPORT-RUBRIC.md (gates G1-G4, score /10) in COVER.md. {'' if live else 'COVER.md starts with `PRACTICE: never sent.`'}

Then: `python3 hunt-engine/tools/live_package.py check {rel(out)}` must exit 0.
""")
    return 0, f"package prepared: {out} ({'live: TSK sends it' if live else 'practice: never sent'}); run the writer with WRITER.md, then 'check'"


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
    return probs


def main(argv):
    if not argv: print(__doc__); return 2
    if argv[0] == "check":
        p = check(argv[1]); print("package ok (nothing sent)" if not p else "\n".join("PROBLEM " + x for x in p)); return 1 if p else 0
    if argv[0] == "prepare": argv = argv[1:]
    opt = lambda k: argv[argv.index(k) + 1] if k in argv else None
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in ("--lists", "--platform"))]
    if len(pos) < 2: print(__doc__); return 2
    code, msg = prepare(pos[0], pos[1], pos[2] if len(pos) > 2 else None, opt("--lists"), opt("--platform"))
    print(msg); return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
