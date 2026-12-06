#!/usr/bin/env python3
"""Parse DeFiHackLabs past/2023..2025 incident lists into JSON (date, name, label, loss, PoC paths, links). Metadata only.

    python3 -I parse_dhl_lists.py <DeFiHackLabs sparse checkout> <out.json>

Only past/2023/README.md, past/2024/README.md and past/2025/README.md are read. The top-level README.md, which lists 2026
incidents, is never read (TSK decision 29: 2026 onwards is exam-only).
"""
import re,json,sys,os
D=sys.argv[1]; out=[]
for y in ("2023","2024","2025"):
    t=open(f"{D}/past/{y}/README.md",encoding="utf8").read()
    blocks=re.split(r"\n(?=### \d{8} )",t)
    for b in blocks:
        m=re.match(r"### (\d{8}) (.+?)\s*-\s*(.+)",b)
        if not m: continue
        lost=re.search(r"### Lost:?\s*(.+)",b)
        poc=re.findall(r"\(\.\./\.\./(src/test/[^)]+\.sol)\)",b)
        links=re.findall(r"^(https?://\S+)",b,re.M)
        out.append(dict(date=m[1],name=m[2].strip(),type=m[3].strip(),lost=lost[1].strip() if lost else None,poc=poc,links=links))
json.dump(out,open(sys.argv[2],"w"),indent=0)
print(len(out))
import collections
c=collections.Counter(x["type"].lower() for x in out); print(c.most_common(80))
