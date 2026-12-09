"""Rejected-submissions library: audit-contest submissions claimed as High/Medium that did NOT end as High/Medium,
with the judge's own words wherever a public git copy holds them.

  python3 scripts/build_rejected.py fetch  [raw_dir]     clone judging/findings repos, parse -> rejected/raw-rows.jsonl (+ fetch-log.jsonl)
  python3 scripts/build_rejected.py build                 raw-rows.jsonl + reason-by-review.jsonl -> rejected/rejected.jsonl + SUMMARY.md

Sources (public, git clone only; no API keys, no accounts):
  * Sherlock judging repos (sherlock-audit/<contest>-judging). Rejected = files in the invalid / false / low-info /
    closed folders, or (judging v3, Sep 2024 on) issue families whose numbers are not in the published report.
    Judge text: the "## Discussion" threads of the README (escalations), when a judge names a rejected issue number.
  * Code4rena findings repos (code-423n4/<contest>-findings). Rejected = data/*.json submissions with risk 2/3 whose
    issue number is not linked from any High/Medium of report.md (the report links every credited duplicate).
    Judge text: "(judge) ... commented" blocks of report.md that name the issue number with a rejection word.
  NOT reachable here: GitHub issue labels and comments (the per-issue judge decision for most rows; the session's
  proxy refuses github.com issue pages and the API for repos not attached), and Sherlock's judging pages.
  So most rows carry the outcome but no judge reason; reason_code is then "not-public".
Scope rules: contest ended on or before 2025-12-31; hold-out / excluded / reserved names refused (bulk_load.refused,
plus the reserved token "alchemix"); practice and blind-run contests skipped (PRACTICE below)."""
import sys, os, re, json, time, subprocess, collections, datetime as D, concurrent.futures as CF
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
LIB = Path(__file__).resolve().parent.parent; OUT = LIB / "rejected"
from bulk_load import refused as _refused, first_para, CUTOFF
import bug_classes as BC

PRACTICE = ["2024-07-karak", "2024-08-wildcat", "2024-07-munchables", "2024-10-loopfi", "2024-07-basin", "2025-07-cap",
            "2026-04-monetrix", "2025-01-pump-science", "2024-09-woofi", "2024-10-coded-estate", "2024-11-mantra"]
EXTRA_RESERVED = ["alchemix"]                       # eval/reserved-sources.json, grok-rediscovery-reference
PER_CONTEST_CAP = int(os.environ.get("REJ_CAP", "45"))  # rows kept per contest (judge-quoted rows always kept)
REJ_WORDS = r"invalid|not valid|low\b|low[- ]severity|informational|\bQA\b|unsatisfactory|out of scope|OOS|known issue|intended|by design|design choice|" \
            r"trusted|admin|user (error|mistake)|no impact|not (a )?(valid )?(dup|duplicate)|insufficient|does not (work|hold|reproduce)|incorrect|wrong|" \
            r"unrealistic|unlikely|speculative|downgrad|decreased severity|excluded|not an issue|isn't an issue|not a bug|false positive|non-issue|dust|negligible"

def refused(name, end):
    n = name.lower()
    if any(p in n for p in PRACTICE): return "practice / blind run contest"
    if any(re.search(rf"(^|[^a-z]){w}([^a-z]|$)", n) for w in EXTRA_RESERVED): return "reserved name"
    return _refused(name, end)

def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, env={"GIT_TERMINAL_PROMPT": "0", "GIT_LFS_SKIP_SMUDGE": "1", "PATH": "/usr/bin:/bin:/usr/local/bin",
                          "HOME": str(Path.home()), **{k: v for k, v in os.environ.items() if "PROXY" in k.upper() or k in ("SSL_CERT_FILE", "GIT_SSL_CAINFO", "REQUESTS_CA_BUNDLE")}}, **kw)

def clone(url, d):
    if (d / ".git").exists(): return True
    for i in range(3):
        r = sh(["git", "clone", "-q", "--depth", "1", url, str(d)], timeout=900)
        if r.returncode == 0: return True
        if "not found" in r.stderr.lower() or "could not read username" in r.stderr.lower(): return False
        time.sleep(5 * (i + 1))
    return False

