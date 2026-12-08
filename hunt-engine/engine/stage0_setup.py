"""Stage 0: copy target into run workspace, detect framework, install deps, build, auto-repair, link libs."""
import re, shutil, time, json
from pathlib import Path
from .common import ENGINE_ROOT, write_json, read_json, which

EXCLUDE_COPY = {"out", "cache", "cache_forge", "artifacts", "crytic-export", ".wake", "corpus", "medusa-corpus"}

def _ver_tuple(v):
    return tuple(int(x) for x in re.findall(r"\d+", v)[:3])

def pragma_ok(ver, pragma):
    """Return True if solc version string satisfies a pragma expression like '^0.8.0', '>=0.7.0 <0.9.0', '=0.8.17'."""
    v = _ver_tuple(ver)
    for alt in pragma.split("||"):
        ok = True
        for m in re.finditer(r"(\^|~|>=|<=|>|<|=)?\s*(\d+\.\d+(?:\.\d+)?)", alt):
            op, t = m.group(1) or "=", _ver_tuple(m.group(2))
            t = t + (0,) * (3 - len(t))
            if op == "^": ok &= (v >= t and v[:2] == t[:2]) if t[0] == 0 else (v >= t and v[0] == t[0])
            elif op == "~": ok &= v >= t and v[:2] == t[:2]
            elif op == ">=": ok &= v >= t
            elif op == "<=": ok &= v <= t
            elif op == ">": ok &= v > t
            elif op == "<": ok &= v < t
            elif op == "=": ok &= v == t
        if ok: return True
    return False

def sol_files(ws, roots):
    out = []
    for r in roots:
        p = ws / r
        if p.exists(): out += [f for f in p.rglob("*.sol") if "node_modules" not in f.parts]
    return out

def read_pragma(f):
    m = re.search(r"pragma\s+solidity\s+([^;]+);", f.read_text(errors="replace"))
    return m.group(1).strip() if m else None

def import_graph(ws, files, remaps):
    """Rough import graph: file -> set(imported files) using relative paths + remappings."""
    g = {}
    for f in files:
        deps = set()
        for imp in re.findall(r'import\s+(?:[^"\']*from\s+)?["\']([^"\']+)["\']', f.read_text(errors="replace")):
            if imp.startswith("."):
                deps.add((f.parent / imp).resolve())
            else:
                for pre, tgt in remaps:
                    if imp.startswith(pre):
                        deps.add((ws / tgt / imp[len(pre):]).resolve()); break
                else:
                    deps.add((ws / imp).resolve())
        g[f.resolve()] = deps
    return g

def get_remaps(ws, env, run):
    rc, _, _ = run.sh(["forge", "remappings"], "stage0-forge-remappings", timeout=120)
    txt = (run.dir / "logs" / "stage0-forge-remappings.log").read_text().splitlines()
    rem = []
    for l in txt:
        if "=" in l and not l.startswith(("$", "#")):
            a, b = l.split("=", 1); rem.append((a.split(":")[-1].strip(), b.strip()))
    rem.sort(key=lambda x: -len(x[0]))
    return rem

def toml_set(ws, key, value_toml):
    """Set/replace key in [profile.default] of workspace foundry.toml (line based)."""
    p = ws / "foundry.toml"
    lines = p.read_text().splitlines()
    hdr = next((i for i, l in enumerate(lines) if l.strip() == "[profile.default]"), None)
    if hdr is None:
        lines = ["[profile.default]"] + lines; hdr = 0
    end = next((i for i in range(hdr + 1, len(lines)) if re.match(r"^\s*\[[\w.\-]+\]\s*$", lines[i])), len(lines))
    for i in range(hdr + 1, end):
        if re.match(rf"^\s*{key}\s*=", lines[i]):
            lines[i] = f"{key} = {value_toml}"; break
    else:
        lines.insert(hdr + 1, f"{key} = {value_toml}")
    p.write_text("\n".join(lines) + "\n")

