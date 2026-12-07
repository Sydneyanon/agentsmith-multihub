#!/usr/bin/env python3
"""SCOUT-5 answer key (prereg §6), blind: run after the gate, before any AI. No AI. Prints counts only.

    python3 -I scripts/scout/key5.py <sample5.json> <located candidates.json> <work dir> <out key5.json> <out key5-log.md>

<work dir> is SCOUT-2's: reports/<slug>.md (Code4rena report.md) and ext/contests/<slug> (contest clone).
Per chosen contest:
  sample entry   SCOUT-2's project entry with SCOUT-3's key fix (sample4.fix_project, imported unchanged); the format the SCOUT-4
                 tools read (build_prove4, verify4, build_checks4);
  findings       every High/Medium section of report.md: id, severity, title, finders (distinct names from "Submitted by ...,
                 also found by ..."), n;
  hm_pool_usd    the "HM awards" amount in the contest README at the audited commit.
The parent does not open key5.json before grading (prereg §6).
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

HEAD = re.compile(r"^#{1,3}\s*\[?\[?((?:H|M)-0*\d+)\]?\s*(.*)$", re.M)
LINK = re.compile(r"\[([^\]]+)\]\(")
POT = re.compile(r"HM\s+awards?[^0-9$\n]*\$?\s*([0-9][0-9,]*(?:\.\d+)?)", re.I)


def sections(report):
    """[(id like 'H-01', title, body)] for the High/Medium findings of a Code4rena report.md"""
    hs = [m for m in HEAD.finditer(report)]
    out = []
    for i, m in enumerate(hs):
        end = hs[i + 1].start() if i + 1 < len(hs) else len(report)
        k = report.find("\n# ", m.end())
        if 0 <= k < end:
            end = k
        sev, num = m.group(1).split("-")
        fid = f"{sev}-{int(num):02d}"
        title = re.sub(r"\]\(http[^)]*\)\s*$", "", m.group(2)).strip(" ]")
        out.append((fid, title, report[m.end():end]))
    seen, res = set(), []
    for s in out:
        if s[0] not in seen:
            seen.add(s[0])
            res.append(s)
    return res


def finders(body):
    """distinct finder names from the 'Submitted by ..., also found by ...' paragraph, or None if there is none"""
    k = body.find("Submitted by")
    if k < 0:
        k = body.find("submitted by")
    if k < 0:
        return None
    paras = re.split(r"\n\s*\n", body[k:])
    para = paras[0]
    for nxt in paras[1:]:  # a separate "Also found by ..." paragraph belongs to the same list
        if re.match(r"^[\s*_>]*(also found by)", nxt, re.I):
            para += "\n" + nxt
        else:
            break
    names = LINK.findall(para)
    if not names:
        txt = re.sub(r"[*_]", "", para)
        txt = re.sub(r"(?i)submitted by|also found by", ",", txt)
        names = [x.strip() for x in re.split(r",|\band\b", txt) if x.strip()]
    seen, out = set(), []
    for n in names:
        key = n.strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(n.strip())
    return out or None


def findings(report):
    rows = []
    for fid, title, body in sections(report):
        f = finders(body)
        rows.append({"id": fid, "severity": "High" if fid.startswith("H") else "Medium", "title": title,
                     "finders": f, "n": len(f) if f else None})
    return rows


def pot(readme):
    m = POT.search(readme or "")
    return float(m.group(1).replace(",", "")) if m else None


def git_show(d, commit, path):
    r = subprocess.run(["git", "-C", d, "show", f"{commit}:{path}"], capture_output=True, text=True, errors="replace")
    return r.stdout if r.returncode == 0 else None


def readme_at(wd, p):
    d = os.path.join(wd, "ext/contests", p["contest"])
    return git_show(d, p["commit"], "README.md") or ""


def main():
    s5f, candf, wd, outf, logf = sys.argv[1:6]
    import sample4  # noqa: E402  (SCOUT-4's key fix, unchanged)
    s5 = json.load(open(s5f))
    cand = {(r["contest"], r["finding"]): r for r in json.load(open(candf))["rows"]}
    out, log = [], ["# SCOUT-5 answer-key log (scripts/scout/key5.py; counts only)", ""]
    for c in s5["chosen"]:
        p = s5["entries"][c]
        fixed = sample4.fix_project(p, cand, wd)
        fixed["role"] = "sample"
        rep = open(os.path.join(wd, "reports", f"{c}.md"), errors="replace").read()
        fs = findings(rep)
        pool = pot(readme_at(wd, p))
        fixed["findings5"] = fs
        fixed["hm_pool_usd"] = pool
        out.append(fixed)
        log.append(f"- {c}: graded locations {len(fixed['known_locations'])}; H/M findings {len(fs)} "
                   f"({sum(f['severity'] == 'High' for f in fs)} High); finders parsed for "
                   f"{sum(f['n'] is not None for f in fs)}; HM pool found: {'yes' if pool else 'no'}")
    doc = {"schema": "agentsmith-scout-5-key/1", "projects": out}
    json.dump(doc, open(outf, "w"), indent=1)
    open(logf, "w").write("\n".join(log) + "\n")
    print("\n".join(log[2:]))


if __name__ == "__main__":
    main()
