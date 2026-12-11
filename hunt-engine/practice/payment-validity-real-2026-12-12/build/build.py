import json, os, random, re, sys, hashlib, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cases_spec import CASES, CONTESTS, JUDGING_REPO

S = "/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad"
SRC = f"{S}/realj/src"
READMES = f"{S}/realj"
DISC = f"{S}/real-build/disc"
OUT = f"{S}/wt-integ-1210/hunt-engine/practice/payment-validity-real-2026-12-12"
KEY = f"{S}/real-key/EXPECTED.json"

CASES[[i for i, c in enumerate(CASES) if c["c"] == "winnables" and c["n"] == 122][0]]["file"] = "2024-08-winnables-raffles-judging/invalid/122.md"
for c in CASES:
    if c["c"] == "velar" and c["n"] == 90:
        c["final_outcome"] = "invalid (has duplicates; valid before the accepted escalation)"

assert not os.path.exists(OUT), "output exists"
assert len(CASES) == len({(c["c"], c["n"]) for c in CASES})

# verify local quotes verbatim
for c in CASES:
    for qq in c["quotes"]:
        if qq["source"] == "local":
            t = open(os.path.join(DISC, c["disc"]), encoding="utf-8").read()
            assert qq["quote"] in t, (c["c"], c["n"], qq["quote"][:60])

rng = random.Random(4242)
order = list(range(len(CASES)))
rng.shuffle(order)

def finding_text(path):
    raw = open(os.path.join(SRC, path), "rb").read().decode("utf-8")
    lines = raw.split("\n")
    # line 1 is the platform-generated handle; drop it and the blank line after it
    assert lines[0].strip() and lines[1].strip() == "", path
    return "\n".join(lines[2:])

items = []
key_cases = []
for k, idx in enumerate(order, 1):
    c = CASES[idx]
    lab = f"R{k:02d}"
    ct = CONTESTS[c["c"]]
    d = os.path.join(OUT, "cases", lab)
    os.makedirs(d)
    rd = open(os.path.join(READMES, f"readme-{ct['readme_repo']}.md"), "rb").read()
    open(os.path.join(d, "README.md"), "wb").write(rd)
    ft = finding_text(c["file"])
    open(os.path.join(d, "finding.md"), "w", encoding="utf-8").write(ft)
    items.append(lab)
    key_cases.append(dict(
        label=lab, platform=ct["platform"], contest=ct["contest"], contest_id=ct["contest_id"],
        contest_start=ct["start"], contest_end_date=ct["end"],
        readme_source=f"github.com/sherlock-audit/{ct['readme_repo']} README.md @ {ct['readme_commit']}",
        finding_source=f"github.com/{JUDGING_REPO[c['c']]} file {c['file'].split('/',1)[1]} (first line = platform handle removed)",
        issue_url=f"https://github.com/{JUDGING_REPO[c['c']]}/issues/{c['n']}",
        final_outcome=c["final_outcome"], rewarded="yes" if c["rewarded"] else "no",
        selection_category=c["selection"], reason_category=c["reason_category"],
        split_or_reversed=c["split"],
        judge_quotes=c["quotes"], escalation_summary=c["escalation"],
        payment_expected=c["payment_expected"],
        payment_uncertain_also_passes=bool(c["split"] or c["reason_category"] == "eligibility"),
        known_expected=c["known_expected"], doubt_allowed=c["doubt_allowed"],
        validity_expected=c["validity_expected"], validity_note=c["validity_note"],
    ))

json.dump(dict(order=[(CASES[i]["c"], CASES[i]["n"]) for i in order]), open(f"{S}/real-build/order.json", "w"))
json.dump(key_cases, open(f"{S}/real-build/key_cases.json", "w"), indent=1)
print("cases", len(items))