def toml_get(ws, key):
    m = re.search(rf'(?m)^\s*{key}\s*=\s*["\']?([^"\'\n]+)', (ws / "foundry.toml").read_text())
    return m.group(1).strip() if m else None

def run_stage0(run, target: Path):
    t0 = time.time()
    ws = run.ws
    info = {"target": str(target), "fixes": [], "attempts": []}
    if not ws.exists():
        shutil.copytree(target, ws, symlinks=True, ignore=lambda d, names: [n for n in names if n in EXCLUDE_COPY])
    try:
        import subprocess
        info["target_commit"] = subprocess.run(["git", "-C", str(target), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    except Exception: pass

    has_foundry = (ws / "foundry.toml").exists()
    hh = [p for p in ws.glob("hardhat.config.*")]
    info["framework"] = "foundry" if has_foundry else ("hardhat" if hh else "unknown")
    hh_ver = None
    if hh:
        vers = re.findall(r'version:\s*["\'](\d+\.\d+\.\d+)["\']', hh[0].read_text())
        if vers:
            from collections import Counter
            hh_ver = Counter(vers).most_common(1)[0][0]
            info["hardhat_main_solc"] = hh_ver
    if not has_foundry:
        src = "contracts" if (ws / "contracts").exists() else "src"
        (ws / "foundry.toml").write_text(f"[profile.default]\nsrc = '{src}'\nout = 'out'\nlibs = ['node_modules', 'lib']\ntest = 'test'\n")
        info["fixes"].append(f"created foundry.toml for {info['framework']} project (src={src})")

    # submodules / node deps
    if (ws / ".gitmodules").exists():
        empty = [d for d in (ws / "lib").glob("*") if d.is_dir() and not any(d.iterdir())] if (ws / "lib").exists() else []
        if empty and (ws / ".git").exists():
            run.sh(["git", "submodule", "update", "--init", "--recursive", "--depth", "1"], "stage0-submodules", timeout=900)
            info["fixes"].append("git submodule update --init")
    if (ws / "package.json").exists() and not (ws / "node_modules").exists():
        rc, dt, _ = run.sh(["npm", "install", "--ignore-scripts", "--no-audit", "--no-fund"], "stage0-npm", timeout=1200)
        info["fixes"].append(f"npm install --ignore-scripts rc={rc}")

    # vendored chimera + forge-std
    (ws / "lib").mkdir(exist_ok=True)
    if not (ws / "lib/chimera/src").exists():
        shutil.copytree(ENGINE_ROOT / "vendor/chimera/src", ws / "lib/chimera/src")
    if not (ws / "lib/forge-std/src").exists():
        shutil.copytree(ENGINE_ROOT / "vendor/forge-std", ws / "lib/forge-std", ignore=shutil.ignore_patterns(".git"), dirs_exist_ok=True)   # v1.6: an empty submodule folder is not a crash
        info["fixes"].append("added vendored forge-std")
    rp = ws / "remappings.txt"
    lines = rp.read_text().splitlines() if rp.exists() else []
    if not any(l.startswith("@chimera/") for l in lines): lines.append("@chimera/=lib/chimera/src/")
    if not any(l.startswith("forge-std/") for l in lines): lines.append("forge-std/=lib/forge-std/src/")
    rp.write_text("\n".join(lines) + "\n")

    # Foundry >=1.x "dynamic test linking" rewrites `new X` in tests into vm.deployCode and writes partial
    # (source_edits-only) build-info files: Halmos can't run deployCode and crytic-compile (Medusa/Echidna) chokes on them.
    toml_set(ws, "dynamic_test_linking", "false"); info.setdefault("fixes", []).append("dynamic_test_linking = false")
    # Build ladder
    skip = []
    solc = toml_get(ws, "solc") or toml_get(ws, "solc_version")
    info["solc_initial"] = solc
    ok = False
    for attempt in range(6):
        rc, dt, out = run.sh(["forge", "build", "--build-info"], "stage0-forge-build", timeout=2400)
        full = (run.dir / "logs" / "stage0-forge-build.log").read_text(errors="replace")
        last = full.split("\n$ ")[-1]
        info["attempts"].append({"n": attempt + 1, "rc": rc, "seconds": dt})
        if rc == 0:
            ok = True; break
        changed = False
        # 1. unresolved imports -> derive remapping from an existing file with matching suffix
        unresolved = re.findall(r'"([^"]+)" in "([^"]+)"', last.split("with remappings")[0]) if "Unable to resolve imports" in last else []
        for imp, _ in unresolved:
            parts = imp.split("/")
            for k in range(1, len(parts) - 1):
                suffix = "/".join(parts[k:])
                cands = [c for c in list((ws / "lib").rglob(parts[-1])) + list((ws / "node_modules").rglob(parts[-1]) if (ws / "node_modules").exists() else [])
                         if str(c).endswith("/" + suffix)]
                if cands:
                    base = str(cands[0])[: -len(suffix)]
                    prefix = "/".join(parts[:k]) + "/"
                    rel = str(Path(base).relative_to(ws)) + "/"
                    newl = f"{prefix}={rel}"
                    cur = rp.read_text().splitlines()
                    cur = [l for l in cur if not l.startswith(prefix + "=")] + [newl]
                    rp.write_text("\n".join(cur) + "\n")
                    info["fixes"].append(f"remapping fix: {newl}"); changed = True
                    break
            if changed: break
        if changed: continue
        # 2. solc too old for syntax (e.g. require(cond, CustomError())) -> use hardhat's version
        if hh_ver and solc and _ver_tuple(hh_ver) > _ver_tuple(solc) and ("9322" in last or "invalid compiler version" not in last):
            toml_set(ws, "solc", f'"{hh_ver}"'); info["fixes"].append(f"solc {solc} -> {hh_ver} (from hardhat config)"); solc = hh_ver; continue
        # 3. pinned solc incompatible with some files -> skip them and their importers
        if "invalid compiler version" in last or "No compiler version exists" in last:
            ver = solc or hh_ver
            if not ver: 
                toml_set(ws, "auto_detect_solc", "true"); info["fixes"].append("auto_detect_solc"); continue
            remaps = get_remaps(ws, None, run)
            srcdir = toml_get(ws, "src") or "src"
            files = sol_files(ws, [srcdir, "lib", "test", "script"])
            bad = {f.resolve() for f in files if (pr := read_pragma(f)) and not pragma_ok(ver, pr)}
            g = import_graph(ws, files, remaps)
            changed2 = True
            while changed2:
                changed2 = False
                for f, deps in g.items():
                    if f not in bad and deps & bad: bad.add(f); changed2 = True
            new_skip = sorted(str(f.relative_to(ws.resolve())) for f in bad if str(f).startswith(str(ws.resolve())) and "/lib/" not in str(f) and "/node_modules/" not in str(f))
            new_skip = [s for s in new_skip if s not in skip]
            if new_skip:
                skip += new_skip
                toml_set(ws, "skip", json.dumps(skip))
                info["fixes"].append(f"skip {len(new_skip)} files incompatible with solc {ver} (or importing them)"); continue
        break
    info["build_ok"] = ok
    info["solc_final"] = toml_get(ws, "solc")
    info["skip"] = skip
    # scope
    scope = []
    for nm in ["scope.txt", "SCOPE.txt", "scope.md"]:
        if (ws / nm).exists():
            scope = [l.strip().lstrip("./") for l in (ws / nm).read_text().splitlines() if l.strip().endswith(".sol")]
            break
    if not scope:
        srcdir = toml_get(ws, "src") or "src"
        scope = [str(f.relative_to(ws)) for f in sol_files(ws, [srcdir])
                 if not re.search(r"(?i)(/test/|/mocks?/|/interfaces?/|\.t\.sol$|/script/)", str(f))]
    info["scope"] = scope
    info["libraries_note"] = "forge links external libraries automatically at deploy in tests; Echidna/Medusa rely on crytic-compile auto-linking (Echidna>=2.4) - see stage2 logs"
    info["seconds"] = round(time.time() - t0, 1)
    write_json(run.dir / "stage0/setup.json", info)
    return info
