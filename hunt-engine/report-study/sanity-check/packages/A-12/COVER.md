# Cover note: A-12 (Code4rena 2024-11-mantra-dex, Medium)

**What it is.** The emergency-unlock penalty share meant for farm owners is paid to every unique farm owner on the LP, including the user who is withdrawing. A staker creates a minimum farm on their own LP, emergency-unlocks, closes the farm and gets the farm asset back: the test shows a 100,000,000 LP position paying 5,000,000 instead of 10,000,000.

**Why it is valid under the rules.** Rules file section 2 (Code4rena wording, NOT verbatim; orchestrator's recollection): "Medium: ... leak value with a hypothetical attack path with stated assumptions, but external requirements." The leak is half the penalty, otherwise owed to the fee collector. README checks: trusted roles are contract owner and farm owner; the farm owner's close right is used exactly as the README describes it ("This role can at any point close the farm"), and anyone can become a farm owner by paying the creation fee. Known issues: none covers penalty distribution (the farm items are about farm-count spam, MIN_FARM_AMOUNT denominations, weight magic numbers, unclaimed rewards). The README's focus list names "Emergency penalty fee calculation and distribution among farm owners".

**What a judge may push back on.** (JUDGE-REASONS.md does not exist yet; from rules file and README.)
1. "Not profitable: the farm creation fee outweighs half the penalty" (fee is "relatively high" per README known issues). Our answer: the saving scales with the position (10% × 50% of the stake) while the fee is fixed, so large positions profit; the test uses the suite's fee, not mainnet's. Strength: medium. We have no mainnet fee number.
2. "Farm owners are trusted / farm owners are meant to get this share." Our answer: the share is meant for farm owners as compensation for others leaving their farm; paying it back to the leaver defeats the penalty, and becoming a farm owner is permissionless. Strength: medium-strong.
- Duplicate risk: high. The README points at this exact distribution; the self-owner case is a natural find. The fix in the report does not stop a second address owning the farm (sybil); a judge may note that, and other wardens may report the sybil form, which shares the root cause.

**Eligibility notes.** In scope: `contracts/farm-manager`. No mock or simulated dependency beyond the repo's own test suite. The 10% penalty and 1,000 uom fee are the suite's configuration (`tests/common/suite.rs:139-148`).
Left out of the claim because the test does not assert it: "fee collector receives 5M LP less" is stated only as code-derived arithmetic (lines 339-340, 361-363), not as a test result; "genuine farm owners lose" is stated from code (per-owner split, lines 366-380), not tested.

**Rubric score: 9.25 / 10** (prose 377 words). Missed: item 3 half (output lines are the pass lines only; the penalty values are asserted but not printed in the replay). **Gates:** G1 yes, G2 yes, G3 yes (Medium; no user funds stolen), G4 yes.
