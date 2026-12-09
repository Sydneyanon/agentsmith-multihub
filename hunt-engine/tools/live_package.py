"""LIVE mode only (built 9 Dec 2026, NOT enabled: MODE.json is practice). Turns one CERTAIN claim of a live bounty run
into a ready-to-send package for TSK. The worker never submits, never creates accounts, never spends money.

  python3 hunt-engine/tools/live_package.py <run dir> <claim id> <bounty slug>

Refuses unless mode_check says live (exit 10). Writes hunt-engine/bounties/packages/<bounty slug>/<claim id>/:
  claim.json      the claim as sealed (copied), with its gate verdicts and list
  PROOF.md        the replay command and the replay log lines for this claim
  READINESS.json  LIVE-READINESS.md steps 1-12, each "done", "not done" or "not automated" (filled by the run)
  REPORT.md       the report text for TSK to send: written by the writer prompt (HOOK below) or, until it exists, a
                  plain draft marked WRITER PROMPT PENDING
TSK records what happened to each package in hunt-engine/bounties/outcomes.jsonl (accepted / rejected / duplicate /
paid, amount); the grade step reads that file back as the live run's grade."""
import json, shutil, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import mode_check as MC

# ===== HOOK(winning-reports): the report-writer prompt is being built on branch claude/winning-reports. When it lands,
# set WRITER_PROMPT to its path; until then REPORT.md is a plain draft marked WRITER PROMPT PENDING. =====
WRITER_PROMPT = C.HE / "prompts/08-report-writer.md"
READINESS_STEPS = 12


def main(argv):
    code, msg = MC.check(C.mode(), C.today())
    if code != 10:
        print(f"REFUSED: live packages are built only in live mode ({msg})"); return 2
    run, cid, slug = Path(argv[0]), argv[1], argv[2]
    claims = [c for p in sorted((run / "hunt").glob("claims*.json")) for c in (json.loads(p.read_text()).get("claims") if isinstance(json.loads(p.read_text()), dict) else json.loads(p.read_text()))]
    claim = next((c for c in claims if c.get("id") == cid), None)
    if not claim: print(f"claim {cid} not found in {run}/hunt/claims*.json"); return 1
    lists = C.load_json(run / "hunt/lists.json", {})
    if cid not in ((lists.get("CERTAIN") or {}).get("ids") or lists.get("CERTAIN") or []):
        print(f"REFUSED: {cid} is not on the CERTAIN list"); return 1
    out = C.HE / "bounties/packages" / slug / cid; out.mkdir(parents=True, exist_ok=True)
    C.write_json(out / "claim.json", claim)
    logs = [l for p in sorted((run / "hunt").glob("replay*.log")) for l in p.read_text().splitlines() if cid in l]
    (out / "PROOF.md").write_text(f"# Proof for {cid}\n\nReplay: `{claim.get('proof_command') or claim.get('test') or 'see claim.json'}`\n\n" + "\n".join(f"    {l}" for l in logs[:40]) + "\n")
    C.write_json(out / "READINESS.json", {f"step_{i}": "not done" for i in range(1, READINESS_STEPS + 1)} | {"source": "hunt-engine/LIVE-READINESS.md"})
    if WRITER_PROMPT.exists():
        (out / "REPORT.md").write_text(f"<!-- write with {WRITER_PROMPT.relative_to(C.ROOT)} -->\n")
    else:
        (out / "REPORT.md").write_text(f"WRITER PROMPT PENDING (HOOK winning-reports)\n\n# {claim.get('title', cid)}\n\n{claim.get('description') or claim.get('impact') or ''}\n")
    print(f"package written: {out} (TSK sends it; nothing is submitted)"); return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
