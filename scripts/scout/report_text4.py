#!/usr/bin/env python3
"""SCOUT-4 report texts for the root-cause check (prereg §5). No AI. Run after every hand-check verdict is committed.

    python3 -I scripts/scout/report_text4.py <sample4.json> <located candidates.json> <report clones dir> <out dir>

For each finding of each graded location: the title (candidates row) and the report section whose heading names the finding's code
(e.g. H-01 matches "[H-01]", "H-1", "Issue H-1"), up to the next heading of the same or a higher level, searched in every .md file
of a shallow clone of the project's `report_repository` (<clones>/<owner>_<repo>; cloned when missing). No section found = the
title only, marked. Written to <out>/<contest>/<code>.md; <out>/report_text4.json records the source file and line of each.
"""
import glob
import json
import os
import re
import subprocess
import sys


def clone(url, dst):
    if not os.path.isdir(dst):
        subprocess.run(["git", "clone", "--depth", "1", "--quiet", url, dst], check=True)
    return dst


def section(md_files, code):
    m = re.match(r"([A-Za-z]+)-0*(\d+)$", code)
    if not m:
        return None
    pat = re.compile(rf"^(#+)\s.*(?<![A-Za-z0-9]){m.group(1)}-0*{m.group(2)}(?![0-9])", re.I)
    for f in md_files:
        lines = open(f, encoding="utf-8", errors="replace").read().splitlines()
        for i, l in enumerate(lines):
            h = pat.match(l)
            if h:
                lvl = len(h.group(1))
                j = i + 1
                while j < len(lines) and not (re.match(r"^(#+)\s", lines[j]) and len(re.match(r"^(#+)", lines[j]).group(1)) <= lvl):
                    j += 1
                return f, i + 1, "\n".join(lines[i:j]).strip()
    return None


def main():
    samplef, candf, clones, out = sys.argv[1:5]
    cand = {(r["contest"], r["finding"]): r for r in json.load(open(candf))["rows"]}
    rec = {}
    for p in json.load(open(samplef))["projects"]:
        c = p["contest"]
        url = p["report_repository"]
        d = clone(url, os.path.join(clones, "_".join(url.rstrip("/").split("/")[-2:])))
        mds = sorted(glob.glob(os.path.join(d, "**", "*.md"), recursive=True))
        os.makedirs(os.path.join(out, c), exist_ok=True)
        for loc in p["known_locations"]:
            for fid in loc["findings"]:
                code = fid.split(":", 1)[1]
                title = cand[(c, code)]["title"]
                s = section(mds, code)
                body = s[2] if s else "(no report section found; title only)"
                open(os.path.join(out, c, f"{code}.md"), "w").write(f"**Title:** {title}\n\n{body}\n")
                rec[fid] = {"source": os.path.relpath(s[0], d) if s else None, "line": s[1] if s else None}
    json.dump(rec, open(os.path.join(out, "report_text4.json"), "w"), indent=1)
    print(len(rec), "findings;", sum(1 for v in rec.values() if v["source"]), "with a report section")


if __name__ == "__main__":
    main()
