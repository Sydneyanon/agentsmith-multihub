"""Chimera-style shared property harness (Recon-Fuzz/chimera layout).
Setup.sol / TargetFunctions.sol / Properties.sol are either generated generically from the Stage-1 model
(deterministic path) or supplied by an AI step in <run>/ai-tasks/harness/. Runner contracts for each tool
(CryticTester for Echidna/Medusa, CryticToFoundry for Foundry/ItyFuzz, HuntSymbolic for forge --symbolic/Halmos,
HuntVerify for Echidna verification mode) are always regenerated from whatever Setup/Targets/Properties exist."""
import re, json, shutil
from pathlib import Path
from .common import ENGINE_ROOT

HDIR = "test/recon"
ELEM = re.compile(r"^(u?int\d*|address|bool|bytes\d*|string)$")

def _uint_default(name):
    n = name.lower()
    if "fee" in n: return "3000"
    if "tickspacing" in n or n.endswith("spacing"): return "60"
    if "decimal" in n: return "18"
    if any(k in n for k in ("time", "duration", "period", "delay", "epoch")): return "7 days"
    if "bps" in n or "basis" in n: return "100"
    return "1e18"

def _addr_default(name, deployed, lz=False):
    n = name.lower().strip("_")
    if lz and "endpoint" in n: return "address(lzEp[0])"   # v1.2 P4: OApps/OFTs get the offline LZ mock endpoint
    if n in ("token1", "quote", "quotetoken", "tokenb"): return "address(tokenB)"
    if "token" in n or "asset" in n or "underlying" in n or n in ("weth", "weth9", "usdc"): return "address(tokenA)"
    for cname, var in deployed:
        if cname.lower() in n or n in cname.lower():
            return f"address({var})"
    return "address(this)"

def _arg_default(name, typ, deployed, lz=False):
    if typ == "address": return _addr_default(name, deployed, lz)
    if typ.startswith("uint"):
        if lz and re.search(r"eid", name, re.I): return "LZ_EID0"
        bits = int(typ[4:] or 256); v = _uint_default(name)
        return v if bits >= 128 else f"{typ}(({v}) % (2**{bits}))"   # width-safe literal (was a compile error for uint32 etc.)
    if typ.startswith("int"): return "0"
    if typ == "bool": return "true"
    if typ.startswith("bytes") and typ != "bytes": return f"{typ}(0)"
    if typ in ("bytes",): return '""'
    if typ == "string": return '"hunt"'
    return None

