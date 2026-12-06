#!/usr/bin/env python3
"""SCOUT-1 sample proposal: whole contest projects from DEV-LIB (dated <= 2025, decision 29) with known High/Medium locations.

    python3 -I scripts/scout/sample.py <repo root> <DEV-LIB manifest.json> <DEV-LIB contests.json> <checkouts dir> \
        <prior picks: CHECKLIST-PILOT sample.json> <FEEDER-1 sample.json> <HUNTER-2 sample.json> <out sample.json>

<checkouts dir>/<contest>/ is the contest repository checked out at DEV-LIB's audited commit (the commit is checked here).

Rules, fixed before any scout or engine output exists:
  1. Candidates: the 19 DEV-LIB contests. Out: the 7 contests whose findings FEEDER-1 or HUNTER-2 used as their main sample
     (2021-11-unlock, 2021-10-mochi, 2022-05-vetoken, 2022-10-nftport, 2022-02-concur, 2022-05-factorydao, 2022-02-foundation).
     2022-02-foundation is the tool-fit practice project instead (eval/brief/SCOUT-1/tool-fit.md).
  2. Scope: the contest README's in-scope list (SCOPE below, with where it comes from). The scout gets the whole repository; the
     scope list is what it is told to rank in.
  3. Size: in-scope file lines (wc -l of the scope files) between 450 and 5000 ("roughly 500-4000" in counted lines; contest
     READMEs count fewer lines than wc -l, e.g. velodrome 3,443 counted against 4,543 file lines).
  4. Known bugs: DEV-LIB rows of the contest with severity High or Medium, location tier `report-lines` or `report-file`
     (`location_documented`), whose located file is in scope. `report-identifier` rows (function named, file inferred) are kept
     apart (`identifier_only`) and are not graded in the primary metric.
     - Findings that were a pick of CHECKLIST-PILOT, FEEDER-1 or HUNTER-2 are excluded (we know their earlier results).
     - Findings at the same location (same file and the same function set) are one graded LOCATION; its member findings are listed.
  5. Sealed check (hashes only, the DEV-LIB/MODERN-LIB method): the sha256 of every .sol file of each repository tree against every
     *sha256 value in eval/brief/Q-017/heldout-manifest.json and eval/brief/N-12/heldout-2-manifest.json ("pairs" rule and the wide
     rule: any 64-hex value in the raw file). Reservations (eval/reserved-sources.json): the blind-half rule on the lowercase
     owner/repository of the contest and findings repositories, and the name tokens, on repository names and every in-scope path.
     Not checked here (stated in the proposal): the `dev-pool-used` list (eval/dev-pool/used.json is a forbidden path); DEV-LIB's
     project check passed these contests when DEV-LIB was built and is not re-run.
Only counts and hashes are written; nothing here reads a sealed folder.
"""
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT, MAN, CONTESTS, CO, P_CK, P_FD, P_H2, OUT = sys.argv[1:9]
sha = lambda b: hashlib.sha256(b).hexdigest()
USED = ["2021-11-unlock", "2021-10-mochi", "2022-05-vetoken", "2022-10-nftport", "2022-02-concur", "2022-05-factorydao", "2022-02-foundation"]
PRACTICE = "2022-02-foundation"
LO, HI = 450, 5000

