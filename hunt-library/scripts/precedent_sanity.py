"""Sanity check for precedent.py. NOT A BLIND TEST: the claims come from practice runs already graded by hand, and
the model that wrote them may have seen these contests' reports.

  python3 scripts/precedent_sanity.py        -> rejected/sanity-check.json (+ prints the table)

Labelled claims (one-line text only; no claim archives outside sealed folders exist):
  * hunt-engine/practice/grades/0[1-5]*.json on this branch, and rust-0[1-4]*.json, 06-2025-07-cap.json on
    origin/claude/practice-4-rust (read with git show; the sealed/ folders are never read);
  * text of a matched claim = the grader's one-line description; when the grade file holds only the judged id
    ("H-01"), the judged finding's title from findings-v2 (text_source "judged title");
  * text of an unmatched claim = the grader's one-line claim summary; id-only unmatched claims are dropped, except
    LoopFi / Basin ones described in unmatched-claims-check.json;
  * 2025-07-cap claims: the Opus gate reviewer's own one-line reasons (verdicts/opus-B*.json on origin/claude/validity-gate:
    c1.why + c5.why) as text, labels from the grade file (matched = sure + judge's-call matches).
Each claim is run with its own contest excluded from both libraries (exclude fragment = contest name)."""
import json, subprocess, sys, re
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from precedent import Index
LIB = Path(__file__).resolve().parent.parent; REPO = LIB.parent

def git_json(ref, path):
    r = subprocess.run(["git", "-C", str(REPO), "show", f"{ref}:{path}"], capture_output=True, text=True)
    return json.loads(r.stdout) if r.returncode == 0 else None

def judged_title(contest, fid):
    for l in open(LIB / "findings-v2/findings.jsonl"):
        r = json.loads(l)
        if r["contest"] == contest and r.get("finding_id") == fid and r["verdict"] == "accepted": return r["title"]
    return None

def claims():
    out = []
    grades = [(None, f"hunt-engine/practice/grades/{n}.json") for n in ("01-karak", "02-wildcat", "03-munchables", "04-loopfi", "05-basin")]
    grades += [("origin/claude/practice-4-rust", f"hunt-engine/practice/grades/{n}.json") for n in ("rust-01-pump-science", "rust-02-woofi-solana", "rust-03-coded-estate", "rust-04-mantra-dex")]
    ucc = json.load(open(REPO / "hunt-engine/practice/grades/unmatched-claims-check.json"))
    udesc = {(d["contest"], d["claim"].split()[0]): d["claim"] for d in ucc.get("detail", [])}
    for ref, p in grades:
        g = git_json(ref, p) if ref else json.load(open(REPO / p))
        if not g: continue
        c = g["contest"]; plat = "Sherlock" if "Sherlock" in str(g.get("platform")) else "Code4rena"
        lang = "Rust" if p.split("/")[-1].startswith("rust") else "Solidity"
        for cid, v in (g.get("matched") or {}).items():
            m = re.match(r"\s*([HM]-\d+)\s*(\((.*)\))?", v)
            if m and m.group(3): out.append(dict(contest=c, platform=plat, language=lang, id=cid, label="matched", text=m.group(3), text_source="grader description of the judged finding"))
            elif m:
                t = judged_title(c, f"{m.group(1)[0]}-{int(m.group(1)[2:]):02d}")
                if t: out.append(dict(contest=c, platform=plat, language=lang, id=cid, label="matched", text=t, text_source="judged title"))
            else: out.append(dict(contest=c, platform=plat, language=lang, id=cid, label="matched", text=v, text_source="grader description"))
        for u in g.get("unmatched_claims") or []:
            cid = u.split()[0]; txt = u[len(cid):].strip(" =")
            if not txt and (c, cid) in udesc: txt = udesc[(c, cid)][len(cid):].strip()
            if txt: out.append(dict(contest=c, platform=plat, language=lang, id=cid, label="unmatched", text=txt, text_source="grader claim summary"))
    g = git_json("origin/claude/practice-4-rust", "hunt-engine/practice/grades/06-2025-07-cap.json")
    if g:
        matched = set(g.get("sure_matches", {})) | set(g.get("judges_call_matches", {}))
        for b in ("B1", "B2"):
            v = git_json("origin/claude/validity-gate", f"hunt-engine/validity-gate/practice-6/verdicts/opus-{b}.json")
            for x in (v or {}).get("claims", []):
                txt = " ".join(str((x.get(k) or {}).get("why") or "") for k in ("c1", "c5")).strip()
                if txt: out.append(dict(contest="2025-07-cap", platform="Sherlock", language="Solidity", id=x["id"], label="matched" if x["id"] in matched else "unmatched",
                                        text=txt[:600], text_source="gate reviewer's reasons (opus)"))
    return out

def auc(pos, neg):
    if not pos or not neg: return None
    return float(np.mean([(p > n) + 0.5 * (p == n) for p in pos for n in neg]))

def main():
    cs = claims(); idx = {}
    for c in cs:
        if c["contest"] not in idx: idx[c["contest"]] = Index(c["contest"])
        q = idx[c["contest"]].query(c["text"], c["platform"], c["language"], k=5, pool=10)
        c["pool_rejected"] = q["pool"]["rejected"]; c["pool_size"] = q["pool"]["size"]; c["more_rejected"] = q["pool"]["more_rejected_than_accepted"]
        c["mean_sim"] = q["pool"]["mean_sim_top_k"]
        c["nearest_rejected"] = [(r["contest"], r["issue"], r["title"][:80], r["reason_code"]) for r in q["rejected"][:2]]
    res = {"warning": "NOT a blind test: practice claims graded by hand, contests possibly seen in training. One-line texts only.", "n_claims": len(cs), "groups": {}}
    def grp(name, sel):
        m = [c for c in sel if c["label"] == "matched"]; u = [c for c in sel if c["label"] == "unmatched"]
        f = lambda xs: round(float(np.mean([x["more_rejected"] for x in xs])), 3) if xs else None
        s = lambda xs: round(float(np.mean([x["pool_rejected"] / max(1, x["pool_size"]) for x in xs])), 3) if xs else None
        a = auc([x["pool_rejected"] / max(1, x["pool_size"]) for x in u], [x["pool_rejected"] / max(1, x["pool_size"]) for x in m])
        res["groups"][name] = {"matched": len(m), "unmatched": len(u), "share_flagged_more_rejected": {"matched": f(m), "unmatched": f(u)},
                               "mean_rejected_share_of_pool": {"matched": s(m), "unmatched": s(u)}, "auc_rejected_share_unmatched_vs_matched": None if a is None else round(a, 3)}
    grp("all", cs)
    grp("excluding judged-title texts", [c for c in cs if c["text_source"] != "judged title"])
    grp("Solidity", [c for c in cs if c["language"] == "Solidity"]); grp("Rust", [c for c in cs if c["language"] == "Rust"])
    grp("2025-07-cap only (same text source for both labels)", [c for c in cs if c["contest"] == "2025-07-cap"])
    res["claims"] = cs
    (LIB / "rejected/sanity-check.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res["groups"], indent=1))

if __name__ == "__main__": main()
