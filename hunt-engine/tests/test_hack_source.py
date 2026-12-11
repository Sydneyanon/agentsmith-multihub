"""hack_source.py (11 Dec 2026): exploit receipt -> hacked contracts' verified source, attacker and shared code left out."""
import json, sys, tempfile, unittest
from pathlib import Path
from unittest import mock
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import hack_source as HS
import pick_target as PT

A = "0x" + "a" * 40; ATT = "0x" + "b" * 40; SENDER = "0x" + "c" * 40; MADE = "0x" + "d" * 40; IMPL = "0x" + "e" * 40
VAULT = "0xba12222222228d8ba445958a75a0704d566bf2c8"
NOTE = {"hub_id": "h1", "protocol": "Pool Co", "date": "2026-12-07", "exploit_tx": "https://polygonscan.com/tx/0x" + "1" * 64}


class FakeES(HS.Etherscan):
    def __init__(self): super().__init__("k", pause=0)
    def call(self, chain, **p):
        if p.get("action") == "getcontractcreation":
            return {"result": [{"contractAddress": MADE, "contractCreator": SENDER, "blockNumber": "90"},
                               {"contractAddress": A, "contractCreator": "0x" + "9" * 40, "blockNumber": "10"}]}
        if p.get("action") == "getsourcecode":
            a = p["address"]
            if a == A: return {"result": [{"ContractName": "PoolProxy", "CompilerVersion": "v0.8.19", "Proxy": "1",
                                           "SourceCode": "{{" + json.dumps({"sources": {"contracts/Proxy.sol": {"content": "contract P{}"}}}) + "}}"}]}
            if a == IMPL: return {"result": [{"ContractName": "Pool", "CompilerVersion": "v0.8.19", "SourceCode": "contract Pool{}"}]}
            return {"result": [{"SourceCode": ""}]}
        return None


def fake_rpc(self, chain, method, params):
    if method == "eth_getTransactionReceipt":
        return {"blockNumber": hex(100), "from": SENDER, "to": ATT,
                "logs": [{"address": A}, {"address": VAULT}, {"address": MADE}, {"address": ATT}]}
    if method == "eth_getStorageAt":
        assert params[2] == hex(99)          # the implementation as it was at the block before the exploit
        return "0x" + "0" * 24 + IMPL[2:] if params[0] == A else "0x0"
    return None


class Resolve(unittest.TestCase):
    def test_hacked_code_at_the_block_before_attacker_and_shared_left_out(self):
        out = Path(tempfile.mkdtemp())
        with mock.patch.object(HS.Chain, "rpc", fake_rpc), mock.patch.object(HS, "OUT", out), \
             mock.patch.object(HS, "sourcify_source", lambda c, a: None), mock.patch.object(HS.C, "ROOT", out.parent):
            r = HS.resolve(NOTE, FakeES())
        self.assertEqual(r["status"], "sourced")
        self.assertEqual([c["name"] for c in r["contracts"]], ["PoolProxy", "Pool"])
        why = {x["address"]: x["why"] for x in r["left_out"]}
        self.assertIn("attacker", why[ATT]); self.assertIn("shared", why[VAULT]); self.assertIn("sender", why[MADE])
        proj = out / "hack-2026-12-07-pool-co"
        self.assertIn("isolate = false", (proj / "foundry.toml").read_text())
        text = "".join(p.read_text() for p in proj.rglob("*") if p.is_file())
        for leak in (A, ATT, "2026-12-07", "polygonscan"): self.assertNotIn(leak, text)

    def test_no_tx_is_recorded_not_guessed(self):
        self.assertEqual(HS.resolve({"hub_id": "x", "protocol": "P", "date": "2026-12-07"}, FakeES())["status"], "no_exploit_tx")


class Picker(unittest.TestCase):
    def test_sourced_note_becomes_a_replay_without_github(self):
        refs = {"h1": {"status": "sourced", "source_dir": "hunt-library/hack-sources/hack-2026-12-07-pool-co"}}
        with mock.patch.object(PT, "blocked_names", lambda: set()):
            out, skipped = PT.hack_replays([{**NOTE, "vulnerable_ref": "", "code_kind": ["solidity"]}], set(), {"bounties": []}, refs=refs)
        self.assertEqual(len(out), 1); self.assertEqual(out[0]["source_dir"], refs["h1"]["source_dir"])
        out, skipped = PT.hack_replays([{**NOTE, "vulnerable_ref": "", "code_kind": ["solidity"]}], set(), {"bounties": []}, refs={})
        self.assertFalse(out); self.assertIn("not resolved yet", skipped[0]["why"])


if __name__ == "__main__":
    unittest.main()
