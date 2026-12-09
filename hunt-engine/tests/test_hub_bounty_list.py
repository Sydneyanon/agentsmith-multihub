import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import hub_pull, bounty_guard

class WholeLiveList(unittest.TestCase):
    TICKS = {"items": [{"project": "Alpha", "key": "sherlock:1", "official_url": "https://audits.sherlock.xyz/bug-bounties/1"}], "history": []}
    PUBLIC = {"programmes": [{"project": "Alpha", "key": "sherlock:1", "official_url": "https://audits.sherlock.xyz/bug-bounties/1", "status": "active"},
                             {"project": "Megavault", "key": "immunefi:megavault", "official_url": "https://immunefi.com/bug-bounty/megavault/information", "status": "closed"}]}

    def test_every_live_programme_is_listed_once_ticked_or_not(self):
        bl = hub_pull.to_bounty_list(self.TICKS, "2026-12-09T00:00:00Z", self.PUBLIC)
        self.assertEqual([(b["project"], b["ticked_now"]) for b in bl["bounties"]], [("Alpha", True), ("Megavault", False)])
        self.assertTrue(bl["whole_list"]); self.assertEqual(bl["count"], 2)

    def test_practice_guard_stops_on_an_unticked_even_closed_programme(self):
        bl = hub_pull.to_bounty_list(self.TICKS, "2026-12-09T00:00:00Z", self.PUBLIC)
        self.assertTrue(bounty_guard.matches("2026-01-megavault", "megavault-labs/megavault", bl))
        self.assertFalse(bounty_guard.matches("2026-01-megavault", "megavault-labs/megavault", hub_pull.to_bounty_list(self.TICKS, "x")))

    def test_a_product_named_differently_from_its_programme_is_caught_by_the_also_known_as_file(self):
        bl = {"bounties": [{"project": "Instadapp", "key": "immunefi:instadapp", "official_url": "https://immunefi.com/bug-bounty/instadapp/information"}]}
        self.assertTrue(bounty_guard.matches("Fluid DEX v2", "sherlock-audit/2025-fluid-dex-v2", bl))
        self.assertFalse(bounty_guard.matches("Monolith Stablecoin Factory", "sherlock-audit/2025-12-monolith-stablecoin-factory", bl))

if __name__ == "__main__": unittest.main()
