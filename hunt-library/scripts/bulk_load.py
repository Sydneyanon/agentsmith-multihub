"""Bulk loader for judged findings (library v2). Public sources only, no keys, no paid services.

  python3 scripts/bulk_load.py sherlock <raw_dir> <sherlock-all.json>     accepted H/M from Sherlock's public contest API
  python3 scripts/bulk_load.py c4 <raw_dir> <slugs.txt>                   accepted H/M from code4rena.com/reports/<slug>
  python3 scripts/bulk_load.py rejected <raw_dir> <repos.txt> [limit]     rejected submissions from Sherlock judging repos

Rules enforced here (TSK decisions 29 and 30, hold-out list of 8 Dec 2026):
  - only contests that ENDED on or before 2025-12-31 (2026 onwards is exam-only);
  - nothing from holdout/HOLDOUT.json, nothing from the excluded or reserved names below;
  - a refused contest is logged with the reason and never downloaded.
Output: findings-v2/raw-<source>.jsonl (one row per finding) and findings-v2/load-log.jsonl."""
import sys, json, re, time, subprocess, datetime as D
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
LIB = Path(__file__).resolve().parent.parent
CUTOFF = "2025-12-31"
EXCLUDED = ["althea-liquid-infrastructure", "ramses-exchange"]          # used as tests earlier (library README)
RESERVED_TOKENS = ["usx"]                                               # eval/reserved-sources.json (whole word)
import os
MODE = "a" if os.environ.get("BULK_APPEND") else "w"     # auto_learn.py appends new contests; a full reload rewrites
SPENT_OK = []                                                           # spent blind contests are already folded by hand
HOLD = json.loads((LIB / "holdout/HOLDOUT.json").read_text())
HOLD_WORDS = ["tare", "v4lend", "midnight", "royco", "metric", "dreusd", "dre-labs", "vault-v2"]

def graded():
    """v2.1 (TSK, 8 Dec 2026: automate the library). A contest past the study line or on the hold-out list may feed the
    library only AFTER our sealed run on it was graded: holdout/graded.json lists those, written by the grading step."""
    p = LIB / "holdout/graded.json"
    return [g["match"].lower() for g in json.loads(p.read_text())] if p.exists() else []

def refused(name, end):
    n = name.lower()
    if any(g in n for g in graded()): return None
    if end and end > CUTOFF: return f"ended {end}, after the {CUTOFF} study line"
    for w in EXCLUDED:
        if w in n: return f"excluded contest ({w})"
    for w in RESERVED_TOKENS:
        if re.search(rf"(^|[^a-z]){w}([^a-z]|$)", n): return f"reserved name ({w})"
    for w in HOLD_WORDS:
        if re.search(rf"(^|[^a-z]){re.escape(w)}([^a-z]|$)", n) and (not end or end >= "2026-01-01"): return f"hold-out or its neighbour ({w})"
    return None

def log(row):
    with open(LIB / "findings-v2/load-log.jsonl", "a") as f: f.write(json.dumps(row) + "\n")

def curl(url, out, tries=3):
    for i in range(tries):
        r = subprocess.run(["curl", "-sS", "-m", "60", "-L", "-o", str(out), "-w", "%{http_code}", url], capture_output=True, text=True)
        if r.stdout.strip() == "200": return True
        if r.stdout.strip() in ("404", "403"): return False
        time.sleep(2 + 3 * i)
    return False

def first_para(body, n=600):
    b = re.sub(r"```.*?```", " ", body, flags=re.S)
    for h in ("Summary", "Vulnerability Detail", "Root Cause", "Description", "Impact"):
        m = re.search(rf"#+\s*{h}s?\s*\n(.*?)(?=\n#+\s|\Z)", b, re.S | re.I)
        if m and len(m.group(1).strip()) > 40: return re.sub(r"\s+", " ", m.group(1)).strip()[:n]
    return re.sub(r"\s+", " ", b).strip()[:n]

def section(body, names, n=500):
    b = re.sub(r"```.*?```", " ", body, flags=re.S)
    for h in names:
        m = re.search(rf"#+\s*{h}\s*\n(.*?)(?=\n#+\s|\Z)", b, re.S | re.I)
        if m and len(m.group(1).strip()) > 20: return re.sub(r"\s+", " ", m.group(1)).strip()[:n]
    return ""

def sherlock(raw, listing):
    raw.mkdir(parents=True, exist_ok=True)
    out = open(LIB / "findings-v2/raw-sherlock.jsonl", MODE)
    n = 0
    for c in sorted(json.loads(Path(listing).read_text()), key=lambda c: c["ends_at"]):
        end = D.datetime.fromtimestamp(c["ends_at"], D.UTC).strftime("%Y-%m-%d")
        why = refused(c["title"], end) or ("private contest" if c.get("private") else None) or (None if c.get("status") == "FINISHED" else "not finished")
        if why: log({"source": "sherlock", "contest": c["title"], "end": end, "action": "refused", "reason": why}); continue
        f = raw / f"{c['id']}.json"
        if not f.exists():
            if not curl(f"https://audits.sherlock.xyz/api/contests/{c['id']}", f): log({"source": "sherlock", "contest": c["title"], "action": "fetch failed"}); continue
            time.sleep(0.4)
        try: d = json.loads(f.read_text())
        except Exception: continue
        rep = d.get("report") or ""
        langs = sorted({x["name"].rsplit(".", 1)[-1] for s in (d.get("scope") or []) for x in s.get("files", [])})
        k = 0
        for b in re.split(r"\n(?=# Issue )", "\n" + rep):
            m = re.match(r"\s*# Issue ([HM])-(\d+):\s*(.*)", b)
            if not m: continue
            fb = re.search(r"## Found by\s*\n+([^\n#]*)", b); src = re.search(r"Source:\s*(\S+)", b)
            finders = [x.strip() for x in fb.group(1).split(",") if x.strip()] if fb else []
            out.write(json.dumps({"platform": "Sherlock", "contest": f"{end[:7]}-{re.sub(r'[^a-z0-9]+', '-', c['title'].lower()).strip('-')}",
                "contest_end_date": end, "finding_id": f"{m.group(1)}-{int(m.group(2)):02d}", "severity": "High" if m.group(1) == "H" else "Medium",
                "verdict": "accepted", "title": re.sub(r"\s+", " ", m.group(3)).strip(), "n_finders": len(finders) or None,
                "summary": first_para(b), "root_cause": section(b, ["Root Cause"]), "attack_path": section(b, ["Attack Path", "PoC", "Proof of Concept"]),
                "mitigation": section(b, ["Mitigation", "Recommendation", "Recommended Mitigation.*"], 300),
                "languages": langs, "source_url": src.group(1) if src else f"https://audits.sherlock.xyz/contests/{c['id']}"}) + "\n"); k += 1; n += 1
        log({"source": "sherlock", "contest": c["title"], "end": end, "action": "loaded", "findings": k})
    print("sherlock findings", n)

