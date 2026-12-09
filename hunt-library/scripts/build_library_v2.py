"""Library v2: turn the bulk-loaded judged findings into reusable patterns, sorted by bug type.

  python3 scripts/build_library_v2.py            -> findings-v2/findings.jsonl, patterns.json, SUMMARY.md, models/*.pkl

Bug type = the pattern id of the v1 catalogue (scripts/patterns.py, 74 hand-written patterns). The 731 hand-tagged v1
rows train a text classifier (TF-IDF + logistic regression) that assigns a bug type to each bulk row; the assignment
is marked "auto" with its confidence, and low-confidence rows go to bug type "UNSORTED" instead of a wrong bucket.
A pattern is not an answer: each one carries the promise, the code shape that breaks it, how to spot it and a proof
sketch (from the catalogue), plus pointers (title, one-paragraph summary, source, date) to the findings behind it.
The precision filter is a second classifier trained on accepted vs rejected submissions (same judging platform)."""
import json, re, pickle, collections, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from patterns import P
import bug_classes as BC
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import cross_val_predict, StratifiedKFold
from sklearn.metrics import roc_auc_score
import numpy as np
LIB = Path(__file__).resolve().parent.parent; V2 = LIB / "findings-v2"
FAMILY = {"A": "accounting and share price", "B": "bridges and messages", "D": "decimals and units", "F": "fees", "G": "general logic, access, liveness",
          "K": "blind-test lessons (config, caps, guards)", "L": "lending and liquidation", "O": "oracles and prices", "P": "permits and signatures",
          "R": "rewards", "S": "staking and slashing", "T": "time, periods, voting", "V": "vaults and withdrawals", "X": "cross-contract and tokens"}
def text(r): return " ".join(str(r.get(k) or "") for k in ("title", "summary", "root_cause", "promise_broken", "root_cause_pattern", "trigger"))
def load(p): return [json.loads(l) for l in open(p)] if Path(p).exists() else []

