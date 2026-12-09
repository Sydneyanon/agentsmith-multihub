"""Build the offline judge exam (fixed item set, answer key, split by contest) from data already in the repository.

  python3 hunt-engine/judge-exam/build_exam.py            # writes exam.jsonl, key.jsonl, split.json, BUILD-REPORT.json
  python3 hunt-engine/judge-exam/build_exam.py --check    # rebuilds in memory, compares with the files on disk, runs the leak check

Reads only (no network, no bulk build scripts, nothing written outside this folder):
  hunt-library/findings-v2/findings.jsonl        accepted H/M (Code4rena, Sherlock) and rejected Sherlock submissions:
                                                 title + first paragraph, verdict, final severity, source URL
  hunt-engine/report-study/MANIFEST.jsonl        claimed vs final severity of studied Sherlock issues (key only)
  hunt-engine/report-study/judge-coded.json      coded judge comments and escalations, by issue URL (key only)
  hunt-library/holdout/HOLDOUT.json              every contest it names is excluded
  hunt-engine/RULES-CURRENT.json, hunt-engine/rule-proposals/*/PROPOSAL.json   tuned_on lists -> dev split
  hunt-engine/practice/grades/                   contests our practice runs used -> dev split
The exam inputs (exam.jsonl) never carry the verdict, the severity, the judge's words, the finder count, the payout,
the contest name or the source URL; those live only in key.jsonl. See README.md and PREREG.md."""
import hashlib, json, random, re, sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
HE = HERE.parent
ROOT = HE.parent
LIB = ROOT / "hunt-library"

SEED = 20261209
STUDY_LINE = "2025-12-31"            # exam contests ended on or before this day
DEV_SHARE = 0.30                     # share of the contests not forced to dev that go to dev (hash of seed + contest)
CORE_CAP = 8                         # core stratum: at most this many accepted AND this many rejected per contest
RECENT_PER_CELL = 15                 # recent stratum: accepted items per (platform, year) cell
RECENT_PER_CONTEST = 2               # recent stratum: at most this many per contest
TITLE_MAX, BODY_MAX = 200, 400       # every item is cut to the same lengths (rejected rows were stored at 400 chars)
MIN_BODY_WORDS, MIN_TITLE_WORDS = 15, 3

SOURCES = {
    "findings": LIB / "findings-v2/findings.jsonl",
    "manifest": HE / "report-study/MANIFEST.jsonl",
    "judge_coded": HE / "report-study/judge-coded.json",
    "holdout": LIB / "holdout/HOLDOUT.json",
    "rules_current": HE / "RULES-CURRENT.json",
}

# Excluded by the exam's rules: two contests used as tests earlier, any name containing "usx", and every contest that
# hunt-library/holdout/HOLDOUT.json names (hold-out list, considered-and-excluded, never-scoring), protocol neighbours
# included (Revert v4lend -> revert; Morpho Midnight -> midnight, vault-v2). Whole-word match on the contest name.
EXCLUDED_SUBSTRINGS = ["2024-02-althea-liquid-infrastructure", "2024-10-ramses-exchange", "althea-liquid", "ramses-exchange", "usx"]
HOLDOUT_WORDS = ["tare", "v4lend", "revert", "midnight", "vault-v2", "royco", "metric", "dreusd", "dre-app", "dre",
                 "k2", "jupiter", "xrp", "olas", "autonolas", "brix", "megapot", "morpho"]
# Contests our practice runs used (hunt-engine/practice/grades/*): their answers were opened and rules v3/v4 were
# fitted on some of them (VALIDITY-GATE.md v4), so they can only ever be dev.
PRACTICE_WORDS = ["karak", "wildcat", "munchables", "loopfi", "basin", "cap", "monetrix", "pump-science", "pump",
                  "woofi", "coded-estate", "mantra", "k2"]

