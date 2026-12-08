"""Stage 1: cheap & wide. Slither, Aderyn, Wake detectors; money map (Slither data-dependency + Wake CFGs);
known-issue filter; protocol-type detection; promise selection from the hunt-library."""
import json, re, time
from pathlib import Path
from collections import Counter
from .common import ENGINE_ROOT, LIB_DEFAULT, SLITHER_PY, write_json, read_json, which

PROTO_KEYWORDS = {
    "rewards": ["reward", "gauge", "emission", "earned", "claim", "period", "epoch", "bribe", "voter"],
    # v1.4: "pool"/"reserve" dropped (Megapot's prize/LP "pool" scored 1009 and typed a lottery as an AMM)
    "amm": ["swap", "tickspacing", "ticklower", "tickupper", "currenttick", "sqrtprice", "getamountout", "pair", "router"],
    "lending": ["borrow", "collateral", "liquidat", "debt", "interest", "ltv", "healthfactor"],
    "vault": ["vault", "erc4626", "shares", "converttoassets", "deposit", "redeem"],
    "staking": ["stake", "unstake", "validator", "delegat", "lock"],
    "bridge": ["bridge", "relay", "message", "portal", "l2", "inbox"],
    "governance": ["proposal", "vote", "quorum", "timelock"],
    "lottery": ["jackpot", "lottery", "ticket", "drawing", "raffle", "entropy", "randomness", "prize", "vrf"],
}

def detect_protocol_types(ws, scope):
    text = ""
    for f in scope:
        try: text += (ws / f).read_text(errors="replace").lower() + " " + f.lower()
        except Exception: pass
    scores = {k: sum(text.count(w) for w in ws_) for k, ws_ in PROTO_KEYWORDS.items()}
    tot = sum(scores.values()) or 1
    ranked = sorted(scores.items(), key=lambda x: -x[1])
    return [k for k, v in ranked if v / tot >= 0.12][:3] or [ranked[0][0]], scores

