"""Blind-reader packets: the claims as sealed, WITHOUT tier, grade, match, judge verdicts or lists; plus the sealed tests.
  python3 hunt-engine/certain-study/build_blind_inputs.py <out_dir>"""
import json, shutil, sys
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1])
KEEP = ["id", "title", "severity", "contract", "functions", "root_cause", "condition", "attack", "impact", "loss", "doubt",
        "mock_only", "test_file", "test_name", "proof_file", "proof_test", "proof_cmd", "chain", "links", "notes", "extra_tests"]
SRC = {"2025-07-cap": ("practice/sealed/06-2025-07-cap/{r}/claims.json", "ACD", "practice/sealed/06-2025-07-cap/{r}/test"),
       "2026-04-monetrix": ("practice/sealed/07-2026-04-monetrix/{r}/claims.json", "ACD", "practice/sealed/07-2026-04-monetrix/{r}/test"),
       "2024-11-mantra-dex": ("rust-track/runs/mantra-dex/hunt/claims-{r}.json", "abc", "rust-track/runs/mantra-dex/proofs"),
       "2026-04-k2": ("rust-track/runs/k2/hunt/claims-{r}.json", "abc", "rust-track/runs/k2/proofs")}
for c, (pat, revs, tests) in SRC.items():
    d = out / c; (d / "tests").mkdir(parents=True, exist_ok=True)
    claims = []
    for r in revs:
        for x in json.load(open(HE / pat.format(r=r))):
            claims.append({k: x[k] for k in KEEP if k in x})
        t = HE / tests.format(r=r)
        for f in t.iterdir():
            dst = d / "tests" / (r.upper() + "_" + f.name if "{r}" in tests else f.name)
            shutil.copy(f, dst)
    json.dump(claims, open(d / "claims.json", "w"), indent=1)
    print(c, len(claims), sorted(p.name for p in (d / "tests").iterdir()))