def generate_generic(ws: Path, model: dict, promises: dict, info: dict):
    hd = ws / HDIR; hd.mkdir(parents=True, exist_ok=True)
    shutil.copy(ENGINE_ROOT / "templates/harness/MockToken.sol", hd / "HuntMockToken.sol")
    imports, decls, deploys, deployed, targets_code = [], [], [], [], []
    lz = uses_layerzero(ws)
    if lz:
        for f in (ENGINE_ROOT / "templates/harness/lz").glob("*.sol"): shutil.copy(f, hd / f.name)
    seen = set()
    money_names = {(m["contract"], m["function"]) for m in model.get("money_functions", [])}
    # deploy order: fewer constructor params first
    cands = [c for c in model.get("contracts", []) if not (c["interface"] or c["library"] or c["abstract"])]
    cands.sort(key=lambda c: len(c["ctor_params"]))
    skipped = []
    for c in cands:
        if c["name"] in seen: continue
        if not all(ELEM.match(t) for _, t in c["ctor_params"]):
            skipped.append(f"{c['name']}: non-elementary constructor params"); continue
        seen.add(c["name"])
        var = f"c_{c['name']}"
        args = [_arg_default(n, t, deployed, lz) for n, t in c["ctor_params"]]
        imports.append(f'import {{{c["name"]}}} from "{c["file"].lstrip("./")}";')
        decls.append(f"    {c['name']} internal {var};")
        deploys.append(f"        try new {c['name']}({', '.join(args)}) returns ({c['name']} x) {{ {var} = x; targets.push(address(x)); }} catch {{ deployFailed.push(\"{c['name']}\"); }}")
        deployed.append((c["name"], var))
        if lz and any(f["name"] == "setPeer" for f in c["functions"]):
            # loopback peer: the OApp is its own peer on the hub eid, so send -> deliver -> lzReceive runs offline
            deploys.append(f"        if (address({var}) != address(0)) {{ try {var}.setPeer(LZ_EID0, _b32(address({var}))) {{}} catch {{}} }}")
        idx = {}
        for fn in c["functions"]:
            if fn.get("error") or fn.get("view") or fn.get("visibility") not in ("public", "external") or not fn.get("elementary_params"):
                continue
            if fn["name"] in ("receive", "fallback", "constructor") or fn["name"].startswith("slither"): continue
            k = idx.get(fn["name"], 0); idx[fn["name"]] = k + 1
            wname = f"{var}_{fn['name']}" + (f"_{k}" if k else "")
            params = ", ".join(f"{t}{' memory' if t in ('bytes','string') else ''} a{i}" for i, (_, t) in enumerate(fn["params"]))
            callargs = ", ".join(f"a{i}" for i in range(len(fn["params"])))
            tag = " /// @money" if (c["name"], fn["name"]) in money_names else ""
            targets_code.append(
                f"    function {wname}({params}) public{tag}\n    {{\n        if (address({var}) == address(0)) return;\n"
                f"        vm.prank(currentActor);\n        {var}.{fn['name']}({callargs});\n    }}\n")
    setup = f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED by hunt-engine (generic deterministic path). Replace via <run>/ai-tasks/harness/Setup.sol.
import {{BaseSetup}} from "@chimera/BaseSetup.sol";
import {{vm}} from "@chimera/Hevm.sol";
import {{HuntMockToken}} from "./HuntMockToken.sol";
{'import {HuntLzBase} from "./HuntLzHarness.sol";' if lz else ''}
{chr(10).join(imports)}

abstract contract Setup is BaseSetup{', HuntLzBase' if lz else ''} {{
    HuntMockToken internal tokenA;
    HuntMockToken internal tokenB;
    address[] internal actors;
    address internal currentActor;
    address[] internal targets;
    string[] internal deployFailed;
    uint256 internal constant INITIAL = 1_000_000e18;
{chr(10).join(decls)}

    function setup() internal virtual override {{
        tokenA = new HuntMockToken("HuntA", "HA", 18);
        tokenB = new HuntMockToken("HuntB", "HB", 18);
{'        _lzInit(2);' if lz else ''}
        actors.push(address(0x10000)); actors.push(address(0x20000)); actors.push(address(0x30000));
        currentActor = actors[0];
{chr(10).join(deploys)}
        for (uint256 i = 0; i < actors.length; i++) {{
            tokenA.mint(actors[i], INITIAL); tokenB.mint(actors[i], INITIAL);
            for (uint256 j = 0; j < targets.length; j++) {{
                vm.prank(actors[i]); tokenA.approve(targets[j], type(uint256).max);
                vm.prank(actors[i]); tokenB.approve(targets[j], type(uint256).max);
            }}
        }}
    }}
}}
"""
    props_extra, prop_names = [], []
    # ERC20-like deployed targets -> supply conservation
    for c in cands:
        if c["name"] not in seen: continue
        fnames = {f["name"] for f in c["functions"]}
        if {"totalSupply", "balanceOf"} <= fnames:
            var = f"c_{c['name']}"
            props_extra.append(f"""    /// promise G-SUPPLY (auto)
    function property_supply_{c['name']}() public view returns (bool) {{
        if (address({var}) == address(0)) return true;
        uint256 s;
        for (uint256 i = 0; i < actors.length; i++) s += {var}.balanceOf(actors[i]);
        return s <= {var}.totalSupply();
    }}