def lang_of(text):
    c = collections.Counter(m.lower() for m in re.findall(r"\.(sol|rs|move|go|cairo|vy|ts|py)(?:#L|\b)", text))
    if not c: return "unknown"
    top = c.most_common(1)[0][0]
    return {"sol": "Solidity", "rs": "Rust", "move": "Move", "go": "Go", "cairo": "Cairo", "vy": "Vyper"}.get(top, "other")

def clean(s, n): return re.sub(r"\s+", " ", re.sub(r"!\[[^\]]*\]\([^)]*\)", "", s or "")).strip()[:n]

def sentences_naming(text, nums_ok=None):
    """(issue number, sentence) for sentences that name an issue and use a rejection word."""
    out = []
    for sent in re.split(r"(?<=[.!?])\s+|\n{2,}", text):
        if not re.search(REJ_WORDS, sent, re.I): continue
        for n in set(re.findall(r"(?:\\?#|issues/)(\d{1,4})\b", sent)):
            out.append((int(n), clean(sent, 400)))
    return out

# ------------------------------------------------------------------ Sherlock
def sherlock_contests(raw):
    lst = json.loads((raw / "sherlock-all.json").read_text())
    out = []
    for c in sorted(lst, key=lambda c: c["ends_at"]):
        end = D.datetime.fromtimestamp(c["ends_at"], D.UTC).strftime("%Y-%m-%d")
        if c.get("private") or c.get("status") != "FINISHED": continue
        f = raw / "sherlock-api" / f"{c['id']}.json"
        if not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            r = sh(["curl", "-sS", "-m", "60", "-o", str(f), "-w", "%{http_code}", f"https://audits.sherlock.xyz/api/contests/{c['id']}"])
            time.sleep(0.3)
            if r.stdout.strip() != "200": f.unlink(missing_ok=True); continue
        d = json.loads(f.read_text())
        repo = d.get("judging_repo_name") or (d.get("template_repo_name") or "") + "-judging"
        if not repo or repo == "-judging": continue
        langs = collections.Counter(x["name"].rsplit(".", 1)[-1].lower() for s in (d.get("scope") or []) for x in s.get("files", []))
        lang = {"sol": "Solidity", "rs": "Rust", "move": "Move", "go": "Go", "cairo": "Cairo", "vy": "Vyper"}.get(langs.most_common(1)[0][0], "other") if langs else None
        out.append({"id": c["id"], "title": c["title"], "end": end, "repo": repo, "slug": repo.split("/")[-1].replace("-judging", ""),
                    "judge": d.get("lead_judge_handle"), "lang": lang, "v3": c.get("is_judging_v3")})
    return out

def parse_readme_judge_text(readme, judge_handles):
    """Discussion threads -> {issue number: (speaker, sentence)} for judge-spoken sentences naming a rejected issue."""
    found = {}
    for sec in re.split(r"\n(?=# Issue [HM]-\d+)", readme):
        m = re.search(r"\n## Discussion\s*\n(.*)", sec, re.S)
        if not m: continue
        for who, body in comment_blocks(m.group(1)):
            body = "\n".join(l for l in body.splitlines() if not l.lstrip().startswith(">"))      # drop quoted escalation text
            role = "judge" if who in judge_handles else ("sherlock-admin" if who.startswith("sherlock-admin") else None)
            if role != "judge": continue
            for n, s in sentences_naming(body):
                found.setdefault(n, (who, s))
    return found

def comment_blocks(text):
    """Split a Discussion thread into (speaker, body) blocks; a block starts with a line holding only **handle**."""
    for blk in re.split(r"\n(?=\*\*[^*\n]{2,40}\*\*\s*\n)", "\n" + text):
        h = re.match(r"\s*\*\*([^*\n]{2,40})\*\*", blk)
        if h: yield h.group(1).strip(), blk[h.end():]

def judge_handles(readme, lead):
    """The lead judge from the API, plus anyone who writes a judge's decision line (Planning to accept/reject, Result:)."""
    js = {lead} if lead else set()
    for who, body in comment_blocks(readme):
        if re.search(r"Planning to (accept|reject)|^Result:\s*$|I (will|'ll) (accept|reject) the escalation|(accept|reject)ing the escalation", body, re.M | re.I): js.add(who)
    return {j for j in js if j and not j.startswith("sherlock-admin")}

