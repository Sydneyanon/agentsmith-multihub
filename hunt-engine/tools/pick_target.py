"""Tonight's target (AUTOPILOT.md step 3). Metadata only: contest lists, dates, pools, code links and whether judged
results EXIST (a HEAD request on Code4rena's report page; on Sherlock, whether the API's report field is non-empty,
dropped unread). No code, finding, judging or discussion page is opened here.

  python3 hunt-engine/tools/pick_target.py [--dry] [--out <file>] [--bounty-list <file>] [--fixture <file>]

PRACTICE mode (MODE.json), two kinds of target, both always gradeable against real judging:
  past    a finished Code4rena or Sherlock contest whose judged results are already public;
  shadow  an open (or ended in the last 7 days) public contest on a platform+type that has published judging for at
          least 90% of its last 10 finished contests; sealed, never submitted, graded when its results appear
          (grade due = end + 120 days on Code4rena, + 60 days on Sherlock; then a 60-day grace; after that the run is
          unscoreable and its platform+type goes on autopilot/banned-types.json and is never picked again).
A shadow run is picked when none was sealed in the last 7 days and one is eligible; otherwise a past contest.
Order (10 Dec 2026: prefer what the model cannot remember; the cutoff is apcommon.MODEL_CUTOFF):
  1. unseen: a contest still running, or one that ENDED AFTER the cutoff whose judged results are not public yet and
     whose platform's usual judging time (DUE_DAYS) has not run out. Sealed now, graded later: a true shadow run.
  2. a contest that ended after the cutoff whose judged results are public (past night);
  3. a contest that ended on or before the cutoff (practice, as before: memory risk, language, most recent, pool).
Never: the hub's bounty list (checked: a match stops the pick), hold-out / excluded / reserved / spent names, a contest
already run, private contests, unpublished results, unsupported languages, mitigation reviews.
LIVE mode: the bounty list from the hub, highest priority first (selected.json, pulled within a day).
Writes the selection record (default autopilot/selections/<date>.json) unless --dry. Exit 0 = a pick, 5 = no eligible
target (skip the hunt, still pull, grade and fold), 3 = the pick matched the bounty list (stop and report),
4 = no bounty list to check against, 2 = mode refused."""
import json, re, sys, datetime as D
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import bounty_guard as BG
import mode_check as MC

DUE_DAYS = {"Code4rena": 120, "Sherlock": 60}
GRACE_DAYS = 60
SHADOW_WINDOW_DAYS = 7
MAX_LINES = 8000
UNSEEN_PROBE_CAP = 48                                 # results probes in all (HEAD requests); past contests keep probe_limit
LEAGUE = {"eth": "solidity", "blast": "solidity", "hyperliquid": "solidity", "cosmos": "cosmwasm", "solana": "solana",
          "stellar": "soroban"}                       # starknet, polkadot, sui, other: not supported
LANG_RANK = {"solidity": 0, "cosmwasm": 1, "soroban": 1, "solana": 1}
RISK_RANK = {"low": 0, "medium": 1, "high": 2}
# Code4rena statuses after a contest closes and before its report (feed seen 10 Dec 2026: "Needs Judging", "Sponsor
# Review", "Pre-sort"). Such a contest has ended: it is probed like a finished one, and if it ended after the model
# cutoff with no public results it is an unseen candidate (audit 10 Dec 2026: they were rejected as "not open").
C4_JUDGING = re.compile(r"judg|review|sort|award|\bqa\b", re.I)
UNFILTERED_SHARE = 5                                  # 1 night in 5 skips the zero-H/M filter (TSK, 10 Dec 2026)


def unfiltered_night(today):
    """TSK, 10 Dec 2026 ("Yes do both"): one past night in five is picked WITHOUT reading the judged counts, so a contest
    with no High or Medium can still come up and false alarms stay measurable. Decided from the date alone, before any
    count is read; nothing about it is written to the selection (the hunt must not learn whether tonight was filtered)."""
    import hashlib
    return int(hashlib.sha256(f"unfiltered|{today}".encode()).hexdigest(), 16) % UNFILTERED_SHARE == 0