def c4(raw, slugs):
    from parsers import parse_c4
    raw.mkdir(parents=True, exist_ok=True)
    out = open(LIB / "findings-v2/raw-c4.jsonl", MODE); n = 0
    for slug in [s.strip() for s in Path(slugs).read_text().split() if s.strip()]:
        ym = slug[:7]
        why = refused(slug, None) or (f"dated {ym}, exam-only" if ym >= "2026" and not any(g in slug for g in graded()) else None)
        if why: log({"source": "c4", "contest": slug, "action": "refused", "reason": why}); continue
        f = raw / f"{slug}.html"
        if not f.exists():
            if not curl(f"https://code4rena.com/reports/{slug}", f): log({"source": "c4", "contest": slug, "action": "no public report"}); continue
            time.sleep(0.5)
        try: end, rows = parse_c4(str(f), slug)
        except Exception as ex: log({"source": "c4", "contest": slug, "action": f"parse error {ex}"}); continue
        if end and end > CUTOFF and not any(g in slug for g in graded()): log({"source": "c4", "contest": slug, "action": "refused", "reason": f"ended {end}"}); continue
        for r in rows:
            out.write(json.dumps({"platform": "Code4rena", "contest": slug, "contest_end_date": end, "finding_id": r["finding_id"], "severity": r["severity"],
                "verdict": "accepted", "title": r["title"], "n_finders": r["n_finders"], "summary": r["summary"][:600], "root_cause": "", "attack_path": "",
                "mitigation": "", "languages": [], "source_url": r["issue_url"] or r["source_url"]}) + "\n"); n += 1
        log({"source": "c4", "contest": slug, "end": end, "action": "loaded", "findings": len(rows)})
    print("c4 findings", n)

def rejected(raw, repos, limit=40):
    """Sherlock judging repos keep rejected submissions as markdown outside the numbered accepted folders
    (folders named invalid / false / low-info, depending on the year). Title + first paragraph only."""
    raw.mkdir(parents=True, exist_ok=True)
    out = open(LIB / "findings-v2/raw-rejected.jsonl", "a"); n = 0
    for repo in [s.strip() for s in Path(repos).read_text().split() if s.strip()][:int(limit)]:
        slug = repo.replace("-judging", "")
        why = refused(slug, None) or (f"dated {slug[:7]}, exam-only" if slug[:4] >= "2026" else None)
        if why: log({"source": "sherlock-rejected", "contest": slug, "action": "refused", "reason": why}); continue
        d = raw / repo
        if not d.exists():
            r = subprocess.run(["git", "clone", "-q", "--depth", "1", f"https://github.com/sherlock-audit/{repo}", str(d)], capture_output=True, text=True,
                               env={"GIT_TERMINAL_PROMPT": "0", "PATH": "/usr/bin:/bin:/usr/local/bin", "HOME": str(Path.home())})
            if r.returncode != 0: log({"source": "sherlock-rejected", "contest": slug, "action": "clone failed"}); continue
        k = 0
        for f in d.rglob("*.md"):
            parts = [p.lower() for p in f.relative_to(d).parts[:-1]]
            if not any(p in ("invalid", "false", "low-info", "low/info", "non-valid") or p.startswith("invalid") for p in parts): continue
            t = f.read_text(errors="replace")
            title = next((l.strip("# ").strip() for l in t.splitlines() if l.startswith("#")), f.stem)
            sev = "High" if re.search(r"\bhigh\b", t[:300], re.I) else "Medium" if re.search(r"\bmedium\b", t[:300], re.I) else "unknown"
            out.write(json.dumps({"platform": "Sherlock", "contest": slug, "contest_end_date": None, "finding_id": f.stem, "severity": sev, "verdict": "rejected",
                "title": title[:200], "n_finders": 1, "summary": first_para(t, 400), "root_cause": "", "attack_path": "", "mitigation": "", "languages": [],
                "source_url": f"https://github.com/sherlock-audit/{repo}"}) + "\n"); k += 1; n += 1
        log({"source": "sherlock-rejected", "contest": slug, "action": "loaded", "findings": k})
        subprocess.run(["rm", "-rf", str(d)])
    print("rejected rows", n)

if __name__ == "__main__":
    {"sherlock": sherlock, "c4": c4, "rejected": rejected}[sys.argv[1]](Path(sys.argv[2]), *sys.argv[3:])
