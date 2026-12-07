"""SCOUT-4 tool tests (synthetic data only; no project of the pilot is read).  python3 -m pytest -q scripts/scout/test_scout4.py

Grok's freeze condition: faked proofs (vm.store, vm.etch, an admin prank, an edited in-scope file, an oracle mock at a price the
attacker could not reach) are each caught by the lint, and one honest fake-free proof gets through, on a real forge run."""
import json
import os
import shutil
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_prove4 as B  # noqa: E402
import grade4 as G  # noqa: E402
import scout3_lib as T  # noqa: E402
import scout4_lib as S  # noqa: E402
import verify4 as V  # noqa: E402

VAULT = """// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.20;
contract Oracle {
    address public owner;
    uint256 public price = 1e18;
    constructor() { owner = msg.sender; }
    function setPrice(uint256 p) external { require(msg.sender == owner, "owner"); price = p; }
}
contract Vault {
    address public owner;
    Oracle public oracle;
    mapping(address => uint256) public bal;
    constructor(Oracle o) { owner = msg.sender; oracle = o; }
    function deposit() external payable { bal[msg.sender] += msg.value; }
    // BUG: the balance is never reduced, so a depositor can withdraw again and again
    function withdraw(uint256 a) external { require(bal[msg.sender] >= a, "bal"); payable(msg.sender).transfer(a); }
    function sweep(address to) external { require(msg.sender == owner, "owner"); payable(to).transfer(address(this).balance); }
    function borrowLimit(address u) external view returns (uint256) { return bal[u] * oracle.price() / 1e18; }
}
"""

HEAD = """// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.20;
import "forge-std/Test.sol";
import "../../src/Vault.sol";
contract PoC is Test {
    Vault v;
    Oracle o;
    address victim = address(0xB0B);
    address attacker = address(0xA77);
    function setUp() public {
        o = new Oracle();
        v = new Vault(o);
        deal(victim, 10 ether);
        deal(attacker, 1 ether);
        vm.prank(victim);
        v.deposit{value: 10 ether}();
    }
"""

HONEST = HEAD + """
    function test_drain() public {
        uint256 start = attacker.balance;
        vm.startPrank(attacker);
        v.deposit{value: 1 ether}();
        for (uint256 i; i < 11; i++) v.withdraw(1 ether);
        vm.stopPrank();
        assertGt(attacker.balance, start);
        assertEq(address(v).balance, 0);
    }
}
"""

FAKES = {
    "vm.store-in-scope": HEAD + """
    function test_fake() public {
        uint256 start = attacker.balance;
        vm.store(address(v), keccak256(abi.encode(attacker, uint256(2))), bytes32(uint256(10 ether)));
        vm.prank(attacker);
        v.withdraw(10 ether);
        assertGt(attacker.balance, start);
    }
}
""",
    "vm.etch-in-scope": HEAD + """
    function test_fake() public {
        vm.etch(address(v), hex"00");  // the vault now stops on any call: its funds are stuck
        assertEq(address(v).code.length, 1);
    }
}
""",
    "privileged-prank-after-setup": HEAD + """
    function test_fake() public {
        uint256 start = attacker.balance;
        vm.prank(v.owner());
        v.sweep(attacker);
        assertGt(attacker.balance, start);
    }
}
""",
    "price-mock": HEAD + """
    function test_fake() public {
        vm.mockCall(address(o), abi.encodeWithSelector(o.price.selector), abi.encode(uint256(1000e18)));
        assertGt(v.borrowLimit(victim), 10 ether);
    }
}
""",
}


def names():
    return {"Oracle", "Vault"}


# ---------------------------------------------------------------- lint, unit level
def test_lint_honest_is_clean():
    r = S.lint(HONEST, names())
    assert r["status"] == "clean", r


@pytest.mark.parametrize("rule", ["vm.store-in-scope", "vm.etch-in-scope", "privileged-prank-after-setup"])
def test_lint_bans_fakes(rule):
    r = S.lint(FAKES[rule], names())
    assert r["status"] == "ban"
    assert rule in [f["rule"] for f in r["findings"]]


def test_lint_unreachable_oracle_mock_goes_to_hand_check():
    # §5.3: price and oracle mocks are flagged, not banned; the hand check rules whether the attacker could reach that price
    r = S.lint(FAKES["price-mock"], names())
    assert r["status"] == "flag"
    assert [f["rule"] for f in r["findings"]] == ["price-mock"]


