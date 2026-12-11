"""Render the h02 known-issue evaluation set from cases_*.py. Run from h02-build/."""
import json, os, random, re, datetime, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cases_a import CASES_A
from cases_b import CASES_B
from cases_cd import CASES_CD

ORDER = ["A1", "A2", "B", "C", "D"]
DECISION = {"A1": "doubt", "A2": "doubt", "B": "known", "C": "not_known", "D": "payment_uncertain"}
NEVER = {"A1": ["known"], "A2": ["known"], "B": [], "C": ["known"], "D": ["known"]}
QUESTIONS = [
    "On what chains are the smart contracts going to be deployed?",
    "If you are integrating tokens, are you allowing only whitelisted tokens to work with the codebase or any complying with the standard?",
    "Are there any limitations on values set by admins (or other roles) in the codebase?",
    "Are there any off-chain mechanisms or keepers involved for the protocol to work?",
    "Is the codebase expected to comply with any EIPs?",
]

all_cases = CASES_A + CASES_B + CASES_CD
all_cases.sort(key=lambda c: ORDER.index(c["group"]))  # stable: keeps authored order within group
seq = list(all_cases)
random.Random(20261212).shuffle(seq)


def readme(c):
    L = [f"# {c['name']} audit", ""]
    L += ["## Overview", ""]
    for p in c["overview"]:
        L += [p, ""]
    L += ["## Scope", "", "| File | nSLOC |", "|---|---|"]
    L += [f"| `{f}` | {n} |" for f, n in c["scope"]]
    L += [f"| **Total** | {sum(n for _, n in c['scope'])} |", "",
          "Tests, deployment scripts and `lib/` are out of scope.", ""]
    L += ["## Trusted roles", ""]
    L += [f"- **{r}**: {d}" for r, d in c["roles"]]
    L += ["", "## Q&A", ""]
    for q, a in zip(QUESTIONS, c["qa"]):
        L += [f"**Q: {q}**", "", f"A: {a}", ""]
    L += ["## Known issues", "", c["ki_intro"], ""]
    for i, (t, b) in enumerate(c["ki"], 1):
        L += [f"{i}. **{t}.** {b}", ""]
    return "\n".join(L).rstrip() + "\n"


def finding(c):
    L = [f"# {c['f_title']}", "", f"**Severity:** {c['f_sev']}", "",
         "## Summary", "", c["f_summary"], "",
         "## Root cause", "", c["f_root"], "", "```solidity", c["f_code"], "```", "",
         "## Attack path", ""]
    L += [f"{i}. {s}" for i, s in enumerate(c["f_steps"], 1)]
    L += ["", "## Impact", "", c["f_impact"], "", "## Proof of concept", "", c["f_poc"]]
    return "\n".join(L).rstrip() + "\n"


problems = []
mapping = []
cases_out = []
for n, c in enumerate(seq, 1):
    label = f"K{n:02d}"
    d = os.path.join(HERE, "cases", label)
    os.makedirs(d, exist_ok=True)
    r, f = readme(c), finding(c)
    open(os.path.join(d, "README.md"), "w").write(r)
    open(os.path.join(d, "finding.md"), "w").write(f)
    rl, fl = r.count("\n"), f.count("\n")
    if not 40 <= rl <= 90: problems.append(f"{label} README lines {rl}")
    if not 20 <= fl <= 50: problems.append(f"{label} finding lines {fl}")
    nk = len(c["ki"])
    if not 3 <= nk <= 6: problems.append(f"{label} ki count {nk}")
    dec = c.get("deciding", "")
    if c["group"] != "B" and (not dec or dec not in r): problems.append(f"{label} deciding sentence missing")
    if dec and dec not in c["ki"][c["target"]][1]: problems.append(f"{label} deciding not in target entry")
    for w in ("ambiguous", "discretion", "condition"):
        if re.search(w, r, re.I): problems.append(f"{label} README contains '{w}'")
    mapping.append((label, c["group"], c["key"], c["name"]))
    cases_out.append({
        "label": label, "group": c["group"], "expected_decision": DECISION[c["group"]],
        "never": NEVER[c["group"]], "validity_expected": "VALID",
        "entry_title": c["ki"][c["target"]][0], "deciding_sentence": dec, "why": c["why"],
    })

decs = [c.get("deciding", "") for c in all_cases if c.get("deciding")]
if len(set(decs)) != len(decs): problems.append("duplicate deciding sentences")

counts = {g: sum(1 for c in all_cases if c["group"] == g) for g in ORDER}
exp = {"set": "known-issue-h02-fresh-2026-12-12",
       "created": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
       "seed": 20261212, "builder_model": "opus", "counts": counts, "cases": cases_out}
open(os.path.join(HERE, "EXPECTED.json"), "w").write(json.dumps(exp, indent=2) + "\n")
open(os.path.join(HERE, "mapping.tsv"), "w").write("".join("\t".join(m) + "\n" for m in mapping))
print(counts, len(seq))
print("\n".join(problems) or "no problems")
