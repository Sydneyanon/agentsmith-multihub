"""v1.2 (P1-P3) generic source-level detectors for proxy / cross-chain paths. Pure text analysis of Solidity
(no compile needed), so they run in stage 1 on any target. Each lead carries the detector id and a reason.

  XC-PARITY-UNUSED-ID   (P1a) an identity parameter (depositor/sender/owner/user/receiver/...) is commented out or
                         never read: the code acting "on behalf of" someone ignores who that someone is, so
                         per-user restrictions (blacklist / soft-restriction / whitelist / limits) cannot be applied.
  XC-PARITY-PROXY-SELF  (P1b) a proxy/composer/router calls vault.deposit/mint/stake(..., address(this)) on behalf of a
                         user while the function itself never checks any restriction: the vault's per-user checks see
                         the proxy, not the user (restriction parity broken across paths).
  XC-MINAMOUNT-EQ       (P2) a LayerZero OFT SendParam where minAmountLD == amountLD (same expression) with no dust
                         removal on that value: OFT strips dust (sharedDecimals) and the slippage check reverts, so
                         any non-dust-aligned amount reverts (on a receive path the message is stuck).
  XC-RETURN-TO-SENDER   (P3) a cross-chain send whose recipient/user is hardcoded to msg.sender (or a value decoded
                         from it) with no recipient parameter: contracts/multisigs/AA wallets whose address differs
                         (or does not exist) on the other chain lose the funds.
  CUSTODIAN-ARBCALL     (v1.4, Megapot H-01) a contract that holds assets for others (pulls tokens/NFTs to
                         address(this) or implements onERC721Received/onERC1155Received) makes a low-level call whose
                         target AND calldata both come from function parameters (or their struct fields) with no
                         allowlist check on the target: the caller can aim it at a custodied asset and move it.
  GUARD-PARTIAL-DECODE  (v1.5, Olas M-01) a guard / verifier / validator decodes a call it is about to approve and
                         skips an `address` slot (refund or recipient never checked) or the ETH-value slot that sits
                         between a target and its calldata: the approved call can still move value where the caller
                         chooses (promise K06).
"""
import re
from pathlib import Path

ID_WORDS = r"(depositor|sender|owner|user|receiver|recipient|account|caller|beneficiary|onbehalf\w*|from)"
RESTRICT = re.compile(r"(restrict|blacklist|blocklist|whitelist|allowlist|denylist|sanction|frozen|isBlocked|_checkRole|onlyRole|hasRole|banned|kyc)", re.I)
MOVES = re.compile(r"(\.\s*(deposit|mint|stake|transfer|transferFrom|safeTransfer\w*|send|depositFor|supply|redeem|withdraw)\s*[({]|\b_(mint|burn|deposit|credit|debit|transfer)\s*\()")
DEPOSIT_CALL = re.compile(r"\.\s*(deposit|mint|stake|depositFor|supply)\s*\(([^;]*?)\baddress\s*\(\s*this\s*\)\s*\)", re.S)

def _strip_comments_keep(src):
    """remove // and /* */ comments but keep offsets roughly (replace with spaces); strings left as-is"""
    out = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), src, flags=re.S)
    return re.sub(r"//[^\n]*", lambda m: " " * len(m.group(0)), out)

def functions(src):
    """yield (contract, name, params_raw, body, start_line) using brace matching on comment-stripped text;
    params_raw is taken from the ORIGINAL text so commented-out parameter names are visible."""
    clean = _strip_comments_keep(src)
    contracts = [(m.start(), m.group(2)) for m in re.finditer(r"\b(contract|library|abstract\s+contract)\s+(\w+)", clean)]
    for m in re.finditer(r"\bfunction\s+(\w+)\s*\(", clean):
        i = m.end(); depth = 1
        while i < len(clean) and depth:
            depth += {"(": 1, ")": -1}.get(clean[i], 0); i += 1
        params_raw = src[m.end():i - 1]
        j = i
        while j < len(clean) and clean[j] not in "{;": j += 1
        if j >= len(clean) or clean[j] == ";": continue
        k = j + 1; depth = 1
        while k < len(clean) and depth:
            depth += {"{": 1, "}": -1}.get(clean[k], 0); k += 1
        body = clean[j + 1:k - 1]
        con = ([c for p, c in contracts if p < m.start()] or ["?"])[-1]
        yield con, m.group(1), params_raw, body, src.count("\n", 0, m.start()) + 1, clean[m.end():j]