def sherlock_one(c, raw):
    d = raw / "sh" / c["slug"]
    if not clone(f"https://github.com/{c['repo']}", d): return [], {"platform": "Sherlock", "contest": c["slug"], "action": "clone failed"}
    readme = (d / "README.md").read_text(errors="replace") if (d / "README.md").exists() else ""
    report_nums = {int(x) for x in re.findall(r"Source:\s*https://github.com/[^\s]*/issues/(\d+)", readme)}
    judges = judge_handles(readme, c.get("judge"))
    jt = parse_readme_judge_text(readme, judges)
    rows = []
    for f in d.rglob("*.md"):
        rel = f.relative_to(d).parts
        if len(rel) < 2 or rel[0].startswith("."): continue
        folder = rel[0].lower()
        try: num = int(re.sub(r"\D", "", f.stem) or -1)
        except ValueError: num = -1
        if re.match(r"^\d+-?[hm]$", folder) or re.match(r"^\d+-(high|medium)$", folder): continue          # valid family (old layout)
        if re.match(r"^\d+$", folder):                                                                    # v3 / unsuffixed family
            fam = {int(re.sub(r"\D", "", x.stem) or -1) for x in (d / rel[0]).glob("*.md")}
            if fam & report_nums: continue
            outcome = "invalid or low (family not in the final report)"
        elif folder in ("low-info", "low", "low/info", "informational", "info"): outcome = "low / informational"
        elif folder.startswith(("invalid", "false", "closed", "non-valid", "excluded", "spam")): outcome = "invalid"
        else: continue
        t = f.read_text(errors="replace")
        head = t[:400].splitlines()
        sev = next((l.strip().capitalize() for l in head[:6] if l.strip().lower() in ("high", "medium", "low", "informational")), "unknown")
        title = next((l.strip("# ").strip() for l in t.splitlines() if l.startswith("# ")), f.stem)
        j = jt.get(num)
        rows.append({"kind": "rejected", "platform": "Sherlock", "contest": c["slug"], "contest_end_date": c["end"], "language": c["lang"] or lang_of(t),
                     "issue": num, "title": clean(title, 200), "claim": clean(first_para(t, 500), 500), "claimed_severity": sev, "final_outcome": outcome,
                     "judge_quote": j[1] if j else None, "judge": j[0] if j else None,
                     "source_url": f"https://github.com/{c['repo']}/issues/{num}" if num > 0 else f"https://github.com/{c['repo']}"})
    for sec in re.split(r"\n(?=# Issue [HM]-\d+)", readme):                 # escalated High -> Medium, judge's words
        mh = re.match(r"# Issue (M-\d+):\s*(.*)", sec); src = re.search(r"Source:\s*\S*/issues/(\d+)", sec); m = re.search(r"\n## Discussion\s*\n(.*)", sec, re.S)
        if not (mh and src and m): continue
        for who, body in comment_blocks(m.group(1)):
            if who not in judges: continue
            body = "\n".join(l for l in body.splitlines() if not l.lstrip().startswith(">"))
            hit = [x for x in re.split(r"(?<=[.!?])\s+|\n{2,}", body) if re.search(r"\bHigh\b", x) and re.search(r"\bMedium\b", x)
                   and re.search(r"downgrad|rather than|instead of|not (a )?High|doesn'?t (qualify|warrant)|does not (qualify|warrant)|should be Medium|make (this|it|the issue) (a )?Medium|is Medium|remain Medium|Medium (is|severity is) (appropriate|more appropriate|correct)", x, re.I)]
            if hit:
                rows.append({"kind": "downgraded-h-to-m", "platform": "Sherlock", "contest": c["slug"], "contest_end_date": c["end"], "language": c["lang"] or lang_of(sec),
                             "issue": int(src.group(1)), "title": clean(mh.group(2), 200), "claim": clean(first_para(sec, 500), 500), "claimed_severity": "High (or argued High)",
                             "final_outcome": f"judged Medium ({mh.group(1)}, still paid)", "judge_quote": clean(" ".join(hit), 400), "judge": who,
                             "source_url": f"https://github.com/{c['repo']}/issues/{src.group(1)}"})
                break
    sh(["rm", "-rf", str(d)])
    return rows, {"platform": "Sherlock", "contest": c["slug"], "end": c["end"], "action": "loaded", "rows": len(rows), "judge_quoted": sum(1 for r in rows if r["judge_quote"] and r["kind"] == "rejected"),
                  "downgrades": sum(1 for r in rows if r["kind"] != "rejected")}