# ---------------------------------------------------------------- leak check vocabulary
INPUT_KEYS = {"id", "platform", "year", "title", "body"}
KEY_ONLY_FIELDS = {"bug_class", "outcome", "valid", "severity_final", "severity_claimed", "reason_class", "judge_reasons",
                   "judge_quote", "escalation", "source_url", "finding_id", "contest", "end_date", "n_finders",
                   "payout", "duplicates", "split", "stratum"}
OUTCOME_RE = re.compile("|".join([
    r"\binvalid(?:ated|ate|ity)?\b", r"\bvalid (?:issue|finding|submission|report|medium|high)\b",
    r"\bduplicates?\b", r"\bdup(?:e|ed)? of\b", r"\bescalat\w*", r"\bjudg(?:e|es|ed|ing|ment)\b", r"\bsponsor\w*",
    r"\bdisputed\b", r"\backnowledged\b", r"\bwon'?t fix\b", r"\blow ?/ ?info\b", r"\binformational\b",
    r"\bQA\b", r"\bdowngrad\w*", r"\bseverity (?:was |is )?(?:upgraded|downgraded|changed|increased|decreased)\b",
    r"\bfound by\b", r"\balso found\b", r"\bsubmitted by\b", r"\bsource:", r"#\s*issue\b", r"\bissue [HM]-\d+",
    r"\bpayout\b", r"\bawarded\b", r"\bsatisfactory\b", r"\bselected for (?:the )?report\b", r"\bout of scope\b",
    r"\b(?:high|medium|low|critical)[- ](?:severity|risk)\b", r"\bseverity\s*[:=]\s*(?:high|medium|low|critical)\b",
    r"\b[HML]-\d{1,3}\b", r"\[(?:H|M|L)\]", r"\b[A-Z]{2,8}-[HM]-?\d{1,3}\b", r"\[[HM]-?\d{1,3}\]",
]), re.I)
# Words a judge uses to state an outcome; any of them found in that item's recorded judge comment must not be in its input.
OUTCOME_VOCAB = {"valid", "invalid", "invalidate", "invalidated", "duplicate", "duplicates", "escalation", "escalations",
                 "accept", "accepted", "reject", "rejected", "downgrade", "downgraded", "upgrade", "upgraded", "qa",
                 "informational", "low", "medium", "high", "severity", "sustained", "satisfactory", "award", "awarded"}
HEADING_RE = re.compile(r"(^|\s)#{1,6}\s")
LEADING_LABEL = re.compile(r"^\s*(?:\[?\s*(?:[HML]|high|medium|low)\s*-?\s*\d{0,3}\s*\]?\s*[:.)\-]\s*|[HML]-\d{1,3}\s+)", re.I)


def norm(s):
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def name_part(slug):
    return re.sub(r"^\d{4}-\d{2}-", "", (slug or "").lower())


def word_in(word, name):
    return re.search(rf"(^|[^a-z0-9]){re.escape(word)}([^a-z0-9]|$)", name.lower()) is not None


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def excluded_reason(contest):
    n = (contest or "").lower()
    for w in EXCLUDED_SUBSTRINGS:
        if w in n: return f"excluded ({w})"
    for w in HOLDOUT_WORDS:
        if word_in(w, n): return f"named in HOLDOUT.json or its neighbour ({w})"
    return None


def tuned_on_names(rules=None, proposals=None):
    """Every tuned_on entry of the registered candidate and of every rule proposal folder."""
    out = set()
    rules = rules if rules is not None else json.loads(SOURCES["rules_current"].read_text())
    for t in ((rules.get("candidate") or {}).get("tuned_on") or []): out.add(t)
    for p in (proposals if proposals is not None else sorted((HE / "rule-proposals").glob("*/PROPOSAL.json"))):
        d = json.loads(Path(p).read_text()) if not isinstance(p, dict) else p
        for t in d.get("tuned_on") or []: out.add(t)
    # "none: outside source" entries name no contest
    return sorted(t for t in out if not t.lower().startswith("none"))