def _param_names(params_raw):
    names = []
    for p in _strip_comments_keep(params_raw).split(","):
        toks = p.split()
        if len(toks) >= 2 and re.match(r"^[A-Za-z_]\w*$", toks[-1]) and toks[-1] not in ("memory", "calldata", "storage", "payable"):
            names.append(toks[-1])
    return names

CUSTODY = re.compile(r"(transferFrom\s*\([^;]*?address\s*\(\s*this\s*\)|safeTransferFrom\s*\([^;]*?address\s*\(\s*this\s*\)|onERC721Received|onERC1155Received)", re.S)
ARBCALL = re.compile(r"([\w.\[\]]+)\s*\.\s*(?:call|delegatecall)\s*(?:\{[^}]*\})?\s*\(\s*([^;]*?)\s*\)\s*;", re.S)
FNCALL = re.compile(r"\bfunctionCall(?:WithValue)?\s*\(\s*([\w.\[\]]+)\s*,\s*([\w.\[\]]+)", re.S)
ALLOW = re.compile(r"(allow|whitelist|approved|trusted|isValid|supported|registered|permitted)\w*\s*[\[(]", re.I)

GUARDISH = re.compile(r"(Guard|Verif|Validat|Checker|Policy|Processor|ProcessBridged|Allowlist|Whitelist)", re.I)
DECODE = re.compile(r"\(([^()=;]*)\)\s*=\s*abi\.decode\s*\(\s*[^,;]+,\s*\(([^;]*?)\)\s*\)\s*;", re.S)

