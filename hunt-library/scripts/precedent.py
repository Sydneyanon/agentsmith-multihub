"""Nearest past precedents for one claim: ACCEPTED High/Medium findings (findings-v2) and REJECTED submissions
(rejected/rejected.jsonl), with outcome and, where public, the judge's reason.

  python3 scripts/precedent.py "<claim text>" [--platform Sherlock|Code4rena] [--language Solidity|Rust|...]
                               [--exclude <contest fragment>[,<fragment>...]] [-k 5] [--pool 10]

Same text model as similar.py (TF-IDF, word 1-2 grams, sublinear tf, English stop words; camelCase split as in
similar.target_text), fitted once over both libraries so the two similarity scales are comparable.
--exclude drops every row whose contest name contains the fragment, in both libraries (practice runs leave the
contest's own findings and submissions out). --platform narrows BOTH sides (judging norms differ by platform, and per
platform the two libraries are about the same size, so the neighbour count is not swamped by one side); --language
narrows the rejected side only (accepted rows carry no language field), rows with unknown language stay in.
"pool" = the top-N rows of both libraries ranked together; the output counts how many of them are rejected.
This is a lookup aid, not a validity verdict: rejected rows are raw submissions, accepted rows are report summaries."""
import sys, json, re, argparse
from pathlib import Path
import numpy as np
LIB = Path(__file__).resolve().parent.parent

def prep(t):
    t = re.sub(r"([a-z])([A-Z])", r"\1 \2", t or "")                 # as similar.target_text: code words meet report words
    return re.sub(r"[^A-Za-z ]+", " ", t)

def acc_text(r): return prep((r.get("title") or "") + " " + (r.get("title") or "") + " " + (r.get("summary") or "")[:300])
def rej_text(r): return prep((r.get("title") or "") + " " + (r.get("title") or "") + " " + (r.get("claim") or "")[:300])

class Index:
    def __init__(self, exclude=""):
        from sklearn.feature_extraction.text import TfidfVectorizer
        ex = [x.strip() for x in (exclude or "").split(",") if x.strip()]
        keep = lambda r: not any(x in (r.get("contest") or "") for x in ex)
        self.acc = [r for r in map(json.loads, open(LIB / "findings-v2/findings.jsonl")) if r["verdict"] == "accepted" and keep(r)]
        self.rej = [r for r in map(json.loads, open(LIB / "rejected/rejected.jsonl")) if keep(r)]
        self.vec = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, stop_words="english", max_features=80000)
        X = self.vec.fit_transform([acc_text(r) for r in self.acc] + [rej_text(r) for r in self.rej])
        self.Xa, self.Xr = X[:len(self.acc)], X[len(self.acc):]

    def query(self, claim, platform=None, language=None, k=5, pool=10):
        q = self.vec.transform([prep(claim)])
        sa = (self.Xa @ q.T).toarray().ravel(); sr = (self.Xr @ q.T).toarray().ravel()
        okr = np.array([(not platform or r["platform"] == platform) and (not language or r.get("language") in (language, "unknown", None)) for r in self.rej], bool)
        sr = np.where(okr, sr, -1.0)
        if platform: sa = np.where(np.array([r["platform"] == platform for r in self.acc], bool), sa, -1.0)
        ia = np.argsort(-sa)[:max(k, pool)]; ir = np.argsort(-sr)[:max(k, pool)]
        both = sorted([(sa[i], "accepted", i) for i in ia if sa[i] >= 0] + [(sr[i], "rejected", i) for i in ir if sr[i] >= 0], reverse=True)[:pool]
        A = [{"sim": round(float(sa[i]), 3), "outcome": f"accepted {self.acc[i].get('severity')}", "platform": self.acc[i]["platform"], "contest": self.acc[i]["contest"],
              "finding": self.acc[i].get("finding_id"), "title": self.acc[i]["title"], "summary": (self.acc[i].get("summary") or "")[:240], "bug_class": self.acc[i].get("bug_class"),
              "source": self.acc[i].get("source_url")} for i in ia[:k] if sa[i] >= 0]
        R = [{"sim": round(float(sr[i]), 3), "outcome": self.rej[i]["final_outcome"], "claimed": self.rej[i]["claimed_severity"], "platform": self.rej[i]["platform"],
              "contest": self.rej[i]["contest"], "issue": self.rej[i]["issue"], "title": self.rej[i]["title"], "reason_code": self.rej[i]["reason_code"],
              "judge_quote": self.rej[i].get("judge_quote"), "bug_class": self.rej[i].get("bug_class"), "source": self.rej[i]["source_url"]} for i in ir[:k] if sr[i] >= 0]
        n_rej = sum(1 for _, kind, _ in both if kind == "rejected")
        return {"accepted": A, "rejected": R, "pool": {"size": len(both), "rejected": n_rej, "accepted": len(both) - n_rej,
                "more_rejected_than_accepted": n_rej > len(both) - n_rej,
                "mean_sim_top_k": {"accepted": round(float(np.mean([a["sim"] for a in A])) if A else 0.0, 3), "rejected": round(float(np.mean([r["sim"] for r in R])) if R else 0.0, 3)}}}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("claim"); ap.add_argument("--platform"); ap.add_argument("--language"); ap.add_argument("--exclude", default="")
    ap.add_argument("-k", type=int, default=5); ap.add_argument("--pool", type=int, default=10)
    a = ap.parse_args()
    print(json.dumps(Index(a.exclude).query(a.claim, a.platform, a.language, a.k, a.pool), indent=1))

if __name__ == "__main__": main()
