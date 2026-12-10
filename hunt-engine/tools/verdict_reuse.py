"""Reuse gate verdicts across arms only when re-judging would be the same experiment twice (AUTOPILOT.md step 4).

  python3 hunt-engine/tools/verdict_reuse.py decide <arm id> --current <current arm kit> --arm <arm kit> \
          [--current-prompts <file> ...] [--arm-prompts <file> ...] [--models opus,fable --arm-models opus,fable]
  python3 hunt-engine/tools/verdict_reuse.py copy <current verdicts dir> <arm verdicts dir> <decision.json>

Why (Panoptic practice, 9-10 Dec 2026): the candidate arm's two judges cost 395k tokens and produced a list identical
to the current arm's. That arm (RC-20261209-judge-reasons) REPLACES THE JUDGE PROMPT, so its judging is the thing under
test: its verdicts can never be reused, and this tool says so. It saves tokens only for an arm whose rule text does not
touch the judge step and whose judges would get byte-identical inputs.

RULE (fixed 10 Dec 2026). Reuse the current arm's verdicts for an arm iff ALL of:
1. the arm's `replaces` (PROPOSAL.json, or RULES-CURRENT.json `candidate`) names no key in JUDGE_STEP_KEYS: the gate
   judge prompt, the validity gate (strengthening round, sorting), the drop rule and its check (which define the drop and
   notes rulings the judges give), and their Rust twins. An arm that replaces any of them is "rejudge" when it changes
   the judge prompt, and "own-rule" otherwise: its own text says how its gate runs (no-mocks, objection-loop and
   tiebreak already re-use the same two verdicts by their own text), and this tool does not touch it;
2. the claim kits are byte-identical: same file paths, same sha256 for every file the judges may read (claims, tests,
   replay log, README copy, index) - so the same claim set with the same proofs;
3. the judge prompts as sent are byte-identical and the judge models are the same.
In doubt (a kit or prompt missing, an unknown arm) the answer is "rejudge". Reused verdicts are copied with a
REUSED.json naming the source files and the fingerprint, so the run record shows they were not judged twice."""
import hashlib, json, shutil, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C

JUDGE_STEP_KEYS = {"gate_judge_prompt", "validity_gate", "drop_rule", "breach_check", "rust_drop_rule"}
JUDGE_PROMPT_KEYS = {"gate_judge_prompt"}


def kit_print(d):
    d = Path(d)
    if not d.is_dir(): return None
    files = {str(p.relative_to(d)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(d.rglob("*")) if p.is_file()}
    return hashlib.sha256("".join(f"{k}:{v}\n" for k, v in files.items()).encode()).hexdigest() if files else None


def file_print(paths):
    if not paths: return None
    h = hashlib.sha256()
    for p in paths:
        p = Path(p)
        if not p.is_file(): return None
        h.update(p.read_bytes()); h.update(b"\0")
    return h.hexdigest()


def replaces_of(arm_id, root=C.ROOT):
    cand = (C.rules() or {}).get("candidate") or {}
    if cand.get("id") == arm_id: return cand.get("replaces") or {}
    p = root / "hunt-engine/rule-proposals" / arm_id / "PROPOSAL.json"
    return (json.loads(p.read_text()).get("replaces") or {}) if p.exists() else None


def decide(arm_id, replaces, current_kit, arm_kit, cur_prompts=(), arm_prompts=(), models=None, arm_models=None):
    if replaces is None: return {"arm": arm_id, "decision": "rejudge", "why": "unknown arm: no PROPOSAL.json and not the registered candidate"}
    keys = set(replaces)
    if keys & JUDGE_PROMPT_KEYS:
        return {"arm": arm_id, "decision": "rejudge", "why": f"the arm replaces {sorted(keys & JUDGE_PROMPT_KEYS)}: its judging is what is under test"}
    if keys & JUDGE_STEP_KEYS:
        return {"arm": arm_id, "decision": "own-rule", "why": f"the arm replaces {sorted(keys & JUDGE_STEP_KEYS)}: its own text says how its gate runs; not decided here"}
    k1, k2 = kit_print(current_kit), kit_print(arm_kit)
    if not k1 or not k2: return {"arm": arm_id, "decision": "rejudge", "why": "a claim kit is missing or empty"}
    if k1 != k2: return {"arm": arm_id, "decision": "rejudge", "why": "the claim kits differ (different claims, proofs or logs)"}
    p1, p2 = file_print(cur_prompts), file_print(arm_prompts)
    if not p1 or p1 != p2: return {"arm": arm_id, "decision": "rejudge", "why": "the judge prompts as sent are missing or differ"}
    if (models or "") != (arm_models or models or ""): return {"arm": arm_id, "decision": "rejudge", "why": "the judge models differ"}
    return {"arm": arm_id, "decision": "reuse", "why": "the arm does not touch the judge step and its judges would get byte-identical claims, prompts and models",
            "kit_sha256": k1, "prompts_sha256": p1, "models": models}


def copy(cur_dir, arm_dir, decision):
    d = json.loads(Path(decision).read_text())
    if d.get("decision") != "reuse": print(f"REFUSED: decision is {d.get('decision')!r}, not reuse"); return 1
    cur, arm = Path(cur_dir), Path(arm_dir); arm.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in cur.glob("*.json") if p.name != "REUSED.json")
    for p in files: shutil.copy2(p, arm / p.name)
    C.write_json(arm / "REUSED.json", {**d, "copied_from": [str(p) for p in files], "on": C.today()})
    print(f"[reuse] {len(files)} verdict file(s) copied for {d['arm']}"); return 0


def main(argv):
    if len(argv) < 2: print(__doc__); return 2
    def many(k):
        if k not in argv: return []
        out = []
        for a in argv[argv.index(k) + 1:]:
            if a.startswith("--"): break
            out.append(a)
        return out
    one = lambda k: (many(k) or [None])[0]
    if argv[0] == "decide":
        d = decide(argv[1], replaces_of(argv[1]), one("--current"), one("--arm"), many("--current-prompts"), many("--arm-prompts"),
                   one("--models"), one("--arm-models"))
        print(json.dumps(d, indent=1)); return 0 if d["decision"] == "reuse" else 1
    if argv[0] == "copy" and len(argv) >= 4: return copy(argv[1], argv[2], argv[3])
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
