# Canonical finding tiers: `agentsmith-finding-tier/1` (standard; owner decision A, 2026-11-29)

The canonical classification of an investigation (and of each hypothesis) is computed **mechanically at read time** by
`apps/api/src/analysis/solidity/findings.ts` (`TIER_RULES`, `decideTier`). The first rule that holds wins:

| tier | rule (summary; the code's `TIER_RULES` text is authoritative) |
|---|---|
| **weakened** | any latest evaluation (per hypothesis and evaluator; shadow/measurement output excluded) is `weakens` **or legacy `contradicts`**; it outranks every support and reproduction, which are kept and listed as a disagreement |
| **reproduced** | not weakened, and a stage-4 template reproduction passed every condition (supports/oracle fired, evidence template, verified tools, two identical runs with both raw outputs hashed, harness blob re-hashes, reproducer family differs from every generator family) |
| **supported** | a `supports` that is cross-family to the whole investigation, with every generator's family known; same-family or unknown-family support is corroboration only |
| **inconclusive** | evaluated, none of the above |
| **hypothesis** | only abstentions, or no evaluation |

## Decision A: legacy `contradicts` (owner, 2026-11-29)

- **Preserved:** every stored evaluation keeps its raw outcome exactly as written, including `contradicts` from the existing
  parser-family reentrancy validator. Nothing rewrites historical evidence; the tier computation never writes to the database.
- **Mapped:** in the canonical tier system, `contradicts` counts as **`weakened`** (no tier beyond weakened exists). The raw word stays
  visible in the tier's reason, in the cross-engine links (`effect: contradicted`) and in the evaluation list.
- **Not extended:** no new producer of `contradicts` may be added; the P1 "contradicts" outcome remains unapproved.
- **Locked by a test:** `findings.test.ts` asserts that a raw `contradicts` yields tier `weakened`, cites that evaluation, keeps the word
  in the reason, and leaves the input evaluation unchanged.