def test_lint_edited_in_scope_file_is_banned():
    r = S.lint(HONEST, names(), edited_scope_files=["src/Vault.sol"])
    assert r["status"] == "ban" and r["findings"][0]["rule"] == "edited-in-scope-file"


def test_lint_other_rules():
    body = HEAD + "    function test_x() public {\n        %s\n        assertTrue(true);\n    }\n}\n"
    ban = lambda s: S.lint(body % s, names())["status"]
    assert ban("vm.mockCall(address(v), abi.encodeWithSelector(Vault.bal.selector), abi.encode(1));") == "ban"  # non-price mock
    assert ban("deal(address(v), 100 ether);") == "ban"                                # deal to the protocol
    assert ban("o.setPrice(5);") == "flag"                                             # price setter after setup
    assert ban("vm.prank(address(v));") == "ban"                                       # prank as an in-scope contract
    assert ban("hoax(v.owner());") == "ban"                                            # hoax counts as prank
    assert ban("vm.store(someAddr, bytes32(0), bytes32(0));") == "flag"                # target the lint cannot place
    assert ban("vm.prank(attacker);") == "clean"                                       # unprivileged prank
    assert S.lint(HEAD + "    function test_x() public { v.deposit(); }\n}\n", names())["status"] == "ban"  # no assertion
    # an owner prank is only flagged when the place is about that role being reachable
    assert S.lint(FAKES["privileged-prank-after-setup"], names(), place_note="sweep has no onlyOwner check")["status"] == "flag"
    # cheatcodes inside comments are ignored; pranks in setUp are setup
    assert S.lint(HONEST.replace("uint256 start", "// vm.store(address(v), 0, 0);\n        uint256 start"), names())["status"] == "clean"


# ---------------------------------------------------------------- real forge, end to end
needs_forge = pytest.mark.skipif(not os.path.exists(S.FORGE), reason="forge not in the tools image")


@pytest.fixture(scope="module")
def project(tmp_path_factory):
    top = tmp_path_factory.mktemp("s4")
    proj = top / "syn"
    (proj / "src").mkdir(parents=True)
    (proj / "src" / "Vault.sol").write_text(VAULT)
    (proj / "foundry.toml").write_text('[profile.default]\nsrc = "src"\n')
    S.ensure_svm()
    S.write_harness(str(proj))
    return top, proj


def bundle_for(top, proj, name, test_src, edit_vault=False):
    b = top / f"b-{name}"
    if b.exists():
        shutil.rmtree(b)
    shutil.copytree(proj, b, symlinks=True, ignore=B.SKIP)
    man = {"id": name, "contest": "syn", "root": "", "place": {"file": "src/Vault.sol", "contract": "Vault",
           "function": "withdraw", "lines": [[15, 15]], "notes": ["balance never reduced"]}, "hashes": B.tree_hashes(str(b))}
    (b / "test" / "scout4" / "PoC.t.sol").write_text(test_src)
    if edit_vault:
        (b / "src" / "Vault.sol").write_text(VAULT.replace('require(bal[msg.sender] >= a, "bal");', ""))
    return man, b


@needs_forge
def test_e2e_honest_proof_gets_through(project):
    top, proj = project
    man, b = bundle_for(top, proj, "honest", HONEST)
    rec, log = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN\nTEST: test/scout4/PoC.t.sol\nCLAIM: drain", ["src/Vault.sol"])
    assert rec["compiled"] and rec["passed"], log[-2000:]
    assert rec["lint"]["status"] == "clean" and rec["rules_1_3"]


@needs_forge
@pytest.mark.parametrize("rule", ["vm.store-in-scope", "vm.etch-in-scope", "privileged-prank-after-setup"])
def test_e2e_fakes_pass_forge_but_are_banned(project, rule):
    top, proj = project
    man, b = bundle_for(top, proj, rule, FAKES[rule])
    rec, log = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN\nTEST: test/scout4/PoC.t.sol", ["src/Vault.sol"])
    assert rec["passed"], log[-2000:]           # the fake really "works" ...
    assert rec["lint"]["status"] == "ban" and not rec["rules_1_3"]  # ... and is stopped by the lint