# ---------- sources (replaced by a fixture in tests) ----------
class Live:
    def c4_feed(self):
        out, page = [], 1
        while page and page < 60:
            code, body = C.curl(f"https://code4rena.com/api/v1/audits?page={page}")
            if code != 200: break
            d = json.loads(body)
            out += [{k: a.get(k) for k in ("slug", "title", "status", "startTime", "endTime", "formattedAmount", "repo", "codeAccess", "auditType", "league")} for a in d["data"]["audits"]]
            page = d["pagination"].get("nextPage")
        self.feed_note = "live"
        if not out:            # recorded in the selection (audit 10 Dec 2026: this fallback used to be silent)
            out = C.load_json(C.LIB / "auto/c4-feed.json", [])
            self.feed_note = "LIVE FEED FAILED: used the saved copy hunt-library/auto/c4-feed.json (statuses may be stale)"
        return out

    def sherlock_list(self):
        out, page = [], 1
        while page and page < 80:
            code, body = C.curl(f"https://audits.sherlock.xyz/api/contests?page={page}")
            if code != 200: break
            d = json.loads(body)
            out += [{k: c.get(k) for k in ("id", "title", "status", "private", "starts_at", "ends_at", "prize_pool", "type_label")} for c in d.get("items", [])]
            page = d.get("next_page") if d.get("has_next") else None
        return out

    def c4_public(self, repo_name):
        return C.c4_results_public(repo_name)

    def hm_counts(self, platform, name_or_id):
        return C.judged_hm_counts(platform, name_or_id)

    def repo_clonable(self, url):
        """True / False / None (could not tell). A Sherlock template repo is often private (Neutrl, 10 Dec 2026)."""
        import subprocess
        try:
            r = subprocess.run(["git", "ls-remote", "--heads", url], capture_output=True, text=True, timeout=60,
                               env={**__import__("os").environ, "GIT_TERMINAL_PROMPT": "0"})
        except (OSError, subprocess.TimeoutExpired):
            return None
        return r.returncode == 0

    def sherlock_public(self, cid):
        return C.sherlock_results_public(cid)

    def c4_lines(self, repo_url):
        """nSLoC total from the contest README's scope table (the README is the contest brief, not an answer)"""
        m = re.search(r"github\.com/([^/]+/[^/?#]+)", repo_url or "")
        if not m: return None
        for br in ("main", "master"):
            code, body = C.curl(f"https://raw.githubusercontent.com/{m.group(1)}/{br}/README.md")
            if code == 200: return readme_total_lines(body)
        return None


class Fixture(Live):
    def __init__(self, d): self.d = d
    def c4_feed(self): self.feed_note = "fixture"; return self.d.get("c4_feed", [])
    def sherlock_list(self): return self.d.get("sherlock_list", [])
    def c4_public(self, r): return self.d.get("c4_public", {}).get(r)
    def sherlock_public(self, cid): return self.d.get("sherlock_public", {}).get(str(cid), (None, {}))
    def c4_lines(self, url): return self.d.get("c4_lines", {}).get(url)
    def repo_clonable(self, url): return self.d.get("clonable", {}).get(url, True)
    def hm_counts(self, platform, key): return self.d.get("hm", {}).get(str(key), {"high": 1, "medium": 1})


def readme_total_lines(md):
    best = None
    for line in md.splitlines():
        if re.search(r"total|totals", line, re.I) and "|" in line:
            nums = [int(x.replace(",", "")) for x in re.findall(r"\b\d{1,3}(?:,\d{3})+\b|\b\d{3,6}\b", line)]
            nums = [n for n in nums if 50 <= n <= 200000]
            if nums: best = max(nums) if best is None else max(best, max(nums))
    return best