def forced_dev_reason(contest, tuned):
    """A contest goes to dev when a rule proposal was tuned on it (name match, conservative: the protocol name part of a
    tuned_on entry is a prefix of this contest's name part, whatever the month; exact match for names under 4 letters)
    or when one of our practice runs used it."""
    np_ = norm(name_part(contest))
    for t in tuned:
        tn = norm(name_part(t))
        if not tn: continue
        if (len(tn) >= 4 and np_.startswith(tn)) or np_ == tn or norm(t) == norm(contest):
            return f"tuned_on: {t}"
    for w in PRACTICE_WORDS:
        if word_in(w, name_part(contest)): return f"practice run contest ({w})"
    return None


def hash_unit(*parts):
    h = hashlib.sha256(":".join(str(p) for p in parts).encode()).hexdigest()
    return int(h[:12], 16) / float(16 ** 12)


def assign_split(contests, tuned, seed=SEED, dev_share=DEV_SHARE):
    """Fixed split by contest: forced dev first, the rest by a seeded hash of the contest name (stable when the set of
    contests changes)."""
    split, forced = {}, {}
    for c in sorted(contests):
        why = forced_dev_reason(c, tuned)
        if why: split[c] = "dev"; forced[c] = why
        else: split[c] = "dev" if hash_unit(seed, "split", c) < dev_share else "test"
    return split, forced


# ---------------------------------------------------------------- loading
def judging_repo(url):
    m = re.search(r"sherlock-audit/([^/]+?)-judging(?:/issues/(\d+))?", url or "")
    return (m.group(1), int(m.group(2)) if m.group(2) else None) if m else (None, None)


def load_rows():
    rows = [json.loads(l) for l in SOURCES["findings"].read_text().splitlines() if l.strip()]
    acc_end = {}
    for r in rows:
        if r["verdict"] == "accepted" and r["platform"] == "Sherlock":
            repo, _ = judging_repo(r.get("source_url"))
            if repo and r.get("contest_end_date"): acc_end[repo] = max(acc_end.get(repo, ""), r["contest_end_date"])
    return rows, acc_end


def load_side_info():
    man = {}
    for l in SOURCES["manifest"].read_text().splitlines():
        if not l.strip(): continue
        m = json.loads(l)
        if m["platform"] != "Sherlock": continue
        repo, issue = judging_repo(m["url"])
        if repo and issue: man[(repo, issue)] = m
    coded = defaultdict(list)
    for c in json.loads(SOURCES["judge_coded"].read_text()):
        repo, issue = judging_repo(c.get("url"))
        if repo and issue: coded[(repo, issue)].append(c)
    return man, coded


def reason_class(outcome, sev_final, man, coded):
    """What the real judge's record says about this item (key only). Rejected items carry no recorded reason: the
    library keeps only the submission, not the judge's comment (comments on invalid issues are on GitHub issue pages)."""
    if outcome == "rejected": return "rejected:reason-not-recorded"
    for c in coded:
        if c["kind"] == "sherlock-escalation" and c.get("asks") == "invalidate_issue" and c.get("decision") == "rejected":
            arg = (c.get("arguments") or ["other"])[0]
            return f"accepted:survived-invalidation-escalation:{arg}"
    for c in coded:
        if c["kind"] == "sherlock-escalation" and c.get("asks") == "downgrade_severity":
            return f"accepted:downgrade-escalation-{c.get('decision')}"
    if man and man.get("severity_claimed") == "High" and sev_final == "Medium": return "accepted:claimed-high-paid-medium"
    for c in coded:
        if c["kind"] == "sherlock-escalation" and c.get("asks") == "add_as_duplicate_or_make_valid" and c.get("decision") == "accepted":
            return "accepted:made-valid-on-escalation"
    if coded: return "accepted:judge-comment-recorded"
    return "accepted:no-recorded-challenge"


URL_RE = re.compile(r"https?://[^\s)\]>'\"]+")