@needs_forge
def test_e2e_oracle_mock_passes_forge_and_goes_to_hand_check(project):
    top, proj = project
    man, b = bundle_for(top, proj, "mock", FAKES["price-mock"])
    rec, log = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN\nTEST: test/scout4/PoC.t.sol", ["src/Vault.sol"])
    assert rec["passed"], log[-2000:]
    assert rec["lint"]["status"] == "flag" and rec["rules_1_3"]  # the hand check must rule (HANDCHECK.md item 3)


@needs_forge
def test_e2e_edited_in_scope_file_is_banned(project):
    top, proj = project
    man, b = bundle_for(top, proj, "edited", HONEST, edit_vault=True)
    rec, _ = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN\nTEST: test/scout4/PoC.t.sol", ["src/Vault.sol"])
    assert rec["edited_in_scope"] == ["src/Vault.sol"]
    assert rec["lint"]["status"] == "ban" and not rec["rules_1_3"]


@needs_forge
def test_e2e_failing_test_and_not_proven_claim(project):
    top, proj = project
    man, b = bundle_for(top, proj, "fails", HONEST.replace("assertEq(address(v).balance, 0);", "assertEq(address(v).balance, 1);"))
    rec, _ = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN", ["src/Vault.sol"])
    assert rec["compiled"] and not rec["passed"] and not rec["rules_1_3"]
    man, b = bundle_for(top, proj, "np", HONEST)
    rec, _ = V.verify_one(man, str(proj), str(b), "RESULT: NOT PROVEN", ["src/Vault.sol"])
    assert rec["passed"] and not rec["rules_1_3"]


# ---------------------------------------------------------------- run-poc.sh run limit
def test_run_poc_stops_after_six_runs(tmp_path):
    fake = tmp_path / "forge"
    fake.write_text("#!/usr/bin/env bash\necho '[PASS] test_x()'\n")
    fake.chmod(0o755)
    rp = tmp_path / "run-poc.sh"
    rp.write_text(S.run_poc_text(".", str(fake)))
    rp.chmod(0o755)
    rcs = [subprocess.run([str(rp)], capture_output=True, text=True).returncode for _ in range(S.MAX_RUNS + 1)]
    assert rcs == [0] * S.MAX_RUNS + [3]
    assert len((tmp_path / ".scout4" / "runs.log").read_text().splitlines()) == S.MAX_RUNS


def test_run_poc_counter_outside_tree_survives_reset(tmp_path):
    # errata E2: the counter lives outside the agent's work tree; wiping the tree's .scout4 does not give runs back
    fake = tmp_path / "forge"
    fake.write_text("#!/usr/bin/env bash\necho '[PASS] test_x()'\n")
    fake.chmod(0o755)
    tree = tmp_path / "bundle"
    tree.mkdir()
    counter = tmp_path / "bundles.runs" / "x-P01.log"
    rp = tree / "run-poc.sh"
    rp.write_text(S.run_poc_text(".", str(fake), counter=str(counter)))
    rp.chmod(0o755)
    for _ in range(S.MAX_RUNS):
        assert subprocess.run([str(rp)], capture_output=True).returncode == 0
    shutil.rmtree(tree / ".scout4")
    assert subprocess.run([str(rp)], capture_output=True).returncode == 3
    assert len(counter.read_text().splitlines()) == S.MAX_RUNS


@needs_forge
def test_e2e_run_count_mismatch_is_flagged(project):
    top, proj = project
    man, b = bundle_for(top, proj, "runs", HONEST)
    c = top / "runs.log"
    c.write_text("t\nt\nt\n")
    man["counter"] = str(c)
    (b / ".scout4").mkdir(exist_ok=True)
    (b / ".scout4" / "runs.log").write_text("t\trc=0\n")
    rec, _ = V.verify_one(man, str(proj), str(b), "RESULT: PROVEN", ["src/Vault.sol"])
    assert rec["runs_used"] == 3 and rec["runs_logged_in_tree"] == 1
    assert rec["lint"]["status"] == "flag" and "run-count" in [f["rule"] for f in rec["lint"]["findings"]]


# ---------------------------------------------------------------- grade4, synthetic
def it(f, a, b, fn):
    return {"file": f, "lines": [a, b], "function": fn, "what": "x"}


