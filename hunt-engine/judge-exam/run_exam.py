"""Judge exam runner: writes prompt files and scores answer files. It never calls a model.

  prepare  --judge-prompt <file|current|candidate> --label <name> --out <run dir>
           [--split test|dev|all] [--sample N --seed S] [--skip-done <dir> ...]
           -> <run dir>/prompts/<id>.md (one per item), <run dir>/manifest.json, <run dir>/answers/ (empty)
  score    --run <run dir> [--run <run dir> ...] [--json <out.json>]
           reads <run dir>/answers/<model>/<id>.json (one folder per judge model, e.g. opus/ and fable/)
  compare  --current <run dir> [...] --candidate <run dir> [...] [--json <out.json>]
           paired comparison on the items both arms answered; applies the pass rule of PREREG.md

The nightly worker gives each prompt file to its own judge agents (one Opus, one Fable, model named explicitly, no
tools, no files: the key must never be in reach of a judge) and saves each reply, as received, to
<run dir>/answers/<model>/<id>.json. See README.md."""
import argparse, datetime as D, hashlib, json, math, random, re, sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
HE = HERE.parent
ROOT = HE.parent
EXAM, KEY, SPLIT, ADAPTER = HERE / "exam.jsonl", HERE / "key.jsonl", HERE / "split.json", HERE / "EXAM-ADAPTER.md"

# PREREG.md constants (fixed before any model is scored)
ALPHA = 0.05
FA_MARGIN = 0.10          # upper end of the 95% interval of FA(candidate) - FA(current) must not exceed this
MAX_MISSING = 0.05        # a run with more missing or unreadable answers than this, per arm and model, decides nothing
BOOT_REPS, BOOT_SEED = 2000, 20261209
PUT_FORWARD_SEV = {"High", "Medium"}