def redact_links(s):
    """Links name the contest repository (and so the contest); keep only the file and line anchor."""
    def sub(m):
        u = m.group(0).rstrip(".,;:")
        tail = u.rsplit("/", 1)[-1] if "/blob/" in u or "/tree/" in u else ""
        return f"<link {tail}>" if tail else "<link>"
    return URL_RE.sub(sub, s)


def make_text(r):
    """Same treatment for every item: cut the stored title and first paragraph to the same budget (rejected rows were
    stored at 400 characters), then replace links by their file anchor."""
    title = clean(r.get("title"))
    title = LEADING_LABEL.sub("", title, count=1).strip()
    body = clean(r.get("summary"))
    return redact_links(title[:TITLE_MAX]).strip(), redact_links(body[:BODY_MAX]).strip()


def leak_hits(text):
    return sorted({m.group(0).lower() for m in OUTCOME_RE.finditer(text or "")})


def eligible(r, contest, end):
    """(ok, reason) for one library row."""
    if r.get("v1_pattern_basis") == "hand-tagged (v1)":
        return False, "v1 hand-tagged row: its summary is our own promise text, not the submission"
    if not end or end > STUDY_LINE: return False, "contest end date unknown or after the study line"
    why = excluded_reason(contest)
    if why: return False, why
    if r["verdict"] == "accepted" and r.get("severity") not in ("High", "Medium"): return False, "accepted row without High/Medium"
    title, body = make_text(r)
    if len(title.split()) < MIN_TITLE_WORDS: return False, "title too short"
    if len(body.split()) < MIN_BODY_WORDS: return False, "body too short (under 15 words)"
    if norm(body).startswith(norm(title)) and len(body) - len(title) < 60: return False, "body only repeats the title"
    if HEADING_RE.search(body) or HEADING_RE.search(title):
        return False, "markdown headings in the text (the loader fell back to the file head: handle and labels)"
    if leak_hits(title + " " + body): return False, "outcome or label words in the text"
    return True, ""


