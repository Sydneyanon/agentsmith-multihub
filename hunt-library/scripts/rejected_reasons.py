"""Build stage of the rejected library (called by build_rejected.py build).

raw-rows.jsonl -> rejected/rejected.jsonl + rejected/SUMMARY.md
Reason code: a keyword pass over the judge's quoted words first; rows the keywords cannot place get the label a
reviewer gave in rejected/reason-by-review.jsonl (one JSON per line: platform, contest, issue, reason_code, note).
Rows with no judge text in any public git copy get "not-public": the outcome is known, the reason is not."""
import json, re, collections, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bug_classes as BC
LIB = Path(__file__).resolve().parent.parent; OUT = LIB / "rejected"
CAP = 15          # per contest: keeps the rejected side about the size of the accepted library (7.6k), so neighbour counts are not swamped
CAP_OTHER = 40    # non-Solidity contests are few; keep more of each

CODES = [  # (code, plain words, regex over the judge's words); first match wins, so the specific ones come first
 ("known-issue", "already known: listed in the README, a prior audit or the bot report", r"known issue|known-issue|acknowledged in|previous audit|prior audit|bot report|publicly known|already (known|reported|disclosed)|4naly3er|winning bot"),
 ("out-of-scope", "out of scope: the code, chain or token is not in scope", r"out of scope|\bOOS\b|not in scope|outside (the )?scope|scope (doesn't|does not)|not (part of|included in) the scope"),
 ("admin-trusted", "needs a trusted admin / owner / keeper to act wrongly", r"admin|malicious owner|owner (is|are) trusted|governance|trusted|privileged|multisig|restricted role|onlyOwner|input validation"),
 ("user-error", "the user hurts only themself (wrong input, careless action)", r"user (error|mistake)|user'?s? (own )?(fault|mistake)|own fault|careless|shoot (themselves|yourself)|wrong input|user input"),
 ("intended-design", "works as intended / a design choice the sponsor accepts", r"intended|by design|design (choice|decision)|expected behaviou?r|working as (intended|expected)|desired behaviou?r|sponsor (confirmed|said|clarified)"),
 ("unrealistic-precondition", "needs an unrealistic or very unlikely setup", r"likelihood (is )?(very )?low|low likelihood|unrealistic|unlikely|improbable|extreme|edge case|far[- ]fetched|speculative|hypothetical|would never|highly specific|not realistic|external condition"),
 ("duplicate-of-invalid", "a duplicate of a report that was itself invalid", r"dup(licate)? of (an )?invalid|same (reason|reasons) as|invalid for the same|duplicate of #\d+ which is invalid|grouped with invalid"),
 ("insufficient-proof", "not shown well enough: no PoC, vague, incoherent", r"insufficient|no (poc|proof)|lack(s|ing)? (of )?(a )?(poc|proof|detail|explanation)|not (proven|proved|demonstrated)|vague|incoherent|not coherent|doesn't (explain|show|prove)|does not (explain|show|prove)|didn'?t (explain|show|prove)|incomplete"),
 ("wrong-does-not-reproduce", "the claim is wrong: the code does not behave that way", r"incorrect|wrong|not true|false positive|doesn'?t (work|hold|happen)|does not (work|hold|happen|reproduce)|cannot happen|can'?t happen|is checked|already (checked|handled|prevented|protected)|reverts? (before|anyway)|not (possible|exploitable)|mistaken|misunderst|not an issue|isn'?t an issue|non-issue|not a bug"),
 ("limited-impact", "real but limited: loss bounded, conditional or needs specific state (Medium, not High)", r"not (directly|direct(ly)?) at risk|not at direct risk|indirect|limited|constrain|condition|specific (state|circumstances)|requires? (certain|specific)|not (direct|immediate)|bounded|external (factor|condition)|only (affects|impacts|in)|partial|doesn'?t (profit|steal)|no (profit|direct loss)|griefing|temporar"),
 ("low-severity", "real but too small: dust, gas, minor loss, QA-level", r"\blow\b|low[- ]severity|\bQA\b|informational|dust|negligible|minor|gas|rounding|small (amount|loss)|decreased severity|downgrad|non-critical|griefing"),
 ("no-impact-shown", "no loss of funds or broken core function shown", r"no (real |significant |material )?impact|impact is (not|missing)|no (loss|funds at risk|harm)|not (harmful|impactful)|doesn'?t (cause|lead to)|does not (cause|lead to)"),
]
CODE_IDS = [c[0] for c in CODES] + ["not-stated", "not-public"]
PLAIN = {c[0]: c[1] for c in CODES}; PLAIN["not-public"] = "outcome known, judge's reason not in any public git copy"
PLAIN["not-stated"] = "judge's words are public but give no reason (grouping, thanks, restating the bug)"
RX = [(c[0], re.compile(c[2], re.I)) for c in CODES]

