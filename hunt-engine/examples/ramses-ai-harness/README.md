# AI-step harness for code-423n4/2024-10-ramses-exchange (smoke test)

Written by Grok Bot acting as the "AI step 02" agent, from the generic promise templates
R-CLAIM-LE-FUND and R-TIME-LE-PERIOD (templates/promises_generic.json).
NOT BLIND: the author already knew (from SCOUT-5) that a skipped-period reward bug exists in this contest.
Rules followed: properties + clamped actions only; no hard-coded exploit sequence; time moves only via hunt_warp
(1 s .. 30 days, random). Pool/gauge/factory are real; voter + fee collector are stubs (out of the reward path).