def load_promises(protocol_types, lib_dir):
    """Interface to the promises library. Accepts promises.json as a list, {'promises':[...]}, or
    {'protocol_types': {type: [...]}}. Fields used (all optional except an invariant): id, title|promise,
    protocol_type|protocol_types, invariant_template|invariant, rarity|n_finders|finders, payout_usd, source."""
    src, items = None, []
    p = Path(lib_dir) / "promises.json"
    if p.exists():
        try:
            d = json.loads(p.read_text()); src = str(p)
            if isinstance(d, list): items = d
            elif "by_protocol_type" in d:   # hunt-library v1 schema
                for t, lst in d["by_protocol_type"].items():
                    for it in lst:
                        it = dict(it); it.setdefault("protocol_types", [t]); items.append(it)
            elif "promises" in d: items = d["promises"]
            elif "protocol_types" in d:
                for t, lst in d["protocol_types"].items():
                    for it in lst: it.setdefault("protocol_types", [t]); items.append(it)
            else:
                for t, lst in d.items():
                    if isinstance(lst, list):
                        for it in lst:
                            if isinstance(it, dict): it.setdefault("protocol_types", [t]); items.append(it)
        except Exception as ex:
            src = f"{p} (unreadable: {ex})"
    lib_used = bool(items)
    generic = json.loads((ENGINE_ROOT / "templates/promises_generic.json").read_text())["promises"]
    if not items:
        items = generic
        src = "built-in templates/promises_generic.json (hunt-library not present yet)"
    else:
        # always keep the auto (deterministic) generic oracles
        items = items + generic   # built-in generic templates kept as low-priority fallbacks
    LIBMAP = {"amm": ["amm", "dex", "concentrated"], "rewards": ["rewards", "gauge"], "lending": ["lending", "borrow"],
              "vault": ["vault", "erc4626", "yield"], "staking": ["staking"], "bridge": ["bridge", "cross-chain"],
              "governance": ["governance", "voting"], "perps": ["perp", "derivative"], "stablecoin": ["stablecoin", "cdp"], "nft": ["nft", "launchpad"], "lottery": ["lottery", "raffle", "randomness"]}
    def short_types(types):
        out = set()
        for t in types:
            tl = t.lower()
            for k, kws in LIBMAP.items():
                if tl == k or any(w in tl for w in kws): out.add(k)
            if tl == "*": out.add("*")
        return sorted(out) or [t.lower() for t in types]
    norm = []
    for i, it in enumerate(items):
        types = it.get("protocol_types") or it.get("protocol_type") or ["*"]
        if isinstance(types, str): types = [types]
        types = short_types(types)
        inv = it.get("invariant_template") or it.get("invariant") or it.get("promise") or ""
        nf = it.get("n_finders") or it.get("finders") or it.get("wardens") or it.get("median_n_finders")
        if it.get("rare_share") is not None and it.get("rare_share") >= 0.4: it.setdefault("rarity", "rare")
        rarity = it.get("rarity") or ("rare" if isinstance(nf, (int, float)) and nf <= 3 else "medium" if isinstance(nf, (int, float)) and nf <= 10 else "common" if nf else "unknown")
        norm.append({"id": it.get("id") or it.get("pattern_id") or f"P{i}", "title": it.get("title") or it.get("promise") or inv[:80],
                     "library_protocol_type": it.get("protocol_type"), "breaks_how": it.get("how_it_typically_breaks"),
                     "tool_hint": it.get("tool_hint"), "rank_score": it.get("rank_score"), "rare_share": it.get("rare_share"),
                     "protocol_types": types, "invariant_template": inv, "rarity": rarity, "n_finders": nf,
                     "payout_usd": it.get("payout_usd") or it.get("avg_payout_usd"), "auto": it.get("auto"),
                     "source": it.get("source") or it.get("sources")})
    want = set(protocol_types) | {"*"}
    sel = [n for n in norm if set(n["protocol_types"]) & want or any(t in n["protocol_types"] for t in protocol_types)]
    order = {"rare": 0, "medium": 1, "unknown": 2, "common": 3}
    sel.sort(key=lambda n: (order.get(n["rarity"], 2), -(n.get("rank_score") or 0), -(n["payout_usd"] or 0)))
    seen, ded = set(), []
    for n in sel:
        if n["id"] in seen: continue
        seen.add(n["id"]); ded.append(n)
    sel = ded
    checklist = Path(lib_dir) / "checklist.md"
    return {"source": src, "library_present": lib_used, "checklist": str(checklist) if checklist.exists() else None,
            "selected": sel, "n_total": len(norm)}

def parse_known_issues(ws):
    """Bot reports (4naly3er / LightChaser style) + README known-issues section."""
    known = {"bot_findings": [], "readme_text": "", "files": []}
    for f in list(ws.glob("*.md")) + list(ws.glob("*/*.md"))[:0]:
        name = f.name.lower()
        txt = f.read_text(errors="replace")
        if re.search(r"(4naly3er|bot.?report|known.?issues|automated.?findings|lightchaser)", name):
            known["files"].append(f.name)
            for sec in re.split(r"\n(?=###\s)", txt):
                m = re.match(r"###\s*(?:<a[^>]*></a>)?\s*\[?([A-Z]+-\d+)\]?\s*(.*)", sec)
                if not m: continue
                inst = []
                cur = None
                for line in sec.splitlines():
                    fm = re.match(r"File:\s*\.?/?(.+\.sol)", line.strip())
                    if fm: cur = fm.group(1); continue
                    lm = re.match(r"(\d+):", line.strip())
                    if lm and cur: inst.append([cur, int(lm.group(1))])
                known["bot_findings"].append({"id": m.group(1), "title": m.group(2).strip(), "instances": inst})
        if name == "readme.md":
            m = re.search(r"(?is)\n#+[^\n]*(known issues|automated findings)[^\n]*\n(.*?)(?=\n#{1,2} [^#])", txt)
            if m: known["readme_text"] = m.group(2)[:8000]; known["files"].append("README.md#known-issues")
    return known

