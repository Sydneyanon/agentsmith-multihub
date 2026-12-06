#!/usr/bin/env python3
"""MODERN-LIB builder: joins the hand-written entries (sources/entries-src.json) with the DeFiHackLabs incident lists, hashes each
PoC, runs the sealed and reservation checks, and writes manifest.json. No engine, analyser, compiler or RPC is used.

    python3 -I build_modernlib.py <repo root> <DeFiHackLabs checkout> <dhl-candidates.json> <out manifest.json>

  - <DeFiHackLabs checkout> is a sparse checkout of github.com/SunWeb3Sec/DeFiHackLabs holding only past/2023..2025 and
    src/test/2023-*..2025-* (no 2026 path is checked out or read). <dhl-candidates.json> is the output of parse_dhl_lists.py.
  - Date rule (TSK decision 29): every entry must be dated 2023-01-01..2025-12-31; anything else stops the build.
  - Sealed check, hashes only (as DEV-LIB): every *sha256 value in eval/brief/Q-017/heldout-manifest.json and
    eval/brief/N-12/heldout-2-manifest.json, read in code. Two sets are built: the values inside "pairs" (DEV-LIB's rule) and every
    sha256-shaped value anywhere in the two files (wider). Each PoC file's sha256 is checked against both. Only counts are printed.
  - Reservation checks, in code, counts only: the blind half (sha256 of lowercase owner/repo starting 8-f) for every repository an
    entry uses or cites, and the name-token reservations of eval/reserved-sources.json against each entry's protocol name. A hit drops
    the entry (or the cited repository link) and is counted; which reservation matched is not written.
  - Library overlap (information only, study material may overlap the Library): the Library's DeFiHackLabs entry id with the same
    date and name, from library/records/entries.json.
"""
import hashlib, json, os, re, subprocess, sys

