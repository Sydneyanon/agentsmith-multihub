#!/usr/bin/env python3
"""SCOUT-4 shared code (eval/brief/SCOUT-4/prereg.md): the Foundry harness, the proof lint (§5.3), hashing and list building.
No AI and no network. Imported by gate4.py, lists4.py, build_prove4.py, verify4.py, build_checks4.py and grade4.py."""
import hashlib
import json
import os
import random
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402  (SCOUT-1's frozen matching and place rule)
import scout2_lib as L  # noqa: E402
import scout3_lib as T  # noqa: E402

N = 10
SEED = 20261208
ENGINE_PAD_SEED = 20261206  # SCOUT-3's padding, unchanged (prereg §4.2 "as in SCOUT-3")
MAX_RUNS = 6
RUN_TIMEOUT = 120
TOOLS = os.environ.get("AGENTSMITH_TOOLS_ROOT", "/root/.cache/agentsmith-tools/image-fuzz")
FORGE = os.path.join(TOOLS, "bin", "forge")
HARNESS_DIRS = ("test/scout4", "src-scout4", "script-scout4", "lib-scout4")
CONFIG = "scout4.toml"
sha = lambda b: hashlib.sha256(b).hexdigest()


def sha_file(p):
    return sha(open(p, "rb").read())


# ---------------------------------------------------------------- harness (offline Foundry, project sources untouched)
def ensure_svm(tools=TOOLS):
    """Foundry resolves pragmas offline from ~/.svm/<v>/solc-<v>; link the verified image's compilers there (no download)."""
    svm = os.path.expanduser("~/.svm")
    os.makedirs(svm, exist_ok=True)
    src = os.path.join(tools, "solc")
    for v in sorted(os.listdir(src)):
        b = os.path.join(src, v, "solc")
        if os.path.exists(b):
            d = os.path.join(svm, v)
            os.makedirs(d, exist_ok=True)
            t = os.path.join(d, f"solc-{v}")
            if not os.path.exists(t):
                os.symlink(b, t)
    return svm


def read_remappings(root):
    out = []
    rt = os.path.join(root, "remappings.txt")
    if os.path.exists(rt):
        out += [l.strip() for l in open(rt) if l.strip() and not l.startswith("#")]
    ft = os.path.join(root, "foundry.toml")
    if os.path.exists(ft):
        m = re.search(r"remappings\s*=\s*\[(.*?)\]", open(ft).read(), re.S)
        if m:
            out += re.findall(r"['\"]([^'\"]+)['\"]", m.group(1))
    dj = os.path.join(root, ".scout-deps.json")
    if os.path.exists(dj):
        for r in json.load(open(dj)).get("per_scope_file", []):
            out += [x for x in r.get("remappings", []) if isinstance(x, str)]
    seen, res = set(), []
    for r in out:
        if r not in seen and "=" in r:
            seen.add(r)
            res.append(r)
    return res


def project_setting(root, key):
    ft = os.path.join(root, "foundry.toml")
    if not os.path.exists(ft):
        return None
    m = re.search(rf"^\s*{key}\s*=\s*([^\n#]+)", open(ft).read().split("[profile.ci]")[0], re.M)
    return m.group(1).strip() if m else None


def project_forge_std(remaps):
    return any(r.split(":")[-1].startswith(("forge-std/=", "forge-std=")) for r in remaps)


def write_harness(root, tools=TOOLS):
    """Adds only new paths (scout4.toml, lib-scout4/forge-std, src-scout4/, script-scout4/, test/scout4/). Nothing existing is
    edited. src/script point at empty folders, so only test/scout4 and what it imports are compiled."""
    for d in HARNESS_DIRS:
        os.makedirs(os.path.join(root, d), exist_ok=True)
    fs = os.path.join(root, "lib-scout4", "forge-std")
    if not os.path.exists(fs):
        shutil.copytree(os.path.join(tools, "lib", "forge-std"), fs, symlinks=True)
    # errata E3: Foundry always applies a project's remappings.txt over the config, so a project that maps forge-std uses its
    # own pinned copy (installed by deps4.py); otherwise the harness's copy is used
    proj = read_remappings(root)
    rem = proj if project_forge_std(proj) else proj + ["forge-std/=lib-scout4/forge-std/src/"]
    libs = [d for d in ("lib", "node_modules") if os.path.isdir(os.path.join(root, d))] + ["lib-scout4"]
    via_ir = project_setting(root, "via_ir") == "true"
    runs = project_setting(root, "optimizer_runs")
    evm = project_setting(root, "evm_version")
    cfg = ["[profile.default]", 'src = "src-scout4"', 'test = "test/scout4"', 'script = "script-scout4"', 'out = "out-scout4"',
           'cache_path = "cache-scout4"', f"libs = {json.dumps(libs)}", f"remappings = {json.dumps(rem)}",
           "auto_detect_solc = true", "offline = true", "ffi = false", "fs_permissions = []", "optimizer = true",
           f"optimizer_runs = {runs.replace('_', '') if runs and runs.replace('_', '').isdigit() else 200}",
           f"via_ir = {'true' if via_ir else 'false'}"]
    if evm:
        cfg.append(f"evm_version = {evm}")
    open(os.path.join(root, CONFIG), "w").write("\n".join(cfg) + "\n")
    return {"remappings": rem, "libs": libs, "via_ir": via_ir}


def forge(root, args, timeout=600, forge_bin=FORGE):
    env = dict(os.environ, FOUNDRY_CONFIG=CONFIG, FOUNDRY_OFFLINE="true", NO_COLOR="1")
    try:
        r = subprocess.run([forge_bin] + args, cwd=root, env=env, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout + r.stderr)
    except subprocess.TimeoutExpired as e:
        return 124, ((e.stdout or b"").decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or "")) + "\n[timeout]"