def known_match(lead, known):
    f, ln = (lead.get("file") or "").lstrip("./"), lead.get("line")
    for b in known["bot_findings"]:
        if b["id"].startswith("GAS"): continue
        for (bf, bl) in b["instances"]:
            if f and ln and bf.lstrip("./") == f and abs(bl - ln) <= 1:
                return f"bot report {b['id']}: {b['title']}"
    toks = set(re.findall(r"[a-z]{4,}", (lead.get("title") or "").lower()))
    for b in known["bot_findings"]:
        bt = set(re.findall(r"[a-z]{4,}", b["title"].lower()))
        if toks and bt and len(toks & bt) / len(toks | bt) >= 0.6 and f and any(x[0].lstrip("./") == f for x in b["instances"]):
            return f"bot report {b['id']} (title match): {b['title']}"
    return None

def run_slither(run, info):
    from .stage2_fuzz import prepare_crytic_artifacts; prepare_crytic_artifacts(run)   # v1.7: a partial build-info file left the money map empty (Wildcat)
    ws = run.ws
    lead = []
    if not which("slither"):
        run.tool("slither", status="missing"); return lead
    out = run.dir / "stage1/slither.json"
    if out.exists(): out.unlink()
    rc, dt, _ = run.sh(["slither", ".", "--ignore-compile", *(["--compile-force-framework", "foundry"] if (run.ws / "foundry.toml").exists() else []), "--filter-paths", "node_modules|lib/|test/|mock|script/",
                        "--exclude-informational", "--exclude-optimization", "--json", str(out)],
                       "stage1-slither", timeout=int(run.cfg.get("t_static", 900)))
    d = read_json(out, {})
    dets = (d.get("results") or {}).get("detectors", [])
    scope = set(info["scope"])
    for x in dets:
        el = next((e for e in x.get("elements", []) if e.get("source_mapping")), {})
        sm = el.get("source_mapping", {})
        f = (sm.get("filename_relative") or "").lstrip("./")
        lines = sm.get("lines") or [None]
        fn = el.get("name") if el.get("type") == "function" else (el.get("type_specific_fields", {}).get("parent", {}).get("name"))
        lead.append({"tool": "slither", "kind": "static", "check": x["check"], "impact": x["impact"], "confidence": x["confidence"],
                     "title": f"{x['check']}: {x['description'].strip().splitlines()[0][:200]}", "file": f, "line": lines[0],
                     "function": fn, "in_scope": f in scope, "proven": False})
    run.tool("slither", status="ok" if d.get("success") else f"rc={rc}", seconds=dt, findings=len(lead),
             in_scope=sum(l["in_scope"] for l in lead))
    return lead

def run_aderyn(run, info):
    if not which("aderyn"):
        run.tool("aderyn", status="not installed (see install-logs/aderyn.log)"); return []
    out = run.dir / "stage1/aderyn.json"
    src = (re.search(r"(?m)^\s*src\s*=\s*['\"]([^'\"]+)", (run.ws / "foundry.toml").read_text()) or [None, "src"])[1]
    excl = ",".join(info.get("skip", []) + ["test/", "mock", "node_modules", "lib/"])
    rc, dt, _ = run.sh(["aderyn", ".", "-s", src, "-x", excl, "--output", str(out)], "stage1-aderyn", timeout=int(run.cfg.get("t_static", 900)))
    d = read_json(out, {}) or {}
    leads = []
    for sev in ("high_issues", "low_issues"):
        for iss in (d.get(sev) or {}).get("issues", []):
            for inst in iss.get("instances", []):
                f = inst.get("contract_path", "").lstrip("./")
                leads.append({"tool": "aderyn", "kind": "static", "check": iss.get("detector_name"), "impact": "High" if sev.startswith("high") else "Low",
                              "title": f"{iss.get('detector_name')}: {iss.get('title','')[:200]}", "file": f, "line": inst.get("line_no"),
                              "in_scope": f in set(info["scope"]), "proven": False})
    run.tool("aderyn", status="ok" if out.exists() else f"rc={rc}", seconds=dt, findings=len(leads))
    return leads