def sha_text(t): return hashlib.sha256(t.encode()).hexdigest()
def sha_file(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def read_jsonl(p): return [json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]


# ---------------------------------------------------------------- prepare
def resolve_prompt(arg):
    if arg in ("current", "candidate"):
        r = json.loads((HE / "RULES-CURRENT.json").read_text())
        if arg == "current": return ROOT / r["current"]["gate_judge_prompt"]["path"]
        cand = r.get("candidate") or {}
        p = ((cand.get("replaces") or {}).get("gate_judge_prompt") or {}).get("path")
        if not p: raise SystemExit("the registered candidate does not replace the gate judge prompt")
        return ROOT / p
    return Path(arg).resolve()


def fill_placeholders(text):
    """The judge prompt is sent as written; EXAM-ADAPTER.md says that {kit} and {platform_rules_file} are not filled."""
    return text


def item_prompt(judge_text, adapter_text, item):
    shown = {k: item[k] for k in ("id", "platform", "year", "title", "body")}
    return (f"{fill_placeholders(judge_text).rstrip()}\n\n---\n\n{adapter_text.rstrip()}\n\n---\n\n## The item\n\n"
            f"{json.dumps(shown, indent=1, ensure_ascii=False)}\n")


def pick_ids(split_doc, key, split, sample, seed, skip=()):
    """Items for a run. With --sample N: N items of the split, half real-valid and half real-rejected where the split
    has enough of each (the key is read here only to balance the draw; nothing from it is written), seeded."""
    ids = sorted(split_doc["item_ids"]["dev"] + split_doc["item_ids"]["test"]) if split == "all" else sorted(split_doc["item_ids"][split])
    ids = [i for i in ids if i not in set(skip)]
    if not sample or sample >= len(ids): return ids
    out = {k["id"]: k["outcome"] for k in key}
    rng = random.Random(f"{seed}:{split}:{sample}")
    val = [i for i in ids if out[i] == "valid"]; rej = [i for i in ids if out[i] == "rejected"]
    rng.shuffle(val); rng.shuffle(rej)
    nr = min(len(rej), sample // 2); nv = min(len(val), sample - nr); nr = min(len(rej), sample - nv)
    return sorted(val[:nv] + rej[:nr])


def done_ids(dirs, prompt_sha):
    """Ids already answered in earlier runs of the same judge prompt (to cover the split over several nights)."""
    out = set()
    for d in dirs:
        for m in Path(d).rglob("manifest.json"):
            man = json.loads(m.read_text())
            if man.get("judge_prompt_sha256") == prompt_sha: out |= set(man["items"])
    return out


def prepare(a):
    jp = resolve_prompt(a.judge_prompt)
    judge_text, adapter_text = jp.read_text(), ADAPTER.read_text()
    split_doc = json.loads(SPLIT.read_text()); key = read_jsonl(KEY)
    exam = {e["id"]: e for e in read_jsonl(EXAM)}
    psha = sha_text(judge_text)
    ids = pick_ids(split_doc, key, a.split, a.sample, a.seed, done_ids(a.skip_done or [], psha))
    out = Path(a.out); (out / "prompts").mkdir(parents=True, exist_ok=True); (out / "answers").mkdir(exist_ok=True)
    for i in ids: (out / "prompts" / f"{i}.md").write_text(item_prompt(judge_text, adapter_text, exam[i]))
    man = {"label": a.label, "judge_prompt": str(jp.relative_to(ROOT)) if jp.is_relative_to(ROOT) else str(jp),
           "judge_prompt_sha256": psha, "adapter_sha256": sha_file(ADAPTER), "exam_sha256": sha_file(EXAM),
           "split_sha256": sha_file(SPLIT), "split": a.split, "sample": a.sample, "seed": a.seed,
           "created": D.datetime.now(D.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": ids,
           "answers_layout": "answers/<model>/<id>.json, one folder per judge model; the reply as received",
           "models": a.models}
    (out / "manifest.json").write_text(json.dumps(man, indent=1) + "\n")
    print(f"{len(ids)} prompts written to {out / 'prompts'} (judge prompt {man['judge_prompt']}, sha256 {psha[:12]})")
    return 0


# ---------------------------------------------------------------- answers
def parse_answer(text):
    """The JSON object in a reply (a bare object, or the first {...} block). None when unreadable."""
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    try: obj = json.loads(t)
    except Exception:
        m = re.search(r"\{.*\}", t, re.S)
        if not m: return None
        try: obj = json.loads(m.group(0))
        except Exception: return None
    if isinstance(obj, list): obj = obj[0] if obj and isinstance(obj[0], dict) else None
    return obj if isinstance(obj, dict) else None


def norm_verdict(v):
    v = re.sub(r"[^A-Z]", "", str(v or "").upper())
    return {"VALID": "VALID", "INVALID": "INVALID", "CANNOTTELL": "CANNOT TELL"}.get(v)


def norm_sev(s):
    s = str(s or "").strip().lower()
    if s.startswith("crit") or s.startswith("high"): return "High"
    if s.startswith("med"): return "Medium"
    if s.startswith(("low", "qa", "info", "non")): return "Low"
    return None


def ruling(obj):
    """{'verdict','severity','category','accepted'}: accepted = VALID at Medium or above (VALID with no severity counts
    as accepted; VALID at Low is a downgrade to QA and counts as not accepted)."""
    if obj is None: return {"verdict": None, "severity": None, "category": "unreadable", "accepted": False}
    c5 = obj.get("c5") if isinstance(obj.get("c5"), dict) else {}
    v = norm_verdict(c5.get("verdict", obj.get("verdict")))
    s = norm_sev(c5.get("severity", obj.get("severity")))
    cat = c5.get("removal_category") or c5.get("ground") or obj.get("ground")
    acc = v == "VALID" and (s in PUT_FORWARD_SEV or s is None)
    if v == "VALID" and s == "Low": cat = cat or "severity"
    return {"verdict": v, "severity": s, "category": (str(cat) if cat else None), "accepted": acc}


def load_run(dirs):
    """{model: {id: ruling}}, manifest list, items. Several run dirs of one arm are merged (first answer per item kept)."""
    rulings, mans, items = defaultdict(dict), [], []
    for d in dirs:
        d = Path(d); man = json.loads((d / "manifest.json").read_text()); mans.append(man)
        for i in man["items"]:
            if i not in items: items.append(i)
        for md in sorted(p for p in (d / "answers").iterdir() if p.is_dir()) if (d / "answers").exists() else []:
            for i in man["items"]:
                if i in rulings[md.name]: continue
                f = md / f"{i}.json"
                rulings[md.name][i] = ruling(parse_answer(f.read_text())) if f.exists() else None
    shas = {m["judge_prompt_sha256"] for m in mans}
    if len(shas) > 1: raise SystemExit(f"runs of one arm use different judge prompts: {sorted(shas)}")
    return dict(rulings), mans, items


# ---------------------------------------------------------------- statistics
def wilson(k, n, z=1.959964):
    if n == 0: return [None, None]
    p = k / n; d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, c - h), 4), round(min(1.0, c + h), 4)]