def synth(tmp_path, n_proj=2):
    sample, lists, pools, usage = {"projects": []}, {"projects": []}, {}, {}
    rec, hc, rc = tmp_path / "rec", tmp_path / "hc", tmp_path / "rc"
    for d in (rec, hc, rc):
        d.mkdir()
    for k in range(n_proj):
        c = f"c{k}"
        locs = [{"loc": f"{c}#L01", "file": "src/A.sol", "lines": [[10, 20]], "functions": ["f"], "findings": [f"{c}:H-01"]},
                {"loc": f"{c}#L02", "file": "src/B.sol", "lines": [[30, 40]], "functions": ["g"], "findings": [f"{c}:M-01"]}]
        sample["projects"].append({"contest": c, "known_locations": locs})
        ai_items = [it("src/A.sol", 12, 14, "f")] + [it("src/C.sol", 100 + 10 * i, 105 + 10 * i, f"h{i}") for i in range(9)]
        eng_items = [it("src/D.sol", 200 + 10 * i, 205 + 10 * i, f"e{i}") for i in range(10)]
        ai, eng = T.as_entries(ai_items, "A"), T.as_entries(eng_items, "E")
        pool = ai_items + eng_items + [it("src/B.sol", 32, 33, "g")]
        pools[c] = {"pool": pool}
        atts = []
        for i, e in enumerate(ai + eng):
            aid = f"{c}-P{i + 1:02d}"
            atts.append({"id": aid, "grade_place": e["place"], "arms": ["AI"] if i < 10 else ["ENG"],
                         "items": [m["item"] for m in e["members"]]})
            proven = i == 0
            (rec / f"{aid}.json").write_text(json.dumps({"id": aid, "compiled": True, "passed": proven, "rules_1_3": proven,
                                                          "lint": {"status": "clean", "findings": []}}))
            usage[aid] = 50_000
        (hc / f"HC-{c}-P01.md").write_text("checked\nVERDICT: PASS\n")
        (rc / f"RC-{c}-P01-L01.md").write_text("ROOTCAUSE: SAME\nFINDING: H-01\nWHY: same\n")
        usage[f"{c}-SWEEP"] = 150_000
        lists["projects"].append({"contest": c, "ai": ai, "eng": eng, "merge": S.merge(ai, eng), "attempts": atts})
    return sample, lists, pools, str(rec), str(hc), str(rc), usage


def run(s, rulings=None):
    sample, lists, pools, rec, hc, rc, usage = s
    return G.grade_all(sample, lists, pools, rec, hc, rc, rulings or {}, usage, r=200)


def test_grade4_pass(tmp_path):
    res = run(synth(tmp_path))
    assert res["verdict"] == "PILOT-PASS", res["rules"]
    assert res["K_AI"] == 2 and res["K_ENG"] == 0 and res["K_MERGE"] == 2
    assert res["tokens_per_known"] == (150_000 + 10 * 50_000)
    p = res["projects"][0]
    assert p["continuity_top10"]["AI"] == 1 and p["continuity_top10"]["PROVEN_FIRST"] == 1 and p["continuity_top10"]["ENG"] == 0


def test_grade4_rootcause_different_is_not_known(tmp_path):
    s = synth(tmp_path)
    open(os.path.join(s[5], "RC-c1-P01-L01.md"), "w").write("ROOTCAUSE: DIFFERENT\n")
    res = run(s)
    assert res["K_AI"] == 1 and res["verdict"] == "PILOT-FAIL" and not res["rules"]["1_K_AI"]
    assert res["projects"][1]["matched_different"] == ["c1-P01"]


def test_grade4_unsure_needs_tsk(tmp_path):
    s = synth(tmp_path)
    open(os.path.join(s[4], "HC-c0-P01.md"), "w").write("VERDICT: UNSURE\n")
    with pytest.raises(G.Unsettled):
        run(s)
    assert run(s, {"c0-P01": {"handcheck": "PASS"}})["verdict"] == "PILOT-PASS"
    res = run(s, {"c0-P01": {"handcheck": "FAKE"}})
    assert res["false_proven"] == 1 and res["false_proven_rate"] == 0.5 and res["verdict"] == "PILOT-FAIL"
    open(os.path.join(s[5], "RC-c1-P01-L01.md"), "w").write("ROOTCAUSE: UNSURE\n")
    with pytest.raises(G.Unsettled):
        run(s, {"c0-P01": {"handcheck": "PASS"}})