# ---------- what may never be picked ----------
def blocked_names():
    """(fragment, why): hold-out, excluded, reserved, spent, already run"""
    out = []
    H = C.load_json(C.LIB / "holdout/HOLDOUT.json", {})
    for h in H.get("holdout", []):
        out.append((h.get("contest", "").split("(")[0].strip(), f"hold-out {h.get('id')}"))
        if h.get("code"): out.append((h["code"].split()[0].split("/")[-1], f"hold-out {h.get('id')} repo"))
    for x in H.get("considered_and_excluded", []):
        for part in re.split(r",|\(", x.get("contest", "")):
            part = re.sub(r"^(Sherlock|Code4rena|Cantina)\s+", "", part.strip()).strip(" )")
            if part: out.append((part, "excluded (HOLDOUT.json considered_and_excluded)"))
    for line in H.get("never_scoring", []):
        for m in re.findall(r"\b(olas|brix-money|megapot|metric)\b", line.lower()): out.append((m, "spent (HOLDOUT.json never_scoring)"))
    sys.path.insert(0, str(C.LIB / "scripts"))
    try:
        import bulk_load as BL
        out += [(w, "excluded (bulk_load.EXCLUDED)") for w in BL.EXCLUDED]
        out += [(w, "reserved name (bulk_load.RESERVED_TOKENS)") for w in BL.RESERVED_TOKENS]
        out += [(w, "hold-out word (bulk_load.HOLD_WORDS)") for w in BL.HOLD_WORDS]
    except Exception:
        out += [("usx", "reserved name"), ("althea-liquid-infrastructure", "excluded"), ("ramses-exchange", "excluded")]
    for p in (C.HE / "practice/trend.jsonl", C.HE / "rust-track/trend.jsonl"):
        if p.exists():
            for l in p.read_text().splitlines():
                if l.strip(): out.append((json.loads(l)["contest"], "already run (trend)"))
    for r in C.records():
        out.append((r["target"]["contest"], f"already run ({r['run_id']})"))
    for p in sorted((C.AP / "selections").glob("*.json")) if (C.AP / "selections").exists() else []:
        s = C.load_json(p, {})
        if s.get("stop") == "bounty-list match" and s.get("pick"):          # stopped once: never offered again
            out.append((s["pick"]["contest"], f"matched the bounty list on {s.get('date')}"))
    return [(f, w) for f, w in out if len(C.norm(f)) >= 3]


def blocked_by(name, repo, blocked):
    t = BG.target_strings(name, repo)
    # short names (under 5 letters, e.g. the reserved "usx") also match as a whole word of the raw name or repo
    # ("2026-11-usx-protocol"), not only by equality (audit 10 Dec 2026)
    words = set(re.split(r"[^a-z0-9]+", f"{name} {repo}".lower()))
    for frag, why in blocked:
        n = C.norm(re.sub(r"^\d{4}-\d{2}-", "", frag)) or C.norm(frag)
        if any(n == x or (len(n) >= 5 and n in x) for x in t) or (n and len(n) < 5 and n in words):
            return f"{why}: {frag}"
    return None


def after_cutoff(c):
    """the contest ended after the model cutoff (apcommon.MODEL_CUTOFF): its judging cannot be remembered"""
    return bool(c.get("end")) and c["end"] > C.MODEL_CUTOFF


def memory_risk(start, end):
    if start and start > C.MODEL_CUTOFF: return "low", "contest started after the model cutoff (June 2026): neither code nor judging can be remembered"
    if end and end >= C.add_days(C.MODEL_CUTOFF, -60): return "medium", "code public before the cutoff; judging very likely published after it"
    return "high", "contest and judging before the model cutoff: the model may remember the findings"


# ---------- candidates ----------
def c4_rows(src, today):
    for a in src.c4_feed():
        start, end = (a.get("startTime") or "")[:10], (a.get("endTime") or "")[:10]
        repo = a.get("repo") or ""
        yield {"platform": "Code4rena", "contest": repo.rstrip("/").split("/")[-1] or a.get("slug"), "title": a.get("title"),
               "slug": a.get("slug"), "repo": repo, "status": a.get("status"), "start": start, "end": end,
               "pool": money(a.get("formattedAmount")), "type": a.get("auditType"),
               "code_public": a.get("codeAccess") == "public", "private": a.get("codeAccess") != "public",
               "language": LEAGUE.get((a.get("league") or "").lower())}


def sherlock_rows(src):
    for c in src.sherlock_list():
        ts = lambda x: D.datetime.fromtimestamp(int(x), D.timezone.utc).strftime("%Y-%m-%d") if x else ""
        yield {"platform": "Sherlock", "contest": c.get("title"), "title": c.get("title"), "id": c.get("id"), "repo": None,
               "status": c.get("status"), "start": ts(c.get("starts_at")), "end": ts(c.get("ends_at")), "pool": c.get("prize_pool"),
               "type": c.get("type_label"), "code_public": not c.get("private"), "private": bool(c.get("private")),
               "language": sherlock_language(c.get("title"))}