def scan_file(path: Path, rel: str):
    src = path.read_text(errors="replace")
    leads = []
    custodian = bool(CUSTODY.search(_strip_comments_keep(src)))
    lz_file = bool(re.search(r"\b(SendParam|_lzSend|lzReceive|OFT|OApp)\b", src))
    for con, fn, praw, body, line, sig in functions(src):
        def lead(det, impact, reason):
            leads.append({"tool": "xchain", "kind": "static", "check": det, "impact": impact, "confidence": "Medium",
                          "title": f"{det}: {con}.{fn} ({rel}#{line}) {reason}", "file": rel, "line": line,
                          "contract": con, "function": fn, "in_scope": True, "proven": False})
        # v1.5 GUARD-PARTIAL-DECODE (K06): only in contracts/functions whose job is to approve someone else's call
        if GUARDISH.search(con) or re.match(r"_?(verify|check|validate|process)", fn, re.I) and GUARDISH.search(rel):
            for dm in DECODE.finditer(body):
                lhs = [x.strip() for x in dm.group(1).split(",")]; tys = [x.strip() for x in dm.group(2).split(",")]
                if len(lhs) != len(tys) or len(tys) < 3: continue
                skipped = [(i, t) for i, (l, t) in enumerate(zip(lhs, tys)) if not l]
                addr = [i for i, t in skipped if t.startswith("address")]
                val = [i for i, t in skipped if t.startswith("uint256") and i > 0 and tys[i - 1].startswith("address")
                       and i + 1 < len(tys) and tys[i + 1].startswith("bytes") and not tys[i + 1].startswith("bytes32")]
                if addr:
                    lead("GUARD-PARTIAL-DECODE", "Medium", f"decodes ({', '.join(tys)}) and ignores address slot(s) {addr}: a refund / recipient address in the approved call is never checked")
                if val:
                    lead("GUARD-PARTIAL-DECODE", "Medium", f"decodes ({', '.join(tys)}) and ignores the value slot {val} between target and calldata: the ETH sent with the approved call is never bounded")
        # P1a: commented-out identity parameter, or named identity parameter never read -- only on state-changing
        # functions that move value (deposit/mint/stake/transfer/send), not views, fee quotes or revert-only stubs
        moves = (not re.search(r"\b(view|pure)\b", sig)) and bool(MOVES.search(body)) and not re.match(r"\s*revert\b", body)
        for cm in ([] if not moves else re.finditer(r"/\*\s*_?(\w*?" + ID_WORDS + r"\w*)\s*\*/", praw, re.I)):
            lead("XC-PARITY-UNUSED-ID", "Medium", f"identity parameter `{cm.group(1)}` is commented out: per-user restrictions cannot be applied on this path")
        for n in (_param_names(praw) if moves else []):
            if re.fullmatch(r"_?" + ID_WORDS + r"\w*", n, re.I) and body.strip() and not re.search(r"\b" + re.escape(n) + r"\b", body) \
               and "virtual" not in sig and not re.search(r"\b(revert|return)\b\s*[;(]", body.strip()[:40]):
                lead("XC-PARITY-UNUSED-ID", "Low", f"identity parameter `{n}` is never read")
        # P1b: proxy deposit with receiver = address(this), no restriction check in the function
        for dm in DEPOSIT_CALL.finditer(body):
            if not RESTRICT.search(body) and not RESTRICT.search(sig):
                lead("XC-PARITY-PROXY-SELF", "Medium", f"calls .{dm.group(1)}(..., address(this)) on behalf of a user without any restriction check: vault-side per-user checks see this contract, not the user")
        # v1.4 CUSTODIAN-ARBCALL: user-chosen target + calldata in a contract that custodies assets
        # governance executors (Governor/Timelock/Executor/Safe-style) run arbitrary calls by design after a vote or
        # role check; access-gated functions are excluded too (FP check: 6 OZ Governor/Timelock leads before this rule)
        gated = re.search(r"\bonly\w+|\b_check\w*Role\b|\b_onlyGovernance\b|require\s*\(\s*msg\.sender\s*==", sig + " " + body)
        executor = re.search(r"(Governor|Timelock|Executor|Multicall|Safe|Proxy)", con)
        if custodian and not gated and not executor and not re.search(r"\b(view|pure)\b", sig):
            pn = set(_param_names(praw))
            root = lambda e: re.split(r"[.\[]", e.strip())[0]
            for cm in list(ARBCALL.finditer(body)) + list(FNCALL.finditer(body)):
                tgt, data = cm.group(1), cm.group(2)
                if root(tgt) in pn and data and root(data) in pn and not ALLOW.search(body):
                    lead("CUSTODIAN-ARBCALL", "High", f"low-level call to `{tgt}` with calldata `{data.strip()[:40]}`, both from parameters, in a contract that custodies assets for others, no target allowlist: caller can aim it at a custodied token/NFT")
        if not lz_file or re.search(r"\b(view|pure)\b", sig): continue
        # P2: minAmountLD == amountLD
        for lit in re.finditer(r"SendParam\s*\(\s*\{(.*?)\}\s*\)", body, re.S):
            kv = dict((k.strip(), v.strip()) for k, v in re.findall(r"(\w+)\s*:\s*([^,]+?)\s*(?=,\s*\w+\s*:|$)", lit.group(1), re.S))
            a, mn = kv.get("amountLD"), kv.get("minAmountLD")
            if a and mn and a == mn and not re.search(r"(removeDust|_toSD|_toLD|decimalConversionRate)", body):
                lead("XC-MINAMOUNT-EQ", "Medium", f"SendParam minAmountLD == amountLD (`{a}`) without dust removal: OFT dust stripping makes the slippage check revert")
        for lit in re.finditer(r"SendParam\s*\(\s*([^{][^;]*?)\)\s*;", body, re.S):
            args = [x.strip() for x in lit.group(1).split(",")]
            if len(args) >= 4 and args[2] == args[3] and args[2] not in ("0",) and not re.search(r"removeDust", body):
                lead("XC-MINAMOUNT-EQ", "Medium", f"SendParam(…, {args[2]}, {args[3]}, …) minAmountLD == amountLD without dust removal")
        am = {m.group(2).strip(): m.group(1) for m in re.finditer(r"(\w+)\.amountLD\s*=\s*([^;]+);", body)}
        for m in re.finditer(r"(\w+)\.minAmountLD\s*=\s*([^;]+);", body):
            v = m.group(2).strip()
            if v in am and am[v] == m.group(1) and v != "0" and not re.search(r"removeDust", body):
                lead("XC-MINAMOUNT-EQ", "Medium", f"{m.group(1)}.minAmountLD = {m.group(1)}.amountLD = `{v}` without dust removal")
        # P3: cross-chain send with recipient hardcoded to msg.sender, no recipient parameter
        sends = re.search(r"(_lzSend\s*\(|endpoint\.send\s*\(|\.send\s*\{?[^;]*SendParam)", body)
        if sends and re.search(r"(\w+\s*:\s*msg\.sender|abi\.encode(Packed)?\([^;]*msg\.sender)", body):
            pn = _param_names(praw)
            if not any(re.fullmatch(r"_?(to|recipient|receiver|beneficiary|dst\w*|destination\w*|onBehalfOf)", n, re.I) for n in pn):
                lead("XC-RETURN-TO-SENDER", "Medium", "cross-chain message hardcodes the user/recipient to msg.sender and offers no recipient parameter: contract/multisig/AA callers whose address differs on the other chain lose funds")
    return leads

