"""POST-HOC variants (chosen after seeing the labels; they are hypotheses for the next fresh contest, not results).
   python3 hunt-engine/validity-gate/practice-6/posthoc.py > hunt-engine/validity-gate/practice-6/posthoc.json"""
import json, importlib.util
from pathlib import Path
H = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("cmp", H / "compare.py")
import io, contextlib
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
F, ids, bug_of = m.fails, m.ids, m.bug_of
def s(name, keep):
    surv = [i for i in ids if keep(F[i])]
    sm = [i for i in surv if i in bug_of]; bugs = sorted(set(bug_of[i] for i in sm))
    return {"variant": name, "surviving": surv, "n": len(surv), "matched": sm,
            "precision": round(len(sm)/len(surv), 3) if surv else None, "bugs_kept": bugs,
            "payout_kept_usd": m.payout(bugs), "of_usd": m.payout(sorted(set(bug_of.values())))}
out = {"warning": "post-hoc: picked after the comparison, on the same 36 claims; proves nothing until a fresh contest",
 "variants": [
  s("fable judge VALID alone", lambda x: x["fable"] == "VALID"),
  s("opus judge VALID alone", lambda x: x["opus_c5"] == "VALID"),
  s("either judge VALID", lambda x: "VALID" in (x["fable"], x["opus_c5"])),
  s("neither judge INVALID", lambda x: not x["c5_loose"]),
  s("check 3 (not intended) alone", lambda x: not x["c3"]),
  s("check 3 + either judge VALID", lambda x: not x["c3"] and "VALID" in (x["fable"], x["opus_c5"])),
  s("check 3 + fable VALID", lambda x: not x["c3"] and x["fable"] == "VALID"),
 ]}
print(json.dumps(out, indent=1))
