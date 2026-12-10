"""Pull the past patterns most similar to a target, for the AI review step.
  python3 scripts/similar.py <file-or-dir-with-target-text> [k] [exclude]      (money map, README, contract sources)
Prints the k closest bug types with their promise, code shape, how to spot, proof sketch and a few past findings
(title, date, source). Accepted findings only. Hold-out contests are never in the library, so nothing to filter."""
import sys, json, pickle, re, collections
from pathlib import Path
import numpy as np
LIB = Path(__file__).resolve().parent.parent; V2 = LIB / "findings-v2"
SKIP = {"node_modules", "lib", ".hunt-removed", ".git", "test", "tests", "script", "out", "cache", "artifacts", "target"}   # never the removed leak files, never build output
def target_text(p):
    p = Path(p); fs = [p] if p.is_file() else [f for f in p.rglob("*") if f.is_file() and f.suffix in (".sol", ".md", ".rs", ".vy", ".cairo", ".move") and not (SKIP & set(f.relative_to(p).parts[:-1]))][:400]
    if not fs or not p.exists(): sys.exit(f"similar.py: no target text under {p} (wrong folder?); refusing to return patterns for an empty target")
    t = " ".join(f.read_text(errors="replace") for f in fs)
    t = re.sub(r"([a-z])([A-Z])", r"\1 \2", t)                 # split camelCase so code words meet report words
    return re.sub(r"[^A-Za-z ]+", " ", t)
import contest_match as CM  # noqa: E402  (same folder)


def main(path, k=12, exclude=""):
    """exclude: comma list of contest-name fragments left out of the lookup (practice runs leave the contest's own findings out)."""
    from sklearn.feature_extraction.text import TfidfVectorizer
    rows = [json.loads(l) for l in open(V2 / "findings.jsonl")]; rows = [r for r in rows if r["verdict"] == "accepted" and not CM.matches(exclude, r)]
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, stop_words="english", max_features=60000)
    X = vec.fit_transform([(r["title"] or "") + " " + (r.get("summary") or "") + " " + (r.get("root_cause") or "") for r in rows])
    q = vec.transform([target_text(path)])
    sim = (X @ q.T).toarray().ravel()
    best = collections.defaultdict(list)
    for i in np.argsort(-sim)[:400]: best[rows[i]["bug_class"]].append((float(sim[i]), rows[i]))
    pats = json.loads((V2 / "patterns.json").read_text())["patterns"]
    rank = sorted(best.items(), key=lambda kv: -sum(s for s, _ in kv[1][:5]))[:int(k)]
    out = []
    for pid, hits in rank:
        p = pats.get(pid, {})
        out.append({"bug_class": pid, "name": p.get("name"), "linked_promises": p.get("linked_promises"), "code_shape_that_causes_it": p.get("code_shape_that_causes_it"),
                    "how_to_spot": p.get("how_to_spot"), "proof_sketch": p.get("proof_sketch"),
                    "similar_past_findings": [{"title": r["title"], "contest": r["contest"], "date": r.get("contest_end_date"), "summary": (r.get("summary") or "")[:300], "source": r.get("source_url")} for _, r in hits[:4]]})
    print(json.dumps(out, indent=1))
if __name__ == "__main__": main(*sys.argv[1:])