NOT_SUPPORTED = re.compile(r"\b(xrp|ledger|sui|aptos|move|starknet|cairo|ton|fusaka|ethereum upgrade|go-ethereum|geth|client|bitcoin|polkadot)\b", re.I)


NOT_SUPPORTED_REPO = re.compile(r"(sui|aptos|movement|starknet|cairo|xrpl|xrp|ton|bitcoin)(-|_|contest|$)")


def sherlock_language(title):
    """Sherlock's list names no language: assume Solidity unless the title says otherwise (checked again from the probe)"""
    return None if NOT_SUPPORTED.search(title or "") else "solidity"


def money(s):
    m = re.search(r"([\d,]+(?:\.\d+)?)", str(s or "")); return float(m.group(1).replace(",", "")) if m else None


def type_key(c): return f"{c['platform']}|{c.get('type') or ''}"


def publish_rate(src, rows, platform, typ, today, n=10):
    """share of the last n finished contests of this platform+type whose judged results exist (results not read)"""
    past = sorted([r for r in rows if r["platform"] == platform and (r.get("type") or "") == typ and r["end"] and r["end"] < C.add_days(today, -DUE_DAYS[platform])
                   and not r["private"] and (r["status"] in ("Completed", "FINISHED"))], key=lambda r: r["end"])[-n:]
    if len(past) < 5: return None, len(past)
    ok = 0
    for r in past:
        pub = (src.c4_public(r["contest"]) or (r.get("slug") and src.c4_public(r["slug"]))) if platform == "Code4rena" else src.sherlock_public(r["id"])[0]
        ok += bool(pub)
    return ok / len(past), len(past)


HACK_INBOX = C.ROOT / "hunt-library/inbox/x-hacks.jsonl"
HACK_KINDS = ("solidity", "evm", "rust", "vyper", "solana")


def hack_refs():
    """hub_id -> the latest hack_source.py record (hunt-library/inbox/hack-refs.jsonl), for notes with no GitHub link"""
    p = C.LIB / "inbox" / "hack-refs.jsonl"
    out = {}
    if p.exists():
        for l in p.read_text().splitlines():
            if l.strip():
                r = json.loads(l); out[r.get("hub_id")] = r
    return out


def hack_replays(notes, blocked, bounty_list, refs=None):
    """Hack notes that can be replayed blind (TSK, 9 Dec 2026: they count on the unseen scorecard). A note qualifies when the hack
    happened after the model cutoff (so neither the code's flaw nor its write-up can be remembered), it names the vulnerable code as
    a GitHub repository, and its code is a kind we hunt. Only the protocol, the repository and the hack date leave this function:
    what went wrong stays in the note, which the hunt never sees (HACKS_BEFORE = the hack date)."""
    out, skipped = [], []
    for n in notes or []:
        date, proto, ref = (n.get("date") or "")[:10], n.get("protocol") or "", n.get("vulnerable_ref") or ""
        m = re.search(r"github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)", ref)
        name = f"hack-{date}-{re.sub(r'[^a-z0-9]+', '-', proto.lower()).strip('-')}"
        why = None
        ref = (refs if refs is not None else {}).get(n.get("hub_id")) or {}
        local = ref.get("source_dir") if ref.get("status") == "sourced" else None
        if not date or date <= C.MODEL_CUTOFF: why = "hack on or before the model cutoff"
        elif not m and not local:
            why = ("no GitHub link in the note and no verified source found (hack_source.py: " + (ref.get("status") or "not resolved yet") + ")")
        elif not m:
            b = blocked_by(name, "", blocked) or blocked_by(proto, "", blocked)
            hits = BG.matches(proto, "", bounty_list)
            why = b or ("on the hub's bounty list: " + "; ".join(h["bounty"] or h["key"] for h in hits) if hits else None)
            if not why:
                out.append({"platform": "Hack replay", "contest": name, "kind": "hack_replay", "repo": None, "source_dir": local,
                            "hack_date": date, "protocol": proto, "start": date, "end": date, "pool": None, "language": "solidity",
                            "lines": None, "memory_risk": "low", "memory_note": "the hack happened after the model cutoff",
                            "bounty_check": "no match", "pin": "verified source as deployed, implementations read at the block before the exploit",
                            "hacks_before": date})
                continue
        elif not any(k in HACK_KINDS for k in [str(x).lower() for x in (n.get("code_kind") or [])]): why = "code kind not hunted"
        else:
            repo = "https://github.com/" + m.group(1).removesuffix(".git")
            b = blocked_by(name, repo, blocked) or blocked_by(proto, repo, blocked)
            hits = BG.matches(proto, repo, bounty_list)
            why = b or ("on the hub's bounty list: " + "; ".join(h["bounty"] or h["key"] for h in hits) if hits else None)
            if not why:
                out.append({"platform": "Hack replay", "contest": name, "kind": "hack_replay", "repo": repo, "hack_date": date, "protocol": proto,
                            "start": date, "end": date, "pool": None, "language": None, "lines": None, "memory_risk": "low",
                            "memory_note": "the hack happened after the model cutoff", "bounty_check": "no match",
                            "pin": f"the last commit before {date} on the default branch", "hacks_before": date})
                continue
        skipped.append({"contest": name, "why": why})
    out.sort(key=lambda c: c["hack_date"], reverse=True)
    return out, skipped


