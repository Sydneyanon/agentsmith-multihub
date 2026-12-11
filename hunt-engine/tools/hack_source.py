#!/usr/bin/env python3
"""Find the code a hack note's exploit hit, as it was just before the hack, so the hack can be replayed blind.

  tools/hack_source.py resolve-all [--dry]     every note in hunt-library/inbox/x-hacks.jsonl not yet resolved
  tools/hack_source.py resolve <hub_id> [--dry]

Why (11 Dec 2026): every hack note so far has an empty vulnerable_ref (no GitHub link), so the picker skipped all
of them and no unseen night could happen. Most hacked contracts publish verified source on the chain's explorer.

How, for a note with an exploit transaction on a known explorer:
1. the transaction's receipt (Etherscan API v2, key in ETHERSCAN_API_KEY; on a chain the free key does not cover, a
   public RPC at 1rpc.io) gives every contract that emitted an event, plus the called contract;
2. left out: the sender, the contract it called (the attacker's), and any contract the sender created;
3. each remaining contract with verified source (Etherscan, else Sourcify) is fetched; for a proxy, the
   implementation is read from the EIP-1967 slot AT THE BLOCK BEFORE THE EXPLOIT (a later upgrade is the fix);
4. contracts created after the exploit block are left out (they are the fix too).

Output, append-only:
- hunt-library/hack-sources/<name>/: a Foundry project (src/<Contract>_<addr6>/..., context remappings so every
  contract keeps its own library versions). Only code: no addresses, transaction, date, loss or write-up, because
  this folder is what the reviewers hunt (AUTOPILOT hack replay night).
- hunt-library/inbox/hack-refs.jsonl: one line per resolved note {hub_id, protocol, date, name, status, chain_id,
  exploit_block, contracts[{address, name, role, source}], left_out[...], resolved_at}. pick_target reads it when the
  note itself has no GitHub link. The notes file is never edited (hack notes are append-only).
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))
import apcommon as C

INBOX = C.LIB / "inbox" / "x-hacks.jsonl"
REFS = C.LIB / "inbox" / "hack-refs.jsonl"
OUT = C.LIB / "hack-sources"
EXPLORERS = {"etherscan.io": 1, "polygonscan.com": 137, "bscscan.com": 56, "arbiscan.io": 42161, "basescan.org": 8453,
             "optimistic.etherscan.io": 10, "snowtrace.io": 43114, "snowscan.xyz": 43114, "lineascan.build": 59144,
             "scrollscan.com": 534352, "blastscan.io": 81457, "sonicscan.org": 146, "ftmscan.com": 250,
             "gnosisscan.io": 100, "celoscan.io": 42220, "era.zksync.network": 324, "berascan.com": 80094,
             "apescan.io": 33139, "uniscan.xyz": 130, "mantlescan.xyz": 5000}
RPC = {1: "eth", 137: "matic", 56: "bnb", 42161: "arb", 8453: "base", 10: "op", 43114: "avax", 59144: "linea",
       534352: "scroll", 100: "gnosis", 250: "ftm", 5000: "mantle", 324: "zksync2-era"}
EIP1967_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"
# shared infrastructure many protocols call (same address on most chains): never the hacked protocol's own code
SHARED = {"0xba12222222228d8ba445958a75a0704d566bf2c8": "Balancer V2 Vault", "0xba1333333333a1ba1108e8412f11850a5c319ba9": "Balancer V3 Vault",
          "0x000000000022d473030f116ddee9f6b43ac78ba3": "Permit2", "0xca11bde05977b3631167028862be2a173976ca11": "Multicall3",
          "0x7a250d5630b4cf539739df2c5dacb4c659f2488d": "Uniswap V2 Router", "0xe592427a0aece92de3edee1f18e0157c05861564": "Uniswap V3 Router",
          "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45": "Uniswap V3 Router 2", "0x1f98431c8ad98523631ae4a59f267346ea31f984": "Uniswap V3 Factory",
          "0x5c69bee701ef814a2b6a3edd4b1652cb9cc5aa6f": "Uniswap V2 Factory", "0x66a9893cc07d91d95644aedd05d03f95e1dba8af": "Uniswap V4 Router",
          "0x000000000004444c5dc75cb358380d2e3de08a90": "Uniswap V4 PoolManager", "0x1111111254eeb25477b68fb85ed929f73a960582": "1inch Router",
          "0x111111125421ca6dc452d289314280a0f8842a65": "1inch Router v6", "0xdef1c0ded9bec7f1a1670819833240f027b25eff": "0x Exchange Proxy",
          "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2": "Aave V3 Pool", "0x794a61358d6845594f94dc1db02a252b5b4814ad": "Aave V3 Pool (L2)",
          "0x10ed43c718714eb63d5aa57b78b54704e256024e": "PancakeSwap V2 Router", "0x13f4ea83d0bd40e75c8222255bc855a974568dd4": "PancakeSwap V3 Router",
          "0xa5e0829caced8ffdd4de3c43696c57f7d7a678ff": "QuickSwap Router", "0x00000000000000adc04c56bf30ac9d3c0aaf14dc": "Seaport"}
TOKENISH = re.compile(r"^(WETH9?|WMATIC|WBNB|WAVAX|TetherToken|FiatTokenProxy|FiatTokenV2_?\d*|UChildERC20(Proxy)?|MRC20|BEP20Token|"
                      r"ERC20|BridgeToken|TransparentUpgradeableProxy)$")


def get_json(url, tries=4, data=None):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(data).encode() if data else None,
                                         headers={"content-type": "application/json", "user-agent": "hunt-engine"})
            with urllib.request.urlopen(req, timeout=40) as f:
                return json.load(f)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except Exception:
            pass
        time.sleep(3 * (i + 1) ** 2)
    return None


class Etherscan:
    """Etherscan API v2: one key, many chains. The key is read from the environment and never printed or stored."""
    def __init__(self, key, pause=0.4):
        self.key, self.pause, self.unsupported = key, pause, set()

    def call(self, chain, **params):
        if not self.key or chain in self.unsupported: return None
        q = urllib.parse.urlencode({"chainid": chain, **params, "apikey": self.key})
        for i in range(4):
            time.sleep(self.pause)
            d = get_json(f"https://api.etherscan.io/v2/api?{q}", tries=2)
            if d is None: continue
            msg = str(d.get("result") if d.get("status") == "0" else "") + str(d.get("message") or "")
            if re.search(r"not supported|upgrade your api plan|free api access", msg, re.I):
                self.unsupported.add(chain); return None
            if re.search(r"rate limit|max calls", msg, re.I):
                time.sleep(2 * (i + 1)); continue
            return d
        return None


class Chain:
    """receipt, storage and code reads: Etherscan's proxy module first, a public RPC when the chain is not covered"""
    def __init__(self, es):
        self.es = es

    def rpc(self, chain, method, params):
        if self.es.key and chain not in self.es.unsupported:
            m = (("eth_getTransactionReceipt", {"txhash": params[0]}) if method == "eth_getTransactionReceipt" else
                 ("eth_getStorageAt", {"address": params[0], "position": params[1], "tag": params[2]}) if method == "eth_getStorageAt" else None)
            if m:
                d = self.es.call(chain, module="proxy", action=m[0], **m[1])
                if d and "result" in d and not d.get("error"): return d["result"]
        if chain not in RPC: return None
        d = get_json(f"https://1rpc.io/{RPC[chain]}", tries=5, data={"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
        return (d or {}).get("result")


def chain_and_tx(note):
    tx = note.get("exploit_tx") or ""
    m = re.search(r"https?://(?:www\.)?([a-z0-9.-]+)/tx/(0x[0-9a-fA-F]{64})", tx)
    if not m: return None, None
    host = m.group(1)
    chain = EXPLORERS.get(host) or next((v for k, v in EXPLORERS.items() if host.endswith(k)), None)
    return chain, m.group(2)


def note_name(note):
    return f"hack-{(note.get('date') or '')[:10]}-{re.sub(r'[^a-z0-9]+', '-', (note.get('protocol') or '').lower()).strip('-')}"


def addr(a): return "0x" + a[-40:].lower() if a else None


def candidates(receipt):
    """contracts that emitted events, most active first, then the called contract (role decided later)"""
    seen = []
    for l in receipt.get("logs") or []:
        a = addr(l.get("address"))
        if a and a not in seen: seen.append(a)
    return seen


def etherscan_source(es, chain, a):
    d = es.call(chain, module="contract", action="getsourcecode", address=a)
    r = (d or {}).get("result")
    if not isinstance(r, list) or not r or not r[0].get("SourceCode"): return None
    r = r[0]
    return {"name": r.get("ContractName"), "compiler": r.get("CompilerVersion"), "files": split_sources(r["SourceCode"], r.get("ContractName")),
            "remappings": remappings_of(r["SourceCode"]), "proxy": r.get("Proxy") == "1", "via": "etherscan"}


def sourcify_source(chain, a):
    d = get_json(f"https://sourcify.dev/server/v2/contract/{chain}/{a}?fields=sources,compilation", tries=2)
    if not d or not d.get("sources"): return None
    comp = d.get("compilation") or {}
    return {"name": comp.get("name"), "compiler": comp.get("compilerVersion"),
            "files": {p: v.get("content", "") for p, v in d["sources"].items()}, "remappings": [], "proxy": None, "via": "sourcify"}


def split_sources(src, name):
    """Etherscan's SourceCode: a flat file, a JSON map of files, or a standard-json input wrapped in {{ }}"""
    s = src.strip()
    if s.startswith("{{") and s.endswith("}}"): s = s[1:-1]
    if s.startswith("{"):
        try:
            d = json.loads(s)
            files = d.get("sources", d)
            return {p: (v.get("content", "") if isinstance(v, dict) else str(v)) for p, v in files.items()}
        except json.JSONDecodeError:
            pass
    return {f"{name or 'Contract'}.sol": src}


def remappings_of(src):
    s = src.strip()
    if s.startswith("{{") and s.endswith("}}"):
        try: return (json.loads(s[1:-1]).get("settings") or {}).get("remappings") or []
        except json.JSONDecodeError: return []
    return []


def created_by(es, chain, addrs):
    """{address: (creator, block)} for up to 5 addresses per call (Etherscan getcontractcreation)"""
    out = {}
    for i in range(0, len(addrs), 5):
        d = es.call(chain, module="contract", action="getcontractcreation", contractaddresses=",".join(addrs[i:i + 5]))
        for r in (d or {}).get("result") or [] if isinstance((d or {}).get("result"), list) else []:
            blk = r.get("blockNumber")
            out[addr(r.get("contractAddress"))] = (addr(r.get("contractCreator")), int(blk) if str(blk or "").isdigit() else None)
    return out


def safe_dir(name, a):
    return f"{re.sub(r'[^A-Za-z0-9_]+', '_', name or 'Contract')}_{a[2:8]}"


def write_project(root: Path, contracts):
    """one Foundry project; each contract under src/<Name>_<addr6>/ with context remappings for its own imports"""
    if root.exists(): raise SystemExit(f"{root} exists: hack sources are written once")
    (root / "src").mkdir(parents=True)
    rem = []
    for c in contracts:
        base = root / "src" / c["dir"]
        tops = set()
        for p, text in c["files"].items():
            rel = Path(p.lstrip("/"))
            if ".." in rel.parts: continue
            (base / rel).parent.mkdir(parents=True, exist_ok=True); (base / rel).write_text(text)
            tops.add(rel.parts[0] if len(rel.parts) > 1 else None)
        ctx = f"src/{c['dir']}/"
        for t in sorted(x for x in tops if x):
            rem.append(f"{ctx}:{t}/={ctx}{t}/")
        for r in c.get("remappings") or []:     # the deployer's own remappings, made relative to this contract's folder
            if "=" in r:
                k, v = r.split("=", 1)
                if not k.startswith(ctx): rem.append(f"{ctx}:{k}={ctx}{v.lstrip('./')}")
    toml = ["[profile.default]", 'src = "src"', 'out = "out"', "libs = []", "auto_detect_solc = true", "isolate = false",
            "remappings = [", *[f'  "{r}",' for r in dict.fromkeys(rem)], "]", ""]
    (root / "foundry.toml").write_text("\n".join(toml))
    (root / "README.md").write_text("# Deployed contracts (verified source)\n\nThe contracts in scope, one folder each under src/. "
                                    "Each is the source as deployed and verified on its chain.\n\n" +
                                    "\n".join(f"- `src/{c['dir']}`: {c['name']}" for c in contracts) + "\n")


def resolve(note, es, dry=False):
    name = note_name(note)
    rec = {"hub_id": note.get("hub_id"), "protocol": note.get("protocol"), "date": (note.get("date") or "")[:10],
           "name": name, "resolved_at": C.now_utc()}
    chain, tx = chain_and_tx(note)
    if not chain or not tx:
        return {**rec, "status": "no_exploit_tx", "why": "no exploit transaction on a known explorer in the note"}
    ch = Chain(es)
    rc = ch.rpc(chain, "eth_getTransactionReceipt", [tx])
    if not rc or not rc.get("blockNumber"):
        return {**rec, "status": "retry", "chain_id": chain, "why": "receipt not readable now (rate limit or chain not covered)"}
    block = int(rc["blockNumber"], 16); sender, called = addr(rc.get("from")), addr(rc.get("to"))
    cands = [a for a in candidates(rc) if a not in (sender, called)]
    left = [{"address": called, "why": "the contract the exploit transaction called (attacker's)"}] if called else []
    made = created_by(es, chain, cands) if es.key and chain not in es.unsupported else {}
    contracts = []
    for a in cands:
        creator, cblock = made.get(a, (None, None))
        if creator and creator == sender:
            left.append({"address": a, "why": "created by the exploit sender"}); continue
        if cblock and cblock >= block:
            left.append({"address": a, "why": "created at or after the exploit block"}); continue
        if a in SHARED:
            left.append({"address": a, "why": f"shared infrastructure ({SHARED[a]}), not the protocol's own code"}); continue
        src = etherscan_source(es, chain, a) or sourcify_source(chain, a)
        if not src:
            left.append({"address": a, "why": "no verified source"}); continue
        role = "token-like" if TOKENISH.match(src["name"] or "") else "contract"
        impl_src, impl = None, None
        slot = ch.rpc(chain, "eth_getStorageAt", [a, EIP1967_IMPL, hex(block - 1)])
        if slot and int(slot, 16):
            impl = addr(slot)
            impl_src = etherscan_source(es, chain, impl) or sourcify_source(chain, impl)
        contracts.append({"address": a, "name": src["name"], "role": role, "source": src["via"], "compiler": src["compiler"],
                          "files": src["files"], "remappings": src["remappings"], "dir": safe_dir(src["name"], a)})
        if impl_src:
            contracts.append({"address": impl, "name": impl_src["name"], "role": f"implementation of {a} at block {block - 1}",
                              "source": impl_src["via"], "compiler": impl_src["compiler"], "files": impl_src["files"],
                              "remappings": impl_src["remappings"], "dir": safe_dir(impl_src["name"], impl)})
        elif impl:
            left.append({"address": impl, "why": f"implementation of {a} at block {block - 1}: no verified source"})
        elif slot is None and (src["proxy"] or re.search(r"proxy", src["name"] or "", re.I)):
            left.append({"address": a, "why": "a proxy whose implementation at the exploit block could not be read: only the proxy is in scope"})
    hunted = [c for c in contracts if c["role"] != "token-like"]
    status = "sourced" if hunted else "no_source"
    out = {**rec, "status": status, "chain_id": chain, "exploit_block": block,
           "contracts": [{k: c[k] for k in ("address", "name", "role", "source", "compiler", "dir")} for c in contracts],
           "left_out": left, "source_dir": str((OUT / name).relative_to(C.ROOT)) if hunted else None}
    if hunted and not dry:
        write_project(OUT / name, contracts)
    return out


def done_ids():
    if not REFS.exists(): return set()
    return {json.loads(l).get("hub_id") for l in REFS.read_text().splitlines() if l.strip() and json.loads(l).get("status") != "retry"}


def main(argv):
    if not argv or argv[0] not in ("resolve", "resolve-all"):
        print(__doc__); return 2
    dry = "--dry" in argv
    key = os.environ.get("ETHERSCAN_API_KEY", "").strip()
    if not key: print("NOTE: ETHERSCAN_API_KEY is not set: only Sourcify and the public RPC are tried (fewer contracts found)")
    es = Etherscan(key)
    notes = [json.loads(l) for l in INBOX.read_text().splitlines() if l.strip()] if INBOX.exists() else []
    if argv[0] == "resolve":
        notes = [n for n in notes if n.get("hub_id") == (argv[1] if len(argv) > 1 else None)]
        if not notes: print("no such note"); return 2
    else:
        done = done_ids(); notes = [n for n in notes if n.get("hub_id") not in done and (n.get("date") or "")[:10] > C.MODEL_CUTOFF]
    rc = 0
    for n in notes:
        r = resolve(n, es, dry=dry)
        hunted = [c["name"] for c in r.get("contracts", []) if c["role"] != "token-like"]
        print(f"{r['name']}: {r['status']}" + (f" ({len(hunted)} contracts: {', '.join(hunted[:6])})" if hunted else f" ({r.get('why') or 'nothing verified'})"))
        if not dry:
            with REFS.open("a") as f: f.write(json.dumps(r) + "\n")
        rc = rc or (0 if r["status"] != "retry" else 6)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
