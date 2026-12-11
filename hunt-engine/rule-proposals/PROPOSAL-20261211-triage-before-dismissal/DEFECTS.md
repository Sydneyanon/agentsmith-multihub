# Defects found in the failed version (Sentinel, 12 Dec 2026; precheck/evidence/sentinel/SENTINEL.md)

| # | Defect | Example from the evidence | What a fix must check mechanically |
|---|---|---|---|
| D1 | Duplicates promoted as separate claims | 5 sampled pairs share one test and harm (#8/9, #13/14, #15/16, #17/18, #19/20); #5 and #17/18 restate the run's filed A-02 although the note said "merge" | Same root cause as another promotion or a filed claim is merged, never a new claim |
| D2 | Contest exclusions ignored | Overlay README "assume governance variables are set sensibly" (#19/20); BakerFi known issue "Minting Fees Accuracy" (#13/14) | README known-issue / out-of-scope / trust text and the public automated report are checked before promotion |
| D3 | Not attacker-reachable | P01 harness subclass seeds checkpoint storage to pass a masking bug (#1); trusted-actor preconditions: renounceOwnership (#2), owner raising minLicenseFee (#3), a malicious disabled multisig (#7), admin pause (#11) | The exploit steps run only from unprivileged actors on unmodified code with no storage seeding |
| D4 | Test does not demonstrate the claim; matcher trusted wording | rbe5b44-s04 cites another item's test; rc1cb04-s06's test never runs the oracle path; both were "key matches" | The item's own test executes the named functions and differs from a control; a key match needs that evidence, not text |
| D5 | Exaggerated parameters (Sentinel's extra point) | #10 uses 50% pending withdrawals and a 20% weekly reward to inflate a dust effect | Harm must also hold at the repo's own deploy or test configuration |