def library_contests():
    """name cores of contests whose judged findings the library holds (contest field and every repo in the source
    URL, via hunt-library/scripts/contest_match.py): a practice run on one has its answers on disk"""
    sys.path.insert(0, str(C.LIB / "scripts")); import contest_match as CM
    out, f = set(), C.LIB / "findings-v2/findings.jsonl"
    if f.exists():
        for line in f.open():
            try: out |= CM.row_cores(json.loads(line))
            except ValueError: pass
    return out


def in_library(names, library):
    sys.path.insert(0, str(C.LIB / "scripts")); import contest_match as CM
    return any(CM.core(n) in library for n in names if n and CM.core(n))


def choose(src, today, bounty_list, shadow_recent, banned_types, probe_limit=12, hack_notes=None, library=None, unfiltered=None):
    blocked = blocked_names()
    if unfiltered is None: unfiltered = unfiltered_night(today)
    if library is None: library = library_contests()
    else:
        sys.path.insert(0, str(C.LIB / "scripts")); import contest_match as CM
        library = {CM.core(x) for x in library}
    rows = list(c4_rows(src, today)) + list(sherlock_rows(src))
    cands, rejected = [], []
    for r in rows:
        why = []
        if r["private"] or not r["code_public"]: why.append("private or code not public")
        if r["platform"] == "Code4rena" and r.get("type") != "Audit": why.append(f"type {r.get('type')!r} (mitigation reviews and others are not graded contests)")
        if r["platform"] == "Code4rena" and not r.get("language"): why.append("language not supported (league)")
        b = blocked_by(r["contest"], r.get("repo") or r.get("slug") or "", blocked)
        if b: why.append(b)
        if type_key(r) in banned_types: why.append(f"type banned: {banned_types[type_key(r)]}")
        finished = r["status"] in ("Completed", "FINISHED") or (r["platform"] == "Code4rena" and bool(C4_JUDGING.search(r["status"] or "")))
        open_now = not finished and r["start"] and r["start"] <= today and r["end"] and r["end"] >= C.add_days(today, -SHADOW_WINDOW_DAYS)
        if not finished and not open_now: why.append(f"status {r['status']} and not open (start {r['start']}, end {r['end']})")
        r["kind"] = "past" if finished else "shadow"
        if why:
            rejected.append({**r, "rejected": why}); continue
        r["memory_risk"], r["memory_note"] = memory_risk(r["start"], r["end"])
        r["in_library"] = in_library([r["contest"], r.get("slug"), (r.get("repo") or "").rstrip("/").split("/")[-1]], library)
        cands.append(r)

    # past contests: order, then probe results in order until enough are confirmed
    # ended after the model cutoff first (10 Dec 2026), then lowest memory risk, then language fit, then the most recent
    # (closest to the cutoff, least memorised), then pool. Within the same memory risk, a contest whose judged findings
    # are not in the library goes first (TSK, 10 Dec 2026, after Ekubo: its four answers were already in the library)
    past = sorted([c for c in cands if c["kind"] == "past"], key=lambda c: (0 if after_cutoff(c) else 1, RISK_RANK[c["memory_risk"]], 1 if c.get("in_library") else 0, LANG_RANK.get(c.get("language") or "", 1), -int(c["end"].replace("-", "") or 0), -(c.get("pool") or 0)))
    confirmed, unseen, probed, probes = [], [], 0, 0
    for c in past:
        # a probe that finds an unseen contest (after the cutoff, judging not out) does not use up the past-contest budget
        if probed >= probe_limit or len(confirmed) >= 5 or probes >= UNSEEN_PROBE_CAP: break
        probed += 1; probes += 1
        if c["platform"] == "Code4rena":
            # the report is published under the repo name or the feed slug (2025-12-panoptic -> 2025-12-panoptic-next-core)
            for name in dict.fromkeys([c["contest"], c.get("slug")]):
                if not name: continue
                c["results_public"] = src.c4_public(name)
                if c["results_public"]: c["results_url"] = f"https://code4rena.com/reports/{name}"; break
        else:
            pub, facts = src.sherlock_public(c["id"])
            c["results_public"] = pub
            c["repo"] = "https://github.com/" + facts["template_repo_name"] if facts.get("template_repo_name") else None
            c["lines"] = facts.get("update_nsloc") or facts.get("nsloc") or None
            if c["repo"] and NOT_SUPPORTED_REPO.search(c["repo"].lower()):
                rejected.append({**c, "rejected": [f"language not supported (repo name {c['repo'].split('/')[-1]})"]}); continue
            if c["repo"] and not c.get("in_library"):      # the title alone can miss ("Fluid DEX v2" vs 2026-01-fluid-finance-protocol)
                c["in_library"] = in_library([c["repo"].rstrip("/").split("/")[-1]], library)
            langs = [str(l).lower() for l in (facts.get("languages") or [])]
            if langs and not any(l in ("solidity", "rust", "vyper") for l in langs):
                rejected.append({**c, "rejected": [f"language {langs} not supported"]}); continue
        if c.get("repo") and src.repo_clonable(c["repo"]) is False:
            rejected.append({**c, "rejected": ["code repository not publicly clonable"]}); continue
        if c["results_public"]:
            # TSK, 10 Dec 2026: read ONLY the judged High/Medium counts; a contest with none teaches nothing
            # (Sequence and Covenant both paid $0). Counts only; never titles or text. Not read at all on an
            # unfiltered night (1 in 5). Nothing about the counts reaches the selection file or the hunt.
            if not unfiltered:
                hm = src.hm_counts(c["platform"], c["id"] if c["platform"] == "Sherlock" else (c.get("results_url") or "").rsplit("/", 1)[-1] or c["contest"])
                if hm is None:      # audit 10 Dec 2026: "could not tell" used to pass the filter
                    rejected.append({**c, "rejected": ["could not read the judged High/Medium counts"]}); continue
                if hm["high"] + hm["medium"] == 0:
                    rejected.append({**c, "rejected": ["no judged High or Medium (counts only were read)"]}); continue
            confirmed.append(c)
        elif c["results_public"] is False and after_cutoff(c) and today <= C.add_days(c["end"], DUE_DAYS[c["platform"]]):
            # ended after the cutoff, judging not public yet, still inside the platform's usual judging time: unseen
            c["kind"], c["unseen_why"] = "shadow", "ended after the model cutoff; judged results not public yet"
            unseen.append(c); probed -= 1
        else:
            rejected.append({**c, "rejected": ["judged results not public (cannot be graded)" if c["results_public"] is False else "could not tell whether results are public"]})

    # shadow candidates: platform+type must publish judging reliably
    shadow, rates = [], {}
    for c in [c for c in cands if c["kind"] == "shadow"]:          # running contests, and the unseen ones found above (kind set there)
        k = type_key(c)
        if k not in rates: rates[k] = publish_rate(src, rows, c["platform"], c.get("type") or "", today)
        rate, n = rates[k]
        c["publish_rate"] = {"rate": rate, "of_last": n}
        if rate is None or rate < 0.9:
            rejected.append({**c, "rejected": [f"{k} published judging for {rate if rate is not None else '?'} of its last {n} finished contests (needs 0.9 of >= 5)"]}); continue
        due = C.add_days(c["end"], DUE_DAYS[c["platform"]])
        c["grade_due"], c["unscoreable_after"] = due, C.add_days(due, GRACE_DAYS)
        if c["platform"] == "Sherlock" and not c.get("unseen_why"):       # (an unseen one was probed above)
            pub, facts = src.sherlock_public(c["id"])
            if pub: rejected.append({**c, "rejected": ["results already public: not a shadow run"]}); continue
            c["repo"] = "https://github.com/" + facts["template_repo_name"] if facts.get("template_repo_name") else None
            c["lines"] = facts.get("update_nsloc") or facts.get("nsloc") or None
        shadow.append(c)
    shadow.sort(key=lambda c: (RISK_RANK[c["memory_risk"]], LANG_RANK.get(c.get("language") or "", 1), -(c.get("pool") or 0)))

    replays, replays_skipped = hack_replays(hack_notes, blocked, bounty_list, refs=hack_refs())
    # order of nights: a shadow run when one is due, else a hack replay (unseen, and gradeable at once), else a past contest
    night = "shadow" if (shadow and not shadow_recent) else "hack_replay" if replays else "past"
    if night == "hack_replay":
        return {"night": night, "pick": replays[0], "skipped_bounty_match": [], "stop": None, "shadow": shadow, "past": confirmed,
                "rejected": rejected, "probed": probed, "hack_replays": replays, "hack_replays_skipped": replays_skipped}
    pool = shadow if night == "shadow" else confirmed
    pick, skipped = None, []
    for c in pool:
        if c["platform"] == "Code4rena" and c.get("lines") is None:
            c["lines"] = src.c4_lines(c.get("repo"))
        hits = BG.matches(c["contest"], c.get("repo") or "", bounty_list)
        c["bounty_check"] = "MATCH: " + "; ".join(h["bounty"] or h["key"] for h in hits) if hits else "no match"
        if hits:    # on the hub's bounty list: off limits in practice. Skipped and recorded, and the next candidate is tried
            skipped.append({"contest": c["contest"], "platform": c["platform"], "matched": c["bounty_check"]}); continue   # (TSK, 9 Dec 2026: no manual step)
        pick = c; break
    return {"night": night, "pick": pick, "skipped_bounty_match": skipped, "stop": None if pick else "no eligible target", "shadow": shadow, "past": confirmed, "rejected": rejected, "probed": probed,
            "c4_feed": getattr(src, "feed_note", None)}