def run_wake(run, info, money):
    if not which("wake"):
        run.tool("wake", status="missing"); return []
    ws = run.ws
    t_static = int(run.cfg.get("t_static", 900))
    run.sh("wake up config --force >/dev/null 2>&1 || true", "stage1-wake", shell=True, timeout=120)
    rc, dt, _ = run.sh(["wake", "--no-logging", "detect", "--ignore-errors", "--export", "json", "all"], "stage1-wake", timeout=t_static)
    leads = []
    cands = [ws / ".wake/detections.json"] + sorted(ws.glob(".wake/reports/*.json"), key=lambda p: p.stat().st_mtime)
    rep = next((c for c in cands if c.exists()), None)
    data = read_json(rep, None) if rep else None
    scope = set(info["scope"])
    if data is not None:
        import shutil; shutil.copy(rep, run.dir / "stage1/wake-detections.json")
        for it in (data if isinstance(data, list) else data.get("detections", [])):
            det = it.get("detection", {})
            loc = det.get("location", {})
            f = (loc.get("relative_path") or loc.get("source_unit_name") or "").lstrip("./")
            leads.append({"tool": "wake", "kind": "static", "check": it.get("detector_name"), "impact": (it.get("impact") or "").capitalize(),
                          "confidence": it.get("confidence"), "title": f"{it.get('detector_name')}: {(det.get('message') or '')[:200]}",
                          "file": f, "line": loc.get("start_line"), "function": None, "in_scope": f in scope, "proven": False,
                          "subdetections": len(it.get("subdetections") or [])})
    # Control-flow graphs of top money functions (Wake Arena method: map money paths before hunting)
    cfg_dir = run.dir / "stage1/money-cfg"; cfg_dir.mkdir(exist_ok=True)
    fn_names, files = [], []
    for m in money[:15]:
        if m["function"] not in fn_names: fn_names.append(m["function"])
        f = m["file"].lstrip("./")
        if f not in files: files.append(f)
    if fn_names:
        cmd = ["wake", "--no-logging", "print", "--ignore-errors", "control-flow-graph", "-o", str(cfg_dir), "-f"]
        for nm in fn_names: cmd += ["-n", nm]
        run.sh(cmd + files, "stage1-wake-cfg", timeout=600)
    run.tool("wake", status="ok" if data is not None else f"rc={rc} (no json report)", seconds=dt, findings=len(leads),
             in_scope=sum(l["in_scope"] for l in leads), cfg_dot_files=len(list(cfg_dir.glob("*.dot"))))
    return leads