# in-scope lists, from each contest README at the audited commit
SCOPE = {
    "2021-04-marginswap": ("README 'Contracts' list (all files of contracts/)", [f"contracts/{n}.sol" for n in (
        "Admin", "BaseLending", "BondLending", "CrossMarginAccounts", "CrossMarginLiquidation", "CrossMarginTrading", "Fund",
        "HourlyBondSubscriptionLending", "IncentiveDistribution", "IncentivizedHolder", "IsolatedMarginAccounts", "IsolatedMarginLiquidation",
        "IsolatedMarginTrading", "Lending", "MarginRouter", "PriceAware", "RoleAware", "Roles", "UniswapStyleLib")]),
    "2021-09-defiProtocol": ("README lines 11-17", [f"contracts/contracts/{n}.sol" for n in ("Factory", "Basket", "Auction")]),
    "2021-10-defiProtocol": ("README lines 11-17", [f"contracts/contracts/{n}.sol" for n in ("Factory", "Basket", "Auction")]),
    "2021-10-tally": ("README table lines 36-39 (mocks left out)", ["contracts/swap/Swap.sol", "contracts/utils/Math.sol",
                                                                       "contracts/governance/EmergencyGovernable.sol", "contracts/governance/EmergencyPausable.sol"]),
    "2021-12-perennial": ("README 'Contracts In Scope' lines 32-54", [f"protocol/contracts/{n}.sol" for n in (
        "collateral/Collateral", "collateral/types/OptimisticLedger", "factory/Factory", "factory/UFactoryProvider", "incentivizer/Incentivizer",
        "incentivizer/types/Program", "incentivizer/types/ProgramInfo", "oracle/ChainlinkOracle", "product/Product", "product/ProductProviderBase",
        "product/types/ProductProvider", "product/types/accumulator/AccountAccumulator", "product/types/accumulator/Accumulator",
        "product/types/accumulator/VersionedAccumulator", "product/types/position/AccountPosition", "product/types/position/Position",
        "product/types/position/PrePosition", "product/types/position/VersionedPosition", "utils/types/Fixed18", "utils/types/Token18",
        "utils/types/UFixed18", "utils/unstructured/UOwnable", "utils/unstructured/UReentrancyGuard")]),
    "2022-03-prepo": ("README lines 31-65 (each contract with its interface)", [f"contracts/core/{n}.sol" for n in (
        "AccountAccessController", "interfaces/IAccountAccessController", "CollateralDepositRecord", "interfaces/ICollateralDepositRecord",
        "DepositHook", "WithdrawHook", "interfaces/IHook", "SingleStrategyController", "interfaces/IStrategyController", "interfaces/IStrategy",
        "Collateral", "interfaces/ICollateral", "LongShortToken", "interfaces/ILongShortToken", "PrePOMarket", "interfaces/IPrePOMarket",
        "PrePOMarketFactory", "interfaces/IPrePOMarketFactory")]),
    "2022-05-velodrome": ("README 'Contest Scope' lines 13-39", [f"contracts/contracts/{n}.sol" for n in (
        "Velo", "VotingEscrow", "Pair", "PairFees", "factories/PairFactory", "Router", "VelodromeLibrary", "RewardsDistributor", "Minter",
        "Gauge", "factories/GaugeFactory", "Bribe", "factories/BribeFactory", "Voter", "VeloGovernor", "redeem/RedemptionSender",
        "redeem/RedemptionReceiver")]),
    "2022-08-fiatdao": ("README 'Files in scope' lines 16-21", ["contracts/features/Blocklist.sol", "contracts/VotingEscrow.sol",
                                                                "contracts/interfaces/IBlocklist.sol", "contracts/interfaces/IVotingEscrow.sol",
                                                                "contracts/interfaces/IERC20.sol"]),
    "2022-08-rigor": ("README 'Files in scope' lines 149-163", [f"contracts/{n}.sol" for n in (
        "DebtToken", "ProjectFactory", "HomeFiProxy", "Disputes", "HomeFi", "Project", "Community", "libraries/SignatureDecoder", "libraries/Tasks")]),
    "2022-09-vtvl": ("README lines 21-33", ["contracts/token/FullPremintERC20Token.sol", "contracts/token/VariableSupplyERC20Token.sol",
                                            "contracts/AccessProtected.sol", "contracts/VTVLVesting.sol"]),
    "2022-10-blur": ("README 'Files in scope' lines 86-101", [f"contracts/{n}.sol" for n in (
        "lib/ReentrancyGuarded", "lib/ERC1967Proxy", "PolicyManager", "matchingPolicies/StandardPolicyERC1155", "matchingPolicies/StandardPolicyERC721",
        "ExecutionDelegate", "lib/EIP712", "BlurExchange", "lib/MerkleVerifier", "lib/OrderStructs")]),
    "2022-11-frankendao": ("README 'Audit Scope' lines 27-34", ["src/Governance.sol", "src/Staking.sol", "src/Executor.sol",
                                                                 "src/proxy/GovernanceProxy.sol", "src/utils/Admin.sol", "src/utils/Refundable.sol"]),
    "2022-02-foundation": ("README 'Scope' lines 115-127: contracts/ minus FoundationTreasury and its own dependencies, mocks and interfaces",
                           [f"contracts/{n}.sol" for n in (
                               "FETH", "FNDNFTMarket", "libraries/AccountMigrationLibrary", "libraries/LockedBalance", "mixins/Constants",
                               "mixins/FoundationTreasuryNode", "mixins/NFTMarketAuction", "mixins/NFTMarketBuyPrice", "mixins/NFTMarketCore",
                               "mixins/NFTMarketCreators", "mixins/NFTMarketFees", "mixins/NFTMarketOffer", "mixins/NFTMarketPrivateSale",
                               "mixins/NFTMarketReserveAuction", "mixins/OZ/AccessControlUpgradeable", "mixins/OZ/ERC165Checker",
                               "mixins/SendValueWithFallbackWithdraw")]),
}
# project_root / npm_root / npm_cutoff exactly as DEV-LIB's fetch specs used them (scripts/re-corpus/fetch_closure.py)
ROOTS = {"2021-09-defiProtocol": ("", "contracts"), "2021-10-defiProtocol": ("", "contracts"), "2021-12-perennial": ("", "protocol"),
         "2022-05-velodrome": ("contracts", "contracts")}