def rate(k, n):
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "ci95": wilson(k, n)}


def binom_tail_ge(k, n):
    """P(X >= k), X ~ Binomial(n, 1/2): exact one-sided McNemar p."""
    if n == 0: return 1.0
    return min(1.0, sum(math.comb(n, j) for j in range(k, n + 1)) / 2 ** n)


def panel(by_model, i):
    """Panel outcome for one item: put forward if at least one judge accepted (VALIDITY-GATE v4 Rule 5: one judge VALID
    at first ruling is PROBABLE). None if any judge's answer is missing."""
    rs = [by_model[m].get(i) for m in by_model]
    if not rs or any(r is None for r in rs): return None
    return {"accepted": any(r["accepted"] for r in rs), "both": all(r["accepted"] for r in rs),
            "cannot_tell": any(r["verdict"] == "CANNOT TELL" for r in rs)}


def metrics(acc_of, key, ids):
    """acc_of: {id: bool accepted}. FR on real-valid, FA on real-rejected, agreement on all."""
    v = [i for i in ids if i in acc_of and key[i]["outcome"] == "valid"]
    r = [i for i in ids if i in acc_of and key[i]["outcome"] == "rejected"]
    fr = sum(not acc_of[i] for i in v); fa = sum(acc_of[i] for i in r)
    return {"false_reject": rate(fr, len(v)), "false_accept": rate(fa, len(r)),
            "agreement_valid_invalid": rate(len(v) - fr + len(r) - fa, len(v) + len(r))}


def breakdown(acc_of, key, ids, field):
    g = defaultdict(list)
    for i in ids:
        if i in acc_of: g[str(key[i].get(field))].append(i)
    return {k: metrics(acc_of, key, v) for k, v in sorted(g.items())}


def score_arm(dirs):
    key = {k["id"]: k for k in read_jsonl(KEY)}
    by_model, mans, items = load_run(dirs)
    out = {"runs": [str(d) for d in dirs], "judge_prompt": mans[0]["judge_prompt"], "judge_prompt_sha256": mans[0]["judge_prompt_sha256"],
           "items": len(items), "splits": dict(Counter(key[i]["split"] for i in items)), "models": {}}
    for m, rs in sorted(by_model.items()):
        got = {i: rs[i] for i in items if rs.get(i) is not None}
        missing = len(items) - len(got); unreadable = sum(r["verdict"] is None for r in got.values())
        acc = {i: r["accepted"] for i, r in got.items()}
        sev_pairs = [(key[i]["severity_final"], r["severity"]) for i, r in got.items()
                     if key[i]["outcome"] == "valid" and r["accepted"] and r["severity"] in PUT_FORWARD_SEV]
        fr_cats = Counter((r["category"] or "none") for i, r in got.items() if key[i]["outcome"] == "valid" and not r["accepted"])
        out["models"][m] = {
            "answered": len(got), "missing": missing, "unreadable": unreadable,
            "missing_or_unreadable_share": round((missing + unreadable) / len(items), 4) if items else None,
            **metrics(acc, key, items),
            "severity_agreement_on_accepted_valid": rate(sum(a == b for a, b in sev_pairs), len(sev_pairs)),
            "severity_confusion_real_to_judge": dict(Counter(f"{a}->{b}" for a, b in sev_pairs)),
            "verdicts": dict(Counter(str(r["verdict"]) for r in got.values())),
            "false_reject_grounds": dict(fr_cats.most_common()),
            "by_reason_class": breakdown(acc, key, items, "reason_class"),
            "by_platform": breakdown(acc, key, items, "platform"),
            "by_stratum": breakdown(acc, key, items, "stratum"),
            "by_split": breakdown(acc, key, items, "split"),
            "by_year": breakdown(acc, key, items, "year"),
        }
    if len(by_model) >= 2:
        pn = {i: panel(by_model, i) for i in items}
        acc = {i: p["accepted"] for i, p in pn.items() if p}
        both = {i: p["both"] for i, p in pn.items() if p}
        out["panel_put_forward"] = {**metrics(acc, key, items), "by_reason_class": breakdown(acc, key, items, "reason_class"),
                                    "by_platform": breakdown(acc, key, items, "platform"), "by_stratum": breakdown(acc, key, items, "stratum"),
                                    "by_split": breakdown(acc, key, items, "split")}
        out["panel_both_valid"] = metrics(both, key, items)
    return out, by_model, items