SKIP = re.compile(r"/(test|tests|mock|mocks|script|lib|node_modules)/")

def _repo_files(ws: Path):
    return [p for d in ("src", "contracts") if (ws / d).exists() for p in (ws / d).rglob("*.sol") if not SKIP.search(str(p.relative_to(ws.parent)))]

def scan(ws: Path, scope_files=None):
    """scope files, plus out-of-scope in-repo BASE contracts that an in-scope contract inherits without overriding the
    flagged function (Brix M-01 lived in VaultComposerSync._deposit, inherited by the in-scope wiTryVaultComposer)."""
    leads = []
    files = [ws / f for f in scope_files] if scope_files else _repo_files(ws)
    files = [f for f in files if f.exists() and not SKIP.search(str(f.relative_to(ws.parent)))]
    for f in files: leads += scan_file(f, str(f.relative_to(ws)))
    if scope_files:
        defs = {}                                   # contract name -> (file, own function names)
        for f in _repo_files(ws):
            src = f.read_text(errors="replace")
            for m in re.finditer(r"\b(?:abstract\s+)?contract\s+(\w+)\s*(?:is\s+([^{]+))?\{", src):
                defs[m.group(1)] = (f, [b.strip().split("(")[0].strip() for b in (m.group(2) or "").split(",") if b.strip()])
        scoped = {f.resolve() for f in files}
        own_fns = lambda f: {fn for _, fn, *_ in functions(f.read_text(errors="replace"))}
        for name, (f, bases) in list(defs.items()):
            if f.resolve() not in scoped: continue
            stack, seen = list(bases), set()
            while stack:
                b = stack.pop()
                if b in seen or b not in defs: continue
                seen.add(b); bf, bb = defs[b]; stack += bb
                if bf.resolve() in scoped: continue
                mine = own_fns(f)
                for l in scan_file(bf, str(bf.relative_to(ws))):
                    if l["contract"] != b or l["function"] in mine: continue
                    l = dict(l, in_scope=True, inherited_by=name,
                             title=l["title"] + f" [inherited, not overridden, by in-scope {name}]")
                    leads.append(l)
    uniq = {}
    for l in leads: uniq.setdefault((l["check"], l["file"], l["line"]), l)
    return list(uniq.values())

if __name__ == "__main__":
    import sys, json
    out = scan(Path(sys.argv[1]))
    for l in out: print(l["check"], "|", l["title"])
    print(len(out), "leads", file=sys.stderr)
