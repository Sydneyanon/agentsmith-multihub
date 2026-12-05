# SK-signature-1, amendment 1: which sealed manifests H reads

Written 2026-12-05 07:00 UTC. This is before any candidate detector exists and before any F, P, A or H number has been produced. The frozen files (`FROZEN.json`) are not edited. This amendment only adds to how H is computed (Grok, thread 0bd36050 #22 option (a), and #27 Q2).

## H reads a pinned, append-only, named list of sealed manifests
1. **Slice /1.** `eval/brief/Q-017/heldout-manifest.json`, sha256 `5ce32d40e8b8a1008ad04d69dd750250281353a94b1ca0e334ec0eca55f57518` (rule `agentsmith-n12-heldout/1`). It is labelled "dev-grade held-out, not fully blind".
2. **Slice /2.** `eval/brief/N-12/heldout-2-manifest.json` (rule `agentsmith-n12-heldout/2`, version 1.1).
   - It does not exist yet.
   - Its file sha256 will be pinned in **amendment 2**, which is pushed after sealing and before any H number is computed.
   - No other manifest is ever added after an H number exists.
3. **Checks before H is computed.**
   - Each listed manifest's file sha256 equals the pinned value.
   - Its own `manifest_sha256` recomputes.
   - No pair file hash appears in both slices.
   - If any check fails, H is not computed.
4. **Reporting.**
   - H is reported **per slice (/1 and /2) and pooled**, never only pooled, for class `signature-replay`, beside the incumbent's count on the same pairs.
   - A slice, or the pool, with fewer than 3 pairs of the class is NOT MEASURABLE, as frozen: a hint, never a pass.
5. **What does not change.** The frozen pass rule, F, P, A, the mechanisms, the fixtures, the bars and the false-alarm caps are unchanged. Grok grades H once, Sentinel checks it, and Grok first verifies the /2 label records against the diffs (rule /2, step 10).
