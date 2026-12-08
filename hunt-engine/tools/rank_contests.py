"""Rank open audit contests by expected profit (TSK, 8 Dec 2026: "we're here to make profit").
  python3 tools/rank_contests.py            -> bounties/ranked.json + a plain table
Expected profit = prize pool x our measured take rate x fit x time left x platform rules x crowd. Every input is written next
to the score, so a ranking can be argued with. The take rate is NOT a guess: it is the average of
(estimated payout / pool) over the graded practice and blind runs in practice/trend.jsonl, and moves as they do.
The system ranks; TSK picks. Only contests TSK puts in bounties/selected.json are ever hunted."""
import json, re, subprocess, datetime as D
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / "bounties"; OUT.mkdir(exist_ok=True)
NOW = D.datetime.now(D.timezone.utc)
FIT = {"solidity": 1.0, "evm": 1.0, "eth": 1.0, "rust": 0.25, "solana": 0.25, "stellar": 0.1, "cosmos": 0.0, "move": 0.0, "other": 0.3}   # Rust rises when the Rust track has results
RULES = {"Sherlock": (0.8, "invalid reports cost ranking points; AI-written reports must be checked by hand"), "Code4rena": (1.0, "proof of concept mandatory for High/Medium")}

def get(url):
    r = subprocess.run(["curl", "-sS", "--max-time", "40", url], capture_output=True, text=True)
    try: return json.loads(r.stdout)
    except Exception: return None

def take_rate():
    rows = [json.loads(l) for l in open(ROOT / "practice/trend.jsonl")] if (ROOT / "practice/trend.jsonl").exists() else []
    r = [x["est_payout_usd"] / x["hm_pool_usd"] for x in rows if x.get("est_payout_usd") is not None and x.get("hm_pool_usd")]
    return (sum(r) / len(r), len(r)) if r else (0.02, 0)

def money(s):
    m = re.search(r"([\d,]+(?:\.\d+)?)", str(s or "")); return float(m.group(1).replace(",", "")) if m else None

def open_contests():
    out = []
    page = 1
    while page and page < 6:                                  # Sherlock lists open contests first
        d = get(f"https://audits.sherlock.xyz/api/contests?page={page}")
        if not d: break
        for c in d["items"]:
            if c["status"] != "FINISHED" and not c.get("private"):
                out.append({"platform": "Sherlock", "name": c["title"], "status": c["status"], "pool_usd": c.get("prize_pool"), "starts": c["starts_at"], "ends": c["ends_at"],
                            "lang": "solidity", "url": f"https://audits.sherlock.xyz/contests/{c['id']}", "kind": c.get("type_label")})
        page = d.get("next_page") if d.get("has_next") else None
    d = get("https://code4rena.com/api/v1/audits?page=1")
    for a in (d or {}).get("data", {}).get("audits", []):
        end = D.datetime.fromisoformat(a["endTime"].replace("Z", "+00:00")).timestamp() if a.get("endTime") else 0
        if end > NOW.timestamp() and a.get("codeAccess") == "public" and a.get("auditType") == "Audit":
            out.append({"platform": "Code4rena", "name": a["title"], "status": a.get("status"), "pool_usd": money(a.get("formattedAmount")), "starts": D.datetime.fromisoformat(a["startTime"].replace("Z", "+00:00")).timestamp(),
                        "ends": end, "lang": (a.get("league") or "other").lower(), "url": f"https://code4rena.com/audits/{a['slug']}", "repo": a.get("repo")})
    return out

def crowd(c):
    """Small, simple code is crowded: on Munchables (one file) each High had 19 to 54 finders and 5 of 6 bugs found paid about $400.
    Lines of code are not in the public lists, so they come from bounties/facts.json ({"<name>": {"nsloc": 1200}}), filled by the
    loop when it clones the contest; unknown counts as average."""
    f = OUT / "facts.json"; n = (json.loads(f.read_text()) if f.exists() else {}).get(c["name"], {}).get("nsloc")
    return (0.7, "code size unknown") if not n else (0.3, f"{n} lines: small, expect a crowd") if n < 600 else (0.7, f"{n} lines") if n < 1500 else (1.0, f"{n} lines: room for bugs few others find") if n <= 6000 else (0.7, f"{n} lines: too large to cover in one hunt")

def score(c, rate):
    days = (c["ends"] - NOW.timestamp()) / 86400
    started = c["starts"] <= NOW.timestamp()
    t = 0.0 if days <= 0 else 0.2 if days < 1 else 0.6 if days < 3 else 1.0
    # the feed's language label is unreliable (2024-10-coded-estate is labelled Solana and is CosmWasm): the language the loop
    # saw in the clone, bounties/facts.json {"<name>": {"lang": "solidity"}}, wins; a label alone is marked unchecked
    f = OUT / "facts.json"; seen = (json.loads(f.read_text()) if f.exists() else {}).get(c["name"], {}).get("lang")
    lang = (seen or c["lang"]).lower(); lang_note = f"{lang}, seen in the code" if seen else f"{lang}, from the feed's label, unchecked"
    fit = FIT.get(lang, FIT["other"]); rules, rule_note = RULES[c["platform"]]
    hm = (c["pool_usd"] or 0) * 0.8                           # the High/Medium pool is about 80% of a typical total
    cr, cr_note = crowd(c)
    exp = hm * rate * fit * t * rules * cr
    return {**c, "days_left": round(days, 1), "started": started, "inputs": {"hm_pool_usd": round(hm), "take_rate": round(rate, 4), "fit": fit, "fit_note": lang_note, "time_left": t, "rules": rules, "rule_note": rule_note, "crowd": cr, "crowd_note": cr_note},
            "expected_profit_usd": round(exp), "ends": D.datetime.fromtimestamp(c["ends"], D.timezone.utc).strftime("%Y-%m-%d"), "starts": D.datetime.fromtimestamp(c["starts"], D.timezone.utc).strftime("%Y-%m-%d")}

def main():
    rate, n = take_rate()
    ranked = sorted((score(c, rate) for c in open_contests()), key=lambda x: -x["expected_profit_usd"])
    sel = OUT / "selected.json"
    if not sel.exists(): sel.write_text(json.dumps({"_how": "TSK adds a contest here (or says 'hunt <name>' to Claude). The loop hunts only what is listed, one at a time, and never submits.", "selected": []}, indent=1))
    (OUT / "ranked.json").write_text(json.dumps({"ranked_at": NOW.isoformat(timespec="seconds"), "take_rate": round(rate, 4), "take_rate_from_runs": n, "contests": ranked}, indent=1))
    print(f"take rate {rate:.2%} of the High/Medium pool, measured on {n} graded runs")
    for i, c in enumerate(ranked, 1): print(f"{i}. {c['platform']:9} {c['name'][:34]:34} pool ${c['pool_usd'] or 0:>9,.0f}  {c['days_left']:>5} days left  fit {c['inputs']['fit']}  expected ${c['expected_profit_usd']:,}")
    if not ranked: print("no open public contests right now")

if __name__ == "__main__": main()