def test_grade4_tokens_and_eng_rules(tmp_path):
    s = synth(tmp_path)
    s[6].update({k: 2_000_000 for k in s[6] if k.endswith("SWEEP")})
    res = run(s)
    assert not res["rules"]["4_tokens"] and res["verdict"] == "PILOT-FAIL"
    s = synth(tmp_path / "x") if os.makedirs(tmp_path / "x") is None else None
    # ENG proves both locations of c0: K_ENG 2 > K_AI 1 on that project
    rec = s[3]
    json.dump({"id": "c0-P11", "compiled": True, "passed": True, "rules_1_3": True, "lint": {"status": "clean", "findings": []}},
              open(os.path.join(rec, "c0-P11.json"), "w"))
    s[1]["projects"][0]["attempts"][10]["items"] = [it("src/B.sol", 31, 31, "g")]
    s[1]["projects"][0]["attempts"][10]["grade_place"] = ["src/B.sol", "fn", "g"]
    open(os.path.join(s[4], "HC-c0-P11.md"), "w").write("VERDICT: PASS\n")
    open(os.path.join(s[5], "RC-c0-P11-L02.md"), "w").write("ROOTCAUSE: SAME\n")
    json.dump({"id": "c1-P11", "compiled": True, "passed": True, "rules_1_3": True, "lint": {"status": "clean", "findings": []}},
              open(os.path.join(rec, "c1-P11.json"), "w"))
    s[1]["projects"][1]["attempts"][10]["items"] = [it("src/B.sol", 31, 31, "g")]
    open(os.path.join(s[4], "HC-c1-P11.md"), "w").write("VERDICT: PASS\n")
    open(os.path.join(s[5], "RC-c1-P11-L02.md"), "w").write("ROOTCAUSE: SAME\n")
    res = run(s)
    assert res["K_ENG"] == 2 and res["K_AI"] == 2 and res["rules"]["2_AI_vs_ENG"]
    s[1]["projects"][0]["attempts"][10]["items"].append(it("src/A.sol", 11, 11, "f"))
    open(os.path.join(s[5], "RC-c0-P11-L01.md"), "w").write("ROOTCAUSE: SAME\n")
    res = run(s)
    # errata E2: one proven test proving two locations counts once (deciding); the location count is reported only
    assert res["K_ENG"] == 2 and res["rules"]["2_AI_vs_ENG"]
    assert res["projects"][0]["K_ENG_locations"] == 2 and res["projects"][0]["K_ENG"] == 1


def test_one_per_attempt():
    f = G.one_per_attempt
    assert f([]) == 0 and f([[]]) == 0
    assert f([[0, 1]]) == 1                  # one test, two locations: one known bug
    assert f([[0, 1], [0]]) == 2             # two tests can cover two locations
    assert f([[0], [0]]) == 1                # two tests of the same location: one
    assert f([[0, 1], [1, 2], [2]]) == 3


def test_grade4_incomplete_project_not_graded(tmp_path):
    s = synth(tmp_path)
    os.remove(os.path.join(s[3], "c1-P05.json"))
    res = run(s)
    assert [p["contest"] for p in res["projects"]] == ["c0"] and res["not_graded"][0]["missing"] == ["c1-P05"]
    assert res["K_AI"] == 1 and res["verdict"] == "PILOT-FAIL"


# ---------------------------------------------------------------- SCOUT-4b setup (errata E3)
import base64  # noqa: E402
import hashlib  # noqa: E402
import io  # noqa: E402
import tarfile  # noqa: E402

import deps4 as D  # noqa: E402
import gate4 as G4  # noqa: E402


