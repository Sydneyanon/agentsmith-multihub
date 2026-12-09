"""Mechanical features from the sealed test code (no reading judgement). Adds m_* columns to claims-table.json.
  python3 hunt-engine/certain-study/mech_features.py"""
import json, re
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
T = json.load(open(HE / "certain-study/claims-table.json"))
DIRS = {"2025-07-cap": ["practice/sealed/06-2025-07-cap/%s/test" % r for r in "ACD"],
        "2026-04-monetrix": ["practice/sealed/07-2026-04-monetrix/%s/test" % r for r in "ACD"],
        "2024-11-mantra-dex": ["rust-track/runs/mantra-dex/proofs"], "2026-04-k2": ["rust-track/runs/k2/proofs"]}

def body(src, name):
    m = re.search(r"(function|fn)\s+" + re.escape(name) + r"\s*\(", src)
    if not m: return None
    i = src.find("{", m.end()); d = 0
    for j in range(i, len(src)):
        d += src[j] == "{"; d -= src[j] == "}"
        if d == 0: return src[m.start():j + 1]
    return src[m.start():]

ADMIN = r"(admin|owner|operator|governor|guardian|keeper|multisig|deployer|upgrader|pool_admin|emergency)"
for r in T["rows"]:
    names = [n.strip() for n in re.split(r"[,;\s]+", r["test_name"] or "") if n.strip() and re.match(r"^[A-Za-z_]\w*$", n.strip())]
    srcs = {}
    for d in DIRS[r["contest"]]:
        for f in (HE / d).iterdir():
            if f.suffix in (".sol", ".rs"): srcs[f] = f.read_text()
    bodies = []
    for n in names:
        for f, s in srcs.items():
            b = body(s, n)
            if b and (not r["test_file"] or f.name in r["test_file"] or r["contest"] in ("2024-11-mantra-dex", "2026-04-k2")):
                bodies.append(b); break
    B = "\n".join(bodies)
    r["m_test_found"] = bool(bodies)
    r["m_test_lines"] = B.count("\n") + (1 if B else 0)
    r["m_asserts"] = len(re.findall(r"\bassert(Eq|Gt|Lt|Ge|Le|ApproxEq\w*|True|False|_eq!|_ne!|!)?\s*\(|\bassert(_eq|_ne)?!\s*\(", B))
    r["m_expect_revert"] = len(re.findall(r"expectRevert|should_panic|is_err\(\)|unwrap_err\(|\.is_err\b|try_\w+\(", B))
    r["m_cheat_store"] = bool(re.search(r"vm\.store|vm\.etch|as_contract|storage\(\)\.(instance|persistent)\(\)\.set", B))
    r["m_mockcall"] = bool(re.search(r"mockCall|mock_all_auths|Mock[A-Z]\w*|mock_", B))
    r["m_deal"] = bool(re.search(r"\bdeal\(", B))
    r["m_prank_admin"] = bool(re.search(r"(prank|startPrank)\s*\(\s*\w*" + ADMIN, B, re.I)) or bool(re.search(r"&\w*" + ADMIN + r"\w*\b", B, re.I))
    r["m_console"] = len(re.findall(r"console\.?log|println!|emit_log|eprintln!", B))
    warps = [int(x.replace("_", "")) for x in re.findall(r"(?:warp|skip|timestamp\s*[+=])\D{0,30}?(\d[\d_]{5,})", B)]
    r["m_big_warp"] = any(w > 365 * 86400 for w in warps)
    r["m_mock_only_self"] = bool(r.get("mock_only_self"))
    r["m_name_says_attempt"] = bool(re.search(r"attempt|noReplay|no_replay|mockOnly|mock_only", " ".join(names)))
json.dump(T, open(HE / "certain-study/claims-table.json", "w"), indent=1)
miss = [(r["contest"], r["id"], r["test_name"]) for r in T["rows"] if not r["m_test_found"]]
print("test bodies found", sum(r["m_test_found"] for r in T["rows"]), "of", len(T["rows"]), "missing:", miss[:20])
