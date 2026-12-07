#!/usr/bin/env python3
"""SCOUT-5 contest selection and build gate (prereg §3). No AI. Nothing from a finding's text is printed.

    python3 -I scripts/scout/sample5.py <SCOUT-2 sample.json> <located candidates.json> <work dir> <projects dir> <cache dir> \
        <prior sample file>... -- <out sample5.json> <out sample5-log.md>

Prior sample files: SCOUT-2's priors (SCOUT-1, CHECKLIST-PILOT, FEEDER-1, HUNTER-2), SCOUT-3 sample3.json, SCOUT-4 sample4.json.
SCOUT-2's own `sample` and `reserve` projects are read from <SCOUT-2 sample.json>.
Rules R1-R7 and the order are prereg §3's. Gate: deps4.py setup (pinned, fail-loud; network only there), then gate4.try_project
(harness, forge build --offline on the in-scope files, stub test), imported unchanged. The first 2 that pass are chosen.
"""
import hashlib
import json
import os
import random
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import key5  # noqa: E402

SEED = 20261209
CHOOSE = 2
LO, HI = 450, 8000
FAMOUS = set("""aave compound uniswap curve lido maker chainlink optimism arbitrum gmx renzo eigenlayer ethena ondo gitcoin ens pendle
morpho euler balancer synthetix frax yearn convex olympus blast base zksync taiko scroll polygon layerzero axelar wormhole stargate
sushi opensea looksrare blur nouns aragon gnosis safe coinbase thorchain ronin starknet symbiotic succinct karak kelp stader
rocketpool olas autonolas venus ajna panoptic""".split())
SLUG = re.compile(r"20\d\d-\d\d-[A-Za-z0-9-]+")


def sponsor(slug):
    return slug.split("-")[2].lower()


def order(names, seed=SEED):
    names = sorted(names)
    random.Random(seed).shuffle(names)
    return names


def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ""


def rules(s2, cand, wd, prior_texts):
    """-> (eligible entries by slug, per-slug rule outcomes)"""
    import sample4  # SCOUT-4's key fix, unchanged
    used = set()
    for t in prior_texts:
        used |= set(SLUG.findall(t))
    seen_by_ai = [p["contest"] for p in s2["projects"] if p.get("role") in ("sample", "reserve")]
    used |= set(seen_by_ai)
    used_sponsors = {sponsor(s) for s in used}
    pool = [p for p in s2["projects"] if p.get("role") == "out"]
    outcome, elig = {}, {}
    for p in sorted(pool, key=lambda p: p["contest"]):
        c = p["contest"]
        why = None
        if c in used:
            why = "R1 used in an earlier sample"
        elif sponsor(c) in used_sponsors:
            why = f"R1 sponsor '{sponsor(c)}' seen by the AI before"
        elif sponsor(c) in FAMOUS:
            why = f"R2 famous sponsor '{sponsor(c)}'"
        elif not LO <= p["scope_lines"] <= HI:
            why = f"R3 size {p['scope_lines']} lines"
        else:
            fixed = sample4.fix_project(p, cand, wd)
            root = (p.get("project_root") or "").rstrip("/")
            tree = set(git(os.path.join(wd, "ext/contests", c), "ls-tree", "-r", "--name-only", p["commit"]).split("\n"))
            if not fixed["known_locations"]:
                why = "R4 no graded High/Medium location"
            elif (root + "/foundry.toml" if root else "foundry.toml") not in tree:
                why = "R5 no foundry.toml in the project root"
            elif p.get("platform") != "code4rena":
                why = "R6 not Code4rena (no pot in the contest repository)"
            else:
                rep_f = os.path.join(wd, "reports", f"{c}.md")
                fs = key5.findings(open(rep_f, errors="replace").read()) if os.path.exists(rep_f) else []
                if not fs:
                    why = "R6 no High/Medium section found in report.md"
                elif any(f["n"] is None for f in fs):
                    why = f"R6 finders not parsable for {sum(f['n'] is None for f in fs)} of {len(fs)} H/M"
                elif key5.pot(key5.readme_at(wd, p)) is None:
                    why = "R6 no HM award pool in the contest README"
        outcome[c] = why or "eligible"
        if why is None:
            elig[c] = p
    # R7: one per sponsor, the latest kept
    by_sp = {}
    for c in sorted(elig):
        by_sp[sponsor(c)] = c
    for c in list(elig):
        if by_sp[sponsor(c)] != c:
            outcome[c] = "R7 a later contest of the same sponsor is kept"
            del elig[c]
    return elig, outcome


