"""Seal a PRACTICE night in one step (audit 10 Dec 2026: seal_predictions.py was written for hold-out runs and copies
other paths, so practice seals were assembled by hand; GTE, 11 Dec 2026, had no replay logs in its seal).

  python3 hunt-engine/tools/seal_practice.py <run dir> --contest <platform-contest> --version "<text>" \
      --lists <current arm lists file> [--candidate <id>=<lists file>] [--info <id>=<lists file> ...] \
      --names <contest>,<slug>,<repo> [--rules <rules file> --readme <contest README>] [--note key=value ...] \
      [--accept "<reason>"]

Writes practice/sealed/<NN>-<contest>/ (NN = next number): the run's working files (hunt/, hunt-arm-*/, arms/,
verdicts/, prompts-as-sent/, indexes/, coverage/, review/, tests/, ai-tasks/review/, run.json, scope.json, tokens.json,
facts.json, contest-README.md, links-*.json, testbed-*), and SEAL.json {contest, version, sealed_at_utc, engine_commit,
run_dir, lists, candidate_arm, candidate_info, fingerprints, checks, notes, files, tree_sha256} with the sha256 of
every file. Each arm's candidate files are fingerprinted here (rule_candidate.fingerprint).

Refuses (exit 1, nothing written) unless every check passes or --accept gives a reason (written into SEAL.json):
blind_check.py clean; judging_rules.py check clean (when --rules is given); at least one hunt/replay*.log. Refuses
(exit 2) when MODE.json is not practice. Commit and push straight after: the push time is the public timestamp."""
import datetime, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import apcommon as C
import blind_check as BC
import judging_rules as JR
import rule_candidate as RCAND

COPY = ["hunt", "arms", "verdicts", "prompts-as-sent", "indexes", "coverage", "review", "tests", "ai-tasks/review",
        "run.json", "scope.json", "tokens.json", "facts.json", "contest-README.md"]
COPY_GLOBS = ["hunt-arm-*", "links-*.json", "testbed-*"]
SKIP = shutil.ignore_patterns("out", "cache", "node_modules", "lib", "__pycache__", "*.pyc")


def read_lists(path):
    d = json.loads(Path(path).read_text())
    if isinstance(d, dict) and isinstance(d.get("lists"), dict): d = d["lists"]
    ids = lambda xs: [x.get("id") if isinstance(x, dict) else x for x in xs or []]
    return {k: ids(d.get(k)) for k in ("CERTAIN", "PROBABLE", "LEADS")}


def pairs(argv, flag):
    out = []
    for i, a in enumerate(argv):
        if a == flag and i + 1 < len(argv):
            cid, _, f = argv[i + 1].partition("=")
            if not f: raise SystemExit(f"{flag} wants <id>=<lists file>")
            out.append((cid, f))
    return out


def val(argv, flag):
    return argv[argv.index(flag) + 1] if flag in argv else None


def next_folder(root, contest):
    nums = [int(m.group(1)) for p in root.glob("*") if (m := re.match(r"^(\d+)-", p.name))]
    return root / f"{(max(nums) + 1 if nums else 1):02d}-{contest}"


def checks(run, names, rules, readme):
    probs = [f"blind check: {h}" for h in BC.scan(str(run), names)]
    if rules: probs += [f"judging rules: {p}" for p in JR.check(rules, readme)]
    if not list((run / "hunt").rglob("replay*.log")): probs.append("no hunt/replay*.log: save the forge -vv output of every proof replay")
    return probs


def seal(run, argv, he=C.HE, now=None):
    run = Path(run)
    contest, version, lists_f = val(argv, "--contest"), val(argv, "--version"), val(argv, "--lists")
    if not (contest and version and lists_f and "--names" in argv): return 2, "usage: see the docstring"
    names = [n for n in val(argv, "--names").split(",") if n.strip()]
    probs = checks(run, names, val(argv, "--rules"), val(argv, "--readme"))
    accept = val(argv, "--accept")
    if probs and not accept:
        return 1, "NOT SEALED (fix, or seal with --accept \"<reason>\"):\n" + "\n".join("  " + p for p in probs)
    out = next_folder(he / "practice/sealed", contest)
    out.mkdir(parents=True)
    for p in COPY + [str(x.relative_to(run)) for g in COPY_GLOBS for x in run.glob(g)]:
        s = run / p
        if s.is_dir(): shutil.copytree(s, out / p, dirs_exist_ok=True, ignore=SKIP)
        elif s.is_file(): (out / p).parent.mkdir(parents=True, exist_ok=True); shutil.copy2(s, out / p)
    cand = pairs(argv, "--candidate"); info = pairs(argv, "--info")
    fps = {}
    for cid, _ in cand + info:
        try: fps[cid] = RCAND.fingerprint(cid, he)["sha256"]
        except FileNotFoundError: fps[cid] = None
    files = {str(f.relative_to(out)): hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(out.rglob("*")) if f.is_file()}
    rec = {"contest": contest, "version": version,
           "sealed_at_utc": (now or datetime.datetime.now(datetime.timezone.utc)).isoformat(timespec="seconds"),
           "engine_commit": subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=he).stdout.strip(),
           "run_dir": run.name, "lists": read_lists(lists_f),
           "candidate_arm": [{"candidate_id": c, "lists": read_lists(f), "fingerprint": fps[c]} for c, f in cand][:1] or None,
           "candidate_info": [{"candidate_id": c, "lists": read_lists(f), "fingerprint": fps[c]} for c, f in info],
           "checks": {"problems": probs, "accepted_because": accept if probs else None},
           "notes": dict(a.split("=", 1) for a in [argv[i + 1] for i, x in enumerate(argv) if x == "--note"]),
           "files": files, "tree_sha256": hashlib.sha256("".join(f"{k}:{v}\n" for k, v in files.items()).encode()).hexdigest()}
    if rec["candidate_arm"]: rec["candidate_arm"] = rec["candidate_arm"][0]
    (out / "SEAL.json").write_text(json.dumps(rec, indent=1) + "\n")
    return 0, f"sealed {len(files)} files -> {out}  tree {rec['tree_sha256'][:16]}; commit and push now"


def main(argv):
    if (C.mode() or {}).get("mode") != "practice":
        print("REFUSED: MODE.json is not practice: a live run is sealed with seal_predictions.py live; nothing written"); return 2
    if not argv or not Path(argv[0]).is_dir():
        print(__doc__); return 2
    code, msg = seal(argv[0], argv[1:]); print(msg); return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
