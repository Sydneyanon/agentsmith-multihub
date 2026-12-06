#!/usr/bin/env python3
"""DEV-LIB: labels and locations from Code4rena report text only (no code is read, nothing compiled).

    python3 -I parse_reports.py <c4-meta.json> <reports dir> <contest-list> <web3bugs bugs.csv> <out candidates.json>

Per High/Medium finding of each contest: id, severity, title (original wording), the report's code links (file, ref, line anchors,
anchor text), functions the finding text names, and fix references (commit / pull-request links outside the contest and findings
repositories, from the whole finding section including sponsor comments). Web3Bugs' expert label is attached where the dataset
has the finding.
"""
import csv, json, re, sys
META, REP, LIST, W3B, OUT = sys.argv[1:6]
meta = json.load(open(META))
w3b = {}
for r in list(csv.reader(open(W3B), skipinitialspace=True))[1:]:
    m = re.search(r"code4rena.com/reports/([^#/]+)", r[5])
    if m:
        w3b[(m.group(1).lower(), r[1].strip())] = {"contest_id": r[0].strip(), "label": r[2].strip(), "description": r[4].strip()}
HDR = re.compile(r"^## \[?\[([HM])-(\d+)\]\s*(.*?)\]?(?:\((https://github.com/[^)]*)\))?\s*$", re.M)
LINK = re.compile(r"\[([^\]]*)\]\((https://github\.com/(?:code-423n4|sherlock-audit)/([^/]+)/blob/([^/]+)/([^)#\s]+)(?:#L(\d+)(?:-L(\d+))?)?)\)|(?<!\()(https://github\.com/(?:code-423n4|sherlock-audit)/([^/]+)/blob/([^/]+)/([^)#\s]+)(?:#L(\d+)(?:-L(\d+))?)?)")
SHDR = re.compile(r"^# Issue ([HM])-(\d+):\s*(.*?)\s*$()", re.M)
FIX = re.compile(r"https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/(commit|pull)/([0-9a-fA-F]{7,40}|\d+)")
FN = re.compile(r"`(?:[A-Za-z_][\w]*(?:\.sol)?(?:#|\.|::))?([A-Za-z_]\w*)\s*\([^`]*\)`|\bfunctions?\s+`([A-Za-z_]\w*)`|\bfunction\s+([A-Za-z_]\w*)\s*\(|`[A-Z]\w*(?:\.sol)?(?:#|::|\.)([a-z_]\w*)`|\[`?[A-Z]\w*\.([a-z_]\w*)`?\]|\b([a-z_][A-Za-z0-9_]*[A-Z_][A-Za-z0-9_]*)\(\)")
SOLF = re.compile(r"\b([A-Z][A-Za-z0-9_]*)\.sol\b")
rows = []
for slug in open(LIST).read().split():
    text = open(f"{REP}/{slug}.md", errors="replace").read()
    sher = meta[slug].get("platform") == "sherlock"
    org = meta[slug].get("org", "code-423n4")
    heads = list((SHDR if sher else HDR).finditer(text))
    # a section runs to the next finding heading ("## " in a Code4rena report, "# Issue" in a Sherlock judging README)
    nxt = [m.start() for m in re.finditer(r"^# Issue " if sher else r"^## ", text, re.M)] + [len(text)]
    for h in heads:
        end = min(x for x in nxt if x > h.start())
        sec = text[h.end():end]
        # the finding body is the part before the first sponsor / judge comment block
        cm = re.search(r"^## Discussion", sec, re.M) if sher else re.search(r"^\*\*\[[^\]]+\]\([^)]*\)\s*(?:confirmed|acknowledged|disputed|commented|marked|resolved|labeled|sponsor|decreased|increased)", sec, re.M | re.I)
        body = sec[: cm.start()] if cm else sec
        links = []
        for m in LINK.finditer(body):
            g = m.groups()
            if g[0] is not None or g[1]:
                anchor, url, repo, ref, path, a, b = g[0], g[1], g[2], g[3], g[4], g[5], g[6]
            else:
                anchor, url, repo, ref, path, a, b = None, g[7], g[8], g[9], g[10], g[11], g[12]
            if repo.lower() != slug.lower() or not url.startswith(f"https://github.com/{org}/"):
                continue
            links.append({"url": url, "path": path, "ref": ref, "lines": [int(a), int(b or a)] if a else None, "anchor_text": anchor})
        fns = []
        for m in FN.finditer(h.group(3) + "\n" + body):
            f = next(x for x in m.groups() if x)
            if f not in fns and f not in ("require", "assert", "keccak256", "abi", "address", "uint256", "revert", "emit", "type", "msg"):
                fns.append(f)
        solfiles = []
        for m in SOLF.finditer(h.group(3) + "\n" + body):
            if m.group(1) not in solfiles:
                solfiles.append(m.group(1))
        fixes = sorted({f"https://github.com/{o}/{k}/{v}" for o, k, v in FIX.findall(sec) if o.lower() not in (f"{org}/{slug}".lower(), f"{org}/{slug}-findings".lower(), f"{org}/{slug}-judging".lower())})
        sev = "High" if h.group(1) == "H" else "Medium"
        fid = f"{h.group(1)}-{int(h.group(2)):02d}"
        rows.append({"contest": slug, "finding": fid, "severity": sev, "title": h.group(3).strip(), "issue_url": h.group(4) or ((re.search(r"^Source:\s*(\S+)", sec, re.M) or [None, None])[1]),
                     "platform": meta[slug].get("platform", "code4rena"),
                     "report_url": f"https://github.com/sherlock-audit/{slug}-judging/blob/main/README.md" if sher else f"https://code4rena.com/reports/{slug.lower()}", "report_date": meta[slug]["report_date"],
                     "code_links": links, "functions_named": fns[:12], "files_named": solfiles[:12], "fix_refs": fixes,
                     "web3bugs": w3b.get((slug.lower(), fid))})
json.dump({"schema": "agentsmith-dev-lib-candidates/1", "rows": rows}, open(OUT, "w"), indent=1)
print(len(rows), "findings;", sum(bool(r["code_links"]) for r in rows), "with code links;", sum(any(l["lines"] for l in r["code_links"]) for r in rows), "with line anchors;", sum(bool(r["fix_refs"]) for r in rows), "with fix refs;", sum(bool(r["web3bugs"]) for r in rows), "in web3bugs")