def paired(cur, cand, key, ids, outcome):
    """Discordant counts on items of one real outcome. For 'valid' an error is not accepted; for 'rejected' accepted."""
    err = (lambda a: not a) if outcome == "valid" else (lambda a: a)
    xs = [i for i in ids if key[i]["outcome"] == outcome and i in cur and i in cand]
    cur_only = sum(err(cur[i]) and not err(cand[i]) for i in xs)     # candidate fixes
    cand_only = sum(err(cand[i]) and not err(cur[i]) for i in xs)    # candidate breaks
    return xs, cur_only, cand_only


def boot_diff(cur, cand, key, xs, outcome, reps=BOOT_REPS, seed=BOOT_SEED):
    """95% interval of error(candidate) - error(current), resampling contests (items of one contest stay together)."""
    err = (lambda a: not a) if outcome == "valid" else (lambda a: a)
    by_c = defaultdict(list)
    for i in xs: by_c[key[i]["contest"]].append(i)
    cs = sorted(by_c); rng = random.Random(seed); ds = []
    if not cs: return [None, None]
    for _ in range(reps):
        pick = [i for c in (cs[rng.randrange(len(cs))] for _ in cs) for i in by_c[c]]
        ds.append((sum(err(cand[i]) for i in pick) - sum(err(cur[i]) for i in pick)) / len(pick))
    ds.sort()
    return [round(ds[int(0.025 * reps)], 4), round(ds[int(0.975 * reps) - 1], 4)]


def decide(cur, cand, key, ids, per_model=None):
    """PREREG.md pass rule on panel outcomes. per_model: {model: (cur_acc, cand_acc)} for condition P3."""
    xv, fixes_v, breaks_v = paired(cur, cand, key, ids, "valid")
    xr, fixes_r, breaks_r = paired(cur, cand, key, ids, "rejected")
    fr_cur = sum(not cur[i] for i in xv) / len(xv) if xv else None; fr_cand = sum(not cand[i] for i in xv) / len(xv) if xv else None
    fa_cur = sum(cur[i] for i in xr) / len(xr) if xr else None; fa_cand = sum(cand[i] for i in xr) / len(xr) if xr else None
    p_fr_better = binom_tail_ge(fixes_v, fixes_v + breaks_v); p_fr_worse = binom_tail_ge(breaks_v, fixes_v + breaks_v)
    p_fa_better = binom_tail_ge(fixes_r, fixes_r + breaks_r); p_fa_worse = binom_tail_ge(breaks_r, fixes_r + breaks_r)
    fa_ci = boot_diff(cur, cand, key, xr, "rejected"); fr_ci = boot_diff(cur, cand, key, xv, "valid")
    p3 = {}
    for m, (cu, ca) in (per_model or {}).items():
        vv = [i for i in ids if key[i]["outcome"] == "valid" and i in cu and i in ca]
        p3[m] = {"fr_current": round(sum(not cu[i] for i in vv) / len(vv), 4) if vv else None,
                 "fr_candidate": round(sum(not ca[i] for i in vv) / len(vv), 4) if vv else None}
    p3_ok = all(v["fr_candidate"] is not None and v["fr_candidate"] <= v["fr_current"] for v in p3.values()) if p3 else False
    res = {"n_valid": len(xv), "n_rejected": len(xr),
           "false_reject": {"current": fr_cur, "candidate": fr_cand, "candidate_fixes": fixes_v, "candidate_breaks": breaks_v,
                            "p_candidate_better": p_fr_better, "p_candidate_worse": p_fr_worse, "diff_ci95_by_contest": fr_ci},
           "false_accept": {"current": fa_cur, "candidate": fa_cand, "candidate_fixes": fixes_r, "candidate_breaks": breaks_r,
                            "p_candidate_better": p_fa_better, "p_candidate_worse": p_fa_worse, "diff_ci95_by_contest": fa_ci},
           "per_model_false_reject": p3}
    if not xv or not xr:
        res["outcome"] = "INCONCLUSIVE"; res["why"] = "no paired valid or rejected items"; return res
    P1 = fr_cand < fr_cur and p_fr_better <= ALPHA
    P2 = fa_cand <= fa_cur and fa_ci[1] is not None and fa_ci[1] <= FA_MARGIN
    worse = (fr_cand > fr_cur and p_fr_worse <= ALPHA and fa_cand >= fa_cur) or (fa_cand > fa_cur and p_fa_worse <= ALPHA and fr_cand >= fr_cur)
    res["conditions"] = {"P1_false_reject_lower_significant": P1, "P2_false_accept_not_higher": P2, "P3_each_model_false_reject_not_higher": p3_ok}
    if P1 and P2 and p3_ok: res["outcome"] = "PASS"
    elif worse: res["outcome"] = "WORSE"
    else: res["outcome"] = "INCONCLUSIVE"
    return res