""")
    todo = "\n".join(f"    // TODO(AI) promise {p['id']} [{p['rarity']}]: {p['title']}\n    //   template: {p['invariant_template']}"
                     for p in promises.get("selected", []) if not p.get("auto"))[:6000]
    props = f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED by hunt-engine. Generic auto-bound promises + TODOs for the AI harness step.
import {{Asserts}} from "@chimera/Asserts.sol";
import {{Setup}} from "./Setup.sol";
{'import {HuntLzProps} from "./HuntLzHarness.sol";' if lz else ''}

abstract contract Properties is Setup, Asserts{', HuntLzProps' if lz else ''} {{
    /// promise G-NOFREEPROFIT (auto): actors never hold more mock tokens than they were minted
    function property_actor_no_free_profit() public view returns (bool) {{
        for (uint256 i = 0; i < actors.length; i++) {{
            if (tokenA.balanceOf(actors[i]) + tokenB.balanceOf(actors[i]) > 2 * INITIAL) return false;
        }}
        return true;
    }}
{''.join(props_extra)}
{todo}
}}
"""
    tf = f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED by hunt-engine (generic). One wrapper per state-changing elementary-arg function of each deployed target.
import {{BaseTargetFunctions}} from "@chimera/BaseTargetFunctions.sol";
import {{vm}} from "@chimera/Hevm.sol";
import {{Properties}} from "./Properties.sol";
{'import {HuntLzTargets} from "./HuntLzHarness.sol";' if lz else ''}