ROOT, DHL, CAND, OUT = sys.argv[1:5]
HERE = os.path.dirname(os.path.abspath(__file__))
sha = lambda b: hashlib.sha256(b).hexdigest()
SRC = json.load(open(os.path.join(HERE, "..", "sources", "entries-src.json")))
cand = json.load(open(CAND))
strip_dash = lambda n: re.sub(r"^-\s*", "", n)
by_key = {c["date"] + "|" + strip_dash(c["name"]): c for c in cand}
dhl_commit = subprocess.run(["git", "-C", DHL, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()

def sha_fields(o, acc):
    if isinstance(o, dict):
        for k, v in o.items():
            if k.lower().endswith("sha256") and isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v): acc.add(v)
            else: sha_fields(v, acc)
    elif isinstance(o, list):
        for v in o: sha_fields(v, acc)
    return acc
sealed_pairs, sealed_wide = set(), set()
for p in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
    raw = open(os.path.join(ROOT, p), "rb").read()
    sha_fields(json.loads(raw).get("pairs", []), sealed_pairs)
    sealed_wide |= {x.decode() for x in re.findall(rb"\b[0-9a-f]{64}\b", raw)}

res = json.load(open(os.path.join(ROOT, "eval/reserved-sources.json")))
name_tokens = [t.lower() for r in res["reservations"] if r["kind"] == "name-token" for t in r["match"]]
def token_hit(text):
    words = set(re.findall(r"[a-z0-9]+", text.lower()))
    return any(t in words for t in name_tokens)
blind = lambda repo: int(sha(repo.lower().encode())[0], 16) >= 8
REPO_RE = re.compile(r"https://github\.com/([^/\s]+/[^/\s#?]+)")

lib = json.load(open(os.path.join(ROOT, "library/records/entries.json")))["entries"]
lib_ids = {e["id"] for e in lib if e.get("source") == "defihacklabs"}
def lib_id(date, name):
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    i = f"dfhl-{date.replace('-', '')}-{slug}"
    return i if i in lib_ids else None

CHAIN_RE = re.compile(r"createSelectFork\(\s*\"([a-zA-Z0-9_]+)\"")
CHAIN_FIX = {"mainnet": "ethereum", "eth": "ethereum", "bsc": "bsc", "arbitrum": "arbitrum", "optimism": "optimism", "polygon": "polygon"}
checks = {"entries_in": len(SRC), "sealed_hashes_read_pairs_rule": len(sealed_pairs), "sealed_hashes_read_wide_rule": len(sealed_wide),
          "poc_files_hashed": 0, "sealed_matches_pairs_rule": 0, "sealed_matches_wide_rule": 0,
          "dropped_reserved_name_token": 0, "dropped_blind_half_repository": 0, "cited_repos_removed_blind_half": 0,
          "dhl_repository_blind_half": blind("sunweb3sec/defihacklabs")}
rows = []
for s in SRC:
    if s.get("dhl"):
        d, n = s["dhl"].split("|", 1)
        c = by_key[f"{d}|{n}"]
        date = f"{d[:4]}-{d[4:6]}-{d[6:]}"
        name, dhl_type, loss = n, c["type"], c["lost"]
        pocs = [s["poc_override"]] if s.get("poc_override") else c["poc"]
        refs = [f"https://github.com/SunWeb3Sec/DeFiHackLabs/blob/{dhl_commit}/past/{d[:4]}/README.md"] + c["links"]
        date_source = f"DeFiHackLabs past/{d[:4]}/README.md heading '{d} {n}' (incident date) @ {dhl_commit[:12]}"
    else:
        date, name, dhl_type, loss, pocs, refs = s["date"], s["name"], s["dhl_type"], s["loss"], [], list(s["refs"])
        date_source = "public post-mortem / disclosure date (see refs)"
    if not ("2023-01-01" <= date <= "2025-12-31"): raise SystemExit(f"date out of window: {date} {name}")
    if token_hit(f"{name} {s['protocol']}"):
        checks["dropped_reserved_name_token"] += 1; continue
    kept = []
    for r in refs:
        m = REPO_RE.match(r)
        if m and m.group(1).lower() != "sunweb3sec/defihacklabs" and blind(m.group(1).rstrip(".git")):
            checks["cited_repos_removed_blind_half"] += 1; continue
        kept.append(r)
    poc_rows, chain = [], s.get("chain")
    for p in pocs:
        b = open(os.path.join(DHL, p), "rb").read()
        h = sha(b); checks["poc_files_hashed"] += 1
        sp, sw = h in sealed_pairs, h in sealed_wide
        checks["sealed_matches_pairs_rule"] += sp; checks["sealed_matches_wide_rule"] += sw
        m = CHAIN_RE.search(b.decode("utf8", "replace"))
        if m and not chain: chain = CHAIN_FIX.get(m.group(1), m.group(1))
        poc_rows.append({"path": p, "url": f"https://github.com/SunWeb3Sec/DeFiHackLabs/blob/{dhl_commit}/{p}", "sha256": h,
                         "lines": b.count(b"\n"), "fork_test": bool(m), "run": f"forge test --contracts ./{p} -vvv (needs an archive RPC for the fork; not run here)",
                         "sealed_match": sp or sw})
    if any(p["sealed_match"] for p in poc_rows): continue
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    rows.append({
        "id": f"ml-{date.replace('-', '')}-{slug}", "date": date, "year": int(date[:4]), "date_source": date_source,
        "name": name, "protocol": s["protocol"], "chain": chain, "technique_class": s["class"], "library_class": s["library_class"],
        "source_label": dhl_type, "loss": loss, "mechanism": s["mechanism"], "root_cause_location": s["root_cause"],
        "mechanism_confidence": s["confidence"],
        "mechanism_basis": "written for this library from the DeFiHackLabs PoC and its header, the cited public analyses and public knowledge of the incident; the cited post-mortem hosts were mostly not fetchable here (README, Blocked hosts)",
        "sources": kept, "source_kind": "defihacklabs" if s.get("dhl") else "post-mortem",
        "foundry_poc": {"exists": bool(poc_rows), "files": poc_rows},
        "library_overlap": lib_id(date, name) if s.get("dhl") else None,
        "sealed_check": {"method": "PoC sha256 vs Q-017 heldout + N-12 heldout-2 sha256 fields (pairs rule and wide rule); reserved name tokens; blind half",
                         "result": "no match" if poc_rows else "no file to hash (post-mortem only); name-token and blind-half checks passed"},
    })
checks["entries_out"] = len(rows)
json.dump({"schema": "agentsmith-modern-lib/1", "built": "2026-12-06", "study_window": "2023-01-01..2025-12-31 (TSK decision 29)",
           "defihacklabs_commit": dhl_commit, "checks": checks, "entries": rows}, open(OUT, "w"), indent=1, ensure_ascii=False)
open(OUT, "a").write("\n")
print(json.dumps(checks))