def compare(a):
    key = {k["id"]: k for k in read_jsonl(KEY)}
    s_cur, m_cur, it_cur = score_arm(a.current); s_cand, m_cand, it_cand = score_arm(a.candidate)
    if s_cur["judge_prompt_sha256"] == s_cand["judge_prompt_sha256"]: print("NOTE: both arms use the same judge prompt")
    models = sorted(set(m_cur) & set(m_cand))
    ids = sorted(set(it_cur) & set(it_cand))
    cur_p = {i: p["accepted"] for i in ids if (p := panel({m: m_cur[m] for m in models}, i))}
    cand_p = {i: p["accepted"] for i in ids if (p := panel({m: m_cand[m] for m in models}, i))}
    per_model = {m: ({i: r["accepted"] for i, r in m_cur[m].items() if r}, {i: r["accepted"] for i, r in m_cand[m].items() if r}) for m in models}
    res = decide(cur_p, cand_p, key, ids, per_model)
    split_n = Counter(key[i]["split"] for i in ids); test_total = len(json.loads(SPLIT.read_text())["item_ids"]["test"])
    miss = {f"{arm}/{m}": s["models"][m]["missing_or_unreadable_share"] for arm, s in (("current", s_cur), ("candidate", s_cand)) for m in s["models"]}
    covered = len([i for i in ids if key[i]["split"] == "test" and i in cur_p and i in cand_p])
    decisive = (set(split_n) == {"test"} and covered >= (1 - MAX_MISSING) * test_total and len(models) >= 2
                and all(v is not None and v <= MAX_MISSING for v in miss.values()))
    res.update({"models": models, "paired_items": len(ids), "items_by_split": dict(split_n), "test_items_covered": covered,
                "test_items_total": test_total, "missing_or_unreadable": miss, "decisive_run": decisive,
                "current": {"judge_prompt": s_cur["judge_prompt"], "sha256": s_cur["judge_prompt_sha256"]},
                "candidate": {"judge_prompt": s_cand["judge_prompt"], "sha256": s_cand["judge_prompt_sha256"]}})
    if not decisive: res["outcome_note"] = "information only: not the full test split with both models and few enough missing answers (PREREG.md)"
    print(json.dumps({k: res[k] for k in ("outcome", "decisive_run", "paired_items", "items_by_split", "false_reject", "false_accept", "models")}, indent=1))
    if a.json: Path(a.json).write_text(json.dumps({"compare": res, "current": s_cur, "candidate": s_cand}, indent=1) + "\n")
    return 0


def score(a):
    s, _, _ = score_arm(a.run)
    brief = {"judge_prompt": s["judge_prompt"], "items": s["items"], "splits": s["splits"]}
    for m, x in s["models"].items():
        brief[m] = {k: x[k] for k in ("answered", "missing", "unreadable", "false_reject", "false_accept", "agreement_valid_invalid",
                                      "severity_agreement_on_accepted_valid", "false_reject_grounds")}
    if "panel_put_forward" in s: brief["panel_put_forward"] = {k: s["panel_put_forward"][k] for k in ("false_reject", "false_accept", "agreement_valid_invalid")}
    print(json.dumps(brief, indent=1))
    if a.json: Path(a.json).write_text(json.dumps(s, indent=1) + "\n")
    return 0


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("prepare")
    p.add_argument("--judge-prompt", required=True); p.add_argument("--label", required=True); p.add_argument("--out", required=True)
    p.add_argument("--split", choices=["test", "dev", "all"], default="test")
    p.add_argument("--sample", type=int, default=0); p.add_argument("--seed", type=int, default=0)
    p.add_argument("--skip-done", nargs="*", help="run folders whose items (same judge prompt) are skipped")
    p.add_argument("--models", nargs="*", default=["opus", "fable"], help="answer folder names the worker will fill")
    s = sub.add_parser("score"); s.add_argument("--run", nargs="+", required=True); s.add_argument("--json")
    c = sub.add_parser("compare"); c.add_argument("--current", nargs="+", required=True); c.add_argument("--candidate", nargs="+", required=True); c.add_argument("--json")
    a = ap.parse_args(argv)
    return {"prepare": prepare, "score": score, "compare": compare}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