NO_REASON = re.compile(r"^\s*(decreased|increased) (the )?severity to \w+( and commented)?\s*:?\s*$", re.I)
def keyword_code(q, kind="rejected"):
    order = RX if kind == "rejected" else sorted(RX, key=lambda x: x[0] not in ("limited-impact", "unrealistic-precondition"))   # a downgrade is about how big, not whether
    for cid, rx in order:
        if rx.search(q or ""): return cid
    return None

def norm(t): return re.sub(r"[^a-z0-9]+", "", (t or "").lower())[:70]

def build():
    allraw = [json.loads(l) for l in open(OUT / "raw-rows.jsonl")]
    raw = [r for r in allraw if r.get("kind", "rejected") == "rejected"]
    dg = [r for r in allraw if r.get("kind") == "downgraded-h-to-m"]
    rv = {}
    p = OUT / "reason-by-review.jsonl"
    if p.exists():
        for l in open(p):
            x = json.loads(l); rv[(x.get("kind", "rejected"), x["platform"], x["contest"], int(x["issue"]))] = x
    by = collections.defaultdict(list)
    for r in raw: by[(r["platform"], r["contest"])].append(r)
    rows = []
    for k, rs in by.items():
        seen, keep = set(), []
        rs = [r for r in rs if r["claimed_severity"] not in ("Low", "Informational")]       # only claims made as High / Medium (or unstated)
        rs.sort(key=lambda r: (r["judge_quote"] is None, r["claimed_severity"] not in ("High", "Medium"), -len(r.get("claim") or ""), r["issue"]))
        cap = CAP if all(r.get("language") in ("Solidity", "unknown", None) for r in rs) else CAP_OTHER
        for r in rs:
            t = norm(r["title"])
            if r["judge_quote"] is None and (t in seen or len(keep) >= cap or len(t) < 8): continue
            seen.add(t); keep.append(r)
        rows += keep
    for r in rows + dg:
        q = r.get("judge_quote")
        if not q: r["reason_code"], r["reason_basis"] = "not-public", "no judge text in public git"
        elif NO_REASON.match(q) or len(q) < 20: r["reason_code"], r["reason_basis"] = "not-public", "judge changed the severity without a written reason"
        else:
            kc = keyword_code(q, r.get("kind", "rejected"))
            x = rv.get((r.get("kind", "rejected"), r["platform"], r["contest"], int(r["issue"])))
            if kc: r["reason_code"], r["reason_basis"] = kc, "keyword pass over the judge's words"
            elif x and x.get("reason_code") in CODE_IDS: r["reason_code"], r["reason_basis"] = x["reason_code"], "reviewer pass over the judge's words (Opus)"
            else: r["reason_code"], r["reason_basis"] = "unclassified", "judge text present, not yet classified"
        cl = BC.classify((r.get("title") or "") * 2 + " " + (r.get("claim") or ""))
        r["bug_class"], r["bug_classes"] = cl[0], cl[:4]
    keys = ["kind", "platform", "contest", "contest_end_date", "language", "issue", "title", "claim", "claimed_severity", "final_outcome", "reason_code", "reason_basis",
            "judge_quote", "judge", "bug_class", "bug_classes", "source_url"]
    rows.sort(key=lambda r: (r["platform"], r["contest"], r["issue"]))
    with open(OUT / "rejected.jsonl", "w") as f:
        for r in rows: f.write(json.dumps({k: r.get(k) for k in keys}) + "\n")
    dg.sort(key=lambda r: (r["platform"], r["contest"], r["issue"]))
    with open(OUT / "downgraded-high-to-medium.jsonl", "w") as f:
        for r in dg: f.write(json.dumps({k: r.get(k) for k in keys}) + "\n")
    summary(rows, raw, dg)

