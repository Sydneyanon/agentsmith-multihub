#!/usr/bin/env python3
"""SCOUT-2 contest metadata for DEV-LIB's unchanged report parser and locator (eval/brief/DEV-LIB/scripts/{parse_reports,locate}.py
at 41ef08a). Report text and git metadata only; no code is read, nothing is compiled.

    python3 -I scripts/scout/scout2_meta.py <work dir> <slug list> <out meta.json>

<work dir>/reports/<slug>.md is the published report (Code4rena: report.md of code-423n4/<slug>-findings; Sherlock: README.md of
sherlock-audit/<slug>-judging), <work dir>/ext/contests/<slug>/ the contest repository (a blob-less clone).

Per contest:
  platform / org   sherlock when <work dir>/ext/judging/<slug> exists, else code4rena
  report_date      Code4rena: the report's front-matter `date`; Sherlock: the date of the last commit to the judging README.md
                   that is dated 2025-12-31 or earlier (data line, decision 29)
  audit_commit     the commit the report's code links name most often (a full or short hash that exists in the contest repository;
                   ties: the first named). No such commit: the contest is skipped ("no audited commit named by the report").
                   DEV-LIB used the last commit before the contest end; Code4rena's contest list stops at 2023-01, so SCOUT-2 uses
                   the report's own links (DEV-LIB's locate.py already prefers them).
  audit_commit_date the committer date of that commit
"""
import collections
import json
import os
import re
import subprocess
import sys

WD, LIST, OUT = sys.argv[1:4]
LINK = re.compile(r"https://github\.com/(code-423n4|sherlock-audit)/([^/\s)]+)/blob/([0-9a-fA-F]{7,40})/")


def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


out = {}
for s in open(LIST).read().split():
    sher = os.path.isdir(os.path.join(WD, "ext/judging", s))
    org = "sherlock-audit" if sher else "code-423n4"
    rep = open(os.path.join(WD, "reports", f"{s}.md"), errors="replace").read()
    d = os.path.join(WD, "ext/contests", s)
    if sher:
        rd = git(os.path.join(WD, "ext/judging", s), "log", "-1", "--format=%cs", "--before=2025-12-31T23:59:59Z", "--", "README.md")
    else:
        m = re.search(r'^date:\s*"?([^"\n]*)', rep, re.M)
        rd = m.group(1) if m else None
    refs = collections.Counter()
    first = {}
    for i, (o, r, ref) in enumerate(LINK.findall(rep)):
        if o == org and r.lower() == s.lower():
            refs[ref] += 1
            first.setdefault(ref, i)
    audit = None
    for ref, _ in sorted(refs.items(), key=lambda kv: (-kv[1], first[kv[0]])):
        full = git(d, "rev-parse", "--verify", "--quiet", ref + "^{commit}")
        if full:
            audit = full
            break
    row = {"platform": "sherlock" if sher else "code4rena", "org": org, "report_date": rd,
           "repository": f"https://github.com/{org}/{s}",
           "report_repository": f"https://github.com/{org}/{s}-judging" if sher else f"https://github.com/{org}/{s}-findings"}
    if not audit:
        row["skip"] = "no audited commit named by the report"
    else:
        row.update(audit_commit=audit, audit_commit_rule="the commit the report's code links name most often",
                   audit_commit_date=git(d, "log", "-1", "--format=%cs", audit))
    out[s] = row
json.dump(out, open(OUT, "w"), indent=1)
for s, r in out.items():
    print(f"{s:38s} {r['platform']:9s} report={r['report_date']} audit={str(r.get('audit_commit'))[:10]} {r.get('audit_commit_date', r.get('skip'))}")