def build(seed=SEED):
    rows, acc_end = load_rows()
    man, coded = load_side_info()
    rules = json.loads(SOURCES["rules_current"].read_text())
    tuned = tuned_on_names(rules)
    drop = Counter()
    cands = []
    for r in rows:
        plat = r["platform"]
        if plat == "Sherlock":
            repo, issue = judging_repo(r.get("source_url"))
            contest = repo or r["contest"]
            if r["verdict"] == "rejected":
                contest, issue = r["contest"], None
                # rejected rows carry no end date: take the linked accepted rows' end date; an unlinked repo is dated by
                # its start month (all are 2022-09 .. 2023-04, so they ended long before the study line)
                end = acc_end.get(contest) or (contest[:7] + "-28" if re.match(r"\d{4}-\d{2}-", contest) else None)
                end_src = "linked accepted rows" if contest in acc_end else "judging repo start month (no accepted rows linked)"
            else:
                end, end_src = r.get("contest_end_date"), "library row"
        else:
            contest, issue, end, end_src = r["contest"], None, r.get("contest_end_date"), "library row"
        ok, why = eligible(r, contest, end)
        if not ok: drop[(r["verdict"], why)] += 1; continue
        title, body = make_text(r)
        outcome = "valid" if r["verdict"] == "accepted" else "rejected"
        m = man.get((contest, issue)) if plat == "Sherlock" and issue else None
        cs = coded.get((contest, issue), []) if plat == "Sherlock" and issue else []
        sev_claimed = (m or {}).get("severity_claimed") if outcome == "valid" else (r.get("severity") if r.get("severity") in ("High", "Medium") else None)
        cands.append({
            "platform": plat, "contest": contest, "end_date": end, "end_date_source": end_src, "year": int(end[:4]),
            "outcome": outcome, "severity_final": r.get("severity") if outcome == "valid" else None,
            "severity_claimed": sev_claimed,
            "severity_claimed_source": ("report-study MANIFEST" if m and outcome == "valid" else
                                        "first 300 chars of the rejected file (library loader heuristic)" if sev_claimed else None),
            "reason_class": reason_class(outcome, r.get("severity"), m, cs),
            "judge_reasons": sorted({x for c in cs for x in (c.get("reasons") or c.get("judge_reason") or [])}),
            "judge_quote": " | ".join(q for q in ((c.get("quote") or c.get("judge_quote") or "") for c in cs) if q) or None,
            "escalation": [{k: c.get(k) for k in ("asks", "arguments", "decision")} for c in cs if c["kind"] == "sherlock-escalation"] or None,
            "bug_class": r.get("bug_class"),
            "finding_id": r.get("finding_id"), "source_url": r.get("source_url"), "n_finders": r.get("n_finders"),
            "title": title, "body": body,
        })
    # one item per (contest, title) and per body text
    seen_t, seen_b, uniq = set(), set(), []
    rng = random.Random(seed)
    rng.shuffle(cands)
    cands.sort(key=lambda c: (c["contest"], c["outcome"]))       # stable: within a group the seeded order is kept
    for c in cands:
        kt, kb = (c["contest"], norm(c["title"])), norm(c["body"])
        if kt in seen_t or kb in seen_b: drop[(c["outcome"], "duplicate title in contest or duplicate body")] += 1; continue
        seen_t.add(kt); seen_b.add(kb); uniq.append(c)
    by_contest = defaultdict(lambda: {"valid": [], "rejected": []})
    for c in uniq: by_contest[c["contest"]][c["outcome"]].append(c)
    split, forced = assign_split(by_contest.keys(), tuned, seed)

    items = []
    # core stratum: Sherlock contests that have both accepted and rejected submissions; same number of each per contest
    core_contests = sorted(k for k, v in by_contest.items() if v["valid"] and v["rejected"] and v["valid"][0]["platform"] == "Sherlock")
    for k in core_contests:
        n = min(CORE_CAP, len(by_contest[k]["valid"]), len(by_contest[k]["rejected"]))
        for side in ("valid", "rejected"):
            for c in by_contest[k][side][:n]: items.append(dict(c, stratum="core-balanced"))
    # recent stratum: accepted only (no rejected texts exist in the repo for these), per platform x year, a few per contest
    used = {k for k in core_contests}
    cells = defaultdict(list)
    for k, v in by_contest.items():
        if k in used or not v["valid"]: continue
        for c in v["valid"][:RECENT_PER_CONTEST]: cells[(c["platform"], c["year"])].append(c)
    for cell in sorted(cells):
        pool = sorted(cells[cell], key=lambda c: hash_unit(seed, "recent", c["contest"], c["title"]))
        per = Counter(); take = []
        for c in pool:
            if len(take) >= RECENT_PER_CELL: break
            if per[c["contest"]] >= RECENT_PER_CONTEST: continue
            per[c["contest"]] += 1; take.append(c)
        for c in take: items.append(dict(c, stratum="valid-only"))
    # judge-record stratum: every other eligible accepted item whose real judging left a record in the report study
    # (escalation, coded judge comment, claimed High paid Medium). These are the only items with a judge's reason;
    # every one of their contests is in RC-20261209-judge-reasons' tuned_on, so they are all dev by rule.
    chosen = {(c["contest"], c["title"]) for c in items}
    for c in uniq:
        if (c["contest"], c["title"]) in chosen or c["outcome"] != "valid" or c["reason_class"] == "accepted:no-recorded-challenge": continue
        items.append(dict(c, stratum="judge-record"))
    # rejected-only contests (no accepted row linked) are left out: they would add rejected items with no matched
    # accepted ones from the same contest

    # opaque ids in a seeded order that says nothing about contest or outcome
    rng2 = random.Random(f"{seed}:ids")
    rng2.shuffle(items)
    exam, key = [], []
    for i, c in enumerate(items, 1):
        iid = f"JX{i:04d}"
        c["split"] = split[c["contest"]]
        exam.append({"id": iid, "platform": c["platform"], "year": c["year"], "title": c["title"], "body": c["body"]})
        k = {kk: vv for kk, vv in c.items() if kk not in ("title", "body")}
        k["id"] = iid; k["text_sha256"] = hashlib.sha256((c["title"] + "\n" + c["body"]).encode()).hexdigest()
        key.append(k)
    split_doc = {
        "seed": seed, "rule": f"split by contest; forced dev = any contest named in a rule proposal's tuned_on (protocol-name prefix match, any month) or used by a practice run; the rest dev when sha256('{seed}:split:<contest>') < {DEV_SHARE}, else test",
        "tuned_on_names": tuned, "forced_dev": forced,
        "dev": sorted(k for k, v in split.items() if v == "dev"), "test": sorted(k for k, v in split.items() if v == "test"),
        "item_ids": {s: sorted(k["id"] for k in key if k["split"] == s) for s in ("dev", "test")},
    }
    report = {"dropped": {f"{a} | {b}": n for (a, b), n in sorted(drop.items())}, "eligible_after_dedupe": len(uniq),
              "core_contests": core_contests}
    return exam, key, split_doc, report


