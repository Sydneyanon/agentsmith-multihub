"""Practice-mode guard (TSK, 9 Dec 2026: the bounty list is "for when we go live"). Read-only.
  python3 hunt-engine/tools/bounty_guard.py --name "<contest name>" --repo "<owner/repo or URL>" [--list <hub-bounty-list.json>]
Checks a practice target's name and repository against every bounty the hub showed us (hub_pull.py writes the list).
Exit 0 = no match; 3 = MATCH: stop, do not hunt this target, and report it; 4 = no bounty list was ever pulled (the
check cannot be made: stop the hunt). Matching is deliberately loose (a false stop costs one night; a false pass
would hunt a live bounty in practice)."""
import json, re, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C

LIST = C.HE / "bounties/hub-bounty-list.json"
AKA = C.HE / "bounties/also-known-as.json"     # bounty key -> other names its programme covers (a product whose name differs from the company's)
GENERIC = {"protocol", "finance", "network", "labs", "dao", "money", "exchange", "swap", "bridge", "chain", "token", "tokens",
           "vault", "vaults", "bounty", "program", "the", "core", "smart", "contracts", "contract", "audit", "audits", "v1", "v2",
           "v3", "v4", "app", "fi", "defi", "finance", "markets", "market", "lend", "lending", "stake", "staking", "foundation",
           "github", "com", "www", "https", "http", "immunefi", "cantina", "hackenproof", "code", "423n4", "sherlock", "bug"}


def names_of(b):
    """the strings a bounty is known by"""
    out = set()
    proj, key, url = b.get("project") or "", b.get("key") or "", b.get("official_url") or ""
    for s in (proj, key, re.sub(r"[?#].*$", "", url).rstrip("/").split("/")[-1] if url else ""):
        n = C.norm(s)
        sig = [w for w in C.words(s) if w not in GENERIC and not w.isdigit()]
        if len(n) >= 4 and sig: out.add(n)          # a name made only of generic words ("Finance Protocol") is not used whole
        if sig and len("".join(sig)) >= 4: out.add("".join(sig))
        out.update(w for w in sig if len(w) >= 5)
    gh = re.search(r"github\.com/([^/]+/[^/?#]+)", url)
    if gh: out.add(C.norm(gh.group(1)))
    return out


def target_strings(name, repo):
    repo = re.sub(r"^https?://(www\.)?github\.com/", "", (repo or "").strip().rstrip("/"))
    last = repo.split("/")[-1] if repo else ""
    t = {C.norm(name), C.norm(repo), C.norm(last)}
    t.update(C.norm(re.sub(r"^\d{4}-\d{2}-", "", x)) for x in (name or "", last))   # 2026-03-intuition -> intuition
    t.update(w for w in C.words(name) + C.words(last) if len(w) >= 5 and w not in GENERIC)
    return {x for x in t if x}


def matches(name, repo, bounty_list):
    t = target_strings(name, repo); hits = []
    aka = {k: v for k, v in C.load_json(AKA, {}).items() if isinstance(v, list)}
    for b in (bounty_list or {}).get("bounties", []):
        for n in names_of(b) | {C.norm(x) for x in aka.get(b.get("key") or "", []) if len(C.norm(x)) >= 4}:
            if any(n == x or (len(n) >= 5 and n in x) or (len(x) >= 5 and x in n) for x in t):
                hits.append({"bounty": b.get("project"), "key": b.get("key"), "official_url": b.get("official_url"), "on": n}); break
    return hits


def main(argv):
    name = argv[argv.index("--name") + 1] if "--name" in argv else ""
    repo = argv[argv.index("--repo") + 1] if "--repo" in argv else ""
    path = argv[argv.index("--list") + 1] if "--list" in argv else LIST
    bl = C.load_json(path)
    if bl is None:
        print(f"NO BOUNTY LIST: {path} was never pulled; the check cannot be made: do not hunt"); return 4
    hits = matches(name, repo, bl)
    if hits:
        for h in hits: print(f"MATCH: {name} / {repo} matches hub bounty {h['bounty']!r} ({h['official_url'] or h['key']}) on {h['on']!r}: STOP")
        return 3
    print(f"no match: {name} / {repo} against {bl.get('count', len(bl.get('bounties', [])))} hub bounties (pulled {bl.get('pulled_at')})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
