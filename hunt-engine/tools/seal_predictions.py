"""Seal one hold-out run's predictions before any judged result is public.
  python3 tools/seal_predictions.py <run-dir> <contest> <version> [key=value cost notes ...]
Copies the predictions (hypotheses, claims, proof tests, harness properties, engine results) into
holdout-runs/<contest>/<version>/ and writes SEAL.json: sha256 of every file, UTC time, engine commit.
Commit and push straight after: the push time is the public timestamp. Sealed files are never edited;
grading goes into a new file next to them.

LIVE mode (10 Dec 2026; AUTOPILOT.md live step L3): the form above is PRACTICE only. It refuses (exit 2, nothing
written) unless MODE.json is readable and says practice, and unless the run's RUN-MODE.json, if it has one, says
practice too: a live run's claims are unfixed bugs and the repository is public. A live run is sealed with
  python3 tools/seal_predictions.py live <live run dir> [--commit]
  python3 tools/seal_predictions.py verify-live <public record> <SEAL-PRIVATE.json> <contents dir>
which publish a fingerprint only (tools/live_seal.py says exactly what is written where)."""
import sys, json, hashlib, shutil, subprocess, datetime
from pathlib import Path
if len(sys.argv) > 1 and sys.argv[1] in ("live", "verify-live"):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import live_seal
    sys.exit(live_seal.main(sys.argv[1:]))
def _mode_of(p):
    try:
        d = json.loads(Path(p).read_text())
        return d.get("mode") if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None
if _mode_of(Path(__file__).resolve().parents[1] / "MODE.json") != "practice":
    print("REFUSED: MODE.json is missing, unreadable or not practice: a live run is sealed with `seal_predictions.py live <run>`; nothing written"); sys.exit(2)
if len(sys.argv) > 1 and (Path(sys.argv[1]) / "RUN-MODE.json").exists() and _mode_of(Path(sys.argv[1]) / "RUN-MODE.json") != "practice":
    print("REFUSED: the run's RUN-MODE.json does not say practice: use `seal_predictions.py live <run>`; nothing written"); sys.exit(2)
run, contest, version = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
notes = dict(a.split("=", 1) for a in sys.argv[4:])
out = Path(__file__).resolve().parents[1] / "holdout-runs" / contest / version
if (out / "SEAL.json").exists(): sys.exit(f"already sealed: {out}")
out.mkdir(parents=True, exist_ok=True)
picks = ["ai-tasks/out/hypotheses.json", "ai-tasks/review", "ai-tasks/harness", "stage2/summary.json", "stage2/review-proofs.json",
         "stage2/coverage-gate.json", "stage3/summary.json", "stage4/repro-results.json", "results.json", "run.json", "report", "report.md"]
for p in picks:
    s = run / p
    if s.is_dir(): shutil.copytree(s, out / p, dirs_exist_ok=True, ignore=shutil.ignore_patterns("out", "cache", "similar-patterns.json"))
    elif s.exists(): (out / p).parent.mkdir(parents=True, exist_ok=True); shutil.copy2(s, out / p)
files = {str(f.relative_to(out)): hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(out.rglob("*")) if f.is_file()}
seal = {"contest": contest, "version": version, "sealed_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "engine_commit": subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=out).stdout.strip(),
        "run_dir": run.name, "notes": notes, "files": files,
        "tree_sha256": hashlib.sha256("".join(f"{k}:{v}\n" for k, v in files.items()).encode()).hexdigest()}
(out / "SEAL.json").write_text(json.dumps(seal, indent=1))
print(f"sealed {len(files)} files -> {out}  tree {seal['tree_sha256'][:16]}")