def first_error(log):
    """the first specific error line (errata E3: a bare "Compiler run failed:" is skipped in favour of the line that says why)"""
    for l in log.splitlines():
        if re.search(r"Error \(\d+\)|error=|not found|No such file|\[FAIL", l):
            return l.strip()[:300]
    for l in log.splitlines():
        if re.search(r"error|Error|FAIL|panicked|timeout", l):
            return l.strip()[:300]
    return (log.strip().splitlines() or [""])[-1][:300]


# ---------------------------------------------------------------- run-poc.sh (the only command a proof agent may run)
RUN_POC = """#!/usr/bin/env bash
# SCOUT-4 proof runner (prereg §4.3): offline forge test on test/scout4 only, {timeout} s timeout, at most {max_runs} runs.
set -u
cd "$(dirname "$0")/{root}"
mkdir -p .scout4
C="{counter}"
mkdir -p "$(dirname "$C")"
N=$(cat "$C" 2>/dev/null | wc -l)
if [ "$N" -ge {max_runs} ]; then echo "[run-poc] run limit ({max_runs}) reached"; exit 3; fi
date -u +%FT%TZ >> "$C"
export FOUNDRY_CONFIG={config} FOUNDRY_OFFLINE=true NO_COLOR=1
OUT=$(timeout {timeout} "{forge}" test --offline --match-path 'test/scout4/*' -vvv 2>&1); RC=$?
printf '%s\\trc=%s\\n' "$(date -u +%FT%TZ)" "$RC" >> .scout4/runs.log
printf '%s\\n' "$OUT" | tail -c 20000
echo "[run-poc] run $((N+1)) of {max_runs}, exit $RC"
exit $RC
"""


def run_poc_text(root=".", forge_bin=FORGE, counter=".scout4/runs"):
    """counter: the run log (one line per run). build_prove4 puts it outside the agent's work tree (errata E2)."""
    return RUN_POC.format(timeout=RUN_TIMEOUT, max_runs=MAX_RUNS, config=CONFIG, forge=forge_bin, root=root or ".",
                          counter=counter)