abstract contract TargetFunctions is BaseTargetFunctions, Properties{', HuntLzTargets' if lz else ''} {{
    function hunt_switchActor(uint256 i) public {{ currentActor = actors[i % actors.length]; }}
    function hunt_warp(uint256 s) public {{ vm.warp(block.timestamp + between(s, 1, 30 days)); vm.roll(block.number + 1); }}

{''.join(targets_code)}}}
"""
    (hd / "Setup.sol").write_text(setup)
    (hd / "Properties.sol").write_text(props)
    (hd / "TargetFunctions.sol").write_text(tf)
    return {"deployed": [d[0] for d in deployed], "skipped": skipped, "n_wrappers": len(targets_code), "lz_mock": lz}

def install_ai_harness(ws: Path, ai_dir: Path):
    hd = ws / HDIR; hd.mkdir(parents=True, exist_ok=True)
    used = []
    if ai_dir.exists():
        for f in ai_dir.glob("*.sol"):
            shutil.copy(f, hd / f.name); used.append(f.name)
    if used and not (hd / "HuntMockToken.sol").exists():
        shutil.copy(ENGINE_ROOT / "templates/harness/MockToken.sol", hd / "HuntMockToken.sol")
    install_lz_mock(ws, hd)
    return used

def uses_layerzero(ws: Path) -> bool:
    """target imports LayerZero V2 OApp/OFT (any copy/version) -> cross-chain flows need the offline mock"""
    for d in ("src", "contracts"):
        for f in (ws / d).rglob("*.sol") if (ws / d).exists() else []:
            try: t = f.read_text(errors="replace")
            except Exception: continue
            if re.search(r"(OAppCore|OAppReceiver|OAppSender|OFTCore|OFTAdapter|ILayerZeroEndpointV2|ILayerZeroComposer)\b", t): return True
    return False

def install_lz_mock(ws: Path, hd: Path):
    """v1.2 (P4): copy the generic LayerZero V2 mock (templates/harness/lz) into the harness dir when the harness
    references it or the target uses LayerZero; harmless otherwise (unused files compile in ~1 s)."""
    src = "\n".join(p.read_text(errors="replace") for p in hd.glob("*.sol"))
    if "HuntLz" in src or uses_layerzero(ws):
        for f in (ENGINE_ROOT / "templates/harness/lz").glob("*.sol"):
            if not (hd / f.name).exists(): shutil.copy(f, hd / f.name)
        return True
    return False

def parse_harness(ws: Path):
    hd = ws / HDIR
    src = "\n".join(p.read_text() for p in hd.glob("*.sol") if p.name not in ("CryticTester.sol", "CryticToFoundry.sol", "HuntSymbolic.sol", "HuntVerify.sol") and not p.name.startswith("Repro"))
    props = sorted(set(re.findall(r"function\s+(property_\w+)\s*\(\s*\)", src)))
    wrappers = []
    tf = "\n".join(p.read_text() for p in hd.glob("TargetFunctions*.sol"))
    # v1.2: lz_* delivery wrappers from the LayerZero mock mixin, only if the harness inherits HuntLzTargets
    if "HuntLzTargets" in tf and (hd / "HuntLzHarness.sol").exists():
        t = (hd / "HuntLzHarness.sol").read_text(); i = t.find("abstract contract HuntLzTargets"); j = t.find("abstract contract", i + 10)
        tf += "\n" + t[i:j if j > 0 else None]
    for m in re.finditer(r"function\s+(\w+)\s*\(([^)]*)\)\s*((?:public|external)[^{;]*)(/// @money)?", tf):
        name, params, mods = m.group(1), m.group(2), m.group(3)
        if name.startswith(("property_", "check_", "prove_", "setup", "_")) or " view" in mods or " pure" in mods: continue
        body_start = m.end()
        nxt = re.search(r"[{;]", tf[m.end():])           # v1.6: a declaration with no body (interface in the same file) is not a wrapper
        if not nxt or nxt.group(0) == ";": continue
        money = bool(m.group(4)) or "@money" in mods
        wrappers.append({"name": name, "params": params.strip(), "money": money})
    return props, wrappers

def write_runners(ws: Path, props, wrappers):
    hd = ws / HDIR
    assert_all = "\n".join(f'        t({p}(), "{p}");' for p in props)
    (hd / "CryticTester.sol").write_text(f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED runner for Echidna + Medusa (hunt-engine)
import {{TargetFunctions}} from "./TargetFunctions.sol";
import {{CryticAsserts}} from "@chimera/CryticAsserts.sol";

contract CryticTester is TargetFunctions, CryticAsserts {{
    constructor() payable {{ setup(); }}
    /// assertion-mode entry point: checks every property after any sequence
    function hunt_assertAll() public {{
{assert_all}
    }}
}}
""")
    sels = "\n".join(f"        s[{i}] = this.{w['name']}.selector;" for i, w in enumerate(wrappers))
    invs = "\n".join(f'    function invariant_{p}() public {{ assertTrue({p}(), "{p}"); }}' for p in props)
    (hd / "CryticToFoundry.sol").write_text(f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED runner for Foundry invariant tests + ItyFuzz invariant mode (hunt-engine)
import {{Test}} from "forge-std/Test.sol";
import {{TargetFunctions}} from "./TargetFunctions.sol";
import {{FoundryAsserts}} from "@chimera/FoundryAsserts.sol";

contract CryticToFoundry is Test, TargetFunctions, FoundryAsserts {{
    function setUp() public {{
        setup();
        targetContract(address(this));
        bytes4[] memory s = new bytes4[]({len(wrappers)});
{sels}
        targetSelector(FuzzSelector({{addr: address(this), selectors: s}}));
    }}
{invs}
}}
""")
    def check_fn(w, prefix):
        callargs = ", ".join(re.findall(r"(\w+)\s*$", a.strip())[0] for a in w["params"].split(",") if a.strip()) if w["params"] else ""
        return (f"    function {prefix}_{w['name']}({w['params']}) public {{\n        {w['name']}({callargs});\n" +
                "".join(f'        t({p}(), "{p}");\n' for p in props) + "    }\n")
    money_w = [w for w in wrappers if w["money"]] or wrappers[:10]
    (hd / "HuntSymbolic.sol").write_text(f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED: one symbolic check per single money-function wrapper, from post-setup state (forge --symbolic + Halmos)
import {{Test}} from "forge-std/Test.sol";
import {{TargetFunctions}} from "./TargetFunctions.sol";
import {{FoundryAsserts}} from "@chimera/FoundryAsserts.sol";

contract HuntSymbolic is Test, TargetFunctions, FoundryAsserts {{
    function setUp() public {{ setup(); }}
{''.join(check_fn(w, 'check') for w in money_w)}}}
""")
    (hd / "HuntVerify.sol").write_text(f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// GENERATED: Echidna verification-mode entry points (check_*), same checks as HuntSymbolic
import {{TargetFunctions}} from "./TargetFunctions.sol";
import {{CryticAsserts}} from "@chimera/CryticAsserts.sol";

contract HuntVerify is TargetFunctions, CryticAsserts {{
    constructor() payable {{ setup(); }}
{''.join(check_fn(w, 'check') for w in money_w)}}}
""")
    return {"properties": props, "wrappers": [w["name"] for w in wrappers], "money_wrappers": [w["name"] for w in money_w]}


def _param_types(params: str):
    out = []
    for part in [x.strip() for x in params.split(",") if x.strip()]:
        toks = [t for t in part.split() if t not in ("memory", "calldata", "storage", "payable")]
        if toks: out.append(toks[0])
    return out

def target_signatures(ws: Path):
    """Canonical signatures of the fuzzable wrappers (TargetFunctions only). Used as a whitelist for Medusa/Echidna so
    they never call Setup callbacks (uniswapV3*Callback, ...), hunt_assertAll or other helpers directly."""
    _, wrappers = parse_harness(ws)
    return [f"{w['name']}({','.join(_param_types(w['params']))})" for w in wrappers]


def promise_coverage(ws: Path, ai_dir: Path, promises: dict, top: int = 20):
    """v1.4 (Megapot blind #3: 59 promises selected, 9 properties written; G11/R06/G05/S04/G02 were selected but never
    written, and 4 of the 11 judged findings sat in them). The top-N selected promises must each be either bound to a
    property (`/// <ID>` or `/// promise <ID>` above it) or declared n/a with a reason in the harness dir's
    promise-coverage.json ({"ID": "n/a: reason"}). Reported, not enforced: the run still goes ahead."""
    hd = ws / HDIR
    src = "\n".join(p.read_text(errors="replace") for p in hd.glob("*.sol"))
    tagged = set(re.findall(r"///\s*(?:promise\s+)?([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)\b", src))
    decl = {}
    for f in (ai_dir / "promise-coverage.json", hd / "promise-coverage.json"):
        if f.exists():
            try: decl.update(json.loads(f.read_text()))
            except Exception: pass
    want = [n["id"] for n in (promises.get("selected") or [])[:top]]
    cov = {i: ("property" if i in tagged else ("declared: " + str(decl[i])[:160]) if i in decl else "MISSING") for i in want}
    return {"top": top, "coverage": cov, "missing": [i for i, v in cov.items() if v == "MISSING"],
            "extra_tagged": sorted(tagged - set(want))}


def review_intake(run, ws: Path):
    """v1.5 AI review step (prompts/01b-review.md). Collect <run>/ai-tasks/review/<letter>/claims.json, replay each
    claim's forge test in the workspace (a claim counts only if its test passes), and report claims the harness did
    not bind as `/// claim <id>`. Reported, not enforced. Returns None when no review was done."""
    rd = run.dir / "ai-tasks/review"
    files = sorted(rd.glob("*/claims.json")) if rd.exists() else []
    if not files: return None
    claims = []
    for f in files:
        try:
            for c in json.loads(f.read_text()): claims.append(dict(c, reviewer=f.parent.name))
        except Exception as ex:
            run.note(f"review claims unreadable: {f}: {ex}")
    dst = ws / "test/review"
    for f in files:
        td = f.parent / "test"
        if td.exists():
            (dst / f.parent.name).mkdir(parents=True, exist_ok=True)
            for t in td.rglob("*.sol"): (dst / f.parent.name / t.name).write_text(t.read_text())
    passed = set()
    if dst.exists():
        jf = run.dir / "stage2/review-forge.json"
        run.sh(f"forge test --match-path 'test/review/**' --json > {jf} 2>> {run.dir}/logs/stage2-review-proofs.stderr",
               "stage2-review-proofs", shell=True, timeout=1200)
        try:
            for suite in json.loads(jf.read_text()).values():
                for name, r in (suite.get("test_results") or {}).items():
                    if r.get("status") == "Success": passed.add(name.split("(")[0])
        except Exception as ex:
            run.note(f"review proofs could not be replayed: {ex}")
    src = "\n".join(p.read_text(errors="replace") for p in (ws / HDIR).glob("*.sol"))
    bound = set(re.findall(r"///\s*claim\s+([\w-]+)", src))
    out = []
    for c in claims:
        out.append(dict(c, proof="replays" if c.get("test_name") in passed else "NO PROOF", bound=c.get("id") in bound))
    try:
        sc = rank_claims(run, out)
        if sc is not None:
            for c, x in zip(out, sc): c["judge_score"] = x
    except Exception as ex:
        run.note(f"precision filter not applied: {ex}")
    return {"claims": out, "proven": [c["id"] for c in out if c["proof"] == "replays"],
            "unbound": [c["id"] for c in out if c["proof"] == "replays" and not c["bound"]]}


def coverage_gate(run, ws: Path, model: dict):
    """v1.6 coverage gate: flag money-moving code the run never exercised. A money function (stage 1 money map, the
    target's own contracts only) counts as exercised when a harness wrapper or the setup calls it by name, directly or
    through one of the money map's `via_internal` entries. Static reach only: a wrapper that always reverts still
    counts, so this under-reports gaps; it never over-reports them."""
    hd = ws / HDIR
    src = "\n".join(p.read_text(errors="replace") for p in list(hd.glob("*.sol")) + list((ws / "test/review").rglob("*.sol") if (ws / "test/review").exists() else []))
    called = set(re.findall(r"\.\s*(\w+)\s*[({]", src)) | set(re.findall(r"\b(\w+)\s*\(", src))
    gaps, seen = [], 0
    for mf in model.get("money_functions", []):
        if mf.get("inherited_lib") or "node_modules" in (mf.get("file") or "") or (mf.get("file") or "").startswith("lib/"): continue
        seen += 1
        names = {mf["function"]} | set(mf.get("via_internal") or [])
        if not (names & called):
            gaps.append({"contract": mf["contract"], "function": mf["function"], "file": mf.get("file"), "line": mf.get("line"),
                         "access_controlled": mf.get("access_controlled"), "flows": [f.get("kind") for f in mf.get("flows", [])]})
    return {"money_functions": seen, "never_exercised": gaps, "basis": "static: no harness wrapper, setup or review test calls it by name"}

def rank_claims(run, claims):
    """v1.6 precision filter: score each review claim with the accepted-vs-rejected model from the findings library
    (hunt-library/findings-v2/precision-filter.pkl). Ranks, never deletes: the score is text-based."""
    import pickle
    lib = Path(run.cfg.get("library") or "/home/box/hunt-library")
    f = lib / "findings-v2/precision-filter.pkl"
    if not f.exists(): return None
    m = pickle.load(open(f, "rb"))
    txt = [(c.get("title") or "") + " " + (c.get("root_cause") or "") + " " + (c.get("condition") or "") for c in claims]
    if not txt: return []
    pr = m["model"].predict_proba(m["vec"].transform(txt))[:, 1]
    return [round(float(x), 3) for x in pr]
