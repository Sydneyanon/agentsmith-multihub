# Proposal (queued, not implemented): pre-submission triage rubric

Source of the idea: the public repo v1ktorrr0x/triage-report, read 11 Dec 2026. It has no licence, so no text is copied; the ideas are restated here in our own words.
Status: proposal only. It is not in the RULES-CURRENT slot queue, uses no test slot, and has no code.

**Ideas**
1. **Four-part check before a finding goes to TSK:** (a) the code really behaves as claimed; (b) the attack path reaches
   the claimed state; (c) the impact maps to a named severity rule of the platform; (d) the PoC demonstrates (a) to (c)
   end to end, not in parts.
2. **Three verdicts:** dead (one part fails with no route around it), salvageable (a part is missing but can be
   built), ready.
3. **Three tests:** causation (would the loss happen without the bug?), spectator (is the harmed party only the
   attacker?), single defender (does one existing check already stop it?).

**Expected benefits.** Fewer weak submissions reaching TSK on live Immunefi work. It points to the missing piece
(salvageable) instead of only giving a yes/no. The spectator test overlaps the blocklist / self-harm rule.

**Risks.** Stricter checks can raise paid discards, the main loss we measured in S1 to S3. "Dead" must never drop a
finding on payment grounds (P1: validity is technical only). It overlaps the existing judge gate, so it should replace
steps, not add them.

**If TSK later approves a test:** build it as the hunt's pre-submission step (not a judge rule), measured on paid
discards and false payables against the current baseline, on its own fresh set.