# ---------------------------------------------------------------- lint (§5.3), mechanical
PRIV = re.compile(r"owner|admin|gov|guardian|operator|keeper|manager|role|deployer|minter|pauser|dao|timelock|multisig|"
                  r"treasury|authority|controller|council|signer|whitelist", re.I)
PRICE = re.compile(r"price|oracle|rate|answer|latestRoundData|getRoundData|twap|quote|exchangeRate|sqrtPrice|slot0|observe|"
                   r"getReserves|peek|consult", re.I)
SETTER = re.compile(r"\.\s*(set\w*(?:Price|Rate|Answer|Oracle|Twap|Quote)\w*|update\w*(?:Price|Answer)\w*|"
                    r"setLatest\w*|setRoundData\w*)\s*\(", re.I)
ROLE_NOTE = re.compile(r"access|permission|unprotected|anyone can|onlyowner|only owner|role|admin|owner|privileg|unauthori|"
                       r"initiali", re.I)
_TOK = re.compile(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|//[^\n]*|/\*.*?\*/', re.S)


def strip_comments_keep_strings(src):
    """comments out, string literals kept (errata E3: scout3_lib.strip_comments also blanks strings, which hid import paths
    from deps4 and signature strings such as "latestRoundData()" from the lint)"""
    return _TOK.sub(lambda m: m.group(0) if m.group(0)[0] in "\"'" else " ", src)


DECL = re.compile(r"\b(?:abstract\s+)?(?:contract|library|interface)\s+([A-Za-z_]\w*)")


def scope_names(projd, scope):
    names = set()
    for f in scope:
        p = os.path.join(projd, f)
        if os.path.exists(p):
            names |= set(DECL.findall(T.strip_comments(open(p, encoding="utf-8", errors="replace").read())))
    return names


def _args(s, k):
    """s[k] is just after '('; returns (list of top-level argument strings, index after the closing ')')"""
    depth, cur, out, i = 0, "", [], k
    while i < len(s):
        ch = s[i]
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            if depth == 0:
                out.append(cur.strip())
                return out, i + 1
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
        i += 1
    out.append(cur.strip())
    return out, i


def _functions(src):
    """[(name, start, end)] of every function body in the test source"""
    out = []
    for m in re.finditer(r"\bfunction\s+([A-Za-z_]\w*)\s*\(", src):
        j = src.find("{", m.end())
        semi = src.find(";", m.end())
        if j < 0 or (0 <= semi < j):
            continue
        depth, k = 0, j
        while k < len(src):
            if src[k] == "{":
                depth += 1
            elif src[k] == "}":
                depth -= 1
                if depth == 0:
                    break
            k += 1
        out.append((m.group(1), j, k))
    return out


def _scope_vars(src, names):
    vs = set()
    if not names:
        return vs
    alt = "|".join(sorted(map(re.escape, names), key=len, reverse=True))
    for m in re.finditer(rf"\b(?:{alt})\b\s+(?:public\s+|internal\s+|private\s+|immutable\s+|memory\s+|storage\s+)*([A-Za-z_]\w*)\s*[;=,)]", src):
        vs.add(m.group(1))
    return vs


def _refers(expr, names, vars_):
    ids = set(re.findall(r"[A-Za-z_]\w*", expr))
    return bool(ids & vars_) or any(re.search(rf"\b{re.escape(n)}\s*\(", expr) for n in names)


def lint(test_src, scope_contracts, edited_scope_files=(), place_note=""):
    """-> {"status": "clean"|"flag"|"ban", "findings": [{"rule", "level", "line", "text"}]}.
    ban  = fails §5 rule 3 (or has no assertion, §5 rule 2); the test cannot be PROVEN.
    flag = the hand check must rule on it (price and oracle mocks; a cheatcode target the lint cannot place)."""
    src = strip_comments_keep_strings(test_src)
    names = set(scope_contracts)
    vars_ = _scope_vars(src, names)
    funcs = _functions(src)
    line_of = lambda i: src.count("\n", 0, i) + 1
    in_setup = lambda i: any(n == "setUp" and a <= i <= b for n, a, b in funcs)
    role_place = bool(ROLE_NOTE.search(place_note or ""))
    F = []

    def add(rule, level, i, text):
        F.append({"rule": rule, "level": level, "line": line_of(i) if i is not None else 0, "text": text[:200]})

    for f in edited_scope_files:
        add("edited-in-scope-file", "ban", None, f)
    for m in re.finditer(r"\bvm\s*\.\s*(store|etch)\s*\(", src):
        a, _ = _args(src, m.end())
        if _refers(a[0] if a else "", names, vars_):
            add(f"vm.{m.group(1)}-in-scope", "ban", m.start(), a[0] if a else "")
        else:
            add(f"vm.{m.group(1)}-target-unplaced", "flag", m.start(), a[0] if a else "")
    for m in re.finditer(r"\b(?:vm\s*\.\s*(prank|startPrank|changePrank)|(hoax|startHoax))\s*\(", src):
        if in_setup(m.start()):
            continue
        a, _ = _args(src, m.end())
        who = a[0] if a else ""
        if PRIV.search(who) or (who.startswith("address(") and _refers(who, names, vars_)):
            add("privileged-prank-after-setup", "flag" if role_place else "ban", m.start(), who)
    for m in re.finditer(r"(?<![\w.])deal\s*\(", src):
        a, _ = _args(src, m.end())
        to = a[1] if len(a) == 3 else (a[0] if a else "")
        if _refers(to, names, vars_):
            add("deal-to-protocol", "ban", m.start(), to)
    for m in re.finditer(r"\bvm\s*\.\s*(mockCall|mockCallRevert|mockFunction|mockCalls)\s*\(", src):
        a, e = _args(src, m.end())
        call = src[m.start():e]
        if PRICE.search(call):
            add("price-mock", "flag", m.start(), call)
        else:
            add("non-price-mock", "ban", m.start(), call)
    for m in SETTER.finditer(src):
        if not in_setup(m.start()):
            add("price-setter-after-setup", "flag", m.start(), m.group(0))
    if not re.search(r"\bassert\w*\s*\(", src):
        add("no-assertion", "ban", None, "no assert* call")
    st = "ban" if any(x["level"] == "ban" for x in F) else ("flag" if F else "clean")
    return {"status": st, "findings": F}


# ---------------------------------------------------------------- lists (§4)
def place_of(e):
    """a proof place from a grade3-style entry: file, function, the union of member line ranges, notes (no list membership)"""
    its = [m["item"] for m in e["members"]]
    lines = sorted({tuple(it["lines"]) for it in its if it.get("lines")})
    fn = next((it.get("function") for it in its if it.get("function")), "")
    con = next((it.get("contract") for it in its if it.get("contract")), "")
    notes = [it.get("what") or (f"{it.get('class', '')}: {it.get('reason', '')}".strip(": ")) for it in its]
    return {"file": its[0]["file"], "contract": con, "function": fn, "lines": [list(x) for x in lines],
            "notes": [n for n in notes if n]}


def merge(ai, eng, n=N):
    out, seen = [], []
    for k in range(max(len(ai), len(eng))):
        for lst in (ai, eng):
            if k < len(lst):
                p = lst[k]["place"]
                if not any(grade.same_place(p, q) for q in seen):
                    seen.append(p)
                    out.append(lst[k])
    return out[:n]


def attempt_ids(places, contest, seed=SEED):
    """shuffled, list-blind ids P01.. for the union of AI and ENG top-N places"""
    order = list(range(len(places)))
    random.Random(f"{seed}:{contest}:attempts").shuffle(order)
    return [(f"{contest}-P{i + 1:02d}", places[j]) for i, j in enumerate(order)]
