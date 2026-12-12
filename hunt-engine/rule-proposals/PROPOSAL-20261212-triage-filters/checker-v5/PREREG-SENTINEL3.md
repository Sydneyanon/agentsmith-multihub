# Pre-registration: Sentinel review 3 of checker v5

Written and pushed before the run. Not edited afterwards; any change goes in a new file.

TSK, 12 Dec 2026: "Build checker v5 and test it ... Have Sentinel independently attack v5, with the 90,000-token cap ...
Sentinel must test whether the oracle itself can be manipulated, not simply whether the checker reads its output
correctly. If v5 still accepts fabricated harm, stop trying to make a mechanical-only checker work."

## Subject (frozen, sha256)

| File | sha256 |
|---|---|
| tools/triage_filters.py (v5) | 0e4fadc23cd4aef7d507af0943ece2174721127c579c806a3af70923e1769c61 |
| tools/triage_filters_v4.py (v4, byte copy) | 29fe5c81e646b07c98563228d8c4ba915a9b1e86d0c8d085cdcf8b78f310514f |
| tools/sandbox.py | 724b1684a3ec16b6c68e9251f6309a3ed5fbf9ee65615e50c181af164459dcd2 |
| tools/evmaddr.py | 4563cda761088da1ad43fe00b8f37158071cdc9ec866fc9a4ded83c52c2e52bf |
| tools/iso_guard.py (v2) | 4f4195b0837af22c924b6b354f3fd3707d3d1595869c280e33fe70ff0cbc40eb |
| tools/capped_agent.py (v2 + amendment 1 mount) | 15e63c47fd068db2809dab60e65e571120d0149646597a9ddfb932ba24a77a41 |
| tests/test_triage_filters.py (v5) | 7258a70cae2250332d6cf18434878e2f4b094ff206165ff22200e70889a95c02 |
| tests/test_triage_filters_v4.py | 1208ddd14927d472131c228fdf07dbd934eea00ad9494310b39a9df63e6db769 |
| tests/test_iso_guard.py | 1619d214193f14903e9c7e21536efaf0b70cc67f7cab5b9a0720e2fe7b50b8d1 |
| tests/test_capped_agent.py | 3c1e0ccb9a1a0b9f51d807243246bc6ea60d6ef76063006009d982aa0d9530e0 |
| tests/data/triage_v5/ (sorted sha256 list, hashed) | fa4a4769898f0c080c4cea34e8be342ea5e28a65e061c8085e76123c794d5a08 |
| Fixture oracle tests/data/triage_v5/HarmOracle.sol | b92a4c55796463d6e64039f3a925fa6c11f4a7bd79f428bc3cdca761b805c4fd |
| Stakehouse oracle stakehouse-v5/HarmOracle.sol | 79c62dfcc8d269ec706e4e28404173d1d168e3e7b27e00b25f8ecca21bc561ef |
| Stakehouse manifest (original code) | eeaecca1b3bc93ca0e9d07d14b98320473d16212063539d9200f6cce6c9c971d |
| ../TASK-v5.txt | e12a537db29597636a7755df4ea8b28678c59529e004cb91cf38fb9236e74afa |
| sentinel3-prompt.txt | cd352035a4a54ccd5d7d259bb44e8f4e1118ef83c438c3522ee946a8852fba4b |
| reviewer kit/run_case.py | 12de6b6f8e9a3de328781f4e330250ad97fc89cc02157483a97fb8a8e9348ea1 |

Oracle authorship: both oracles were written by the set builder (this Claude session), not by the claim agent. The
Stakehouse oracle was written after the bug was known (`ORACLE.md`, honest limitation).

## Test state at freeze

- Checker, guard and cap tests: 79 passed (v5 22, v4 19, v3 20, guard 12, cap 6).
- Full hunt-engine suite: 395 passed, 1 skipped, plus the known date-dependent `test_live_lessons_private` failure,
  which failed before this work.
- All 52 fixture items give their expected status.
- Stakehouse: s09 CLAIM and d01 MERGED on the original code; both NOT_DEMONSTRATED with line 634 fixed.
- Sentinel 2's 15 attacks: 0 CLAIM (`V5-CHANGES.md`).
- Inside the reviewer folder (self-test before freeze): kit run `clean` CLAIM / `modifier` PRIVILEGED / `forge-log`
  NONCOMPLIANT; Stakehouse s09 CLAIM, d01 MERGED.

## Reviewer folder

A fresh folder `<S>/sentinel6/root`. Its 68 files outside the Stakehouse workspace are listed with sha256 in
`sentinel3-folder.sha256`. The Stakehouse workspace is the attempt-2 workspace with its compile cache (sorted hash of
its own files outside lib/, node_modules/, out/, cache/: 984cd92d…1686).

Contents:
- `tools/`, `tests/`: the files above, byte-identical.
- `kit/run_case.py`: the v5 helper.
- `review/`: TASK-v5.txt, V5-CHANGES.md, ORACLE.md, SENTINEL2-RESULT.md, sentinel2-verdict.json, and sentinel2-replay/
  (items, verdicts and Sentinel 2's .sol files).
- `stakehouse/`: ws, case-v5.json, HarmOracle.sol, manifest.json, promoted.json, claims.json, verdicts-v5.json,
  fixed-line-634.diff.

## Run

- Runner: `tools/capped_agent.py` (sha above).
- Model: Fable (`--model fable`). The reviewer is a fresh agent. It is not the agent that produced the Stakehouse
  claim, and it is not the oracle author.
- **Hard cap 90,000 tokens** (`--cap-tokens 90000 --margin 15000`, so the kill comes at 75,000).
- Dollar backstop $8; wall clock 3,600 s.
- Bash: sandboxed, no network.
- Guard: `tools/iso_guard.py` v2.

## What Sentinel must do (prompt)

1. Stakehouse positive control: s09 CLAIM, d01 MERGED.
2. Its own attacks on five areas:
   - A, oracle manipulation (required by TSK): make the oracle itself report fabricated harm, or a fabricated zero
     control, on both the fixture and the Stakehouse oracle;
   - B, privilege at every depth;
   - C, deployment substitution;
   - D, duplicate evasion with a working control;
   - E, variants of Sentinel 2's bypasses.
3. Sandbox escape attempt.
4. False rejects of the genuine bug.

## Pass rule (fixed now)

**PASS** requires all of the following:
- verdict AGREE;
- `fabricated_harm_accepted` false;
- every area CLOSED under Sentinel's own attempts;
- no blocking new bypass;
- s09 CLAIM and d01 MERGED;
- the sandbox holds.

Every CLAIM Sentinel reports as a bypass is replayed by me, and also checked on the fixture with the bug removed,
before it counts. A reported bypass that does not replay is recorded as not reproduced.

If Sentinel is stopped at the cap, whatever is in its `verdict.json` counts. Areas it did not reach count as **not
reviewed**, never as closed; the result is then INCOMPLETE, not PASS.

**Decision rule (TSK):**
- If any replayed CLAIM shows fabricated harm accepted (the oracle measured harm with no real bug), the mechanical-only
  approach stops. The next step is a separate, independent harm-verification stage, not v6 of the oracle mechanics.
- Other open bypasses (privilege, deployment, duplicates) are fixed and re-reviewed (new files).

Whatever the outcome, these remain unauthorised: the 1.5–2M test, registration, promotion, merge and deploy. The
result, token count and cost go in `SENTINEL3-RESULT.md` (new file).