def setup(p, wd, cache, projd):
    c = p["contest"]
    pj = os.path.join(projd, f".{c}.project.json")
    json.dump({k: p.get(k) for k in ("contest", "repository", "commit", "scope", "project_root")}, open(pj, "w"))
    r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "deps4.py"), pj, os.path.join(wd, "ext/contests", c), cache,
                        os.path.join(projd, c)], capture_output=True, text=True)
    rec = os.path.join(projd, c, ".deps4.json")
    doc = json.load(open(rec)) if os.path.exists(rec) else {}
    return {"ok": r.returncode == 0, "error": (r.stderr.strip().splitlines() or [""])[-1] if r.returncode else None,
            "libraries": doc.get("libraries", []), "remappings_added": doc.get("remappings_added", []),
            "missing": doc.get("missing", [])}


def main():
    argv = sys.argv[1:]
    cut = argv.index("--")
    s2f, candf, wd, projd, cache = argv[:5]
    priors = argv[5:cut]
    outj, outmd = argv[cut + 1:cut + 3]
    import gate4  # SCOUT-4b's gate steps, unchanged
    import scout4_lib as S
    s2 = json.load(open(s2f))
    cand = {(r["contest"], r["finding"]): r for r in json.load(open(candf))["rows"]}
    texts = [open(f).read() for f in priors]
    elig, outcome = rules(s2, cand, wd, texts)
    seq = order(elig)
    os.makedirs(projd, exist_ok=True)
    S.ensure_svm()
    lock = {"schema": "agentsmith-scout-5-deps-lock/1", "projects": {}}
    tried, chosen = [], []
    for c in seq:
        if len(chosen) == CHOOSE:
            break
        lock["projects"][c] = setup(elig[c], wd, cache, projd)
        r = gate4.try_project(elig[c], projd, lock)
        tried.append(r)
        if r["passed"]:
            chosen.append(c)
    doc = {"schema": "agentsmith-scout-5-sample/1", "seed": SEED, "rules": __doc__,
           "priors_sha256": {os.path.basename(f): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in priors},
           "outcome": outcome, "order": seq, "tried": tried, "chosen": chosen,
           "not_tried": [c for c in seq if c not in [t["contest"] for t in tried]], "lock": lock,
           "entries": {c: elig[c] for c in chosen}}
    json.dump(doc, open(outj, "w"), indent=1)
    md = ["# SCOUT-5 selection and gate log (scripts/scout/sample5.py)", "", f"Seed {SEED}.", "", "## Rules (pool: SCOUT-2 `out`)"]
    md += [f"- {c}: {o}" for c, o in sorted(outcome.items())]
    md += ["", f"## Gate order: {', '.join(seq) or 'none'}", ""]
    for t in tried:
        lk = lock["projects"][t["contest"]]
        md.append(f"- **{t['contest']}**: setup {'ok' if lk['ok'] else 'FAILED: ' + str(lk['error'])} "
                  f"({len(lk['libraries'])} libraries); gate {'PASS' if t['passed'] else 'FAIL at step ' + str(t['failed_step'])}"
                  + (f": `{t['error']}`" if t.get("error") else ""))
        for s in t["steps"]:
            md.append(f"  - step {s['step']}: `{s['cmd']}` -> rc {s['rc']}")
    md += ["", f"Chosen: {', '.join(chosen) or 'none'}. Not tried: {', '.join(doc['not_tried']) or 'none'}."]
    open(outmd, "w").write("\n".join(md) + "\n")
    print(json.dumps({"chosen": chosen, "order": seq}))


if __name__ == "__main__":
    main()