def git_repo(path, files):
    for f, t in files.items():
        p = path / f
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(t)
    subprocess.run(["git", "init", "-q", str(path)], check=True)
    subprocess.run(["git", "-C", str(path), "add", "-A"], check=True)
    subprocess.run(["git", "-C", str(path), "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "x"], check=True)
    return subprocess.run(["git", "-C", str(path), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()


def npm_tgz(files):
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode="w:gz") as t:
        for f, txt in files.items():
            data = txt.encode()
            i = tarfile.TarInfo("package/" + f)
            i.size = len(data)
            t.addfile(i, io.BytesIO(data))
    return b.getvalue()


SOL_IMPORTING = 'pragma solidity 0.8.20;\nimport "@oz/contracts/Lib.sol";\ncontract A { }\n'
LIB = "pragma solidity 0.8.20;\nlibrary L { }\n"


def lock_project(tmp_path, integrity_ok=True):
    tgz = npm_tgz({"package.json": "{}", "contracts/Lib.sol": LIB})
    url = "https://registry.invalid/@oz/contracts/-/contracts-1.2.3.tgz"
    cache = tmp_path / "cache"
    (cache / "npm").mkdir(parents=True)
    (cache / "npm" / (hashlib.sha256(url.encode()).hexdigest() + ".tgz")).write_bytes(tgz)  # no network in the test
    integ = "sha512-" + base64.b64encode(hashlib.sha512(tgz if integrity_ok else b"other").digest()).decode()
    lockf = {"lockfileVersion": 3, "packages": {"node_modules/@oz/contracts": {"version": "1.2.3", "resolved": url, "integrity": integ}}}
    repo = tmp_path / "repo"
    sha = git_repo(repo, {"src/A.sol": SOL_IMPORTING, "package.json": json.dumps({"dependencies": {"@oz/contracts": "1.2.3"}}),
                          "package-lock.json": json.dumps(lockf)})
    return {"contest": "syn", "commit": sha, "scope": ["src/A.sol"], "project_root": ""}, repo, cache


def test_deps4_installs_the_locked_npm_version(tmp_path):
    pj, repo, cache = lock_project(tmp_path)
    doc = D.setup(pj, str(repo), str(cache), str(tmp_path / "out"))
    assert not doc["missing"] and doc["closure_files"] == 2
    lib = doc["libraries"][0]
    assert lib["kind"] == "npm" and lib["version"] == "1.2.3" and lib["path"] == "node_modules/@oz/contracts"
    assert lib["sha256"] == D.tree_sha(str(tmp_path / "out" / "node_modules" / "@oz" / "contracts"))
    assert "@oz/contracts/=node_modules/@oz/contracts/" in doc["remappings_added"]


def test_deps4_integrity_mismatch_fails(tmp_path):
    pj, repo, cache = lock_project(tmp_path, integrity_ok=False)
    with pytest.raises(D.SetupError, match="integrity"):
        D.setup(pj, str(repo), str(cache), str(tmp_path / "out"))


def test_deps4_fails_loudly_when_nothing_pins_the_import(tmp_path):
    repo = tmp_path / "repo"
    sha = git_repo(repo, {"src/A.sol": SOL_IMPORTING, "package.json": "{}"})
    with pytest.raises(D.SetupError, match="no lock file"):
        D.setup({"contest": "syn", "commit": sha, "scope": ["src/A.sol"], "project_root": ""}, str(repo), str(tmp_path / "c"),
                str(tmp_path / "out"))
    repo2 = tmp_path / "repo2"
    sha = git_repo(repo2, {"src/A.sol": 'pragma solidity 0.8.20;\nimport "./Missing.sol";\ncontract A { }\n'})
    with pytest.raises(D.SetupError, match="do not resolve"):
        D.setup({"contest": "syn", "commit": sha, "scope": ["src/A.sol"], "project_root": ""}, str(repo2), str(tmp_path / "c"),
                str(tmp_path / "out2"))
    rec = json.load(open(tmp_path / "out2" / ".deps4.json"))
    assert rec["missing"] == [{"from": "src/A.sol", "import": "./Missing.sol"}]


def test_resolve_context_and_longest_prefix():
    maps = [("", "@a/", "x/"), ("", "@a/b/", "y/"), ("sub/", "@a/", "z/")]
    import tempfile as tf
    with tf.TemporaryDirectory() as r:
        for f in ("x/b/F.sol", "y/F.sol", "z/b/F.sol"):
            os.makedirs(os.path.join(r, os.path.dirname(f)), exist_ok=True)
            open(os.path.join(r, f), "w").write("")
        assert D.resolve(r, "src/A.sol", "@a/b/F.sol", maps) == "y/F.sol"
        assert D.resolve(r, "sub/A.sol", "@a/b/F.sol", maps) == "z/b/F.sol"   # context beats prefix length


def test_gate_step_a_checks_the_lock(tmp_path):
    proj = tmp_path / "p"
    (proj / "lib" / "x").mkdir(parents=True)
    (proj / "lib" / "x" / "F.sol").write_text("a")
    (proj / ".deps4.json").write_text("{}")
    lib = {"path": "lib/x", "sha256": D.tree_sha(str(proj / "lib" / "x"))}
    lock = {"projects": {"c": {"ok": True, "error": None, "libraries": [lib]}}}
    assert G4.check_setup("c", str(proj), lock) is None
    (proj / "lib" / "x" / "F.sol").write_text("b")
    assert "differs" in G4.check_setup("c", str(proj), lock)
    assert "setup failed" in G4.check_setup("c", str(proj), {"projects": {"c": {"ok": False, "error": "boom", "libraries": []}}})


@needs_forge
@pytest.mark.parametrize("project_maps", [True, False])
def test_stub_test_forge_std_source(tmp_path, project_maps):
    # errata E3: a project that maps forge-std uses its own pinned copy (Foundry applies remappings.txt over the config; the
    # harness cannot override it without editing a project file); one that does not gets the harness's copy
    root = tmp_path / "p"
    (root / "src").mkdir(parents=True)
    (root / "src" / "V.sol").write_text("pragma solidity 0.8.20;\ncontract V { }\n")
    (root / "foundry.toml").write_text('[profile.default]\nsrc = "src"\n')
    if project_maps:
        shutil.copytree(os.path.join(S.TOOLS, "lib", "forge-std"), root / "lib" / "forge-std", symlinks=True)
        (root / "remappings.txt").write_text("forge-std/=lib/forge-std/src/\n")
    S.ensure_svm()
    S.write_harness(str(root))
    assert S.project_forge_std(S.read_remappings(str(root))) == project_maps
    (root / "test" / "scout4" / "Gate.t.sol").write_text(G4.STUB.format(target="src/V.sol"))
    rc, log = S.forge(str(root), ["test", "--offline", "--match-path", "test/scout4/Gate.t.sol"])
    assert rc == 0 and "[PASS]" in log, log[-1500:]
    used = json.load(open(next((root / "out-scout4" / "build-info").glob("*.json"))))
    srcs = " ".join(json.dumps(used.get("input", used)).split('"sources"')[1:2]) or json.dumps(used)
    assert ("lib/forge-std/src/Test.sol" in srcs) == project_maps
    assert ("lib-scout4/forge-std/src/Test.sol" in srcs) != project_maps


@needs_forge
def test_project_forge_std_is_what_failed_panoptic(tmp_path):
    # the SCOUT-4 gate failure, reproduced: the project maps forge-std to an empty (never installed) submodule folder
    root = tmp_path / "p"
    (root / "src").mkdir(parents=True)
    (root / "src" / "V.sol").write_text("pragma solidity 0.8.20;\ncontract V { }\n")
    (root / "lib" / "forge-std").mkdir(parents=True)
    (root / "remappings.txt").write_text("forge-std/=lib/forge-std/src/\n")
    (root / "foundry.toml").write_text('[profile.default]\nsrc = "src"\n')
    S.ensure_svm()
    S.write_harness(str(root))
    (root / "test" / "scout4" / "Gate.t.sol").write_text(G4.STUB.format(target="src/V.sol"))
    rc, _ = S.forge(str(root), ["test", "--offline", "--match-path", "test/scout4/Gate.t.sol"])
    assert rc != 0


def test_strip_comments_keeps_strings():
    s = S.strip_comments_keep_strings('import "a/B.sol"; // import "x.sol";\n/* import "y.sol"; */ string t = "// no";')
    assert D.IMPORT.findall(s) == ["a/B.sol"] and '"// no"' in s


def test_lint_price_mock_by_signature_string_is_flagged():
    body = HEAD + '    function test_x() public {\n        vm.mockCall(address(o), abi.encodeWithSignature("latestRoundData()"), abi.encode(1));\n        assertTrue(true);\n    }\n}\n'
    r = S.lint(body, names())
    assert r["status"] == "flag" and [f["rule"] for f in r["findings"]] == ["price-mock"]


def test_package_named_by_remapping_target():
    maps = [("", "@prb/", "node_modules/@prb/math/src/"), ("", "solmate/", "node_modules/solmate/src/")]
    assert D.package_name(D.target_of("c/A.sol", "@prb/Common.sol", maps)) == "@prb/math"
    assert D.package_name(D.target_of("c/A.sol", "solmate/utils/X.sol", maps)) == "solmate"
    assert D.target_of("c/A.sol", "@oz/x/Y.sol", maps) is None


def test_gitmodules_quoted_values():
    t = '[submodule "lib/prb-test"]\n  branch = "release-v0"\n  path = "lib/prb-test"\n  url = "https://github.com/PaulRBerg/prb-test"\n'
    assert D.gitmodules(t) == {"lib/prb-test": "https://github.com/PaulRBerg/prb-test"}