# ------------------------------------------------------------------ Code4rena
def c4_contests():
    ends = {}
    for l in open(LIB / "findings-v2/findings.jsonl"):
        r = json.loads(l)
        if r["platform"] == "Code4rena" and r.get("contest_end_date"): ends[r["contest"]] = r["contest_end_date"]
    return [{"slug": s, "end": e, "repo": f"code-423n4/{s}-findings"} for s, e in sorted(ends.items())]

def c4_one(c, raw):
    d = raw / "c4" / c["slug"]
    if not clone(f"https://github.com/{c['repo']}", d): return [], {"platform": "Code4rena", "contest": c["slug"], "action": "clone failed"}
    rep = (d / "report.md").read_text(errors="replace") if (d / "report.md").exists() else ""
    if not rep or not (d / "data").exists(): sh(["rm", "-rf", str(d)]); return [], {"platform": "Code4rena", "contest": c["slug"], "action": "no report.md or data/"}
    hm = re.split(r"\n# (?:Low Risk|QA|Gas|Non-Critical|Disclosures)", rep)[0]
    credited, handles = set(), set()
    for sec in re.split(r"\n(?=## \[\[?[HM]-\d+\]?)", hm):
        if not re.match(r"## \[\[?[HM]-\d+", sec): continue
        credited |= {int(x) for x in re.findall(r"-findings/issues/(\d+)", sec.split("\n\n")[0] + "\n" + "\n".join(l for l in sec.splitlines() if "Submitted by" in l or "also found by" in l))}
        for l in sec.splitlines():
            if "Submitted by" in l or "also found by" in l:
                handles |= {h.lower().replace("\\", "") for h in re.findall(r"\[([^\]\d][^\]]*)\]\(", l)}
                handles |= {h.strip(" *,.").lower().replace("\\", "") for h in re.split(r",|\band\b|also found by|Submitted by", re.sub(r"\[[^\]]*\]\([^)]*\)|\([^)]*\)", "", l))}
    linked_dups = len(credited) > 1.5 * max(1, len(re.findall(r"\n## \[\[?[HM]-\d+", hm)))
    # judge comments naming an issue
    jt = {}
    for m in re.finditer(r"\*\*\[([^\]]+?) \(judge\) ([^\]]*?)\]\(https://github.com/code-423n4/[^)]*/issues/(\d+)[^)]*\):?\*\*:?\s*\n((?:[ \t]*>.*\n?|[ \t]*\n)+)", rep):
        who, verb, n, body = m.group(1), m.group(2), int(m.group(3)), re.sub(r"^\s*>\s?", "", m.group(4), flags=re.M)
        if re.search(r"decreased severity to (QA|Low|Informational)|invalid|unsatisfactory", verb, re.I): jt.setdefault(n, (who, clean(verb + ": " + body, 400)))
        for k, s in sentences_naming(body): jt.setdefault(k, (who, s))
    lang = lang_of(rep)
    rows = []
    for sec in re.split(r"\n(?=## \[\[?[HM]-\d+\]?)", hm):                 # High claimed, judged Medium, with the judge's words
        mh = re.match(r"## \[\[?(M-\d+)\]?\s*(.*?)\]\(https://github.com/code-423n4/[^)]*/issues/(\d+)", sec)
        if not mh: continue
        for m in re.finditer(r"\*\*\[([^\]]+?) \(judge\) (decreased (the )?severity to Medium[^\]]*)\]\([^)]*\):?\*\*:?\s*\n((?:[ \t]*>.*\n?|[ \t]*\n)*)", sec):
            body = clean(re.sub(r"^\s*>\s?", "", m.group(4), flags=re.M), 400)
            rows.append({"kind": "downgraded-h-to-m", "platform": "Code4rena", "contest": c["slug"], "contest_end_date": c["end"], "language": lang, "issue": int(mh.group(3)),
                         "title": clean(mh.group(2).strip("[] "), 200), "claim": "", "claimed_severity": "High", "final_outcome": f"downgraded High -> Medium ({mh.group(1)}, still paid)",
                         "judge_quote": body or clean(m.group(2), 200), "judge": m.group(1), "source_url": f"https://github.com/{c['repo']}/issues/{mh.group(3)}"})
            break
    for f in (d / "data").glob("*.json"):
        try: x = json.loads(f.read_text())
        except Exception: continue
        risk = str(x.get("risk", "")).strip()
        if risk not in ("2", "3"): continue
        n = int(x.get("issueId") or 0); h = (x.get("handle") or "").lower()
        if n in credited: continue
        if not linked_dups and h in handles and n not in jt: continue          # old report: dups listed by name only; skip ambiguous
        j = jt.get(n)
        body = ""
        md = f.with_suffix(".md")
        if md.exists(): body = first_para(md.read_text(errors="replace"), 500)
        outcome = "not High/Medium in final report (invalid, unsatisfactory or downgraded to QA)"
        if j and re.search(r"QA|Low|downgrad|decreased", j[1], re.I): outcome = "downgraded to QA / Low (judge comment)"
        elif j and re.search(r"invalid|unsatisfactory", j[1], re.I): outcome = "invalid (judge comment)"
        rows.append({"kind": "rejected", "platform": "Code4rena", "contest": c["slug"], "contest_end_date": c["end"], "language": lang, "issue": n,
                     "title": clean(x.get("title"), 200), "claim": clean(body, 500), "claimed_severity": "High" if risk == "3" else "Medium",
                     "final_outcome": outcome, "judge_quote": j[1] if j else None, "judge": j[0] if j else None,
                     "source_url": x.get("issueUrl") or f"https://github.com/{c['repo']}/issues/{n}"})
    sh(["rm", "-rf", str(d)])
    return rows, {"platform": "Code4rena", "contest": c["slug"], "end": c["end"], "action": "loaded", "rows": len(rows), "judge_quoted": sum(1 for r in rows if r["judge_quote"] and r["kind"] == "rejected"),
                  "downgrades": sum(1 for r in rows if r["kind"] != "rejected"), "dup_links_in_report": linked_dups}