def summary(rows, raw, dg):
    log = [json.loads(l) for l in open(OUT / "fetch-log.jsonl")] if (OUT / "fetch-log.jsonl").exists() else []
    C = collections.Counter
    L = ["# Rejected submissions library", "",
         "Submissions claimed as High or Medium in past audit contests that did **not** end as High or Medium, with the judge's own words wherever a public git copy holds them. "
         "Built by `scripts/build_rejected.py` (fetch, then build). Study line: contests ended on or before 2025-12-31; hold-out, excluded, reserved and practice contests refused (list below).", ""]
    jq = [r for r in rows if r["judge_quote"]]
    L += [f"- Rows: **{len(rows)}** from **{len(set((r['platform'], r['contest']) for r in rows))}** contests (raw rows before the per-contest cap and title de-duplication: {len(raw)}).",
          f"- Rows with the judge's words quoted: **{len(jq)}**; rows whose reason is not public: **{sum(r['reason_code'] == 'not-public' for r in rows)}**.",
          f"- Reason code basis: keyword pass {sum('keyword' in r['reason_basis'] for r in rows)}, reviewer pass {sum('reviewer' in r['reason_basis'] for r in rows)}, unclassified {sum(r['reason_code'] == 'unclassified' for r in rows)}, not public {sum(r['reason_code'] == 'not-public' for r in rows)}.",
          "- Bug class: keyword taxonomy (`scripts/bug_classes.py`) over title and claim, same as the accepted library. A sort order, not a verified label.",
          "- **What this is not.** For most rows the judge's decision and reason live in GitHub issue labels and comments (both platforms) or on Sherlock's judging pages. "
          "Those were not reachable from this environment (the proxy refuses GitHub issue pages and the API for unattached repositories), so the outcome comes from the repo layout "
          "(Sherlock: invalid / low folders, or families missing from the report; Code4rena: High/Medium submissions whose issue is not linked from any High/Medium of the report), "
          "and the reason only from the escalation threads in Sherlock READMEs and the judge comments in Code4rena reports. Code4rena's 'not High/Medium' lumps invalid, unsatisfactory and downgraded-to-QA together.", ""]
    def table(title, key):
        nonlocal L
        L += [f"## By {title}", "", "| " + title + " | Sherlock | Code4rena | Total |", "|---|---|---|---|"]
        cs = C((r[key], r["platform"]) for r in rows); ks = C(r[key] for r in rows)
        for k, n in ks.most_common(): L.append(f"| {PLAIN.get(k, k) if key == 'reason_code' else k} {'(`' + k + '`)' if key == 'reason_code' else ''} | {cs[(k, 'Sherlock')]} | {cs[(k, 'Code4rena')]} | {n} |")
        L.append("")
    L += ["## By platform", "", "| Platform | Rows | Contests | Judge quoted |", "|---|---|---|---|"]
    for p in ("Sherlock", "Code4rena"):
        pr = [r for r in rows if r["platform"] == p]
        L.append(f"| {p} | {len(pr)} | {len(set(r['contest'] for r in pr))} | {sum(1 for r in pr if r['judge_quote'])} |")
    L.append("")
    table("language", "language"); table("final outcome", "final_outcome"); table("reason code", "reason_code")
    L += ["## By bug class", "", "| Bug class | Sherlock | Code4rena | Total |", "|---|---|---|---|"]
    cs = C((r["bug_class"], r["platform"]) for r in rows)
    for k, n in C(r["bug_class"] for r in rows).most_common(): L.append(f"| {BC.INFO.get(k, {}).get('name', 'Other / not matched')} | {cs[(k, 'Sherlock')]} | {cs[(k, 'Code4rena')]} | {n} |")
    L.append("")
    for p in ("Sherlock", "Code4rena"):
        pr = [r for r in jq if r["platform"] == p and r["reason_code"] not in ("not-public", "not-stated", "unclassified")]
        L += [f"## How a claim gets rejected on {p} (judge-quoted rows only, n = {len(pr)})", ""]
        for i, (code, n) in enumerate(C(r["reason_code"] for r in pr).most_common(10), 1):
            ex = sorted([r for r in pr if r["reason_code"] == code], key=lambda r: (len(r["judge_quote"]) > 260, -len(r["judge_quote"])))[:2]
            L.append(f"{i}. **{PLAIN[code]}** (`{code}`, {n} rows)")
            for r in ex: L.append(f"   - {r['contest']} #{r['issue']} \"{r['title'][:90]}\": judge: \"{r['judge_quote'][:260]}\"")
        L.append("")
    L += ["## Separate set: High claims the judge cut to Medium (`downgraded-high-to-medium.jsonl`)", "",
          f"Not rejections (these were paid as Medium) and not counted above, but they carry the judge's words, which the rejected rows mostly lack. Rows: **{len(dg)}** "
          f"(Sherlock {sum(r['platform'] == 'Sherlock' for r in dg)}, Code4rena {sum(r['platform'] == 'Code4rena' for r in dg)}) from {len(set(r['contest'] for r in dg))} contests. "
          f"Reason basis: keyword {sum('keyword' in r['reason_basis'] for r in dg)}, reviewer {sum('reviewer' in r['reason_basis'] for r in dg)}, unclassified {sum(r['reason_code'] == 'unclassified' for r in dg)}.", ""]
    for p in ("Sherlock", "Code4rena"):
        pr = [r for r in dg if r["platform"] == p and r["reason_code"] not in ("not-public", "not-stated", "unclassified")]
        L += [f"### Why a High became Medium on {p} (n = {len(pr)})", ""]
        for i, (code, n) in enumerate(C(r["reason_code"] for r in pr).most_common(10), 1):
            ex = sorted([r for r in pr if r["reason_code"] == code], key=lambda r: (len(r["judge_quote"]) > 260, -len(r["judge_quote"])))[:2]
            L.append(f"{i}. **{PLAIN[code]}** (`{code}`, {n} rows)")
            for r in ex: L.append(f"   - {r['contest']} #{r['issue']} \"{r['title'][:90]}\": judge: \"{r['judge_quote'][:260]}\"")
        L.append("")
    L += ["## Caveats on the judge-quoted rows", "",
          "- Many quotes are about grouping duplicates, and the judge's actual reason sits elsewhere in the thread; the keyword pass still codes them by the words present (e.g. 'admin' in a grouping sentence). Read the quote before relying on the code.",
          "- Code4rena `low-severity` rows are mostly lines like '3 downgraded Lows: #98, #119, #129': they record the downgrade, not why.",
          "- Too few judge-quoted rejected rows (see counts above) to rank 'ten most common ways' reliably; the High->Medium set below is larger and better worded.", ""]
    sp = OUT / "sanity-check.json"
    if sp.exists():
        sc = json.loads(sp.read_text())
        L += ["## Sanity check of precedent.py (NOT a blind test)", "", f"`scripts/precedent_sanity.py`: {sc['n_claims']} hand-graded practice claims (one-line texts), each run with its own contest excluded; pool = top 10 neighbours of both libraries on the claim's platform. "
              "Question: do unmatched (wrong) claims have more rejected neighbours than matched ones? AUC 0.5 = no separation.", "",
              "| Group | Matched | Unmatched | Flagged 'more rejected' (matched / unmatched) | Mean rejected share of pool (matched / unmatched) | AUC |", "|---|---|---|---|---|---|"]
        for k, v in sc["groups"].items():
            L.append(f"| {k} | {v['matched']} | {v['unmatched']} | {v['share_flagged_more_rejected']['matched']} / {v['share_flagged_more_rejected']['unmatched']} | "
                     f"{v['mean_rejected_share_of_pool']['matched']} / {v['mean_rejected_share_of_pool']['unmatched']} | {v['auc_rejected_share_unmatched_vs_matched']} |")
        L += ["", "Reading: no separation. The rejected-neighbour share does not tell matched from unmatched claims on these texts; on several cuts it points the wrong way. "
              "Matched texts are mostly the grader's description of the judged finding, which reads like a report, so the comparison is tilted; the 2025-07-cap cut (same text source for both labels) is the fairest, and it is flat.", ""]
    L += ["## Contests skipped", ""]
    for reason, cs_ in sorted(collections.defaultdict(list, {k: v for k, v in _group(log).items()}).items()):
        L.append(f"- {reason}: {', '.join(sorted(cs_))}")
    L.append("")
    (OUT / "SUMMARY.md").write_text("\n".join(L) + "\n")
    print("\n".join(L[:12]))

def _group(log):
    g = collections.defaultdict(list)
    for l in log:
        if l.get("action") == "refused": g["refused: " + l["reason"]].append(l["contest"])
        elif l.get("action") != "loaded": g[l.get("action", "?")].append(l.get("contest") or "?")
        elif not l.get("rows"): g["loaded, no rejected rows found in git"].append(l["contest"])
    return g

if __name__ == "__main__": build()