def sha_fields(o, acc):
    if isinstance(o, dict):
        for k, v in o.items():
            if k.lower().endswith("sha256") and isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v):
                acc.add(v)
            else:
                sha_fields(v, acc)
    elif isinstance(o, list):
        for v in o:
            sha_fields(v, acc)
    return acc


def where(loc):
    """file, lines and functions of a row that is not graded (the grader still counts a suspect there as a real bug)"""
    return {"file": loc["file"], "lines": loc.get("lines") or [], "functions": loc.get("functions") or []}


def main():
    man = json.load(open(MAN))["rows"]
    contests = json.load(open(CONTESTS))
    prior = set()
    for p in (P_CK, P_FD, P_H2):
        for x in json.load(open(p))["picks"]:
            prior.add(x["id"])
    sealed_pairs, sealed_wide = set(), set()
    for p in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
        raw = open(os.path.join(ROOT, p), "rb").read()
        sha_fields(json.loads(raw).get("pairs", []), sealed_pairs)
        sealed_wide |= {x.decode() for x in re.findall(rb"\b[0-9a-f]{64}\b", raw)}
    res = json.load(open(os.path.join(ROOT, "eval/reserved-sources.json")))
    tokens = [t.lower() for r in res["reservations"] if r["kind"] == "name-token" for t in r["match"]]
    reserved_repos = {m.lower() for r in res["reservations"] if r["kind"] == "repository" for m in r["match"]}
    blind = lambda repo: int(sha(repo.lower().encode())[0], 16) >= 8
    token_hit = lambda text: any(t in set(re.findall(r"[a-z0-9]+", text.lower())) for t in tokens)

    projects, skipped, checks = [], [], {"sealed_hashes_pairs_rule": len(sealed_pairs), "sealed_hashes_wide_rule": len(sealed_wide),
                                         "sol_files_hashed": 0, "sealed_matches_pairs_rule": 0, "sealed_matches_wide_rule": 0,
                                         "blind_half_hits": 0, "name_token_hits": 0, "reserved_repository_hits": 0}
    for cid in sorted(contests):
        rows = [r for r in man if r["contest"] == cid]
        if not rows:
            skipped.append({"contest": cid, "reason": "no DEV-LIB finding rows"})
            continue
        if cid in USED and cid != PRACTICE:
            skipped.append({"contest": cid, "reason": "used as the main sample of FEEDER-1 or HUNTER-2"})
            continue
        if cid not in SCOPE:
            skipped.append({"contest": cid, "reason": "no scope list"})
            continue
        c = contests[cid]
        repo = rows[0]["origin"]["repository"].replace("https://github.com/", "")
        d = os.path.join(CO, cid)
        head = subprocess.run(["git", "-C", d, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        if head != c["audit_commit"]:
            raise SystemExit(f"{cid}: checkout at {head}, not {c['audit_commit']}")
        tree = subprocess.run(["git", "-C", d, "ls-files"], capture_output=True, text=True, check=True).stdout.split("\n")
        sols = [p for p in tree if p.endswith(".sol")]
        sealed = {"pairs": 0, "wide": 0}
        for p in sols:
            h = sha(open(os.path.join(d, p), "rb").read())
            checks["sol_files_hashed"] += 1
            sealed["pairs"] += h in sealed_pairs
            sealed["wide"] += h in sealed_wide
        checks["sealed_matches_pairs_rule"] += sealed["pairs"]
        checks["sealed_matches_wide_rule"] += sealed["wide"]
        src, scope = SCOPE[cid]
        for s in scope:
            if s not in tree:
                raise SystemExit(f"{cid}: scope file {s} not in the tree")
        lines = sum(open(os.path.join(d, s), "rb").read().count(b"\n") for s in scope)
        repos = [repo, f"{repo}-findings" if c["org"] == "code-423n4" else f"{repo}-judging"]
        bh = [r for r in repos if blind(r)]
        th = [x for x in repos + scope if token_hit(x)]
        rr = [r for r in repos if r.lower() in reserved_repos]
        checks["blind_half_hits"] += len(bh)
        checks["name_token_hits"] += len(th)
        checks["reserved_repository_hits"] += len(rr)
        known, ident, excluded = [], [], []
        for r in sorted(rows, key=lambda r: r["id"]):
            if r["severity"] not in ("High", "Medium"):
                continue
            loc = r["location"]
            if loc["file"] not in scope:
                excluded.append({"id": r["id"], "reason": f"located outside the scope list ({loc['file']})", **where(loc)})
                continue
            if r["id"] in prior:
                excluded.append({"id": r["id"], "reason": "a pick of CHECKLIST-PILOT, FEEDER-1 or HUNTER-2", **where(loc)})
                continue
            row = {"id": r["id"], "severity": r["severity"], "class": r["class"], "tier": loc["tier"], "file": loc["file"],
                   "lines": loc.get("lines") or [], "functions": loc.get("functions") or [], "file_sha256": r["sha256"]}
            (known if r.get("location_documented") else ident).append(row)
        locs = {}
        for k in known:
            key = (k["file"], tuple(sorted(k["functions"]))) if k["functions"] else (k["file"], tuple(map(tuple, k["lines"])))
            locs.setdefault(key, []).append(k)
        located = [{"loc": f"{cid}#L{i + 1:02d}", "file": key[0], "functions": sorted({f for m in ms for f in m["functions"]}),
                    "lines": [ln for m in ms for ln in m["lines"]], "findings": [m["id"] for m in ms],
                    "max_severity": "High" if any(m["severity"] == "High" for m in ms) else "Medium"}
                   for i, (key, ms) in enumerate(sorted(locs.items(), key=lambda kv: (kv[0][0], str(kv[0][1]))))]
        pr, nr = ROOTS.get(cid, ("", ""))
        ok_size = LO <= lines <= HI
        entry = {"contest": cid, "platform": rows[0]["platform"], "repository": f"https://github.com/{repo}", "commit": c["audit_commit"],
                 "contest_end": c["end"], "report_date": c["report_date"], "scope_source": src, "scope": scope, "scope_lines": lines,
                 "tree_sol_files": len(sols), "project_root": pr, "npm_root": nr, "npm_cutoff": c["start"][:10],
                 "sealed_matches": sealed, "blind_half_repos": bh, "name_token_hits": th, "reserved_repo_hits": rr,
                 "known_findings": len(known), "known_locations": located, "identifier_only": ident, "excluded_findings": excluded,
                 "role": "practice" if cid == PRACTICE else ("sample" if ok_size and not (bh or th or rr or sealed["pairs"] or sealed["wide"]) and located else "out")}
        if entry["role"] == "out":
            entry["out_reason"] = ("size" if not ok_size else "reservation/sealed" if (bh or th or rr or sealed["pairs"] or sealed["wide"])
                                   else "no documented in-scope location")
        projects.append(entry)
    sample = [p for p in projects if p["role"] == "sample"]
    doc = {"schema": "agentsmith-scout-1-sample/1", "rules": __doc__.split("Rules, fixed")[1].strip(), "checks": checks,
           "skipped": skipped, "projects": projects,
           "summary": {"sample_projects": len(sample), "graded_locations": sum(len(p["known_locations"]) for p in sample),
                       "graded_findings": sum(p["known_findings"] for p in sample), "high_locations": sum(1 for p in sample for l in p["known_locations"] if l["max_severity"] == "High"),
                       "identifier_only": sum(len(p["identifier_only"]) for p in sample), "scope_lines": sum(p["scope_lines"] for p in sample)}}
    json.dump(doc, open(OUT, "w"), indent=1)
    for p in projects:
        print(f"{p['contest']:22s} {p['role']:8s} lines={p['scope_lines']:5d} files={len(p['scope']):2d} locs={len(p['known_locations']):2d} "
              f"findings={p['known_findings']:2d} ident={len(p['identifier_only'])} excl={len(p['excluded_findings'])} {p.get('out_reason', '')}")
    print(json.dumps(doc["summary"]), json.dumps(checks))


if __name__ == "__main__":
    main()