def main():
    # The raw bulk inputs are not stored in the repo. Without them a rebuild would silently overwrite the library
    # with only the hand-tagged v1 rows, so refuse instead.
    missing = [n for n in ("raw-sherlock.jsonl", "raw-c4.jsonl", "raw-rejected.jsonl") if not (V2 / n).exists()]
    if missing:
        sys.exit(f"[build_library_v2] refusing to rebuild: raw input(s) missing in {V2}: {', '.join(missing)}. "
                 "The existing findings-v2 files were left untouched.")
    v1 = load(LIB / "findings.jsonl")
    acc = load(V2 / "raw-sherlock.jsonl") + load(V2 / "raw-c4.jsonl")
    rej = load(V2 / "raw-rejected.jsonl")
    seen = {(r["contest"], r["finding_id"]) for r in v1}
    v1c = {r["contest"] for r in v1}
    norm = lambda t: re.sub(r"[^a-z0-9]+", "", (t or "").lower())[:80]
    v1t = {norm(r["title"]) for r in v1}; dup = set(); a2 = []
    for r in acc:                                                           # v1 rows keep their hand tags; drop repeats
        k = norm(r["title"])
        if r["contest"] in v1c or k in v1t or (r["platform"], k) in dup: continue
        dup.add((r["platform"], k)); a2.append(r)
    acc = a2
    # ---- bug-type classifier
    keep = [k for k, n in collections.Counter(r["pattern_id"] for r in v1).items() if n >= 3]
    tr = [r for r in v1 if r["pattern_id"] in keep]
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, stop_words="english", max_features=60000)
    X = vec.fit_transform([text(r) for r in tr + acc + rej]); Xtr = X[:len(tr)]; y = [r["pattern_id"] for r in tr]
    clf = LogisticRegression(max_iter=2000, C=8.0)
    cv = cross_val_predict(clf, Xtr, y, cv=StratifiedKFold(3, shuffle=True, random_state=1))
    fam_acc = float(np.mean([a[0] == b[0] for a, b in zip(cv, y)])); pat_acc = float(np.mean([a == b for a, b in zip(cv, y)]))
    clf.fit(Xtr, y)
    rows = [dict(r, verdict="accepted", bug_type=r["pattern_id"], bug_type_basis="hand-tagged (v1)", summary=r.get("promise_broken")) for r in v1]
    for part, verdict in ((acc, "accepted"), (rej, "rejected")):
        if not part: continue
        pr = clf.predict_proba(vec.transform([text(r) for r in part]))
        for r, p in zip(part, pr):
            famp = collections.defaultdict(float)
            for c_, x in zip(clf.classes_, p): famp[c_[0]] += float(x)
            fam_, fconf = max(famp.items(), key=lambda kv: kv[1])
            inf = [(float(x), c_) for c_, x in zip(clf.classes_, p) if c_[0] == fam_]; conf, best = max(inf)
            # family first (64% right in cross-validation), then the best pattern inside it; weak rows stay unsorted
            r["bug_type"] = best if fconf >= 0.30 else "UNSORTED"
            r["bug_type_basis"] = f"auto (family {fconf:.2f}, pattern {conf:.2f})"; r["verdict"] = verdict
            rows.append(r)
    rvp = V2 / "class-by-review.jsonl"
    REVIEWED = {(x["platform"], x["contest"], x["finding_id"]): x["bug_class"] for x in map(json.loads, open(rvp))} if rvp.exists() else {}
    for r in rows:
        cl = BC.classify((r.get("title") or "") * 2 + " " + (r.get("summary") or "") + " " + (r.get("root_cause") or ""))
        r["bug_class"] = cl[0]; r["bug_classes"] = cl[:4]; r["bug_class_basis"] = "keyword"
        # no keyword matched: use a reviewer's label if there is one (class-by-review.jsonl; never overrides a keyword class)
        rv = REVIEWED.get((r.get("platform"), r.get("contest"), r.get("finding_id")))
        if cl[0] == "other" and rv in BC.ALL_IDS: r["bug_class"] = rv; r["bug_classes"] = [rv]; r["bug_class_basis"] = "reviewer label"
        elif cl[0] == "other" and rv: r["bug_class_basis"] = f"reviewer label: {rv}"   # unclear / not-a-bug stay in "other", marked
        r["v1_pattern"] = r.pop("bug_type"); r["v1_pattern_basis"] = r.pop("bug_type_basis")
    with open(V2 / "findings.jsonl", "w") as f:
        for r in rows: f.write(json.dumps({k: r.get(k) for k in ("platform", "contest", "contest_end_date", "finding_id", "severity", "verdict", "title", "n_finders",
                               "summary", "root_cause", "attack_path", "mitigation", "bug_class", "bug_classes", "bug_class_basis", "v1_pattern", "v1_pattern_basis", "source_url")}) + "\n")
    # ---- patterns by bug class
    cat = json.loads((LIB / "promises.json").read_text())["patterns_catalog"]
    pats = {}
    for cid in BC.ALL_IDS + ["other"]:
        rs = [r for r in rows if r["bug_class"] == cid]; a = [r for r in rs if r["verdict"] == "accepted"]
        info = BC.INFO.get(cid, {"name": "Other / not matched by any keyword", "code_shape": None, "how_to_spot": None, "proof_sketch": None, "v1_patterns": []})
        a.sort(key=lambda r: (r.get("n_finders") or 99, -len(r.get("summary") or "")))
        ends = [r["contest_end_date"] for r in a if r.get("contest_end_date")]
        pats[cid] = {"bug_class": cid, "name": info["name"], "code_shape_that_causes_it": info["code_shape"], "how_to_spot": info["how_to_spot"], "proof_sketch": info["proof_sketch"],
            "linked_promises": [{"id": i, "promise": (cat.get(i) or {}).get("promise"), "invariant": (cat.get(i) or {}).get("invariant_template")} for i in info["v1_patterns"]],
            "accepted": len(a), "rejected": len(rs) - len(a), "high": sum(r["severity"] == "High" for r in a), "medium": sum(r["severity"] == "Medium" for r in a),
            "also_tagged": sum(1 for r in rows if r["verdict"] == "accepted" and cid in r["bug_classes"][1:]),
            "date_range": [min(ends), max(ends)] if ends else None,
            "rare_examples": [{"contest": r["contest"], "finding": r["finding_id"], "date": r.get("contest_end_date"), "title": r["title"], "n_finders": r.get("n_finders"), "source": r.get("source_url")} for r in a[:10]]}
    json.dump({"version": "v2.0", "built": "2026-12-08", "study_line": "contests ended on or before 2025-12-31", "sorting": "keyword taxonomy (scripts/bug_classes.py); v1 hand tags kept per finding",
               "v1_pattern_classifier": {"trained_on": len(tr), "cv_exact_pattern": round(pat_acc, 3), "cv_family": round(fam_acc, 3), "note": "too weak to sort by; kept only as a hint"},
               "patterns": pats}, open(V2 / "patterns.json", "w"), indent=1)
    # ---- precision filter: accepted vs rejected, same platform (Sherlock), text only
    pf = {}
    A = [r for r in rows if r["verdict"] == "accepted" and r["platform"] == "Sherlock"]; R = [r for r in rows if r["verdict"] == "rejected"]
    if len(R) >= 200:
        v2 = TfidfVectorizer(ngram_range=(1, 2), min_df=3, sublinear_tf=True, stop_words="english", max_features=80000)
        txt = lambda r: (r.get("title") or "") + " " + (r.get("summary") or "")
        Xp = v2.fit_transform([txt(r) for r in A + R]); yp = np.array([1] * len(A) + [0] * len(R))
        groups = [r["contest"] for r in A + R]
        from sklearn.model_selection import GroupKFold
        m = LogisticRegression(max_iter=2000, C=2.0, class_weight="balanced")
        pp = cross_val_predict(m, Xp, yp, cv=GroupKFold(5), groups=groups, method="predict_proba")[:, 1]
        vt = TfidfVectorizer(ngram_range=(1, 2), min_df=3, sublinear_tf=True, stop_words="english")
        Xt = vt.fit_transform([(r.get("title") or "") for r in A + R])
        pt = cross_val_predict(LogisticRegression(max_iter=2000, C=2.0, class_weight="balanced"), Xt, yp, cv=GroupKFold(5), groups=groups, method="predict_proba")[:, 1]
        title_auc = round(float(roc_auc_score(yp, pt)), 3)
        m.fit(Xp, yp); pickle.dump({"vec": v2, "model": m}, open(V2 / "precision-filter.pkl", "wb"))
        order = np.argsort(-pp); top = order[:max(1, len(order) // 4)]
        pf = {"accepted": len(A), "rejected": len(R), "auc_by_contest_cv": round(float(roc_auc_score(yp, pp)), 3), "auc_titles_only": title_auc, "base_rate_accepted": round(float(yp.mean()), 3),
              "accepted_share_in_top_quarter": round(float(yp[top].mean()), 3),
              "caveat": "text only. Accepted rows come from published reports and rejected rows from raw submissions, so part of the score is writing style and layout, not bug quality; the titles-only number is the fairer one. Rejected submissions also include plain duplicates and low-effort reports. Use to rank claims, never to delete them."}
    pickle.dump({"vec": vec, "model": clf}, open(V2 / "bug-type.pkl", "wb"))
    # ---- summary
    acc_rows = [r for r in rows if r["verdict"] == "accepted"]
    ends = [r["contest_end_date"] for r in acc_rows if r.get("contest_end_date")]
    byp = collections.Counter(r["platform"] for r in acc_rows)
    L = ["# Findings library v2: size by bug type", "", "Built 8 Dec 2026. Study line: contests ended on or before 2025-12-31 (TSK decision 29). The loader refuses the hold-out contests (`holdout/HOLDOUT.json`), the excluded contests and reserved names.", "",
         f"- Accepted High/Medium findings: **{len(acc_rows)}** from {len(set(r['contest'] for r in acc_rows))} contests ({', '.join(f'{k} {v}' for k, v in byp.items())}), contest end dates {min(ends)} to {max(ends)}.",
         f"- Rejected submissions (Sherlock judging repos, 60 contests): **{len(rows) - len(acc_rows)}**. These are raw rejected reports: duplicates and low-effort ones are in there too.",
         "- Bug type = keyword taxonomy over title and summary (`scripts/bug_classes.py`, 25 classes). A finding can carry up to four classes; the table counts the primary one. It is a sort order for retrieval, not a verified label.",
         f"- The 731 hand-tagged v1 rows keep their promise pattern. A classifier trained on them was too weak to sort the rest (exact pattern {pat_acc:.0%}, family {fam_acc:.0%} in cross-validation) and is kept only as a hint.",
         f"- Precision filter (accepted vs rejected, Sherlock only): {json.dumps({k: v for k, v in pf.items() if k != 'caveat'}) if pf else 'not built'}. {pf.get('caveat', '') if pf else ''}", "",
         "| Bug type | Accepted | High | Medium | Rejected | Also tagged (secondary) |", "|---|---|---|---|---|---|"]
    for p in sorted(pats.values(), key=lambda p: -p["accepted"]): L.append(f"| {p['name']} | {p['accepted']} | {p['high']} | {p['medium']} | {p['rejected']} | {p['also_tagged']} |")
    (V2 / "SUMMARY.md").write_text("\n".join(L) + "\n")
    print("\n".join(L))

if __name__ == "__main__": main()