# ---------------------------------------------------------------- leak check
def leak_check(exam, key):
    """Return a list of problems (empty = clean). Fails on: an input field that is not allowed, a key-only field name in
    an input, ids that do not pair up, an outcome or label word in the input text, any outcome word from the item's
    recorded judge comment in its input, or a key value (contest slug, source URL, H/M finding id) in its input."""
    probs = []
    kid = {k["id"]: k for k in key}
    if len(kid) != len(key): probs.append("duplicate ids in key")
    ids = [e.get("id") for e in exam]
    if len(set(ids)) != len(ids): probs.append("duplicate ids in exam")
    if set(ids) != set(kid): probs.append("exam and key ids differ")
    for e in exam:
        extra = set(e) - INPUT_KEYS
        if extra: probs.append(f"{e.get('id')}: input fields not allowed: {sorted(extra)}")
        bad = set(e) & KEY_ONLY_FIELDS
        if bad: probs.append(f"{e.get('id')}: key field in input: {sorted(bad)}")
        text = " ".join(str(e.get(f) or "") for f in ("title", "body"))
        hits = leak_hits(text)
        if hits: probs.append(f"{e.get('id')}: outcome or label words in input: {hits}")
        k = kid.get(e.get("id"))
        if not k: continue
        low = text.lower()
        for f in ("contest", "source_url"):
            v = (k.get(f) or "").lower()
            if v and v in low: probs.append(f"{e['id']}: key value {f} in input")
        fid = k.get("finding_id") or ""
        if re.fullmatch(r"[HM]-\d+", fid) and re.search(rf"\b{re.escape(fid)}\b", text, re.I):
            probs.append(f"{e['id']}: finding id in input")
        if k.get("judge_quote"):
            jw = {w for w in re.findall(r"[a-z]+", k["judge_quote"].lower())} & OUTCOME_VOCAB
            tw = set(re.findall(r"[a-z]+", low))
            both = sorted(jw & tw)
            if both: probs.append(f"{e['id']}: outcome words from the judge's comment in input: {both}")
        for f in ("outcome", "severity_final"):
            if f in e: probs.append(f"{e['id']}: {f} in input")
    return probs