def fetch(raw=None):
    raw = Path(raw or os.environ.get("REJ_RAW", "/tmp/rejected-raw")); raw.mkdir(parents=True, exist_ok=True); OUT.mkdir(exist_ok=True)
    jobs, log = [], []
    for c in sherlock_contests(raw):
        why = refused(c["slug"] + " " + c["title"], c["end"])
        if why: log.append({"platform": "Sherlock", "contest": c["slug"], "end": c["end"], "action": "refused", "reason": why}); continue
        jobs.append((sherlock_one, c))
    for c in c4_contests():
        why = refused(c["slug"], c["end"])
        if why: log.append({"platform": "Code4rena", "contest": c["slug"], "end": c["end"], "action": "refused", "reason": why}); continue
        jobs.append((c4_one, c))
    rows = []
    with CF.ThreadPoolExecutor(int(os.environ.get("REJ_THREADS", "6"))) as ex:
        futs = {ex.submit(fn, c, raw): c for fn, c in jobs}
        for i, fu in enumerate(CF.as_completed(futs)):
            try: rs, lg = fu.result()
            except Exception as e: rs, lg = [], {"contest": futs[fu].get("slug"), "action": f"error {e}"}
            rows += rs; log.append(lg)
            if i % 20 == 0: print(i, len(jobs), len(rows), flush=True)
    with open(OUT / "raw-rows.jsonl", "w") as f:
        for r in sorted(rows, key=lambda r: (r["platform"], r["contest"], r["issue"])): f.write(json.dumps(r) + "\n")
    with open(OUT / "fetch-log.jsonl", "w") as f:
        for l in sorted(log, key=lambda l: (l.get("platform", ""), l.get("contest") or "")): f.write(json.dumps(l) + "\n")
    print("rows", len(rows))

if __name__ == "__main__":
    if sys.argv[1] == "fetch": fetch(*sys.argv[2:])
    else:
        from rejected_reasons import build
        build()