def money_map(run, info):
    from .stage2_fuzz import prepare_crytic_artifacts; prepare_crytic_artifacts(run)   # v1.7: a partial build-info file left the money map empty (Wildcat)
    scope_p = run.dir / "stage1/scope.json"; write_json(scope_p, info["scope"])
    out = run.dir / "stage1/model.json"
    py = str(SLITHER_PY) if SLITHER_PY.exists() else "python3"
    rc, dt, tl = run.sh([py, str(ENGINE_ROOT / "engine/slither_extract.py"), ".", str(scope_p), str(out)], "stage1-moneymap", timeout=1200)
    model = read_json(out, {"contracts": [], "money_functions": [], "money_state_writers": {}})
    if not model["money_functions"] and info.get("scope"):      # v1.7: never hand the reviewers an empty map
        from . import moneymap_text
        model = moneymap_text.build(run.ws, info["scope"]); write_json(out, model)
        run.note(f"money map: Slither produced nothing (see logs/stage1-moneymap.log); text fallback found {len(model['money_functions'])} money functions")
    mf = model["money_functions"]
    # rank money functions: unguarded outflows first, then outflows, then inflows
    def score(m):
        kinds = {f["kind"] for f in m["flows"]}
        return (("token_out" in kinds or "eth_out" in kinds) * 2 + (not m["access_controlled"]) * 3 + len(m["amount_state_deps"]))
    mf.sort(key=lambda m: -score(m))
    md = ["# Money map (deterministic: Slither IR + data dependency)", "",
          "Functions that move value (token/ETH out/in, mint/burn), what the amount depends on, and which public functions write those state variables.",
          "Feed this to hunters before reading code (Wake Arena method).", "",
          "| # | Contract.function | flows | amount depends on (state) | guarded* | writes |", "|---|---|---|---|---|---|"]
    own = [m for m in mf if not m.get("inherited_lib")]; lib = [m for m in mf if m.get("inherited_lib")]
    for i, m in enumerate(own, 1):
        kinds = Counter(f["kind"] for f in m["flows"])
        via = f" via {', '.join(m['via_internal'])}" if m.get("via_internal") else ""
        md.append(f"| {i} | `{m['contract']}.{m['function']}`{via} ({m['file']}:{m['line']}) | {dict(kinds)} | {', '.join(m['amount_state_deps']) or ('params: ' + ', '.join(sorted({d[6:] for fl in m['flows'] for d in fl.get('amount_depends_on', []) if d.startswith('param:')})[:4]) if any(d.startswith('param:') for fl in m['flows'] for d in fl.get('amount_depends_on', [])) else '-')} | {m['access_controlled']} | {', '.join(m['state_written'][:8])} |")
    if lib:   # v1.3: inherited library entry points (ERC20.transfer etc.) folded: one line per declaring library
        md += ["", f"## Inherited library entry points ({len(lib)}, folded)", ""]
        by = {}
        for m in lib: by.setdefault(m.get("declared_in", "?"), set()).add(m["function"])
        for d, fns in sorted(by.items()):
            users = sorted({m["contract"] for m in lib if m.get("declared_in") == d})
            md.append(f"- `{d}`: {', '.join(sorted(fns))} (in {len(users)} contracts: {', '.join(users[:6])}{'…' if len(users) > 6 else ''})")
    md += ["", "*guarded = has a modifier (incl. lock/nonReentrant) or a msg.sender check; heuristic only.", "",
           "## State variables that feed payout amounts -> public writers", ""]
    for k, v in model["money_state_writers"].items():
        md.append(f"- `{k}` <- {', '.join(v) or '(constructor/internal only)'}")
    (run.dir / "stage1/money-map.md").write_text("\n".join(md) + "\n")
    run.tool("moneymap", status="ok" if out.exists() else f"rc={rc}", seconds=dt, money_functions=len(own), inherited_lib_folded=len(lib), contracts=len(model["contracts"]))
    return model

def run_xchain(run, info):
    """v1.2 P1-P3: generic proxy/cross-chain source detectors (engine/xchain_detectors.py), scope files only"""
    from . import xchain_detectors as XD
    t0 = time.time()
    try:
        leads = XD.scan(run.ws, info.get("scope") or None)
        run.tool("xchain", status="ok", seconds=round(time.time() - t0, 2), leads=len(leads))
    except Exception as e:
        leads = []; run.tool("xchain", status=f"error {e!r}"[:200], seconds=round(time.time() - t0, 2))
    return leads

def run_stage1(run, info):
    t0 = time.time()
    ws = run.ws
    ptypes = run.cfg.get("protocol_type")
    auto, scores = detect_protocol_types(ws, info["scope"])
    ptypes = [p.strip().lower() for p in ptypes.split(",")] if ptypes else auto
    model = money_map(run, info)
    leads = run_slither(run, info) + run_aderyn(run, info) + run_wake(run, info, model["money_functions"])
    leads += run_xchain(run, info)
    known = parse_known_issues(ws)
    for l in leads:
        k = known_match(l, known)
        if k: l["known"] = k
    promises = load_promises(ptypes, run.cfg.get("library", str(LIB_DEFAULT)))
    write_json(run.dir / "stage1/static-leads.json", leads)
    write_json(run.dir / "stage1/known-issues.json", known)
    write_json(run.dir / "stage1/promises-selected.json", promises)
    res = {"protocol_types": ptypes, "protocol_scores": scores, "n_leads": len(leads),
           "n_known": sum(1 for l in leads if l.get("known")), "promise_source": promises["source"],
           "n_promises": len(promises["selected"]), "seconds": round(time.time() - t0, 1)}
    write_json(run.dir / "stage1/summary.json", res)
    return res, model, leads, promises, known