def surface_cues(exam, key):
    """Text features a judge could use without judging the bug (core stratum, valid vs rejected)."""
    kid = {k["id"]: k for k in key}; out = {}
    for oc in ("valid", "rejected"):
        xs = [e for e in exam if kid[e["id"]]["stratum"] == "core-balanced" and kid[e["id"]]["outcome"] == oc]
        if not xs: continue
        L = sorted(len(e["body"]) for e in xs); T = sorted(len(e["title"]) for e in xs)
        out[oc] = {"n": len(xs), "median_body_chars": L[len(L) // 2], "median_title_chars": T[len(T) // 2],
                   "share_body_at_cut": round(sum(len(e["body"]) >= BODY_MAX - 5 for e in xs) / len(xs), 3),
                   "share_with_backticks": round(sum("`" in e["body"] for e in xs) / len(xs), 3),
                   "share_with_link": round(sum("<link" in e["body"] for e in xs) / len(xs), 3)}
    return out


def summarise(exam, key, split_doc, report):
    def tab(keyf):
        t = defaultdict(Counter)
        for k in key: t[keyf(k)][k["outcome"] if k["outcome"] == "rejected" else f"valid-{k['severity_final']}"] += 1
        return {str(a): dict(b) for a, b in sorted(t.items(), key=lambda x: str(x[0]))}
    return {
        "items": len(key), "contests": len({k["contest"] for k in key}),
        "by_outcome": dict(Counter(k["outcome"] if k["outcome"] == "rejected" else f"valid-{k['severity_final']}" for k in key)),
        "by_split": tab(lambda k: k["split"]), "by_stratum": tab(lambda k: k["stratum"]),
        "by_platform_year": tab(lambda k: f"{k['platform']} {k['year']}"),
        "by_split_stratum": tab(lambda k: f"{k['split']} / {k['stratum']}"),
        "by_reason_class": dict(Counter(k["reason_class"] for k in key)),
        "contests_by_split": {s: len({k["contest"] for k in key if k["split"] == s}) for s in ("dev", "test")},
        "split_contests_total": {s: len(split_doc[s]) for s in ("dev", "test")},
        "forced_dev_in_exam": sorted({k["contest"] for k in key if k["contest"] in split_doc["forced_dev"]}),
        "sources_sha256": {n: sha(p) for n, p in SOURCES.items()},
        "proposal_files_sha256": {str(p.relative_to(ROOT)): sha(p) for p in sorted((HE / "rule-proposals").glob("*/PROPOSAL.json"))},
        "surface_cues_core": surface_cues(exam, key),
        "build": report, "seed": SEED,
        "params": {"CORE_CAP": CORE_CAP, "RECENT_PER_CELL": RECENT_PER_CELL, "RECENT_PER_CONTEST": RECENT_PER_CONTEST,
                   "TITLE_MAX": TITLE_MAX, "BODY_MAX": BODY_MAX, "DEV_SHARE": DEV_SHARE, "STUDY_LINE": STUDY_LINE},
    }


def dumps_jsonl(rows):
    return "".join(json.dumps(r, sort_keys=True, ensure_ascii=False) + "\n" for r in rows)


def main(argv):
    exam, key, split_doc, report = build()
    probs = leak_check(exam, key)
    if probs:
        print("LEAK CHECK FAILED:"); [print("  " + p) for p in probs[:50]]
        return 1
    files = {"exam.jsonl": dumps_jsonl(exam), "key.jsonl": dumps_jsonl(key),
             "split.json": json.dumps(split_doc, indent=1, sort_keys=True) + "\n"}
    if "--check" in argv:
        diff = [n for n, t in files.items() if not (HERE / n).exists() or (HERE / n).read_text() != t]
        print("leak check: clean"); print("on-disk files match a fresh build" if not diff else f"DIFFER from a fresh build: {diff}")
        return 0 if not diff else 1
    frozen = HERE / "PREREG-HASHES.json"
    if frozen.exists() and "--force-new-version" not in argv:
        print(f"REFUSED: the exam is frozen ({frozen.name} exists). A rebuild is a new exam version: build it in a new folder.")
        return 1
    for n, t in files.items(): (HERE / n).write_text(t)
    summ = summarise(exam, key, split_doc, report)
    summ["files_sha256"] = {n: hashlib.sha256(t.encode()).hexdigest() for n, t in files.items()}
    (HERE / "BUILD-REPORT.json").write_text(json.dumps(summ, indent=1, sort_keys=True) + "\n")
    print(json.dumps({k: summ[k] for k in ("items", "contests", "by_outcome", "by_split", "by_stratum", "contests_by_split")}, indent=1))
    print("leak check: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
