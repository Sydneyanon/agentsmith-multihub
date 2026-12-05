# Burned for blind use (TSK decision 3, 2026-12-05; CLAUDE-BRIEF N-12)

These sets are public: they are committed to this repository, and some are also in public datasets or in model training data. **They can never again serve as blind or held-out evaluation.** A result on them is a regression check or a capability check on seen data, and must be called that. No git history is rewritten (TSK).

| Path | What it is | Why it is burned |
|---|---|---|
| `eval/heldout3/` | earlier held-out set | committed to the public repository |
| `eval/heldout4/` | earlier held-out set, scored once (`eval/exposure.json`) | committed to the public repository |
| `eval/layer1/` | SmartBugs-curated capability check | public dataset, scored, and in the Library |
| `library/` (SmartBugs-curated, DeFiHackLabs and synthetic entries) | the Security Knowledge Library | public datasets and incidents, committed; every entry's `exposure` says so |

- The new held-out set (N-12) lives outside this repository; Grok holds it (encrypted handover, `eval/brief/Q-017/heldout-tarball.json`). Only its hash manifest is committed (`eval/brief/Q-017/heldout-manifest.json`); the split rule is in `eval/brief/N-12/`. It is labelled "dev-grade held-out, not fully blind".
- The split rule was written and committed before any pair was selected (`eval/brief/N-12/split-rule.md`).
- This notice does not open any sealed path. The sealed folders (`eval/heldout*`, `eval/benchmark-b`, `eval/adjudications`, `eval/blind`, `eval/dev-pool`, `eval/usx-vs`) were not read to write it.