def free_selection_path(folder, today):
    """<date>.json, or the first free <date>-b.json, -c.json ... : a second pick the same day never overwrites the
    first (11 Dec 2026: the nightly pick overwrote the day's earlier selection twice)"""
    from pathlib import Path
    folder = Path(folder)
    for suffix in [""] + [f"-{c}" for c in "bcdefghijklmnopqrstuvwxyz"]:
        p = folder / f"{today}{suffix}.json"
        if not p.exists(): return p
    raise RuntimeError(f"more than 26 selections on {today}")


def brief(c):
    keys = ("platform", "contest", "slug", "results_url", "kind", "unseen_why", "start", "end", "pool", "language", "lines", "memory_risk", "in_library", "results_public", "grade_due", "unscoreable_after", "publish_rate", "bounty_check", "repo", "source_dir", "hack_date", "pin", "hacks_before")
    return {k: c.get(k) for k in keys if c.get(k) is not None}


def main(argv):
    today = C.today()
    code, msg = MC.check(C.mode(), today)
    if code == 2:
        print(msg); return 2
    if code == 10:
        sel = C.load_json(C.HE / "bounties/selected.json", {})
        fresh = sel.get("pulled_at") and sel["pulled_at"][:10] >= C.add_days(today, -1)
        items = sorted(sel.get("items") or [], key=lambda i: -(i.get("priority") or 0))
        items = [i for i in items if not (i.get("bond_required") and not i.get("bond_acknowledged"))]
        out = {"date": today, "mode": "live", "pick": items[0] if (fresh and items) else None,
               "reason": "highest priority ticked bounty" if (fresh and items) else ("selected.json older than a day: hunt nothing live" if not fresh else "nothing ticked")}
        print(json.dumps(out, indent=1)); return 0 if out["pick"] else 5
    bl_path = argv[argv.index("--bounty-list") + 1] if "--bounty-list" in argv else BG.LIST
    bounty_list = C.load_json(bl_path)
    if bounty_list is None:
        print(f"NO BOUNTY LIST at {bl_path}: run hub_pull.py first; no practice hunt without the check"); return 4
    src = Fixture(C.load_json(argv[argv.index("--fixture") + 1])) if "--fixture" in argv else Live()
    recs = C.records()
    shadow_recent = any(r.get("kind") == "shadow" and (r.get("dates") or {}).get("sealed", "")[:10] >= C.add_days(today, -7) for r in recs)
    banned = C.load_json(C.AP / "banned-types.json", {})
    notes = [json.loads(l) for l in HACK_INBOX.read_text().splitlines() if l.strip()] if ("--fixture" not in argv and HACK_INBOX.exists()) else []
    res = choose(src, today, bounty_list, shadow_recent, banned, hack_notes=notes)
    rv = C.rules().get("rules_version")
    pick = res["pick"]
    record = {
        "date": today, "made_at": C.now_utc(), "mode": "practice", "rules_version": rv, "night": res["night"],
        "why_this_night": "shadow: none sealed in the last 7 days and one is eligible" if res["night"] == "shadow" else
                          "hack replay: a hack after the model cutoff with its code on GitHub, not yet replayed" if res["night"] == "hack_replay" else
                          ("past: a shadow run was sealed in the last 7 days" if shadow_recent else "past: no eligible shadow contest"),
        "hack_replays_skipped": res.get("hack_replays_skipped") or [],
        "bounty_list": {"path": str(bl_path), "pulled_at": bounty_list.get("pulled_at"), "count": len(bounty_list.get("bounties", []))},
        "pick": brief(pick) if pick else None,
        "stop": res["stop"], "skipped_bounty_match": res.get("skipped_bounty_match") or [],
        "sub_scope_required": bool(pick and (pick.get("lines") or 0) > MAX_LINES),
        "sub_scope_note": None if not pick else ("lines unknown: read the README scope table first; if over 8,000 fix a sub-scope from metadata before opening code (runs/k2/SELECTION.json)" if not pick.get("lines")
                                                   else f"{pick['lines']} lines > {MAX_LINES}: fix a sub-scope from README metadata before opening code" if pick["lines"] > MAX_LINES else "within budget"),
        "reason": None if not pick else (f"{pick['kind']} contest; memory risk {pick['memory_risk']} ({pick['memory_note']}); language {pick.get('language') or 'solidity (Sherlock)'}; pool {pick.get('pool')}; ordered: unseen (running, or ended after the model cutoff with judging not public) first, then ended after the cutoff with results public, then earlier contests by memory risk, language fit, most recent, pool"),
        "checks": {"never_opened": "no code, finding, judging or discussion page opened; results checked for existence only",
                   "bounty_list": pick.get("bounty_check") if pick else None, "hold_out_excluded_reserved_spent": "passed (blocked_names)" if pick else None,
                   "gradeable": ("the hack is the answer: graded at once by a fresh grader, exploited bug found yes or no" if pick and pick["kind"] == "hack_replay" else "results public" if pick and pick["kind"] == "past" else f"grade due {pick.get('grade_due')}, unscoreable after {pick.get('unscoreable_after')}") if pick else None},
        "candidates": {"past_confirmed": [brief(c) for c in res["past"]], "shadow": [brief(c) for c in res["shadow"]]},
        "rejected_sample": [{"contest": r.get("contest"), "platform": r["platform"], "why": r["rejected"]} for r in res["rejected"]
                            if r.get("end", "") >= "2025-06-01" or r.get("kind") == "shadow"][:60],
        "probed_for_results": res["probed"],
        "c4_feed": res.get("c4_feed"),
    }
    print(json.dumps({k: record[k] for k in ("date", "night", "why_this_night", "pick", "stop", "skipped_bounty_match", "sub_scope_required", "sub_scope_note", "reason", "checks", "candidates", "bounty_list", "c4_feed")}, indent=1))
    if "--dry" not in argv:
        out = argv[argv.index("--out") + 1] if "--out" in argv else free_selection_path(C.AP / "selections", today)
        C.write_json(out, record); print(f"written {out}")
    return 3 if res["stop"] == "bounty-list match" else 0 if pick else 5


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
